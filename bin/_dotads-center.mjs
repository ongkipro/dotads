// Research is a separate reporting namespace, not a brand or a deployment flag.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { adsMap, atomic, canonical, contained, mkdir, noLinks, prepareAccount, readJson,
  metaWorkspaceStatus, renderReport, resolveAccount, saveSnapshot, withLock } from './_dotads-workspace.mjs';

const bmID = /^[1-9][0-9]{0,31}$/;
const accountID = /^act_[1-9][0-9]{0,31}$/;
const states = ['pending','running','complete','empty','partial','denied','failed','throttled','integrity','skipped'];
const finished = new Set(['complete','empty','skipped']);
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
function step(b, rows, row, connect) {
  const root = researchRoot(b.id);
  resolve(b,row.id);
  // An interrupted attempt or older queue may not carry the explicit hold yet.
  if (['running','integrity','throttled'].includes(row.state)) row.identity_hold = true;
  if (row.state !== 'pending') {
    (row.history ??= []).push({state:row.state,started:row.started,finished:row.finished ?? null,snapshot:row.snapshot ?? null,report:row.report ?? null});
  }
  row.state = 'running'; row.attempts++; row.started = new Date().toISOString();
  delete row.finished;
  delete row.report; delete row.snapshot;
  commit(rows);
  let throttled = false;
  try {
    const collect = connect();
    const member = memberships(collect,b.id).get(row.id);
    requireScope(member?.relationship === row.relationship);
    const payload = collect({operation:'collect',account_id:row.id,since:row.since,until:row.until,
      levels:['account','campaign','adset','ad'], attribution:{action_attribution_windows:['7d_click']},
      action_report_time:'conversion',max_pages:1000});
    throttled = payload?.source?.rate_limited === true ||
      [...Object.values(payload?.resources ?? {}), ...(Array.isArray(payload?.insights) ? payload.insights : [])]
        .some(q => Array.isArray(q?.errors) && q.errors.some(e => e?.rate_limited));
    requireScope(payload.account?.id === row.id && payload.scope?.since === row.since && payload.scope.until === row.until);
    requireScope(payload.scope.action_report_time === 'conversion' && canonical(payload.scope.attribution) === canonical({action_attribution_windows:['7d_click']}) &&
      canonical([...payload.scope.levels].sort()) === canonical(['account','ad','adset','campaign']) && !payload.scope.breakdowns.length);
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
  commit(rows);
  return {...row,blocked:!finished.has(row.state)};
}

export function researchCommand(argv, provider) {
  const [action,...args] = argv;
  const names = ['bm','business-id',...({enroll:['accounts','since','until'],step:['account','since','until'],skip:['account','since','until']}[action] ?? [])];
  requireScope(['status','enroll','step','skip'].includes(action));
  const options = Object.fromEntries(names.map(n => [n,{type:'string',multiple:true}]));
  if (action !== 'status') options.apply = {type:'boolean'};
  if (action === 'step') options.resume = {type:'boolean'};
  const {values:v} = parseArgs({args,options});
  for (const n of names) { requireScope(v[n]?.length === 1); v[n] = v[n][0]; }
  const bm = v['business-id'];
  const b = business(bm);
  requireScope(b.key === v.bm);
  const connect = () => provider(b.key,bm);
  function run() {
    const rows = queue();
    const selected = rows.filter(r => r.bm === bm);
    requireScope(selected.every(r => r.key === b.key));
    const next = selected.find(r => !finished.has(r.state));
    if (action === 'status') return {research_only:true, next:next?.id ?? null, rows:selected};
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
    requireScope(next && next.id === v.account && next.since === v.since && next.until === v.until);
    if (action === 'skip') {
      requireScope(!next.identity_hold && ['failed','denied','partial'].includes(next.state));
      if (v.apply) { next.previous = next.state; next.state = 'skipped'; commit(rows); }
      return {preview:!v.apply,...next};
    }
    requireScope(Boolean(v.resume) === (next.state !== 'pending'));
    if (!v.apply) return {preview:true,...next};
    return step(b,rows,next,connect);
  }
  return v.apply ? withLock(noLinks(base()),'.research.lock',run) : run();
}
