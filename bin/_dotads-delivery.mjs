// A private supplement to one pinned, verified inventory. Never advance sync pointers.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { atomic, canonical, contained, mkdir, readJson, selectSnapshot, validateCollection } from './_dotads-workspace.mjs';
import { targetingView } from './_dotads-targeting.mjs';
import { deliveryView } from './_dotads-placement.mjs';

const slices = {
  setup: [], placement: ['publisher_platform','platform_position'], device: ['device_platform'],
  impression: ['impression_device'], audience: ['age','gender'], country: ['country'], region: ['region'],
};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const attribution = {action_attribution_windows:['7d_click']};
const done = new Set(['complete','empty']);
function check(ok) { if (!ok) throw Error('Delivery evidence: scope, integrity or retry conflict. Stop and reconcile.'); }
function identity(file) {
  const stat = fs.lstatSync(file);
  check(stat.isDirectory() && !(stat.mode & 0o077));
  return `${stat.dev}:${stat.ino}`;
}
function legacyHold(item) {
  return item?.slice === 'placement' && item.state === 'integrity' && item.number === 1 &&
    canonical(Object.keys(item).sort()) === canonical(['finished','number','slice','started','state']) &&
    Number.isFinite(Date.parse(item.finished)) && Date.parse(item.started) <= Date.parse(item.finished);
}
const isDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
// Meta silently moves the start of older breakdown queries to 13 months ago (observed 2026-12-29).
// Refuse them before any call. One spare day covers a midnight rollover.
function retained(day, timeZone) {
  const today = new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now());
  const floor = new Date(`${today}T00:00:00Z`);
  floor.setUTCMonth(floor.getUTCMonth()-13); floor.setUTCDate(floor.getUTCDate()+1);
  return day >= floor.toISOString().slice(0,10);
}
// Bounds only, for diagnosis. A mismatch still fails; never relabel rows as the requested window.
function dateBounds(rows, request) {
  const starts = rows.map(r => r.date_start).sort(), stops = rows.map(r => r.date_stop).sort();
  return {rows:rows.length, mismatched:rows.filter(r => r.date_start !== request.since || r.date_stop !== request.until).length,
    start:[starts[0],starts.at(-1)], stop:[stops[0],stops.at(-1)]}; // validateCollection already checked each date
}
function validate(data, value, request, stage) {
  stage('response_context');
  const {scope,account,source,insights} = data;
  check(source.kind === 'META_BUSINESS_SDK' && account.id === value.account.id && account.currency === value.account.currency &&
    account.timezone_name === value.account.timezone_name && insights.length === 1);
  stage('scope');
  for (const key of ['since','until','action_report_time','levels','breakdowns','attribution'])
    check(canonical(scope[key]) === canonical(request[key]));
  check(scope.metric_profile === request.metric_profile);
  // Reuse all grain, currency, relationship and coverage checks against the pinned inventory.
  stage('collection');
  validateCollection({...data,resources:value.resources});
  stage('query');
  const [env] = insights;
  check(env.query.time_increment === 'all_days' && !env.query.date_preset && !scope.date_preset);
  stage('date_window',dateBounds(env.rows,request));
  check(env.rows.every(r => r.date_start === request.since && r.date_stop === request.until));
  stage('currency');
  check(env.rows.every(r => r.account_currency === account.currency));
  stage('dimension');
  check(env.rows.every(r => request.breakdowns.every(k => typeof r[k] === 'string' && r[k].trim())));
  return env;
}

export function delivery(v, locate, connect, memberships) {
  const {account:id,origin,snapshot,slice,since,until} = v;
  const bm = v['business-id'], from = v['breakdown-since'], profile = v['metric-profile'];
  const inside = d => isDay(d) && d > since && d <= until;
  check(from === undefined || slice !== 'setup' && inside(from));
  check(Object.hasOwn(slices,slice) && /^s_\d{14,17}_[a-f0-9]{20}$/.test(snapshot));
  const {directory,row} = locate();
  check(row.bm === bm && row.key === v.bm && row.id === id && row.since === since && row.until === until &&
    row.snapshot === snapshot && done.has(row.state) && !row.identity_hold && ['client_ad_accounts','owned_ad_accounts'].includes(row.relationship));
  const original = identity(directory);
  const pinned = selectSnapshot(directory,id,snapshot);
  const {value} = pinned, {scope,account} = value;
  // The profile must be named explicitly and match the pinned baseline.
  check(row.metric_profile === profile && scope.metric_profile === profile);
  check(pinned.status === 'complete' && pinned.latest_complete_in_scope && pinned.since === since && pinned.until === until &&
    !scope.breakdowns.length && canonical(scope.attribution) === canonical(attribution) && scope.action_report_time === 'conversion' &&
    /^[A-Z]{3}$/.test(account.currency) && /^[A-Za-z0-9_+./-]+$/.test(account.timezone_name));
  const relative = `learning/delivery-${snapshot}`;
  const root = contained(directory,relative);
  const file = name => contained(root,name);
  const manifest = file('index.json');
  const binding = {bm,key:v.bm,id,origin,snapshot,since,until,inventory:sha(canonical(value)),...(profile ? {metric_profile:profile} : {})};
  const state = fs.existsSync(root) ? readJson(manifest) : {binding,attempts:[]};
  check(canonical(binding) === canonical(state.binding) && Array.isArray(state.attempts));
  // One breakdown window per supplement, so its views and retries stay comparable.
  const windows = state.attempts.filter(a => a.slice !== 'setup').map(a => a.since);
  check(windows.every(d => d === windows[0]));
  const last = new Map();
  for (const item of state.attempts) {
    check(Object.hasOwn(slices,item.slice) && [1,2].includes(item.number));
    check(item.since === undefined || item.slice !== 'setup' && inside(item.since));
    const prev = last.get(item.slice);
    if (prev) {
      check(prev.number === 1 && item.number === 2 && Date.parse(item.started)-Date.parse(prev.finished) >= 3900000);
      if (legacyHold(prev)) {
        check(item.revalidation === prev.finished && last.get('setup')?.state === 'complete');
        if (done.has(item.state)) check(item.state === 'complete' && item.rows > 0);
      } else check(prev.state === 'throttled' && !item.revalidation);
    } else check(item.number === 1 && !item.revalidation);
    const stem = `${item.slice}-${item.number}`;
    if (done.has(item.state)) check(item.report && (item.slice === 'setup' || item.data));
    for (const [key,ext] of [['report','md'],['data','json']]) if (item[key]) {
      const path = file(`${stem}.${ext}`), stat = fs.lstatSync(path);
      check(stat.isFile() && !(stat.mode & 0o077) && sha(fs.readFileSync(path)) === item[key]);
    }
    last.set(item.slice,item);
  }
  const prior = last.get(slice);
  const summary = () => ({...binding,slice,preview:!v.apply,attempts:state.attempts,blocked:[...last.values()].some(a => !done.has(a.state))});
  if (!v.apply) return summary();
  if (slice !== 'setup') {
    check(!windows.length || windows[0] === from);
    check(retained(from ?? since,account.timezone_name));
  }
  if (v.revalidate) {
    check(!v.resume && legacyHold(prior) && prior.finished === v.revalidate && last.get('setup')?.state === 'complete' &&
      Date.now()-Date.parse(prior.finished) >= 3900000);
  } else check(v.resume ? prior?.number === 1 && prior.state === 'throttled' && Date.now()-Date.parse(prior.finished) >= 3900000 : !prior);
  check([...last.values()].every(a => a === prior || done.has(a.state)));
  if (!fs.existsSync(root)) mkdir(root);
  const stamp = identity(root);
  function verify() {
    const current = locate();
    check(current.directory === directory && canonical(current.row) === canonical(row) && original === identity(directory) &&
      contained(directory,relative) === root && stamp === identity(root) && file('index.json') === manifest);
  }
  const attempt = {slice,number:prior ? 2 : 1,state:'running',started:new Date(Date.now()).toISOString()};
  if (v.revalidate) attempt.revalidation = prior.finished;
  if (from) attempt.since = from;
  const stem = `${slice}-${attempt.number}`;
  check(!fs.existsSync(file(`${stem}.md`)) && !fs.existsSync(file(`${stem}.json`)));
  last.set(slice,attempt); state.attempts.push(attempt);
  verify(); atomic(manifest,state);
  let markdown, evidence;
  if (slice === 'setup') {
    const view = targetingView(value);
    attempt.state = view.adsets ? 'complete' : 'empty'; attempt.rows = view.adsets;
    markdown = view.markdown;
  } else {
    const request = {operation:'insights',account_id:id,since:from ?? since,until,levels:['ad'],breakdowns:slices[slice],
      attribution,action_report_time:'conversion',max_pages:1000,...(profile ? {metric_profile:profile} : {})};
    let stage = 'connection', returned;
    try {
      const collect = connect();
      stage = 'membership';
      check(memberships(collect,bm).get(id)?.relationship === row.relationship);
      stage = 'local_identity';
      verify();
      stage = 'provider';
      const data = collect(request);
      const env = validate(data,value,request,(code,dates) => { stage = code; if (dates) returned = dates; });
      stage = 'coverage';
      attempt.rows = env.rows.length;
      const limited = data.source.rate_limited || env.errors.some(e => e.rate_limited);
      const invalid = env.errors.some(e => /MISMATCH|INVALID_ROW|DUPLICATE_ROW/.test(e.code));
      attempt.state = invalid ? 'integrity' : limited ? 'throttled' : env.coverage.status !== 'complete' ? 'partial' : env.rows.length ? 'complete' : 'empty';
      if (v.revalidate && attempt.state === 'empty') attempt.state = 'integrity';
      if (!done.has(attempt.state)) attempt.diagnostic = invalid ? 'invalid_row' : 'coverage';
      if (!invalid) {
        const rows = env.rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => !k.endsWith('_name'))));
        const errors = env.errors.map(({code,api_code,rate_limited}) => ({code,api_code,rate_limited}));
        evidence = JSON.stringify({binding,source:data.source,query:env.query,coverage:env.coverage,rows,errors})+'\n';
        if (done.has(attempt.state)) {
          stage = 'render';
          const view = deliveryView(value,env);
          check(view.status === attempt.state);
          markdown = view.markdown;
        }
      }
    } catch (err) {
      evidence = markdown = undefined;
      attempt.diagnostic = stage;
      if (stage === 'date_window') attempt.returned_dates = returned;
      attempt.state = err.rateLimited ? 'throttled' : err.accessDenied ? 'denied' : err.timedOut ? 'timeout' : 'integrity';
    }
  }
  verify();
  check(sha(canonical(selectSnapshot(directory,id,snapshot).value)) === binding.inventory);
  if (evidence) { atomic(file(`${stem}.json`),evidence); attempt.data = sha(evidence); }
  if (done.has(attempt.state)) {
    check(typeof markdown === 'string' && markdown.trim());
    const report = `# Private ${slice} · ${bm} / ${id}\n\n${snapshot} · ${from ?? since} to ${until} · ${account.timezone_name} · ${account.currency} · 7-day click · conversion time.\n\n`+
      (from ? `Shorter than the pinned baseline (${since} to ${until}). Do not reconcile with its totals.\n\n` : '')+
      'Current inventory is not historical configuration. Never add different breakdowns. Missing metrics are unknown, not zero. Observational only.\n\n'+markdown+'\n';
    const caveat = slice === 'region' ? '\nOff-Meta actions are restricted for region. Do not compare website CPA or ROAS by region.\n' :
      slice === 'impression' ? '\nSynchronous impression-device reporting may be unavailable. Empty is not proof of no delivery.\n' : '';
    atomic(file(`${stem}.md`),report+caveat); attempt.report = sha(report+caveat);
  }
  attempt.finished = new Date(Date.now()).toISOString();
  verify(); atomic(manifest,state);
  return summary();
}
