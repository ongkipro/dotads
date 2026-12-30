// Private, observational Meta analysis. Never read shared experiments or return imported prose.
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { adsMap, canonical, intelligenceAccount, measured, planHistory, selectSnapshot } from './_dotads-workspace.mjs';
import { researchMap } from './_dotads-center.mjs';
import { health } from './_dotads-intelligence.mjs';
import { evaluateEraFreshness, loadChangelogs } from '../packages/registry/index.mjs';

const check = ok => { if (!ok) throw Error('Invalid evidence scope'); };
const unique = xs => [...new Set(xs.filter(Boolean))].sort();
const tag = s => typeof s === 'string' && /^[A-Z][A-Z_0-9]{0,79}$/.test(s) ? s : null;
const digest = x => createHash('sha256').update(canonical(x)).digest('hex');
const amount = x => ['number','string'].includes(typeof x) && /^\d+(\.\d+)?$/.test(x) && Number(x) <= Number.MAX_SAFE_INTEGER ? Number(x) : null;
const ratio = (x,y) => x != null && y > 0 && Number.isFinite(x/y) ? x/y : null;
const count = (xs,fn) => xs.filter(fn).length;
const budget = entity => amount(entity?.daily_budget)>0 || amount(entity?.lifetime_budget)>0;
function event(rows, name) {
  const hits = Array.isArray(rows) ? rows.filter(x => x?.action_type === name) : [];
  return hits.length === 1 ? amount(hits[0]['7d_click']) : null;
}
function metrics(row) {
  const base = measured(row), { spend, impressions } = base;
  const all = amount(row.clicks), link = amount(row.inline_link_clicks);
  const purchases = event(row.actions,'omni_purchase');
  const value = purchases == null ? null : event(row.action_values,'omni_purchase');
  const lpv = event(row.actions,'landing_page_view');
  return { ...base, all_clicks:all, all_ctr_fraction:ratio(all,impressions), all_cpc:ratio(spend,all),
    link_clicks:link, link_ctr_fraction:ratio(link,impressions), link_cpc:ratio(spend,link),
    lpv, lpv_per_link:ratio(lpv,link), cart:event(row.actions,'add_to_cart'), checkout:event(row.actions,'initiate_checkout'),
    purchases, value, cpa:ratio(spend,purchases), roas:ratio(value,spend), aov:ratio(value,purchases) };
}

// One pair per ad set, selected anew at each floor. No ordering by observed CPA.
function screen(ads, spendFloor, minimum) {
  const groups = new Map();
  for (const ad of ads) {
    const m = ad.metrics;
    if (!ad.setup_verified || !m || !(m.spend >= spendFloor && m.link_ctr_fraction > 0 && m.purchases >= minimum)) continue;
    if (!groups.has(ad.adset)) groups.set(ad.adset,[]);
    groups.get(ad.adset).push(ad);
  }
  const pairs = [];
  for (const items of groups.values()) {
    if (items.length < 2) continue;
    const [a,b] = items.sort((x,y) => y.metrics.spend - x.metrics.spend || x.id.localeCompare(y.id)).slice(0,2)
      .sort((x,y) => y.metrics.link_ctr_fraction - x.metrics.link_ctr_fraction);
    const result = a.metrics.link_ctr_fraction === b.metrics.link_ctr_fraction || a.metrics.cpa === b.metrics.cpa ? 'tie'
      : a.metrics.cpa < b.metrics.cpa ? 'lower_cpa' : 'higher_cpa';
    const same = k => a[k] && b[k] ? a[k] === b[k] : null;
    pairs.push({ ads:[a.id,b.id], result, same_body:same('body_group'), same_media:same('media_group'), same_creative:same('creative') });
  }
  const lower = count(pairs,p => p.result === 'lower_cpa'), higher = count(pairs,p => p.result === 'higher_cpa');
  return { spend_floor:spendFloor, min_purchases:minimum, n:pairs.length, lower, higher, ties:pairs.length-lower-higher, pairs };
}

// One asset reused by multiple ads is not independent replication. Never group unknown IDs.
function variants(ads) {
  const groups = new Map();
  for (const ad of ads) {
    if (!ad.media_group) continue;
    if (!groups.has(ad.media_group)) groups.set(ad.media_group,[]);
    groups.get(ad.media_group).push(ad);
  }
  return [...groups.values()].filter(g=>g.length>1).map(g=>({ media_group:g[0].media_group,
    ads:g.map(a=>a.id), bodies:unique(g.map(a=>a.body_group)).length, titles:unique(g.map(a=>a.title_group)).length,
    creatives:unique(g.map(a=>a.creative)).length, distinct_adsets:unique(g.map(a=>a.adset)).length }));
}

function summarize(snapshot, account, registry, now) {
  const { value, status } = snapshot;
  const { scope, source, resources, insights } = value;
  const meta = health(snapshot,account,planHistory(account,now.toISOString()).today,now,7);
  const flags = new Set(meta.flags);
  check(/^[A-Z]{3}$/.test(value.account.currency));
  const contract = { currency:value.account.currency, timezone:value.account.timezone_name,
    version:source.effective_api_version ?? source.api_version, scope:{...scope,since:null,until:null}, queries:[] };
  function rows(level) {
    const hits = insights.filter(x => x.query.level === level);
    if (hits.length !== 1) return null;
    const {query:q,rows,coverage,effective_settings} = hits[0];
    if (coverage.status !== 'complete' || !coverage.pagination_exhausted || q.since !== scope.since || q.until !== scope.until ||
        ['breakdowns','action_breakdowns','filters','filtering'].some(k=>q[k]!=null && (!Array.isArray(q[k]) || q[k].length)) ||
        (q.time_increment ?? 'all_days') !== 'all_days' ||
        q.use_unified_attribution_setting || q.use_account_attribution_setting || q.action_report_time !== 'conversion' ||
        canonical(q.attribution ?? {}) !== canonical({action_attribution_windows:['7d_click']})) return null;
    contract.queries.push({...q,since:null,until:null,query_id:null,effective_settings});
    if (rows.some(r => (r.date_start ?? q.since) !== scope.since || (r.date_stop ?? q.until) !== scope.until ||
      (r.account_currency && r.account_currency !== value.account.currency))) return null;
    if (level === 'account' ? rows.length > 1 : rows.some(r => typeof r.ad_id !== 'string' || !/^\d+$/.test(r.ad_id)) ||
        new Set(rows.map(r => r.ad_id)).size !== rows.length) return null;
    return rows;
  }
  const accountRows = rows('account'), adRows = rows('ad');
  const supported = status === 'complete' && accountRows && adRows && !scope.metric_profile && !scope.inventory_scope &&
    Object.values(resources).every(x => x.status === 'complete' && x.pagination_exhausted) && !source.rate_limited;
  if (!supported) flags.add('INVENTORY_ONLY');
  const total = supported && accountRows.length ? metrics(accountRows[0]) : null;
  if (!total) flags.add('NO_ACCOUNT_TOTAL');
  const stats = new Map((supported ? adRows : []).map(r => [r.ad_id,r]));
  // selectSnapshot revalidates every resource's numeric, unique IDs before any joins.
  const index = k => new Map(resources[k].rows.map(r => [r.id,r]));
  const campaigns = index('campaigns'), sets = index('adsets'), creatives = index('creatives');
  // Opaque groups are account-local; no URLs, names, audience lists or raw copy leave the snapshot.
  const group = (kind,v) => typeof v === 'string' && v.trim() ? digest([account.id,kind,v]) : null;
  const ads = resources.ads.rows.map(ad => {
    const campaign = campaigns.get(ad.campaign_id), set = sets.get(ad.adset_id), creative = creatives.get(ad.creative?.id);
    check([ad.id,ad.campaign_id,ad.adset_id,creative?.id].every(id=>id==null || (typeof id==='string' && /^\d+$/.test(id))));
    const row = stats.get(ad.id);
    const joined = row && campaign && set && set.campaign_id === campaign.id && row.adset_id === set.id && row.campaign_id === campaign.id;
    const body = typeof creative?.body === 'string' ? creative.body : '';
    const cues = [];
    if (/\b(cod|bayar di tempat)\b/i.test(body)) cues.push('COD_MENTION');
    if (/\b(gratis ongkir|free shipping)\b/i.test(body)) cues.push('SHIPPING_CLAIM');
    if (/\b(diskon|discount|potongan harga)\b/i.test(body)) cues.push('DISCOUNT_MENTION');
    if (/\b(testimoni|testimonial|ulasan)\b/i.test(body)) cues.push('REVIEW_MENTION');
    if (/\b(hari ini|terbatas|today only)\b/i.test(body)) cues.push('TIME_OR_LIMIT_MENTION');
    return { id:ad.id, campaign:ad.campaign_id, adset:ad.adset_id, creative:creative?.id ?? null,
      body_group:group('body',body), title_group:group('title',creative?.title),
      media_group:group('video',creative?.video_id) ?? group('image',creative?.image_hash),
      post_group:group('post',creative?.effective_object_story_id), object_type:tag(creative?.object_type), cta:tag(creative?.call_to_action_type), cues,
      objective:tag(campaign?.objective), goal:tag(set?.optimization_goal), event:tag(set?.promoted_object?.custom_event_type),
      bid:tag(set?.bid_strategy) ?? tag(campaign?.bid_strategy), targeting_group:set?.targeting ? digest([account.id,set.targeting]) : null,
      product_set_group:group('set',set?.promoted_object?.product_set_id),
      budget_level:budget(campaign) ? 'campaign' : budget(set) ? 'adset' : null,
      setup_verified:Boolean(joined && tag(campaign.objective) && tag(set.optimization_goal)),
      metrics:joined ? metrics(row) : null, spend_share:joined ? ratio(amount(row.spend),total?.spend) : null };
  });
  const matched = ads.filter(a => a.metrics);
  const coverage = { inventory_ads:ads.length, returned_ad_rows:insights.filter(e => e.query.level==='ad').reduce((n,e)=>n+e.rows.length,0),
    matched:matched.length, unmatched_rows:stats.size-matched.length, missing_creative:count(ads,a=>!a.creative),
    distinct_creatives:unique(ads.map(a=>a.creative)).length, distinct_media:unique(ads.map(a=>a.media_group)).length,
    body_known:count(ads,a=>a.body_group), missing_events:{} };
  for (const k of ['lpv','cart','checkout','purchases','value']) coverage.missing_events[k] = count(matched,a => a.metrics[k] == null);
  const reconciliation = {};
  for (const k of ['spend','purchases','value']) {
    const sum = matched.length && matched.every(a => a.metrics[k]!=null) ? matched.reduce((n,a)=>n+a.metrics[k],0) : null;
    // Suppress sub-micro-unit arithmetic noise, not a real minor-unit discrepancy.
    const delta = sum!=null && total?.[k]!=null ? sum-total[k] : null;
    reconciliation[k] = { matched_sum:sum, delta_vs_account:delta!=null && Math.abs(delta)<1e-6 ? 0 : delta };
  }
  coverage.matched_spend_fraction = ratio(reconciliation.spend.matched_sum,total?.spend);
  if (coverage.unmatched_rows) flags.add('UNMATCHED_AD_ROWS');
  if (matched.some(a=>!a.setup_verified || !a.event)) flags.add('SETUP_UNCONFIRMED');
  if (coverage.missing_events.purchases) flags.add('MISSING_PURCHASE_FIELDS');
  if (matched.length && reconciliation.spend.delta_vs_account == null) flags.add('SPEND_UNRECONCILED');
  else if (reconciliation.spend.delta_vs_account) flags.add('SPEND_MISMATCH');
  if (!stats.size) flags.add('NO_USABLE_AD_ROWS');
  const objectives = unique(ads.map(a=>a.objective));
  const era = unique((objectives.length ? objectives : [null]).flatMap(objective => evaluateEraFreshness({platform:'meta',period_start:scope.since,
    stratum:{objective},truth_basis:'platform_attributed'},registry).triggers.map(t=>t.changelog_id)));
  if (era.length) flags.add('ERA_REVIEW_REQUIRED');
  const screens = [];
  if (stats.size && value.account.currency === 'IDR') {
    for (const floor of [50000,150000]) for (const minimum of [1,3,10]) screens.push(screen(ads,floor,minimum));
    const directions = new Set(screens.filter(x=>x.n).map(x=>Math.sign(x.lower-x.higher)));
    if (directions.size>1) flags.add('THRESHOLD_SENSITIVE');
  } else if (stats.size) flags.add('NO_LOCAL_SPEND_FLOOR');
  return { snapshot:meta.snapshot, digest:digest(value), since:scope.since, until:scope.until, status,
    captured:meta.finished_at, capture_lag_days:meta.full_days_at_capture, api_version:contract.version,
    timezone:contract.timezone, currency:contract.currency, contract:digest(contract), flags:[...flags], era,
    coverage, reconciliation, account_metrics:total, ads, screens, reused_media:variants(ads),
    dimensions:{
      product:{ distinct_set_references:unique(ads.map(a=>a.product_set_group)).length, sku_verified:false },
      market:{currency:value.account.currency, customer_segment:'unknown'}, psychology:'hypothesis_only',
      creative:{ video_and_audio_inspected:false, retention_rows:supported ? count(adRows,row=>Array.isArray(row.video_p25_watched_actions)) : null },
      lineage:'exact_identifiers_only', copy:{distinct_bodies:unique(ads.map(a=>a.body_group)).length},
      offer:{ads_with_lexical_cues:count(ads,a=>a.cues.length), verified:false},
      setup:{objectives, goals:unique(ads.map(a=>a.goal)), events:unique(ads.map(a=>a.event))},
      audience:{distinct_targeting_snapshots:unique(ads.map(a=>a.targeting_group)).length,actual_reach_mix:'unknown'},
      delivery:{allocation:'observed_not_randomized',placement_mix:'unknown'}, signal:'tracking_not_verified',
      funnel:'explicit_fields_only', temporal:'aggregate_window_only', economics:'not_reconciled',
      algorithm:era.length?'review_required':'no_registry_trigger_not_proof', incrementality:'not_measured' } };
}

function comparison(current, prior) {
  if (!prior) return { blocked:['NO_BASELINE'] };
  const blocked = [];
  const span = x => Date.parse(x.until)-Date.parse(x.since);
  if (prior.until >= current.since || span(current)!==span(prior)) blocked.push('OVERLAP_OR_UNEQUAL');
  if (current.contract!==prior.contract) blocked.push('MEASUREMENT_CHANGED');
  const warnings = ['MISSING_PURCHASE_FIELDS','THRESHOLD_SENSITIVE','NO_LOCAL_SPEND_FLOOR'];
  for (const item of [current,prior]) blocked.push(...item.flags.filter(x=>!warnings.includes(x)));
  if (blocked.length) return { blocked:unique(blocked) };
  const old = new Map(prior.ads.map(a=>[a.id,a]));
  const repeated = current.ads.filter(a=>a.metrics && old.get(a.id)?.metrics);
  const same = repeated.filter(a=>['creative','adset','campaign','goal','objective','event','targeting_group','body_group','media_group']
    .every(k=>a[k] && a[k]===old.get(a.id)[k]) &&
    ['title_group','post_group','object_type','cta','bid','product_set_group','budget_level']
      .every(k=>a[k]===old.get(a.id)[k]));
  const trends = same.map(a => {
    const before=old.get(a.id).metrics, after=a.metrics;
    const change=k=>before[k]!=null && after[k]!=null ? after[k]-before[k] : null;
    const ctr=change('link_ctr_fraction'), cpa=change('cpa');
    return { id:a.id, link_ctr_delta:ctr, cpa_delta:cpa, frequency_delta:change('frequency'),
      attention_cost_conflict:ctr==null || cpa==null ? null : ctr*cpa>0 };
  });
  return { blocked:[], repeated_ads:repeated.length, matched_metadata:same.map(a=>a.id), trends,
    independent_replication:false, interpretation:'Descriptive only. Placement mix, offer, tracking and as-delivered setup are unverified.' };
}

export function evidence(options,registry,now=new Date()) {
  const {bm,account,snapshot,previous,research} = options;
  check(/^\d+$/.test(bm) && /^act_\d+$/.test(account) && snapshot && previous!==snapshot);
  const map = (research ? researchMap : adsMap)(bm,account);
  const [b] = map.businesses, [a] = b.accounts;
  check(map.mode==='current' && map.businesses.length===1 && b.id===bm && b.accounts.length===1 && a.id===account);
  const identity = intelligenceAccount(a.directory,account);
  const read = id => {
    check(/^s_\d{14,17}_[a-f0-9]{20}$/.test(id));
    return summarize(selectSnapshot(a.directory,account,id),identity,registry,now);
  };
  const current = read(snapshot), prior = previous ? read(previous) : null;
  return { platform:'meta', bm, account, research_only:Boolean(research), private:true, actions_authorized:false,
    classification:'observation', promotion_authorized:false, current, prior, comparison:comparison(current,prior),
    limits:['No pooling. Account totals only. Missing is not zero. Rates are fractions.',
      'Only explicit omni_purchase / 7d_click, conversion time. No segment fallback. No profit or lift inference.',
      'Selected converting ads only. Higher link CTR first; ties separate. Spend allocation and placement can confound comparisons.',
      'Inventory at capture, not delivery. Text cues are lexical mentions, not consumer motives or verified offers. No media inspected.'],
    next_test:{ hypothesis:'Does a changed opening improve purchase CPA versus the original?',
      alternative:'Delivery mix or price changed instead.', falsification:'No material CPA improvement at the predeclared endpoint.',
      required:['same product, destination, audience and offer','random assignment','stable tracking and attribution','predeclare effect size, sample, lag and stopping rule','guardrail: order quality'] } };
}

export function runEvidence(args,knowledge) {
  try {
    const {values,tokens} = parseArgs({args,tokens:true,options:{bm:{type:'string'},account:{type:'string'},snapshot:{type:'string'},previous:{type:'string'},research:{type:'boolean'}}});
    check(tokens.length===Object.keys(values).length && (!('previous' in values) || values.previous));
    const {entries,errors} = loadChangelogs(knowledge);
    check(!errors.length);
    console.log(JSON.stringify(evidence(values,entries),null,2));
  } catch {
    console.error('Evidence unavailable. Check exact local scope, pinned snapshots and registry. No fallback.');
    process.exitCode=2;
  }
}
