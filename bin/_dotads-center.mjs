// Research is a separate reporting namespace, not a brand or a deployment flag.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { delivery } from './_dotads-delivery.mjs';
import { adsMap, atomic, canonical, contained, mkdir, noLinks, prepareAccount, readJson,
  metaWorkspaceStatus, renderReport, resolveAccount, saveSnapshot, withLock } from './_dotads-workspace.mjs';

const bmID = /^[1-9][0-9]{0,31}$/;
const accountID = /^act_[1-9][0-9]{0,31}$/;
const states = ['pending','running','complete','empty','partial','denied','failed','throttled','integrity','skipped'];
const finished = new Set(['complete','empty','skipped']);
// Interrupted rows and any integrity conflict stop the whole queue. Other blocked rows stay on
// record, with any hold, for a later retry by name.
const stopped = r => ['running','integrity'].includes(r.state) || (r.history ?? []).some(h => h.state === 'integrity');
const deferred = r => ['throttled','failed','partial','denied'].includes(r.state);
// Older queues may not carry the explicit hold yet. Only an explicit release clears a past integrity conflict.
const held = r => Boolean(r.identity_hold) || ['running','integrity','throttled'].includes(r.state) ||
  (!finished.has(r.state) && r.identity_hold !== false && stopped(r));
const digest = rows => createHash('sha256').update(canonical(rows)).digest('hex');
const base = () => path.join(os.homedir(), 'dotads', 'meta');
const area = () => path.join(base(), '.learning');
const file = () => contained(area(), 'queue.json');
function requireScope(ok) { if (!ok) throw Error('Learning-only: ambiguous scope, state or command. Stop and verify.'); }
function validDate(s) {
  return typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
}
function queue() {
  if (!fs.lstatSync(area(), {throwIfNoEntry:false})) return [];
  const {version, rows, checksum} = readJson(file());
  requireScope(version === 1 && Array.isArray(rows) && rows.length && digest(rows) === checksum);
  for (const r of rows) requireScope(typeof r.bm === 'string' && bmID.test(r.bm) && typeof r.id === 'string' && accountID.test(r.id) &&
    states.includes(r.state) && validDate(r.since) && validDate(r.until) && r.since <= r.until);
  return rows;
}
function commit(rows) { atomic(file(), {version:1, rows, checksum:digest(rows)}); }

// Always check the canonical home, including when the caller selected an override or a different BM.
export function assertOperational(id) {
  if (fs.lstatSync(path.join(base(), '.research.lock'), {throwIfNoEntry:false})) throw Error('Research operation in progress.');
  const rows = queue();
  if (rows.length && (typeof id !== 'string' || !accountID.test(id) || rows.some(r => r.id === id)))
    throw Error('Learning-only account or unscoped operation: execution blocked.');
}

function business(bm) {
  requireScope(typeof bm === 'string' && bmID.test(bm));
  const location = metaWorkspaceStatus();
  requireScope(location.mode === 'current' && location.root === base());
  const map = adsMap(bm);
  requireScope(map.mode === 'current' && map.businesses[0].id === bm);
  return map.businesses[0];
}
function researchRoot(bm) { return contained(area(), bm); }
function resolve(b, id) {
  const root = researchRoot(b.id);
  const meta = readJson(contained(root,'bm.json'));
  requireScope(meta.id === b.id && meta.key === b.key && meta.research_only === true);
  const {directory,entry} = resolveAccount(root,id);
  requireScope(entry.directory === `Research (${id})` && !b.accounts.some(x => x.id === id));
  return directory;
}
export function researchMap(bm, id) {
  const b = business(bm);
  requireScope(typeof id === 'string' && accountID.test(id) && queue().some(r => r.bm === bm && r.key === b.key && r.id === id));
  const directory = resolve(b,id);
  return {platform:'meta', mode:'current', source:'LOCAL_RESEARCH', research_only:true,
    businesses:[{...b, accounts:[{id, name:'Research', directory, research_only:true}]}]};
}
function memberships(collect,bm) {
  const result = collect({operation:'business_accounts', business_id:bm});
  if (result?.source?.rate_limited || result?.errors?.some(e => e.rate_limited))
    throw Object.assign(Error('Membership rate limited'), {rateLimited:true});
  requireScope(result.complete === true && result.business_id === bm && Array.isArray(result.accounts));
  const seen = new Map();
  for (const item of result.accounts) {
    requireScope(typeof item.id === 'string' && accountID.test(item.id) && !seen.has(item.id) &&
      ['owned_ad_accounts','client_ad_accounts'].includes(item.relationship) && Number.isInteger(item.status));
    seen.set(item.id,{id:item.id,status:item.status,relationship:item.relationship});
  }
  return seen;
}
function enroll(b, rows, ids, since, until, connect) {
  const membership = memberships(connect(),b.id);
  const batch = ids.map(id => {
    const item = membership.get(id);
    requireScope(item);
    return {...item, bm:b.id, key:b.key, since, until, state:'pending', attempts:0};
  }).sort((x,y) => Number(y.status === 2) - Number(x.status === 2));
  mkdir(area());
  const root = researchRoot(b.id);
  mkdir(root);
  const marker = contained(root,'bm.json');
  if (!fs.existsSync(marker)) atomic(marker,{schema_version:1,id:b.id,key:b.key,name:'Research',research_only:true});
  const m = readJson(marker);
  requireScope(m.id === b.id && m.key === b.key && m.research_only === true);
  // Publish the deny-list first. Interrupted provisioning must not enable execution.
  rows.push(...batch);
  commit(rows);
  for (const r of batch) {
    prepareAccount(root,r.id,'Research');
    resolve(b,r.id);
  }
  return {enrolled:batch.length,next:rows.find(r => r.bm === b.id && !finished.has(r.state))?.id};
}
function step(b, rows, row, connect, archive) {
  const root = archive?.root ?? researchRoot(b.id);
  if (!archive) resolve(b,row.id);
  const persist = archive?.persist ?? (() => commit(rows));
  if (held(row)) row.identity_hold = true;
  if (row.state !== 'pending') {
    (row.history ??= []).push({state:row.state,started:row.started,finished:row.finished ?? null,snapshot:row.snapshot ?? null,report:row.report ?? null});
  }
  row.state = 'running'; row.attempts++; row.started = new Date().toISOString();
  delete row.finished;
  delete row.report; delete row.snapshot;
  persist();
  let throttled = false;
  try {
    const collect = connect();
    const member = memberships(collect,b.id).get(row.id);
    if (archive && member && !row.relationship) row.relationship = member.relationship;
    requireScope(member && member.relationship === row.relationship);
    if (archive) { row.status = member.status; persist(); }
    const payload = collect({operation:'collect',account_id:row.id,since:row.since,until:row.until,
      levels:['account','campaign','adset','ad'], attribution:{action_attribution_windows:['7d_click']},
      ...(row.metric_profile ? {metric_profile:row.metric_profile} : {}), action_report_time:'conversion',max_pages:1000});
    throttled = payload?.source?.rate_limited === true ||
      [...Object.values(payload?.resources ?? {}), ...(Array.isArray(payload?.insights) ? payload.insights : [])]
        .some(q => Array.isArray(q?.errors) && q.errors.some(e => e?.rate_limited));
    requireScope(payload.account?.id === row.id && payload.scope?.since === row.since && payload.scope.until === row.until);
    requireScope(payload.scope.metric_profile === row.metric_profile);
    requireScope(payload.scope.action_report_time === 'conversion' && canonical(payload.scope.attribution) === canonical({action_attribution_windows:['7d_click']}) &&
      canonical([...payload.scope.levels].sort()) === canonical(['account','ad','adset','campaign']) && !payload.scope.breakdowns.length);
    archive?.verify();
    const saved = saveSnapshot(root,payload);
    row.snapshot = saved.snapshot_id;
    const report = renderReport(root,row.id,{snapshotId:row.snapshot});
    row.report = path.relative(saved.directory,report.report_path);
    const errors = [...Object.values(payload.resources), ...payload.insights].flatMap(q => q.errors || []);
    // Only release after a fresh membership check, matching scope and validated publication.
    row.identity_hold = throttled || errors.some(e => ['ACCOUNT_MISMATCH','DATE_MISMATCH','GRAIN_MISMATCH','CURRENCY_MISMATCH','INVALID_ROW','DUPLICATE_ROW'].includes(e.code));
    if (throttled) row.state = 'throttled';
    else if (row.identity_hold) row.state = 'integrity';
    else if (errors.some(e => e.http_status === 403 || [10,200].includes(e.api_code))) row.state = 'denied';
    else if (saved.status !== 'complete') row.state = 'partial';
    else row.state = payload.insights.every(q => q.rows.length === 0) ? 'empty' : 'complete';
  } catch (err) {
    row.state = throttled || err.rateLimited ? 'throttled' : err.accessDenied ? 'denied' :
      err.timedOut || err.providerErrorCode === 'TRANSPORT_ERROR' ? 'failed' : 'integrity';
    if (row.state === 'integrity' || row.state === 'throttled') row.identity_hold = true;
  }
  row.finished = new Date().toISOString();
  persist();
  return {...row,blocked:!finished.has(row.state)};
}

function boundQueue(b) {
  const rows = queue();
  requireScope(rows.every(r => r.bm !== b.id || r.key === b.key));
  return rows;
}
// One lock per canonical BM ID, independent of the account directory layout.
function captureLock(b, run) {
  return withLock(noLinks(base()), `.learning-capture-${b.id}.lock`, run);
}
// Registered accounts only. Never change operational pointers or the research queue.
function capture(b, v, connect) {
  const id = v.account;
  requireScope(accountID.test(id) && validDate(v.since) && validDate(v.until) && v.since <= v.until);
  function locate() {
    const selected = business(b.id);
    requireScope(selected.key === b.key && selected.accounts.some(a => a.id === id));
    requireScope(!boundQueue(b).some(r => r.id === id));
    const [account] = adsMap(b.id,id).businesses[0].accounts;
    requireScope(account.id === id && account.directory);
    return noLinks(account.directory);
  }
  const directory = locate();
  function execute() {
    requireScope(locate() === directory);
    // Each metric profile is a separate archive. Never relabel or overwrite an ordinary one.
    const profile = v['metric-profile'];
    const relative = `learning/capture-${v.since}_${v.until}${profile ? `-${profile}` : ''}`;
    const root = contained(directory,relative);
    const file = contained(root,'checkpoint.json');
    const fresh = !fs.existsSync(root);
    const row = fresh ? {bm:b.id,key:b.key,id,since:v.since,until:v.until,...(profile ? {metric_profile:profile} : {}),state:'pending',attempts:0} : readJson(file);
    requireScope(row.metric_profile === profile);
    requireScope(row.bm===b.id && row.key===b.key && row.id===id && row.since===v.since && row.until===v.until);
    if (!fresh) {
      const meta = readJson(contained(root,'bm.json'));
      requireScope(meta.id===b.id && meta.key===b.key && meta.research_only===true);
      requireScope(resolveAccount(root,id).entry.directory===`Archive (${id})`);
    }
    if (v.resume) requireScope(!fresh && row.state==='throttled' && row.attempts===1 && row.identity_hold===true &&
      Date.now()-Date.parse(row.finished) >= 65*60*1000);
    if (!v.apply) return {...row,preview:true};
    requireScope(fresh !== Boolean(v.resume));
    if (fresh) {
      mkdir(root);
      atomic(contained(root,'bm.json'),{schema_version:1,id:b.id,key:b.key,research_only:true});
      prepareAccount(root,id,'Archive');
    }
    const original = fs.lstatSync(root);
    function verify() {
      requireScope(locate()===directory && contained(directory,relative)===root && contained(root,'checkpoint.json')===file);
      const current = fs.lstatSync(root);
      requireScope(current.isDirectory() && original.dev===current.dev && original.ino===current.ino);
      const meta = readJson(contained(root,'bm.json'));
      requireScope(meta.id===b.id && meta.key===b.key && meta.research_only===true);
      requireScope(resolveAccount(root,id).entry.directory===`Archive (${id})`);
    }
    return step(b,null,row,connect,{root,verify,persist(){verify();atomic(file,row);}});
  }
  return v.apply ? captureLock(b,execute) : execute();
}

export function researchCommand(argv, provider) {
  const [action,...args] = argv;
  requireScope(['status','enroll','step','skip','capture','census','delivery'].includes(action));
  const names = ['bm','business-id'];
  if (action!=='status' && action!=='census') names.push(action==='enroll'?'accounts':'account','since','until');
  if (action === 'delivery') names.push('snapshot','slice','origin');
  const options = Object.fromEntries(names.map(n => [n,{type:'string',multiple:true}]));
  if (action !== 'status') options.apply = {type:'boolean'};
  if (['step','capture','delivery'].includes(action)) {
    options.resume = {type:'boolean'};
    options['metric-profile'] = {type:'string',multiple:true};
  }
  if (action === 'delivery') options.revalidate = options['breakdown-since'] = {type:'string',multiple:true};
  const {values:v} = parseArgs({args,options});
  if (v.revalidate) {
    requireScope(v.apply && !v.resume && v.revalidate.length === 1 && v.revalidate[0].length > 0);
    v.revalidate = v.revalidate[0];
  }
  if (v['metric-profile']) {
    requireScope(v['metric-profile'].length === 1 && v['metric-profile'][0] === 'cpas_v1');
    v['metric-profile'] = v['metric-profile'][0];
  }
  if (v['breakdown-since']) {
    requireScope(v['breakdown-since'].length === 1 && validDate(v['breakdown-since'][0]));
    v['breakdown-since'] = v['breakdown-since'][0];
  }
  for (const n of names) { requireScope(v[n]?.length === 1); v[n] = v[n][0]; }
  const bm = v['business-id'];
  const b = business(bm);
  requireScope(b.key === v.bm);
  const connect = () => provider(b.key,bm);
  if (action==='capture') return capture(b,v,connect);
  if (action==='census') {
    if (!v.apply) { boundQueue(b); return {bm,key:b.key,preview:true,registered:b.accounts.length}; }
    return captureLock(b,()=>{
      const current = business(bm);
      requireScope(current.key===b.key);
      const listed = new Set([...current.accounts,...boundQueue(b).filter(r=>r.bm===bm)].map(a=>a.id));
      const accessible = memberships(connect(),bm);
      const known = [...accessible.keys()].filter(id=>listed.has(id)).length;
      return {bm,key:b.key,accessible:accessible.size,known,not_registered:accessible.size-known,not_confirmed:listed.size-known};
    });
  }
  if (action === 'delivery') {
    function locate() {
      const id = v.account;
      requireScope(validDate(v.since) && validDate(v.until) && v.since <= v.until && accountID.test(id));
      const current = business(bm), rows = queue();
      requireScope(current.key === b.key && rows.every(r => (r.key === b.key) === (r.bm === bm)));
      if (v.origin === 'research') {
        // An unresolved identity conflict applies to the account across all windows.
        requireScope(!rows.some(r => r.id === id && (held(r) || r.bm !== bm)));
        const matches = rows.filter(r => r.bm === bm && r.id === id && r.snapshot === v.snapshot);
        requireScope(matches.length === 1);
        return {directory:resolve(current,id),row:matches[0]};
      }
      requireScope(v.origin === 'archive' && !rows.some(r => r.id === id));
      const {businesses} = adsMap(bm,id);
      requireScope(businesses.length === 1 && businesses[0].id === bm && businesses[0].key === b.key && businesses[0].accounts.length === 1);
      const [account] = businesses[0].accounts;
      requireScope(account.id === id && account.directory && current.accounts.some(a => a.id === id));
      const root = contained(account.directory,`learning/capture-${v.since}_${v.until}${v['metric-profile'] ? `-${v['metric-profile']}` : ''}`);
      const meta = readJson(contained(root,'bm.json'));
      const {entry,directory} = resolveAccount(root,id);
      requireScope(meta.id === bm && meta.key === b.key && meta.research_only === true && entry.directory === `Archive (${id})`);
      return {directory,row:readJson(contained(root,'checkpoint.json'))};
    }
    const runDelivery = () => delivery(v,locate,connect,memberships);
    return v.apply ? withLock(noLinks(base()),'.research.lock',() =>
      withLock(noLinks(base()),`.learning-capture-${bm}.lock`,runDelivery)) : runDelivery();
  }
  function run() {
    const rows = queue();
    const selected = rows.filter(r => r.bm === bm);
    requireScope(selected.every(r => r.key === b.key));
    const open = selected.filter(r => !finished.has(r.state));
    const blocker = open.find(stopped);
    // A hold covers the account in every window, so its other rows wait without stalling other accounts.
    const waiting = r => rows.some(x => x !== r && x.id === r.id && held(x));
    const ready = open.find(r => !deferred(r) && !waiting(r));
    const head = blocker ?? ready ?? open.find(r => !waiting(r)) ?? open[0];
    if (action === 'status') return {research_only:true, next:head?.id ?? null, rows:selected};
    if (action === 'enroll') {
      const ids = v.accounts.split(',');
      requireScope(validDate(v.since) && validDate(v.until) && v.since <= v.until && ids.length <= 100 &&
        new Set(ids).size === ids.length && ids.every(id => accountID.test(id)));
      const chosen = new Set(ids);
      // Check registration IDs only, not sibling history or account files.
      for (const entry of fs.readdirSync(base(),{withFileTypes:true})) {
        requireScope(!entry.isSymbolicLink());
        if (!entry.isDirectory() || entry.name === '.learning' || entry.name === '.pi') continue;
        const dir = contained(base(),entry.name);
        const index = contained(dir,'accounts.json');
        if (!fs.existsSync(contained(dir,'bm.json'))) {
          requireScope(!fs.existsSync(index));
          continue;
        }
        const registry = readJson(index);
        requireScope(registry.schema_version === 1 && registry.accounts && !Array.isArray(registry.accounts) &&
          typeof registry.accounts === 'object' && Object.entries(registry.accounts).every(([id,entry]) =>
            accountID.test(id) && entry.id === id && entry.account_id === id.slice(4) && !chosen.has(id)));
      }
      requireScope(!rows.some(r => chosen.has(r.id) && (r.bm !== bm || (r.since === v.since && r.until === v.until))));
      if (!v.apply) return {preview:true,bm,ids,since:v.since,until:v.until};
      return enroll(b,rows,ids,v.since,v.until,connect);
    }
    const same = selected.filter(r => r.id === v.account && r.since === v.since && r.until === v.until);
    const [first] = same;
    // Shopee sales for a finished ordinary collection go in a second row. The first row never changes.
    const second = action === 'step' && v['metric-profile'] && !v.resume && same.length === 1 && !first.metric_profile &&
      ['complete','empty'].includes(first.state) && !first.identity_hold && !blocker && !ready
      ? {id:first.id,status:first.status,relationship:first.relationship,bm:first.bm,key:first.key,since:first.since,until:first.until,state:'pending',attempts:0} : null;
    const next = second ?? open.find(r => same.includes(r));
    requireScope(next && (next === second || next === head || !blocker && deferred(next)));
    requireScope(!waiting(next));
    if (action === 'skip') {
      requireScope(!held(next) && ['failed','denied','partial'].includes(next.state));
      if (v.apply) { next.previous = next.state; next.state = 'skipped'; commit(rows); }
      return {preview:!v.apply,...next};
    }
    requireScope(Boolean(v.resume) === (next.state !== 'pending'));
    // The first attempt fixes the profile. A retry must repeat it.
    if (next.state === 'pending' && v['metric-profile']) next.metric_profile = v['metric-profile'];
    requireScope(next.metric_profile === v['metric-profile']);
    if (!v.apply) return {preview:true,...next};
    if (second) rows.push(second);
    return step(b,rows,next,connect);
  }
  return v.apply ? withLock(noLinks(base()),'.research.lock',run) : run();
}
