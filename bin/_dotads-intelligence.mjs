import { isDeepStrictEqual, parseArgs } from 'node:util';
import { adsMap, intelligenceAccount, mapRevisions, measured, normalizeQuery, planHistory, rowFunnel, selectSnapshot } from './_dotads-workspace.mjs';
import { evaluateEraFreshness, loadChangelogs } from '../packages/registry/index.mjs';

const help = `dotads intelligence --bm KEY|ID --account act_ID [options]
  --plan                          show paired calendar ranges and saved pointers only
  --snapshot ID [--compare ID]    pin primary and earlier snapshots; otherwise look for one adjacent complete baseline
  --by ad|creative|product_set|strategy|campaign|adset    group ad-level observations (default ad)
  --basis purchase|segment        standard attributed purchases or CPAS segment, never added together
  --lag-days N                    full days required after period end at capture (0..90, default 7)
  --min-purchases N               screening floor in EACH period (default 10, not significance)
  --target-roas N --max-cpa N     paired business targets, CPA in account currency per purchase
  --limit N                       1..100 groups (default 10); --json for agent output
Offline. No credentials, spend changes or orders. Only non-overlapping equal-length adjacent periods.
Product sets are ad associations, not sold SKUs. A test candidate is not a scale instruction.`;
const groups = ['ad', 'creative', 'product_set', 'strategy', 'campaign', 'adset'];
const day = 86400000;
const days = (a, b) => (Date.parse(a) - Date.parse(b)) / day;
const shift = (iso, n) => new Date(Date.parse(iso) + n * day).toISOString().slice(0, 10);
const previous = ({ since, until }) => ({ since: shift(since, -days(until, since) - 1), until: shift(since, -1) });
const validId = value => typeof value === 'string' && /^\d+$/.test(value);
const tag = value => typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(value) ? value : null;
const div = (x, y) => x != null && y > 0 && Number.isFinite(x / y) ? x / y : null;
const unique = list => [...new Set(list)].sort();
const amount = x => (typeof x === 'number' || (typeof x === 'string' && /^\d+(?:\.\d+)?$/.test(x))) && Number(x) >= 0 && Number(x) <= Number.MAX_SAFE_INTEGER ? Number(x) : null;

function options(argv) {
  const spec = { json: { type: 'boolean' }, plan: { type: 'boolean' }, help: { type: 'boolean' } };
  for (const k of ['bm','account','snapshot','compare','by','basis','lag-days','min-purchases','target-roas','max-cpa','limit']) spec[k] = { type: 'string', multiple: true };
  const { values: v } = parseArgs({ args: argv, options: spec });
  if (v.help) return v;
  for (const k of Object.keys(v)) if (Array.isArray(v[k])) {
    if (v[k].length !== 1 || !v[k][0].trim()) throw Error();
    v[k] = v[k][0];
  }
  v.by ??= 'ad'; v.basis ??= 'purchase';
  if (!v.bm || !/^act_\d+$/.test(v.account) || !groups.includes(v.by) || !['purchase','segment'].includes(v.basis) ||
      (v.plan && (v.snapshot || v.compare)) || (v.compare && !v.snapshot)) throw Error();
  for (const id of [v.snapshot, v.compare]) if (id && !/^s_\d{14,17}_[a-f0-9]{20}$/.test(id)) throw Error();
  for (const [k, fallback, min, max] of [['lag-days',7,0,90],['min-purchases',10,1,1000000],['limit',10,1,100]]) {
    const n = amount(v[k] ?? fallback);
    if (!Number.isInteger(n) || n < min || n > max) throw Error();
    v[k] = n;
  }
  if (v['target-roas'] != null || v['max-cpa'] != null) {
    const roas = amount(v['target-roas']), cpa = amount(v['max-cpa']);
    if (!(roas > 0 && cpa > 0)) throw Error();
    v.targets = { roas, cpa };
  }
  return v;
}

function ranges(today, lag, pointers) {
  const until = shift(today, -lag - 1);
  const describe = range => ({ ...range, complete_pointers: pointers.filter(p => p.status === 'complete' && p.since === range.since && p.until === range.until).map(p => p.snapshot) });
  return [1,3,7,14,28,30,60,90,180,365].map(n => {
    const range = { since: shift(until, 1 - n), until };
    return { days: n, current: describe(range), previous: describe(previous(range)) };
  });
}

// Maturity is measured when data was captured, not when the report is opened.
export function health(snapshot, account, today, now, lag) {
  const { value, ...meta } = snapshot;
  const { scope, source } = value;
  const age = days(today, scope.until);
  const captureDay = planHistory(account, new Date(source.started_at).toISOString()).today;
  const observedLag = days(captureDay, scope.until) - 1;
  const hours = (now - Date.parse(source.finished_at)) / 3600000;
  const flags = [];
  if (meta.status !== 'complete') flags.push('INCOMPLETE');
  if (source.import_context || source.kind !== 'META_BUSINESS_SDK') flags.push('UNVERIFIED_SOURCE');
  if (hours < 0 || Date.parse(source.started_at) > Date.parse(source.finished_at) || age < 0) flags.push('INVALID_CLOCK');
  if (observedLag < lag) flags.push('IMMATURE_AT_CAPTURE');
  if (age <= 0) flags.push('OPEN_PERIOD');
  if (meta.selection === 'fallback' || meta.scope_latest_attempt !== 'complete') flags.push('FAILED_OR_PARTIAL_REFRESH');
  if (!meta.latest_complete_in_scope) flags.push('NOT_CURRENT_REVISION');
  if (Object.values(value.resources).some(r => r.status !== 'complete')) flags.push('INCOMPLETE_INVENTORY');
  if (!account.currency || account.currency !== value.account.currency || account.timezone_name !== value.account.timezone_name) flags.push('ACCOUNT_CONTEXT_CHANGED');
  if (scope.inventory_scope) flags.push('SCOPED_INVENTORY');
  if (scope.metric_profile === 'cpas_v1') meta.metric_profile = 'cpas_v1';
  return { ...meta, period_days: days(scope.until, scope.since) + 1, period_age_days: age,
    tier: age < 0 ? 'INVALID' : age <= 7 ? 'HOT' : age <= 30 ? 'ACTIVE' : age <= 90 ? 'BASELINE' : age <= 180 ? 'HISTORICAL' : age <= 365 ? 'SEASONAL' : 'ARCHIVE',
    capture_age_hours: Math.round(hours * 10) / 10, stale_capture: hours > 48, full_days_at_capture: observedLag, flags };
}

function purchases(row, basis, clickWindow) {
  const segment = basis === 'segment';
  const actions = segment ? row.catalog_segment_actions : row.actions;
  const values = segment ? row.catalog_segment_value : row.action_values;
  const aliases = segment ? ['omni_purchase','purchase'] : ['omni_purchase','offsite_conversion.fb_pixel_purchase','purchase'];
  function clean(list) {
    if (!clickWindow || !Array.isArray(list)) return [];
    const hits = list.filter(x => aliases.includes(x?.action_type));
    if (unique(hits.map(x => x.action_type)).length !== hits.length || hits.some(x => amount(x[clickWindow]) == null)) return [];
    // AdsActionStats.value is not evidence for a particular click window.
    return hits.map(x => ({ action_type:x.action_type, value:x[clickWindow] }));
  }
  const f = rowFunnel({ actions: clean(actions), action_values: clean(values) });
  const match = f.purchases.source && f.purchases.source === f.purchase_value.source;
  return { orders: f.purchases.value, revenue: match ? f.purchase_value.value : null, alias: f.purchases.source };
}

function metrics(items) {
  const sum = key => {
    if (!items.length || items.some(x => x[key] == null)) return null;
    return amount(items.reduce((total, item) => total + item[key], 0));
  };
  const spend = sum('spend'), orders = sum('orders'), revenue = sum('revenue');
  const impressions = sum('impressions'), outbound = sum('outbound');
  return { spend, orders, revenue, roas: div(revenue, spend), cpa: div(spend, orders),
    impressions, outbound, cpm: div(spend == null ? null : spend * 1000, impressions),
    outbound_ctr: div(outbound, impressions), outbound_cpc: div(spend, outbound),
    purchases_per_outbound: div(orders, outbound), aov: div(revenue, orders) };
}

function rowsFor(value, opts) {
  const rows = new Map(), flags = [], skipped = [];
  const queries = value.insights.filter(x => x.query.level === 'ad');
  const item = queries[0], q = item?.query;
  if (queries.length !== 1 || item.coverage.status !== 'complete' || q.time_increment !== 'all_days' ||
      ['breakdowns','action_breakdowns','filters','filtering'].some(k => q[k] != null && (!Array.isArray(q[k]) || q[k].length)) ||
      item.rows.some(r => (r.date_start ?? q.since) !== q.since || (r.date_stop ?? q.until) !== q.until) ||
      unique(item.rows.map(r => r.ad_id)).length !== item.rows.length) return { rows, flags: ['NEED_WHOLE_PERIOD_AD_ROWS'], skipped };
  const { since, until, ...definition } = normalizeQuery(q, value.account).normalized;
  const contract = { definition, settings: item.effective_settings ?? null, api: value.source.effective_api_version ?? value.source.api_version,
    source: value.source.kind, metric: value.scope.metric_profile ?? 'standard', inventory: value.scope.inventory_scope ?? 'all', filters: value.scope.inventory_filters ?? {} };
  const windows = q.attribution?.action_attribution_windows;
  if (!Array.isArray(windows) || windows.length !== 1 || !['1d_click','7d_click','28d_click'].includes(windows[0]) ||
      q.attribution.use_account_attribution_setting || q.attribution.use_unified_attribution_setting) flags.push('ATTRIBUTION_UNCONFIRMED');
  const clickWindow = flags.includes('ATTRIBUTION_UNCONFIRMED') ? null : windows[0];
  const required = opts.basis === 'segment' ? ['catalog_segment_actions','catalog_segment_value'] : ['actions','action_values'];
  if (![...required,'spend','account_currency'].every(k => q.fields.includes(k))) flags.push('MISSING_QUERY_FIELDS');
  if (q.action_report_time !== 'conversion') flags.push('CHECK_REPORT_TIME');
  if (opts.basis === 'segment' && value.scope.metric_profile !== 'cpas_v1') flags.push('SEGMENT_NOT_REQUESTED');
  const lookup = Object.fromEntries(Object.entries(value.resources).map(([k,v]) => [k,new Map(v.rows.map(x => [x.id,x]))]));
  for (const r of item.rows) {
    const ad = lookup.ads.get(r.ad_id), set = lookup.adsets.get(r.adset_id), campaign = lookup.campaigns.get(r.campaign_id);
    const creativeId = ad?.creative?.id ?? ad?.creative_id;
    const creative = lookup.creatives.get(creativeId);
    const productIds = unique([set?.promoted_object?.product_set_id, campaign?.promoted_object?.product_set_id, creative?.product_set_id].filter(x => x != null));
    const product = productIds.length === 1 && validId(productIds[0]) ? productIds[0] : null;
    const objective = tag(campaign?.objective), goal = tag(set?.optimization_goal), bid = tag(set?.bid_strategy ?? campaign?.bid_strategy);
    const promoted = set?.promoted_object;
    const event = tag(promoted?.custom_event_type);
    const conversion = promoted?.custom_conversion_id, pixel = promoted?.pixel_id;
    const app = promoted?.application_id;
    // Store URLs distinguish platforms under one app ID. Keep them out of public group IDs.
    const storeList = promoted?.object_store_urls ?? [];
    const stores = unique([promoted?.object_store_url, ...Array.isArray(storeList) ? storeList : []]
      .filter(url => typeof url === 'string' && url.trim()));
    const identity = [event, conversion, pixel, app, stores];
    const bidAmount = set?.bid_amount;
    const floor = set?.bid_constraints?.roas_average_floor ?? set?.roas_average_floor;
    const settings = [bidAmount, floor];
    const strategy = objective && goal && bid ? [objective, goal, bid, event ?? 'UNKNOWN',
      validId(conversion) ? conversion : '-', validId(pixel) ? pixel : '-', validId(app) ? app : '-'].join('/') : null;
    const id = { ad:r.ad_id, adset:r.adset_id, campaign:r.campaign_id, creative:validId(creativeId) ? creativeId : null, product_set:product, strategy }[opts.by];
    if (!id) { skipped.push(r.ad_id); continue; }
    const issues = [];
    if (!ad || !set || !campaign || !objective || !goal) issues.push('UNRESOLVED_INVENTORY');
    if (!creative || !validId(creativeId) || (ad?.creative_id && ad.creative_id !== creativeId)) issues.push('CHECK_CREATIVE_BINDING');
    if (productIds.length && !product) issues.push('PRODUCT_SET_CONFLICT');
    if (objective !== 'OUTCOME_SALES') issues.push('NOT_SALES_OBJECTIVE');
    const appGoal = goal === 'IN_APP_VALUE' || goal === 'APP_INSTALLS_AND_OFFSITE_CONVERSIONS';
    if (appGoal || app != null || set?.destination_type === 'APP' || stores.length) {
      if (!validId(app)) issues.push('VERIFY_OPTIMIZATION');
      if (!Array.isArray(storeList) || stores.length !== 1) issues.push('VERIFY_APP_STORE');
    }
    if (['COST_CAP','LOWEST_COST_WITH_BID_CAP'].includes(bid) && !(amount(bidAmount) > 0)) issues.push('VERIFY_BID_SETTINGS');
    if (bid === 'LOWEST_COST_WITH_MIN_ROAS' && !(amount(floor) > 0)) issues.push('VERIFY_BID_SETTINGS');
    if (event !== 'PURCHASE' || conversion != null || (pixel != null && !validId(pixel)) ||
        !bid || !['OFFSITE_CONVERSIONS','VALUE','IN_APP_VALUE','APP_INSTALLS_AND_OFFSITE_CONVERSIONS'].includes(goal)) issues.push('VERIFY_OPTIMIZATION');
    if (opts.basis === 'segment' && !product && !campaign?.promoted_object?.product_catalog_id && !set?.promoted_object?.product_catalog_id) issues.push('CHECK_SEGMENT_LINEAGE');
    if (!value.account.currency || r.account_currency !== value.account.currency || (r.currency && r.currency !== value.account.currency)) issues.push('ROW_CURRENCY_UNVERIFIED');
    const m = measured(r), p = purchases(r, opts.basis, clickWindow);
    if (amount(r.spend) == null || (amount(r.spend) === 0 && p.orders > 0)) issues.push('CHECK_SPEND');
    if (p.revenue == null || p.orders == null || (p.orders === 0 && p.revenue > 0)) issues.push('PURCHASE_BASIS_UNAVAILABLE');
    const record = { ...p, spend: amount(r.spend), impressions: amount(r.impressions), outbound: amount(m.outbound_clicks),
      ad_id:r.ad_id, objective, issues, context: JSON.stringify([objective, goal, bid, ...identity, ...settings, tag(set?.destination_type), set?.attribution_spec ?? null]),
      binding: JSON.stringify([r.ad_id, r.adset_id, r.campaign_id, creativeId, product]) };
    if (!rows.has(id)) rows.set(id, []);
    rows.get(id).push(record);
  }
  if (!rows.size) flags.push(item.rows.length ? 'NO_RESOLVED_GROUPS' : 'NO_OBSERVATIONS');
  return { rows, flags, contract, skipped, windows };
}

function diagnosis(changes) {
  const tests = [];
  if (changes.outbound_ctr < 0) tests.push('Test a distinct hook against the original; hold offer and audience constant.');
  if (changes.cpm > 0) tests.push('Check auction, audience and placement mix before blaming creative.');
  if (changes.purchases_per_outbound < 0) tests.push('Audit tracking, stock, landing page and checkout; isolate one offer test.');
  if (changes.aov < 0) tests.push('Check mix and discounts; test a bundle against contribution margin.');
  return tests;
}

export function assess(primary, baseline, account, opts, registry, now = new Date()) {
  const today = planHistory(account, now.toISOString()).today;
  const current = rowsFor(primary.value, opts), prior = baseline && rowsFor(baseline.value, opts);
  const lag = Math.max(opts['lag-days'], ...[current, prior].flatMap(x => Array.isArray(x?.windows) ? x.windows.map(w => Number(/^(\d+)d_/.exec(w)?.[1] ?? 0)) : []));
  const a = health(primary, account, today, now, lag), b = baseline && health(baseline, account, today, now, lag);
  const blockers = [...a.flags, ...current.flags], invalid = [];
  if (a.stale_capture) blockers.push('REFRESH_NEEDED');
  if (a.period_age_days > 30 || a.period_days > 30) blockers.push('HISTORICAL_CONTEXT_ONLY');
  if (a.period_days < 7 || a.period_days % 7) blockers.push('CHECK_WEEKDAY_MIX');
  if (!opts.targets) blockers.push('TARGETS_NOT_SET');
  if (!b) invalid.push('NO_UNIQUE_BASELINE');
  else {
    blockers.push(...b.flags, ...prior.flags);
    if (!isDeepStrictEqual(previous(a), { since:b.since, until:b.until })) invalid.push('UNMATCHED_PERIODS');
    if (!current.contract || !prior.contract || !isDeepStrictEqual(current.contract, prior.contract)) invalid.push('MEASUREMENT_CHANGED');
    if ([a,b].some(x => x.status !== 'complete' || x.flags.includes('ACCOUNT_CONTEXT_CHANGED'))) invalid.push('INCOMPATIBLE_COVERAGE');
  }
  if (current.skipped.length || prior?.skipped.length) blockers.push('UNASSIGNED_ADS');
  const results = [];
  for (const [id, items] of current.rows) {
    const old = prior?.rows.get(id) ?? [], both = [...items, ...old];
    const issues = unique(both.flatMap(x => x.issues));
    const objectives = unique(both.map(x => x.objective));
    const triggers = unique(objectives.flatMap(objective => evaluateEraFreshness({ platform:'meta', period_start:b?.since ?? a.since,
      stratum:{ objective }, truth_basis:'platform_attributed' }, registry).triggers.map(t => t.changelog_id)));
    const mismatch = [...invalid];
    if (!old.length) mismatch.push('NO_MATCHING_GROUP');
    if (triggers.length) issues.push('ERA_REVIEW_REQUIRED');
    if (registry.some(e => triggers.includes(e.id) && e.invalidation_scope?.applies_to_before <= a.until)) mismatch.push('ERA_BOUNDARY');
    if (issues.includes('CHECK_SPEND')) mismatch.push('INVALID_COST_BASIS');
    if (unique(both.map(x => x.alias)).length !== 1 || issues.includes('PURCHASE_BASIS_UNAVAILABLE')) mismatch.push('MIXED_OR_UNKNOWN_PURCHASE_BASIS');
    if (unique(both.map(x => x.context)).length !== 1) mismatch.push('CONTEXT_CHANGED_OR_MIXED');
    if (old.length && !isDeepStrictEqual(items.map(x=>x.binding).sort(),old.map(x=>x.binding).sort())) mismatch.push('AD_MIX_CHANGED');
    if (issues.some(f => ['ROW_CURRENCY_UNVERIFIED','UNRESOLVED_INVENTORY','CHECK_CREATIVE_BINDING','PRODUCT_SET_CONFLICT'].includes(f))) mismatch.push('IDENTITY_OR_CURRENCY_UNVERIFIED');
    const totals = list => {
      const m = metrics(list);
      if (list.some(x => x.issues.includes('ROW_CURRENCY_UNVERIFIED'))) return null;
      if (unique(list.map(x=>x.alias)).length !== 1 || list.some(x => x.issues.includes('PURCHASE_BASIS_UNAVAILABLE'))) {
        for (const k of ['orders','revenue','roas','cpa','purchases_per_outbound','aov']) m[k] = null;
      }
      return m;
    };
    const missingBasis = list => {
      const missing = list.filter(x => x.issues.includes('PURCHASE_BASIS_UNAVAILABLE'));
      const spend = missing.some(x => x.issues.includes('ROW_CURRENCY_UNVERIFIED')) ? null :
        missing.length ? metrics(missing).spend : 0;
      return { ads:missing.length, spend, sample_ad_ids:missing.slice(0,5).map(x=>x.ad_id) };
    };
    const x = totals(items), y = old.length ? totals(old) : null;
    if (![x,y].every(m => m?.spend > 0 && m.orders >= opts['min-purchases'] && m.roas != null && m.cpa != null)) issues.push('INSUFFICIENT_EVIDENCE');
    const changes = {};
    if (!mismatch.length) for (const k of Object.keys(x)) {
      const relative = div(x[k], y[k]);
      changes[k] = relative == null || !Number.isFinite(relative * 100) ? null : (relative - 1) * 100;
    }
    const reasons = unique([...blockers,...issues,...mismatch]);
    const meets = m => m.roas >= opts.targets.roas && m.cpa <= opts.targets.cpa;
    const candidate = !reasons.length && meets(x) && meets(y) &&
      Number.isFinite(changes.roas) && changes.roas >= 0 && Number.isFinite(changes.cpa) && changes.cpa <= 0;
    const state = candidate ? 'TEST_CANDIDATE' : reasons.length ? 'REVIEW_ONLY' : 'INVESTIGATE';
    const tests = candidate ? ['Keep the control. Test one change with a capped, randomized split and a predeclared stop rule.'] :
      reasons.length ? [] : diagnosis(changes);
    if (state === 'INVESTIGATE' && !tests.length) tests.push('Check both periods against the CPA ceiling and ROAS floor before retesting the offer.');
    results.push({ id, state, reasons, era_triggers:triggers, ad_count:items.length,
      missing_basis:{ current:missingBasis(items), previous:old.length ? missingBasis(old) : null },
      sample_ad_ids:items.slice(0, 5).map(i => i.ad_id), current:x, previous:y,
      change_pct: mismatch.length ? null : changes, hypotheses: tests });
  }
  results.sort((x,y) => {
    if (x.state === 'TEST_CANDIDATE' && y.state === 'TEST_CANDIDATE') {
      return y.current.roas - x.current.roas || x.current.cpa - y.current.cpa || x.id.localeCompare(y.id);
    }
    return Number(y.state === 'TEST_CANDIDATE') - Number(x.state === 'TEST_CANDIDATE') ||
      (y.current?.spend ?? -1) - (x.current?.spend ?? -1) || x.id.localeCompare(y.id);
  });
  const flags = unique([...invalid,...blockers]);
  const next = [];
  if (flags.includes('REFRESH_NEEDED') || flags.includes('IMMATURE_AT_CAPTURE') || flags.includes('HISTORICAL_CONTEXT_ONLY'))
    next.push('Plan a new matched pair after attribution lag; reopening an old capture does not mature it.');
  if (flags.includes('ATTRIBUTION_UNCONFIRMED') || flags.includes('MEASUREMENT_CHANGED'))
    next.push('Confirm one click window and the same conversion event, report time and fields for both reads.');
  if (flags.includes('NO_UNIQUE_BASELINE')) next.push('Inspect saved snapshot pointers. Pin both exact periods or collect the missing window after authorization.');
  if (flags.includes('UNASSIGNED_ADS')) next.push('Resolve missing ad-to-object links. Do not infer a SKU from names or assign all spend to known products.');
  if (!opts.targets) next.push('Set a ROAS floor and CPA ceiling from settled contribution economics, not the observed winner.');
  return { current:a, previous:b ?? null, required_lag_days:lag, expected_previous:previous(a), flags, next,
    attribution_windows: current.flags.includes('ATTRIBUTION_UNCONFIRMED') ? null : current.windows,
    unassigned_ads:current.skipped.length, unassigned_previous:prior?.skipped.length ?? null,
    previous_only_groups:prior ? [...prior.rows.keys()].filter(k=>!current.rows.has(k)).length : null,
    groups:results.length, candidates:results.filter(x=>x.state==='TEST_CANDIDATE').length, results:results.slice(0, opts.limit) };
}

function print(report) {
  console.log(`DotAds Intelligence | Meta | ${report.bm_id} / ${report.account_id} | ${report.currency ?? 'currency unknown'} | ${report.timezone}`);
  if (report.plan) {
    console.log('Days | current vs previous | complete pointers (not verified)');
    for (const { days, current:a, previous:b } of report.plan) console.log(`${days} | ${a.since}..${a.until} vs ${b.since}..${b.until} | ${a.complete_pointers.length} / ${b.complete_pointers.length}`);
    return;
  }
  if (!report.current) return console.log('No complete snapshot in the selected scope. Inspect dotads map --snapshots with this pair, then pin an ID.');
  const fmt = n => n == null ? '?' : n.toFixed(2);
  for (const p of [report.current, report.previous].filter(Boolean)) {
    console.log(`${p.since}..${p.until} | ${p.snapshot} | ${p.status} | ${p.tier} | captured ${p.capture_age_hours}h ago | lag ${p.full_days_at_capture}d`);
  }
  console.log('Checks: ' + (report.flags.join(', ') || 'passed screening rules'));
  if (!report.previous) console.log(`Needed baseline: ${report.expected_previous.since}..${report.expected_previous.until}`);
  console.log(`${report.by} | ${report.basis} | ${report.candidates} test candidates / ${report.groups} groups; ${report.unassigned_ads} unassigned ads; ${report.previous_only_groups ?? '?'} previous-only groups`);
  for (const r of report.results) {
    console.log(`${r.id} | ${r.state} | ROAS ${fmt(r.current?.roas)} | CPA ${fmt(r.current?.cpa)} | purchases ${fmt(r.current?.orders)}`);
    for (const [period, gap] of Object.entries(r.missing_basis)) {
      if (gap?.ads) console.log(`  Missing purchase evidence (${period}): ${gap.ads} ads | spend ${fmt(gap.spend)} | inspect --by ad: ${gap.sample_ad_ids.join(', ')}`);
    }
    if (r.change_pct) console.log(`  vs prior: ROAS ${fmt(r.change_pct.roas)}% | CPA ${fmt(r.change_pct.cpa)}% | outbound CTR ${fmt(r.change_pct.outbound_ctr)}% | CPM ${fmt(r.change_pct.cpm)}%`);
    if (r.reasons.length) console.log('  ' + r.reasons.join(', '));
    for (const test of r.hypotheses) console.log('  ' + test);
  }
  for (const hint of report.next) console.log('Next: ' + hint);
  console.log(report.limitations);
}

export function runIntelligence(argv, knowledge) {
  let opts;
  try { opts = options(argv); }
  catch { console.error('Invalid intelligence options. Run dotads intelligence --help.'); process.exitCode = 2; return; }
  if (opts.help) return console.log(opts.json ? JSON.stringify({ help, groups }) : help);
  try {
    const bm = adsMap(opts.bm, opts.account).businesses[0];
    const { directory, id } = bm.accounts[0];
    const account = intelligenceAccount(directory, id);
    const now = new Date();
    const { today } = planHistory(account, now.toISOString());
    const report = { platform:'meta', bm_id:bm.id, account_id:id, timezone:account.timezone_name, currency:account.currency,
      today, by:opts.by, basis:opts.basis, targets:opts.targets ?? null, min_purchases:opts['min-purchases'],
      limitations:'Observed attribution only. Verify tracking, recent edits, offer, actual product mix, costs and settled margin before testing. No proof of incrementality, SKU sales or profit.' };
    if (opts.plan) report.plan = ranges(today, opts['lag-days'], mapRevisions(directory));
    else {
      const primary = selectSnapshot(directory, id, opts.snapshot);
      if (!primary.value) Object.assign(report, { current:null, flags:['NO_COMPLETE_SNAPSHOT'], latest_attempt:primary.latest_attempt });
      else {
        let comparison = opts.compare;
        if (!comparison) {
          const range = previous(primary);
          const matches = mapRevisions(directory).filter(x => x.status === 'complete' && x.since === range.since && x.until === range.until);
          if (matches.length === 1) comparison = matches[0].snapshot;
        }
        const baseline = comparison ? selectSnapshot(directory, id, comparison) : null;
        const { entries, errors } = loadChangelogs(knowledge);
        if (errors.length || !entries.some(e => e.platform === 'meta')) throw Error();
        Object.assign(report, assess(primary, baseline, account, opts, entries, now));
      }
    }
    if (opts.json) console.log(JSON.stringify(report));
    else print(report);
  } catch {
    console.error('Intelligence stopped. Check the exact local BM/account pair, timezone, snapshot integrity and changelog registry. No other scope was used.');
    process.exitCode = 1;
  }
}
