#!/usr/bin/env node
import test from 'node:test';
import { assess } from '../bin/_dotads-intelligence.mjs';
import { intelligenceBrief } from '../bin/_dotads-brief.mjs';
import { evidence } from '../bin/_dotads-evidence.mjs';
import { assertOperational, researchCommand, researchMap } from '../bin/_dotads-center.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { monitorTick } from '../packages/learning/monitor.mjs';
import { accountBrief } from '../packages/learning/recall.mjs';
import { canonical, ensureRoot, saveSnapshot, renderReport, importMedia, listLocalAccounts, validateCollection, applyScopedCoverage, recordFailure, planAdoption, registerExisting, prepareAccount, ensureBMAssets, accountContext, planHistory, validateHistoryCollection, publishHistory, listLearning, learningMarkdown, recordLearning, exportLearning, importLearning, commerceInsight, refreshLearning } from '../bin/_dotads-workspace.mjs';

function fixture(t) {
  const temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dotads-workspace-test-')));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  return { temporary, root: path.join(temporary, 'reports') };
}
function collection(id = '123', name = 'Example account') {
  return {
    schema_version: 1,
    source: { kind: 'offline-sdk-fixture', sdk_version: '24.0.1', api_version: 'v24.0', effective_api_version: null, started_at: '2026-10-01T00:00:00Z', finished_at: '2026-10-01T00:00:10Z' },
    account: { id: `act_${id}`, account_id: id, name, currency: 'USD', timezone_name: 'Asia/Jakarta' },
    scope: { since: '2026-09-01', until: '2026-09-30', levels: ['ad'], breakdowns: [], attribution: {}, action_report_time: 'conversion' },
    resources: {
      campaigns: { status: 'complete', pagination_exhausted: true, rows: [{ id: '1', account_id: id, name: 'Campaign' }], errors: [] },
      adsets: { status: 'complete', pagination_exhausted: true, rows: [{ id: '2', account_id: id, campaign_id: '1', name: 'Ad set' }], errors: [] },
      ads: { status: 'complete', pagination_exhausted: true, rows: [{ id: '3', account_id: id, campaign_id: '1', adset_id: '2', creative: { id: '4' }, name: 'Measured' }, { id: '5', account_id: id, campaign_id: '1', adset_id: '2', name: 'No spend row' }], errors: [] },
      creatives: { status: 'complete', pagination_exhausted: true, rows: [{ id: '4', account_id: id, image_url: 'https://cdn.example.test/photo.jpg', object_story_spec: { link_data: { link: 'https://example.test/product?variant=blue&utm_campaign=test' } } }], errors: [] },
    },
    insights: [{ query: { account_id: id, since: '2026-09-01', until: '2026-09-30', level: 'ad', fields: ['ad_id', 'spend', 'impressions', 'outbound_clicks'], breakdowns: [], time_increment: 'all_days', attribution: {}, action_report_time: 'conversion' }, coverage: { status: 'complete', pagination_exhausted: true }, rows: [{ account_id: id, ad_id: '3', campaign_id: '1', adset_id: '2', spend: '10', impressions: '100', outbound_clicks: [{ action_type: 'outbound_click', value: '0' }] }], errors: [] }],
  };
}
test('Concurrent first use does not replace another BM asset guide', t => {
  const { root } = fixture(t);
  ensureRoot(root);
  fs.writeFileSync(path.join(root, 'bm.json'), JSON.stringify({ schema_version: 1, id: '12' }));
  const file = path.join(root, 'assets/ASSETS.md');
  const open = fs.openSync;
  t.mock.method(fs, 'openSync', (target, flags, ...rest) => {
    if (target === file && (flags & fs.constants.O_EXCL) && !fs.existsSync(file)) {
      fs.writeFileSync(file, 'other writer');
    }
    return open(target, flags, ...rest);
  });
  ensureBMAssets(root);
  assert.equal(fs.readFileSync(file, 'utf8'), 'other writer');
});

test('AdsMap resolves one pair, searches linked content, refreshes and never silently mixes scopes', t => {
  const { temporary, root } = fixture(t);
  fs.mkdirSync(root, { mode: 0o700 });
  const bm = path.join(root, 'Demo (12)');
  ensureRoot(bm);
  fs.writeFileSync(path.join(bm, 'bm.json'), JSON.stringify({ schema_version: 1, key: 'DEMO', id: '12', name: 'Demo' }));
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/dotads', import.meta.url)),
    'map', '--json', ...args], { encoding: 'utf8', env: { HOME: temporary, DOTADS_WORKSPACE_ROOT: root } });
  const pair = ['--bm', '12', '--account', 'act_123'];
  const query = (...args) => {
    const result = run(...pair, ...args);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /hidden copy|cdn.example|spend_secret|other account/);
    return JSON.parse(result.stdout).inventory;
  };
  const original = collection();
  original.resources.campaigns.rows[0].promoted_object = { product_catalog_id: '67' };
  original.resources.adsets.rows[0].promoted_object = { product_set_id: '68', pixel_id: '91' };
  Object.assign(original.resources.creatives.rows[0], { product_set_id: '68', body: 'Hidden copy: Blueberry', title: 'Test' });
  original.resources.ads.rows[1].creative = { id: '987' };
  const creative = original.resources.creatives.rows[0];
  creative.object_story_spec.video_data = { message: 'Orchard video' };
  creative.asset_feed_spec = { bodies: [{ text: 'Blackcurrant' }], titles: [{ text: 'Summer variant' }] };
  const first = saveSnapshot(bm, original);
  saveSnapshot(bm, collection('456', 'other account'));
  const summary = query('--objects');
  assert.equal(summary.counts.ad, 2);
  assert.equal(summary.counts.creative, 1);
  assert.deepEqual(summary.missing_records, { creative: 1 });
  assert.equal(query('--type','creative','--id','987').hits[0].evidence, 'reference');
  assert.equal(query('--snapshots').verified, false);
  for (const text of ['orchard video', 'blackcurrant', 'summer variant']) {
    assert.equal(query('--type','ad','--find',text).hits[0].id, '3');
  }
  assert.equal(query('--snapshots').pointers[0].snapshot, first.snapshot_id);
  const hit = query('--type', 'ad', '--find', 'BLUEBERRY');
  assert.equal(hit.total, 1); assert.deepEqual(hit.hits[0].links, ['campaign:1', 'adset:2', 'creative:4']);
  assert.equal(query('--type', 'catalog', '--id', '67').hits[0].evidence, 'reference');
  assert.equal(query('--related', 'catalog:67').hits[0].id, '1');
  assert.equal(query('--related', 'product_set:68').total, 2);
  assert.equal(query('--type', 'ad', '--limit', '1', '--offset', '1').hits[0].id, '5');
  assert.equal(query('--type', 'ad', '--id', '999').total, 0);
  for (const args of [['--type','ad'], ['--bm','12','--find','abc'], [...pair,'--id','3'],
    [...pair,'--snapshot','../bad'], [...pair,'--type','constructor'], [...pair,'--snapshots','--objects']]) {
    const bad = run(...args); assert.notEqual(bad.status, 0); assert.equal(bad.stdout, '');
  }
  const next = collection();
  next.resources.ads.rows[0].name = 'Fresh name';
  const saved = saveSnapshot(bm, next);
  assert.equal(query('--find','fresh').snapshot, saved.snapshot_id);
  assert.equal(query('--find','fresh').total, 1);
  assert.equal(query('--type','catalog').total, 0);
  assert.equal(query('--snapshot', first.snapshot_id, '--type', 'catalog').total, 1);
  recordFailure(bm, 'act_123', next.scope, 'spend_secret');
  assert.equal(query('--objects').selection, 'fallback');
  recordFailure(bm, 'act_123', { ...next.scope, since: '2026-09-02' }, 'spend_secret');
  assert.equal(query('--objects').selection, 'unavailable');
  fs.appendFileSync(path.join(saved.snapshot_path, 'ads.json'), ' ');
  const corrupt = run(...pair, '--snapshot', saved.snapshot_id);
  assert.equal(corrupt.status, 1); assert.equal(corrupt.stdout, '');
});

function salesSnapshot(prior = false) {
  const value = collection();
  const since = prior ? '2027-01-11' : '2027-01-18';
  const until = prior ? '2027-01-17' : '2027-01-24';
  const attribution = { action_attribution_windows: ['7d_click'] };
  Object.assign(value.scope, { since, until, attribution });
  Object.assign(value.source, { kind:'META_BUSINESS_SDK', started_at:'2027-02-01T02:00:00Z', finished_at:'2027-02-01T02:00:01Z' });
  const { query, rows } = value.insights[0];
  Object.assign(query, { since, until, attribution });
  query.fields.push('account_currency','actions','action_values');
  Object.assign(value.resources.campaigns.rows[0], { objective:'OUTCOME_SALES' });
  Object.assign(value.resources.adsets.rows[0], { optimization_goal:'OFFSITE_CONVERSIONS',bid_strategy:'LOWEST_COST_WITHOUT_CAP',promoted_object:{ product_set_id:'900',custom_event_type:'PURCHASE',pixel_id:'77' } });
  value.resources.ads.rows[1].creative = { id:'4' };
  for (const [i, spend] of [100,300].entries()) {
    const actions = n => ['omni_purchase','purchase'].map(action_type => ({ action_type,value:'999','7d_click':String(n) }));
    rows[i] = { ...rows[0], ad_id:i ? '5' : '3', account_currency:'USD', date_start:since,date_stop:until,spend,
      outbound_clicks:[{action_type:'outbound_click',value:'20'}],
      actions:actions(prior ? 10 : 12),action_values:actions((prior ? 400 : 500) + 100*i) };
  }
  return { value, since, until, status:'complete', selection:'explicit', latest_complete_in_scope:true, scope_latest_attempt:'complete' };
}
const screen = (a = salesSnapshot(), b = salesSnapshot(true), options = {}, entries = []) =>
  assess(a,b,a.value.account,{ by:'product_set',basis:'purchase','min-purchases':10,'lag-days':7,limit:10,
    targets:{ roas:2,cpa:21 }, ...options },entries,new Date('2027-02-01T03:00:00Z'));

test('Intelligence uses additive totals, no double attribution, exact objectives and dual business constraints', () => {
  const [item] = screen().results;
  assert.equal(item.id, '900');
  assert.equal(item.state, 'TEST_CANDIDATE');
  assert.equal(item.current.roas, 1100/400);
  assert.equal(item.current.cpa, 400/24);
  assert.equal(item.previous.orders,20);
  assert.ok(item.change_pct.roas > 0 && item.change_pct.cpa < 0);
  for (const by of ['ad','creative','campaign','adset','strategy']) assert.ok(screen(undefined,undefined,{by}).groups);
  assert.equal(screen(undefined,undefined,{targets:null}).candidates,0);
  assert.equal(screen(undefined,undefined,{targets:{roas:2,cpa:18}}).candidates,0);
  assert.equal(screen(undefined,undefined,{targets:{roas:2.5,cpa:25}}).candidates,0);
  assert.equal(screen(undefined,undefined,{'min-purchases':21}).candidates,0);
  const worse = salesSnapshot();
  worse.value.insights[0].rows[0].outbound_clicks = '0';
  worse.value.insights[0].rows[0].action_values[0]['7d_click'] = '1';
  const issue = screen(worse).results[0];
  assert.equal(issue.state,'INVESTIGATE'); assert.match(issue.hypotheses[0],/hook/);
  assert.equal(issue.change_pct.outbound_ctr, -50);
  const noClicks = salesSnapshot(true);
  for (const row of noClicks.value.insights[0].rows) row.outbound_clicks = '0';
  assert.equal(screen(worse,noClicks).results[0].change_pct.outbound_ctr,null);
});

test('Intelligence suppresses comparisons on incompatible, invalid and missing evidence', () => {
  for (const mutate of [
    a => { a.value.insights[0].rows[0].account_currency='IDR'; },
    a => { a.value.insights[0].rows[0].action_values=[]; },
    a => { a.value.insights[0].rows[0].actions.push({ action_type:'purchase',value:'1' }); },
    a => { a.value.insights[0].rows[0].spend='-1'; },
    a => { a.value.insights[0].query.attribution.action_attribution_windows=['1d_click']; },
    a => { a.value.resources.adsets.rows[0].bid_strategy='COST_CAP'; },
    a => { a.value.resources.ads.rows[0].creative.id='7'; },
    a => { a.status='partial'; },
    a => { a.since='2027-01-17'; },
    a => { a.value.source.api_version='v27.0'; },
  ]) {
    const a = salesSnapshot(); mutate(a);
    const res = screen(a);
    assert.equal(res.candidates,0);
    assert.equal(res.results[0].change_pct,null);
  }
  const missing = salesSnapshot();
  missing.value.insights[0].rows[0].actions=[];
  assert.equal(screen(missing).results[0].current.orders,null);
  const zero = salesSnapshot();
  for (const r of zero.value.insights[0].rows) { r.actions[0]['7d_click']='0';r.action_values[0]['7d_click']='0'; }
  assert.equal(screen(zero).results[0].current.orders,0);
  assert.equal(screen(zero).results[0].current.cpa,null);
  const mixed = salesSnapshot();
  mixed.value.resources.creatives.rows[0].product_set_id='901';
  assert.equal(screen(mixed).unassigned_ads,2);
  assert.equal(screen(mixed).groups,0);
  const broken = salesSnapshot();
  broken.value.insights[0].query.breakdowns=['country'];
  assert.equal(screen(broken).groups,0);
});

test('Intelligence separates captured maturity, recency, history and measurement eras', () => {
  const a=salesSnapshot();
  a.value.source.started_at='2027-01-25T02:00:00Z';
  a.value.source.finished_at='2027-01-25T02:10:00Z';
  const result=screen(a);
  assert.equal(result.current.full_days_at_capture,0);
  assert.ok(result.flags.includes('IMMATURE_AT_CAPTURE') && result.flags.includes('REFRESH_NEEDED'));
  const stale=salesSnapshot();
  stale.value.scope.until='2026-09-30'; stale.value.scope.since='2026-09-24';
  assert.equal(screen(stale).current.tier,'HISTORICAL');
  const entry = { id:'shift',platform:'meta',invalidation_scope:{ applies_to_before:'2027-01-19',downgrade_status:'STALE_RETEST_REQUIRED' } };
  const era = screen(undefined,undefined,{},[entry]);
  assert.deepEqual(era.results[0].era_triggers,['shift']);
  assert.equal(era.results[0].change_pct,null);
  for (const props of [{scope_latest_attempt:'failed'},{latest_complete_in_scope:false},{selection:'fallback'}])
    assert.equal(screen({...salesSnapshot(),...props}).candidates,0);
  const imported = salesSnapshot(); imported.value.source.import_context={};
  assert.equal(screen(imported).candidates,0);
});

test('Only verified purchase optimization is eligible; strategies and pixels cannot be pooled', () => {
  for (const change of [{custom_event_type:'ADD_TO_CART'}, {custom_event_type:undefined}, {custom_conversion_id:'22'}]) {
    const a=salesSnapshot(), b=salesSnapshot(true);
    for (const s of [a,b]) Object.assign(s.value.resources.adsets.rows[0].promoted_object,change);
    const item=screen(a,b).results[0];
    assert.equal(item.state,'REVIEW_ONLY');
    assert.ok(item.reasons.includes('VERIFY_OPTIMIZATION'));
  }
  const a=salesSnapshot(), resources=a.value.resources;
  resources.adsets.rows[0].promoted_object.pixel_id='78';
  assert.ok(screen(a).results[0].reasons.includes('CONTEXT_CHANGED_OR_MIXED'));
  const other=structuredClone(resources.adsets.rows[0]);
  other.id='6'; other.promoted_object.custom_event_type='INITIATE_CHECKOUT';
  resources.adsets.rows.push(other);
  resources.ads.rows[1].adset_id=a.value.insights[0].rows[1].adset_id='6';
  assert.equal(screen(a,undefined,{by:'strategy'}).groups,2);
  assert.ok(screen(a).results[0].reasons.includes('VERIFY_OPTIMIZATION'));
  resources.campaigns.rows[0].objective='OUTCOME_TRAFFIC';
  assert.ok(screen(a).results[0].reasons.includes('NOT_SALES_OBJECTIVE'));
});

test('Named click window overrides generic counts and values; omissions disclose missing spend', () => {
  for (const field of ['actions','action_values']) {
    const a=salesSnapshot();
    for (const x of a.value.insights[0].rows[1][field]) delete x['7d_click'];
    const item=screen(a).results[0];
    assert.ok(item.reasons.includes('PURCHASE_BASIS_UNAVAILABLE'));
    assert.deepEqual(item.missing_basis,{current:{ads:1,spend:300,sample_ad_ids:['5']},previous:{ads:0,spend:0,sample_ad_ids:[]}});
    assert.equal(item.current.roas,null);
    assert.equal(item.current.spend,400);
  }
  const a=salesSnapshot(), b=salesSnapshot(true);
  for (const s of [a,b]) {
    s.value.insights[0].query.attribution.action_attribution_windows=['1d_click'];
    for (const row of s.value.insights[0].rows) {
      for (const x of row.actions) x['1d_click']='3';
      for (const x of row.action_values) x['1d_click']='100';
    }
  }
  const item=screen(a,b).results[0];
  assert.equal(item.current.orders,6);
  assert.equal(item.current.roas,0.5);
  assert.ok(item.reasons.includes('INSUFFICIENT_EVIDENCE'));
});

test('Omitted purchase actions are not verified zeroes; retain spend and identify the gap', () => {
  const a=salesSnapshot(), row=a.value.insights[0].rows[1];
  row.actions=[{action_type:'link_click','7d_click':'50'}];
  delete row.action_values;
  const item=screen(a).results[0];
  assert.equal(item.state,'REVIEW_ONLY');
  assert.equal(item.current.orders,null);
  assert.equal(item.current.spend,400);
  assert.deepEqual(item.missing_basis.current,{ads:1,spend:300,sample_ad_ids:['5']});
  const ads=screen(a,undefined,{by:'ad'}).results;
  assert.equal(ads.find(x=>x.id==='3').state,'TEST_CANDIDATE');
  assert.equal(ads.find(x=>x.id==='5').current.roas,null);
  // Isolate the missing count: even a reported zero value cannot supply the order count.
  row.action_values=[{action_type:'omni_purchase','7d_click':'0'}];
  const missing=screen(a,undefined,{by:'ad'}).results.find(x=>x.id==='5');
  assert.equal(missing.current.orders,null);
  assert.ok(missing.reasons.includes('PURCHASE_BASIS_UNAVAILABLE'));
});

test('Separate app strategies and reject changes to app, bid cap or ROAS floor', () => {
  const a=salesSnapshot(), b=salesSnapshot(true);
  const current=a.value.resources.adsets.rows[0], prior=b.value.resources.adsets.rows[0];
  for (const set of [current,prior]) {
    delete set.promoted_object.pixel_id;
    set.promoted_object.application_id='55';
    set.promoted_object.object_store_url='https://store.example/ios';
    set.optimization_goal='IN_APP_VALUE';
  }
  assert.equal(screen(a,b).candidates,1);
  current.promoted_object.application_id='56';
  const changed=() => {
    const item=screen(a,b).results[0];
    assert.ok(item.reasons.includes('CONTEXT_CHANGED_OR_MIXED'));
    assert.equal(item.change_pct,null);
    assert.equal(item.state,'REVIEW_ONLY');
  };
  changed();
  assert.equal(screen(a,b,{by:'strategy'}).previous_only_groups,1);
  current.promoted_object.application_id='55';
  current.promoted_object.object_store_url='https://store.example/android';
  changed();
  const strategy=screen(a,b,{by:'strategy'});
  assert.equal(strategy.groups,1);
  assert.ok(strategy.results[0].reasons.includes('CONTEXT_CHANGED_OR_MIXED'));
  assert.doesNotMatch(JSON.stringify(strategy),/store\.example/);
  delete current.promoted_object.object_store_url;
  assert.ok(screen(a,b).results[0].reasons.includes('VERIFY_APP_STORE'));
  current.promoted_object.object_store_urls=['https://store.example/ios'];
  assert.equal(screen(a,b).candidates,1);
  current.promoted_object.object_store_urls.push('https://store.example/android');
  assert.ok(screen(a,b).results[0].reasons.includes('VERIFY_APP_STORE'));
  delete current.promoted_object.object_store_urls;
  delete prior.promoted_object.object_store_url;
  delete current.promoted_object.application_id;
  delete prior.promoted_object.application_id;
  assert.ok(screen(a,b).results[0].reasons.includes('VERIFY_OPTIMIZATION'));
  for (const set of [current,prior]) set.optimization_goal='OFFSITE_CONVERSIONS';
  for (const strategy of ['COST_CAP','LOWEST_COST_WITH_BID_CAP','LOWEST_COST_WITH_MIN_ROAS']) {
    for (const set of [current,prior]) {
      set.bid_strategy=strategy;
      delete set.bid_amount;
      delete set.bid_constraints;
    }
    assert.ok(screen(a,b).results[0].reasons.includes('VERIFY_BID_SETTINGS'));
    const setBid=(set,n) => {
      if (strategy==='LOWEST_COST_WITH_MIN_ROAS') set.bid_constraints={roas_average_floor:n};
      else set.bid_amount=n;
    };
    setBid(current,20000); setBid(prior,20000);
    assert.equal(screen(a,b).candidates,1);
    setBid(current,25000);
    changed();
  }
});

test('CPAS uses only the selected purchase ledger', () => {
  const a=salesSnapshot(), b=salesSnapshot(true);
  for (const {value} of [a,b]) {
    value.scope.metric_profile='cpas_v1';
    value.insights[0].query.fields.push('catalog_segment_actions','catalog_segment_value');
    for (const row of value.insights[0].rows) {
      row.catalog_segment_actions=[{action_type:'purchase',value:'100','7d_click':'3'}];
      row.catalog_segment_value=[{action_type:'purchase',value:'800','7d_click':'80'}];
    }
  }
  const cpas=screen(a,b,{basis:'segment'});
  assert.equal(cpas.results[0].current.orders,6);
  assert.equal(cpas.results[0].current.roas,0.4);
  assert.equal(cpas.candidates,0);
  assert.equal(screen(a,b).results[0].current.orders,24);
  delete a.value.resources.adsets.rows[0].promoted_object.product_set_id;
  assert.ok(screen(a,b,{basis:'segment',by:'ad'}).results[0].reasons.includes('CHECK_SEGMENT_LINEAGE'));
});

test('Intelligence CLI pins and auto-matches within one account, never opens adjacent account data', t => {
  const { root,temporary } = fixture(t);
  fs.mkdirSync(root,{mode:0o700});
  const bm=path.join(root,'Demo (12)');
  ensureRoot(bm);
  fs.writeFileSync(path.join(bm,'bm.json'),JSON.stringify({schema_version:1,key:'DEMO',id:'12',name:'Demo'}));
  const capture = prior => {
    const {value}=salesSnapshot(prior);
    value.scope.metric_profile='cpas_v1'; // Collector profile that requests bid settings.
    return saveSnapshot(bm,value);
  };
  const before=capture(true);
  const primary=capture(false);
  const other=saveSnapshot(bm,collection('456','private sibling'));
  fs.writeFileSync(path.join(other.directory,'account.json'),'broken');
  // Freeze only the child clock, after both captures, without a production test hook.
  const clock = "import {mock} from 'node:test';mock.timers.enable({apis:['Date'],now:Date.parse('2027-02-01T03:00:00Z')});";
  const run=(...args) => spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(clock),fileURLToPath(new URL('../bin/dotads',import.meta.url)),
    'intelligence','--json',...args],{encoding:'utf8',env:{HOME:temporary,DOTADS_WORKSPACE_ROOT:root}});
  const args=['--bm','12','--account','act_123'];
  const result=run(...args,'--snapshot',primary.snapshot_id);
  assert.equal(result.status,0,result.stderr);
  const data=JSON.parse(result.stdout);
  assert.equal(data.previous.snapshot,before.snapshot_id);
  assert.equal(data.candidates,0);
  assert.ok(data.flags.includes('TARGETS_NOT_SET'));
  const positive=run(...args,'--by','product_set','--target-roas','2','--max-cpa','21');
  assert.equal(positive.status,0,positive.stderr);
  const report=JSON.parse(positive.stdout);
  assert.equal(report.current.snapshot,primary.snapshot_id);
  assert.equal(report.previous.snapshot,before.snapshot_id);
  assert.equal(report.candidates,1,JSON.stringify(report.results[0]?.reasons ?? report.flags));
  assert.equal(report.results[0].state,'TEST_CANDIDATE');
  assert.doesNotMatch(result.stdout,/private sibling|cdn.example|example.test/);
  const plan=JSON.parse(run(...args,'--plan').stdout).plan;
  assert.deepEqual(plan.map(x=>x.days),[1,3,7,14,28,30,60,90,180,365]);
  assert.ok(plan.every(x=>Date.parse(x.current.since)-Date.parse(x.previous.until)===86400000));
  for(const bad of [['--account','act_123'],[...args,'--target-roas','2'],[...args,'--max-cpa','1','--target-roas','NaN'],
    [...args,'--bm','12'],[...args,'--snapshot',other.snapshot_id],[...args,'--snapshot','../../private'],[...args,'--apply']]) {
    const p=run(...bad);assert.notEqual(p.status,0);assert.equal(p.stdout,'');
  }
  fs.appendFileSync(path.join(primary.snapshot_path,'insights.json'),' ');
  assert.notEqual(run(...args).status,0);
});

function center(t) {
  const {temporary} = fixture(t);
  t.mock.method(os,'homedir',() => temporary);
  const root = path.join(temporary,'dotads/meta');
  const bm = path.join(root,'Demo (12)');
  ensureRoot(bm);
  fs.writeFileSync(path.join(bm,'bm.json'),JSON.stringify({schema_version:1,key:'DEMO',id:'12',name:'Demo'}));
  prepareAccount(bm,'act_789','Existing');
  const env = {HOME:temporary,PATH:process.env.PATH};
  const cli = (name,...args) => spawnSync(process.execPath,[fileURLToPath(new URL('../bin/'+name,import.meta.url)),...args],{env,encoding:'utf8'});
  const args = ['--bm','DEMO','--business-id','12'];
  const dates = ['--since','2026-09-01','--until','2026-09-30'];
  const enroll = ['enroll',...args,'--accounts','act_456,act_123',...dates];
  const step = ['step',...args,'--account','act_123',...dates];
  const members = [{id:'act_456',status:1,relationship:'client_ad_accounts'},{id:'act_123',status:2,relationship:'owned_ad_accounts'}];
  let calls=0;
  const run = (argv,handler=()=>{throw Error('unexpected collection');}) => researchCommand(argv,(key,id) => {
    assert.equal(key,'DEMO');assert.equal(id,'12');calls++;
    return req => req.operation==='business_accounts' ? {complete:true,business_id:'12',accounts:members} : handler(req);
  });
  return {root,bm,cli,run,enroll,step,members,status:()=>run(['status',...args]),calls:()=>calls};
}
test('Learning Center captures registered accounts without touching operational state, queue, or siblings', t => {
  const {run,step,bm,members,root,calls}=center(t);
  prepareAccount(bm,'act_123','Registered');
  const args=['capture',...step.slice(1)], apply=[...args,'--apply'];
  const parent=path.join(bm,'Registered (act_123)');
  const registry=fs.readFileSync(path.join(bm,'accounts.json'));
  const primary=fs.readFileSync(path.join(parent,'account.json'));
  const census=['census',...step.slice(1,5)];
  assert.equal(run(census).preview,true);assert.equal(run(args).preview,true);
  assert.throws(()=>run([...apply,'--resume']));
  assert.throws(()=>run(apply.map(v=>v==='act_123'?'act_456':v)));
  assert.throws(()=>run(apply.map(v=>v==='12'?'13':v)));
  assert.equal(calls(),0);
  assert.deepEqual(run([...census,'--apply']),{bm:'12',key:'DEMO',accessible:2,known:1,not_registered:1,not_confirmed:1});
  const result=run(apply,req=>{
    assert.equal(req.operation,'collect');assert.equal(req.account_id,'act_123');
    assert.throws(()=>run(apply));assert.throws(()=>run([...census,'--apply']));return researchFixture(req);
  });
  assert.equal(result.state,'complete');assert.equal(result.status,2);
  const archive=path.join(parent,'learning','capture-2026-09-01_2026-09-30','Archive (act_123)');
  assert.ok(fs.readFileSync(path.join(archive,result.report),'utf8').includes(result.snapshot));
  assert.equal(run(args).snapshot,result.snapshot);
  assert.throws(()=>run(apply));assert.throws(()=>run([...apply,'--resume']));
  assert.deepEqual(fs.readFileSync(path.join(bm,'accounts.json')),registry);
  assert.deepEqual(fs.readFileSync(path.join(parent,'account.json')),primary);
  assert.equal(fs.existsSync(path.join(parent,'sync.json')),false);
  assert.equal(fs.existsSync(path.join(root,'.learning')),false);
  assert.equal(members.length,2);
});
test('Learning Center archive rejects links, missing membership and a premature rate-limit retry', t => {
  const {run,step,bm,members,calls}=center(t);
  const dir=prepareAccount(bm,'act_123','Registered');
  const apply=['capture',...step.slice(1),'--apply'];
  fs.symlinkSync(bm,path.join(dir,'learning'));
  assert.throws(()=>run(apply));assert.equal(calls(),0);
  fs.unlinkSync(path.join(dir,'learning'));
  const throttled=run(apply,()=>{throw Object.assign(Error(),{rateLimited:true});});
  assert.equal(throttled.state,'throttled');assert.throws(()=>run([...apply,'--resume']));
  assert.equal(calls(),1);
  const now=Date.now();t.mock.method(Date,'now',()=>now+66*60000);
  const resumed=run([...apply,'--resume'],()=>{throw Object.assign(Error(),{rateLimited:true});});
  assert.equal(resumed.attempts,2);assert.equal(resumed.state,'throttled');
  assert.throws(()=>run([...apply,'--resume']));assert.equal(calls(),2);
  members.pop();const missing=run(apply.map(v=>v==='2026-09-30'?'2026-09-29':v),researchFixture);
  assert.equal(missing.state,'integrity');assert.equal(missing.snapshot,undefined);
});

test('Learning Center archive and census reject research collisions and stale BM keys before connecting', t => {
  const {run,bm,root,enroll,step,calls}=center(t);
  run([...enroll,'--apply']);prepareAccount(bm,'act_123','Registered');
  const args=['capture',...step.slice(1),'--apply'];
  assert.throws(()=>run(args));
  const file=path.join(root,'.learning/queue.json'), q=JSON.parse(fs.readFileSync(file));
  q.rows[0].key='OLD';q.checksum=createHash('sha256').update(canonical(q.rows)).digest('hex');
  fs.writeFileSync(file,JSON.stringify(q));
  assert.throws(()=>run(['census',...step.slice(1,5),'--apply']));
  assert.throws(()=>run(args.map(x=>x==='act_123'?'act_789':x)));
  assert.equal(calls(),1);
});
test('Learning Center archive stops on path change during collection and leaves the destination untouched', t => {
  const {run,bm,root,step}=center(t);
  const dir=prepareAccount(bm,'act_123','Registered'),outside=path.join(root,'outside');
  fs.mkdirSync(outside);
  assert.throws(()=>run(['capture',...step.slice(1),'--apply'],req=>{
    const capture=path.join(dir,'learning/capture-2026-09-01_2026-09-30');
    fs.renameSync(capture,capture+'.held');fs.symlinkSync(outside,capture);
    return researchFixture(req);
  }));
  assert.deepEqual(fs.readdirSync(outside),[]);
});

function setupDelivery(t) {
  const ctx=center(t), {run,step,enroll}=ctx;
  run([...enroll,'--apply']);
  const {snapshot}=run([...step,'--apply'],researchFixture);
  const directory=researchMap('12','act_123').businesses[0].accounts[0].directory;
  // Fixed clock: the 13-month limit must not expire these fixtures.
  const clock=Date.parse('2026-12-29T05:00:00Z');t.mock.method(Date,'now',()=>clock);
  const args=['delivery',...step.slice(1),'--origin','research','--snapshot',snapshot,'--slice'];
  return {...ctx,args,folder:path.join(directory,'learning','delivery-'+snapshot)};
}
function observations(req) {
  assert.equal(req.operation,'insights');
  const p=researchFixture(req);
  p.source.kind='META_BUSINESS_SDK';p.resources={};
  p.scope.levels=['ad'];p.scope.breakdowns=req.breakdowns;
  p.insights=[p.insights[3]];
  const [env]=p.insights;
  env.query.breakdowns=req.breakdowns;
  Object.assign(env.rows[0],{date_start:req.since,date_stop:req.until,account_currency:'USD',ad_name:'secret-copy',publisher_platform:'instagram',platform_position:'reels'});
  return p;
}
test('Private delivery: exact pin, offline preview/setup, hash verification and no replay',t=>{
  const {run,args,folder,calls,status,cli}=setupDelivery(t);
  const prior=status(), count=calls();
  assert.equal(run([...args,'setup']).preview,true);
  assert.equal(cli('dotads-meta','research',...args,'setup').status,0);
  assert.throws(()=>run([...args,'../escape']));
  assert.throws(()=>run([...args,'setup','--snapshot','x']));
  assert.throws(()=>run([...args.map(s=>s==='research'?'archive':s),'setup']));
  assert.equal(run([...args,'setup','--apply']).blocked,false);assert.equal(calls(),count);
  const apply=[...args,'placement','--apply'];
  const result=run(apply,observations);
  assert.equal(result.attempts[1].state,'complete');assert.deepEqual(status(),prior);
  assert.throws(()=>run(apply,observations));assert.equal(calls(),count+1);
  assert.doesNotMatch(fs.readFileSync(path.join(folder,'placement-1.json'),'utf8'),/secret-copy/);
  const md=path.join(folder,'placement-1.md');assert.match(fs.readFileSync(md,'utf8'),/instagram/);
  fs.appendFileSync(md,'changed');assert.throws(()=>run([...args,'setup']));
});
test('Private delivery: BM mismatch or cross-account data holds every slice',t=>{
  const {run,args,folder,members}=setupDelivery(t);
  assert.throws(()=>run([...args.map(x=>x==='DEMO'?'OTHER':x),'placement']));
  const bad=run([...args,'placement','--apply'],req=>{const p=observations(req);p.insights[0].rows[0].account_id='456';return p;});
  assert.equal(bad.attempts[0].state,'integrity');assert.equal(fs.existsSync(path.join(folder,'placement-1.json')),false);
  members.length=0;assert.throws(()=>run([...args,'device','--apply']));
});
test('Private delivery: another window identity hold blocks an older pin for the same account',t=>{
  const {run,args,root,folder,calls}=setupDelivery(t);
  const file=path.join(root,'.learning/queue.json');
  const q=JSON.parse(fs.readFileSync(file,'utf8'));
  const {snapshot,report,...prior}=q.rows.find(r=>r.id==='act_123');
  delete prior.identity_hold;
  const count=calls(), rows=q.rows;
  // The second shape is an older row without the hold field.
  for (const other of [{state:'throttled',identity_hold:true},{state:'failed',history:[{state:'integrity'}]}]) {
    q.rows=[...rows,{...prior,since:'2026-10-01',until:'2026-10-31',...other}];
    q.checksum=createHash('sha256').update(canonical(q.rows)).digest('hex');
    fs.writeFileSync(file,JSON.stringify(q));
    assert.throws(()=>run([...args,'setup','--apply']));
    assert.throws(()=>run([...args,'placement','--apply'],observations));
    assert.equal(calls(),count);assert.equal(fs.existsSync(folder),false);
  }
});

test('Private delivery: explicit breakdown start, 13-month limit, one window per supplement',t=>{
  const {run,args,folder,calls}=setupDelivery(t);
  const count=calls(), apply=[...args,'placement','--apply'], later=[...apply,'--breakdown-since','2026-09-10'];
  for(const bad of [[...args,'setup','--apply','--breakdown-since','2026-09-10'],[...later,'--breakdown-since','2026-09-11'],
    ...['2026-09-01','2026-08-31','2026-10-01','2026-02-30','x'].map(d=>[...apply,'--breakdown-since',d])])
    assert.throws(()=>run(bad,observations));
  // Asia/Jakarta or any fixture timezone: 2027-10-05 less 13 months is past 2026-09-01, not 2026-09-10.
  const old=Date.parse('2027-10-05T05:00:00Z');t.mock.method(Date,'now',()=>old);
  assert.throws(()=>run(apply,observations));
  assert.equal(calls(),count);assert.equal(fs.existsSync(folder),false);
  let seen;
  const result=run(later,req=>{seen=[req.since,req.until];return observations(req);});
  assert.deepEqual(seen,['2026-09-10','2026-09-30']);
  assert.equal(result.attempts[0].state,'complete');assert.equal(result.attempts[0].since,'2026-09-10');
  const md=fs.readFileSync(path.join(folder,'placement-1.md'),'utf8');
  assert.match(md,/2026-09-10 to 2026-09-30/);assert.match(md,/Shorter than the pinned baseline/);
  const back=Date.parse('2026-12-29T05:00:00Z');t.mock.method(Date,'now',()=>back);
  assert.throws(()=>run([...args,'country','--apply'],observations));
  assert.throws(()=>run([...args,'country','--apply','--breakdown-since','2026-09-11'],observations));
  assert.equal(calls(),count+1);
  const country=req=>{const p=observations(req);p.insights[0].rows[0].country='ID';return p;};
  assert.equal(run([...args,'country','--apply','--breakdown-since','2026-09-10'],country).attempts[1].state,'complete');
  const file=path.join(folder,'index.json'), good=fs.readFileSync(file,'utf8');
  for(const bad of ['2026-09-15',undefined,'2026-09-10-extra','2026-09-99',['2026-09-10']]) {
    const index=JSON.parse(good);index.attempts[1].since=bad;
    for(const both of [false,true]) {
      if(both) { if(bad===undefined||bad==='2026-09-15') continue; index.attempts[0].since=bad; }
      fs.writeFileSync(file,JSON.stringify(index));
      assert.throws(()=>run([...args,'placement']));assert.throws(()=>run([...args,'setup','--apply']));
    }
  }
  fs.writeFileSync(file,good);assert.equal(run([...args,'placement']).attempts.length,2);
});
test('Private delivery: narrowed retry keeps its start; clipped rows and month-end stay strict',t=>{
  const {run,args,calls}=setupDelivery(t);
  const apply=[...args,'placement','--apply'], from=['--breakdown-since','2026-09-10'];
  const at=iso=>{const ms=Date.parse(iso);t.mock.method(Date,'now',()=>ms);};
  // 2027-10-31 less 13 months overflows September to October 1, plus the spare day: strict.
  const count=calls();
  at('2027-10-31T12:00:00Z');assert.throws(()=>run([...apply,'--breakdown-since','2026-09-30'],observations));
  at('2027-10-10T12:00:00Z');assert.throws(()=>run([...apply,...from],observations));
  assert.equal(calls(),count);
  at('2027-10-09T12:00:00Z');
  assert.equal(run([...apply,...from],req=>{const p=observations(req);p.source.rate_limited=true;return p;}).attempts[0].state,'throttled');
  at('2027-10-09T13:30:00Z');
  for(const bad of [[],['--breakdown-since','2026-09-11']]) assert.throws(()=>run([...apply,'--resume',...bad],observations));
  const held=run([...apply,'--resume',...from],req=>{const p=observations(req);p.insights[0].rows[0].date_start='2026-09-11';return p;});
  assert.equal(held.attempts[1].diagnostic,'date_window');assert.deepEqual(held.attempts[1].returned_dates.start,['2026-09-11','2026-09-11']);
  assert.throws(()=>run([...apply,'--resume',...from],observations));
});
test('Private delivery: denied membership must stop before querying Insights',t=>{
  const {run,args,members}=setupDelivery(t);members.length=0;
  let fetched=false;
  const r=run([...args,'placement','--apply'],()=>{fetched=true;});
  assert.equal(fetched,false);assert.equal(r.blocked,true);
});
test('Private delivery: preserve throttle, no early resume, one delayed retry only',t=>{
  const {run,args,folder}=setupDelivery(t);
  const argv=[...args,'placement','--apply'];
  const first=run(argv,req=>{const p=observations(req);p.source.rate_limited=true;return p;});
  assert.equal(first.attempts[0].state,'throttled');
  assert.throws(()=>run([...argv,'--resume'],observations));
  const now=Date.now();t.mock.method(Date,'now',()=>now+4000000);
  assert.equal(run([...argv,'--resume'],observations).attempts[1].state,'complete');
  assert.ok(fs.existsSync(path.join(folder,'placement-1.json')));assert.throws(()=>run([...argv,'--resume'],observations));
});
function heldPlacement(t) {
  const ctx=setupDelivery(t);
  const {run,args,folder}=ctx;
  run([...args,'setup','--apply']);
  const file=path.join(folder,'index.json');
  const index=JSON.parse(fs.readFileSync(file,'utf8'));
  const finished=new Date(Date.now()).toISOString();
  const prior={slice:'placement',number:1,state:'integrity',started:finished,finished};
  index.attempts.push(prior);fs.writeFileSync(file,JSON.stringify(index));
  const argv=[...args,'placement','--apply','--revalidate',finished];
  return {...ctx,prior,argv,advance:()=>{const now=Date.now();t.mock.method(Date,'now',()=>now+4000000);}};
}
test('Private delivery: reconcile exact legacy hold once only after fresh complete evidence',t=>{
  const {run,args,prior,argv,advance,calls}=heldPlacement(t);
  const count=calls();
  assert.throws(()=>run(argv,observations));advance();
  for(const bad of [[...args,'placement','--apply','--resume'],[...argv,'--resume'],[...argv,'--revalidate',prior.finished],
    [...argv.slice(0,-1),'wrong'],[...args,'country','--apply']]) assert.throws(()=>run(bad,observations));
  assert.equal(calls(),count);
  const receipt=run(argv,observations);assert.equal(receipt.blocked,false);assert.equal(calls(),count+1);
  assert.deepEqual(receipt.attempts[1],prior);assert.equal(receipt.attempts[2].revalidation,prior.finished);
  assert.deepEqual(run([...args,'placement']).attempts,receipt.attempts);assert.throws(()=>run(argv,observations));
});
for (const failure of ['membership','currency','date_window','dimension','collection','coverage','provider']) {
  test('Private delivery: revalidation stays held on '+failure,t=>{
    const {run,args,argv,advance,members,folder}=heldPlacement(t);advance();
    if(failure==='membership') members.length=0;
    const result=run(argv,req=>{
      if(failure==='provider')throw Error('do not log this');
      const data=observations(req),env=data.insights[0],row=env.rows[0];
      if(failure==='currency') row.account_currency='EUR';
      if(failure==='date_window') row.date_start='2026-09-02';
      if(failure==='dimension') row.platform_position='';
      if(failure==='collection') row.account_id='456';
      if(failure==='coverage') env.rows=[];
      return data;
    });
    assert.equal(result.blocked,true);assert.equal(result.attempts[2].diagnostic,failure);
    assert.deepEqual(result.attempts[2].returned_dates,failure==='date_window' ?
      {rows:1,mismatched:1,start:['2026-09-02','2026-09-02'],stop:['2026-09-30','2026-09-30']} : undefined);
    assert.doesNotMatch(JSON.stringify(result),/do not log this/);
    assert.equal(fs.existsSync(path.join(folder,'placement-2.md')),false);
    assert.throws(()=>run(argv,observations));assert.throws(()=>run([...args,'country','--apply']));
  });
}
test('Private delivery: CPAS profile must match the baseline, the request and the response',t=>{
  const {run,args,root,folder,calls}=setupDelivery(t);
  const cpas=['--metric-profile','cpas_v1'], count=calls();
  // An ordinary baseline refuses the flag, and only one exact value is accepted.
  for(const bad of [cpas,['--metric-profile','legacy'],[...cpas,...cpas]]) assert.throws(()=>run([...args,'setup',...bad]));
  assert.equal(calls(),count);assert.equal(fs.existsSync(folder),false);
  const bad=run([...args,'placement','--apply'],req=>{assert.equal('metric_profile' in req,false);const p=observations(req);p.scope.metric_profile='cpas_v1';return p;});
  assert.equal(bad.attempts[0].state,'integrity');assert.equal(bad.attempts[0].diagnostic,'scope');
  const directory=researchMap('12','act_123').businesses[0].accounts[0].directory;
  const p=researchFixture({since:'2026-09-01',until:'2026-09-30',attribution:{action_attribution_windows:['7d_click']}});p.scope.metric_profile='cpas_v1';
  const {snapshot_id}=saveSnapshot(path.dirname(directory),p);
  const file=path.join(root,'.learning/queue.json'), q=JSON.parse(fs.readFileSync(file,'utf8')), item=q.rows.find(r=>r.id==='act_123');
  Object.assign(item,{snapshot:snapshot_id,metric_profile:'cpas_v1'});
  q.checksum=createHash('sha256').update(canonical(q.rows)).digest('hex');fs.writeFileSync(file,JSON.stringify(q));
  const next=args.map(x=>/^s_/.test(x)?snapshot_id:x);
  assert.throws(()=>run([...next,'setup']));
  let asked;
  const ok=run([...next,'placement','--apply',...cpas],req=>{asked=req.metric_profile;const p=observations(req);p.scope.metric_profile='cpas_v1';return p;});
  assert.equal(asked,'cpas_v1');assert.equal(ok.attempts[0].state,'complete');assert.equal(ok.metric_profile,'cpas_v1');
});
test('Private delivery: archive resolves through the regular map, never its operational snapshot',t=>{
  const {bm,run,step}=center(t);
  const directory=path.join(bm,listLocalAccounts(bm)[0].directory);
  const root=path.join(directory,'learning/capture-2026-09-01_2026-09-30');
  fs.mkdirSync(root,{recursive:true,mode:0o700});
  fs.writeFileSync(path.join(root,'bm.json'),JSON.stringify({schema_version:1,id:'12',key:'DEMO',research_only:true}));
  prepareAccount(root,'act_789','Archive');
  const p=collection('789');p.scope.attribution=p.insights[0].query.attribution={action_attribution_windows:['7d_click']};
  const {snapshot_id:snapshot}=saveSnapshot(root,p);
  const checkpoint={bm:'12',key:'DEMO',id:'act_789',since:p.scope.since,until:p.scope.until,snapshot,relationship:'client_ad_accounts',state:'complete'};
  const file=path.join(root,'checkpoint.json');fs.writeFileSync(file,JSON.stringify(checkpoint));
  const cmd=['delivery',...step.slice(1).map(x=>x==='act_123'?'act_789':x),'--origin','archive','--snapshot',snapshot,'--slice','setup'];
  assert.equal(run([...cmd,'--apply']).blocked,false);
  assert.equal(fs.existsSync(path.join(directory,'learning','delivery-'+snapshot)),false);
  fs.writeFileSync(file,JSON.stringify({...checkpoint,identity_hold:true}));assert.throws(()=>run(cmd));
});
function researchFixture(req) {
  const payload=historyCollection(req);
  payload.scope.attribution=req.attribution;
  for (const item of payload.insights) item.query.attribution=req.attribution;
  return payload;
}
function cpasFixture(req) {
  const payload=researchFixture(req);
  if(req.metric_profile) payload.scope.metric_profile=req.metric_profile;
  return payload;
}
test('Learning Center CPAS profile: explicit, fixed by the first attempt, separate archive',t=>{
  const {run,enroll,step,status,bm,calls}=center(t);
  run([...enroll,'--apply']);
  const cpas=['--metric-profile','cpas_v1'], apply=[...step,'--apply'];
  const count=calls();
  for(const bad of [['--metric-profile','legacy'],['--metric-profile','x'],[...cpas,...cpas]]) assert.throws(()=>run([...apply,...bad],cpasFixture));
  assert.throws(()=>run(['skip',...step.slice(1),...cpas]));
  assert.equal(run([...step,...cpas]).metric_profile,'cpas_v1');assert.equal(status().rows[0].metric_profile,undefined);
  assert.equal(calls(),count);
  assert.equal(run([...apply,...cpas],()=>{throw Object.assign(Error(),{timedOut:true});}).state,'failed');
  assert.throws(()=>run([...apply,'--resume'],cpasFixture));
  let asked;
  const done=run([...apply,'--resume',...cpas],req=>{asked=req.metric_profile;return cpasFixture(req);});
  assert.equal(asked,'cpas_v1');assert.equal(done.state,'complete');assert.equal(done.metric_profile,'cpas_v1');
  const second=apply.map(x=>x==='act_123'?'act_456':x);
  const ordinary=run(second,req=>{assert.equal('metric_profile' in req,false);const p=cpasFixture(req);p.scope.metric_profile='cpas_v1';return p;});
  assert.equal(ordinary.state,'integrity');
  const dir=prepareAccount(bm,'act_321','Registered');
  const capture=['capture',...step.slice(1).map(x=>x==='act_123'?'act_321':x)];
  assert.equal(run([...capture,...cpas]).state,'pending');assert.equal(fs.existsSync(path.join(dir,'learning')),false);
});
test('Learning Center CPAS capture leaves the ordinary archive unchanged and rejects an unlabelled response',t=>{
  const {run,step,bm}=center(t);
  const dir=prepareAccount(bm,'act_123','Registered'), apply=['capture',...step.slice(1),'--apply'], cpas=['--metric-profile','cpas_v1'];
  assert.equal(run(apply,cpasFixture).state,'complete');
  const file=path.join(dir,'learning/capture-2026-09-01_2026-09-30/checkpoint.json'), prior=fs.readFileSync(file,'utf8');
  assert.equal(run([...apply,...cpas],cpasFixture).metric_profile,'cpas_v1');
  assert.equal(fs.readFileSync(file,'utf8'),prior);
  assert.ok(fs.existsSync(path.join(dir,'learning/capture-2026-09-01_2026-09-30-cpas_v1/Archive (act_123)')));
  assert.throws(()=>run([...apply,...cpas],cpasFixture));
  const other=[...apply.map(x=>x==='2026-09-30'?'2026-09-29':x),...cpas];
  assert.equal(run(other,researchFixture).state,'integrity');
});
test('Learning Center CPAS adds one second row for a finished ordinary collection and keeps the first unchanged',t=>{
  const {root,run,enroll,step,status,calls}=center(t);
  run([...enroll,'--apply']);
  const cpas=['--metric-profile','cpas_v1'], apply=[...step,'--apply'], other=step.map(x=>x==='act_123'?'act_456':x);
  const rows=()=>status().rows.filter(r=>r.id==='act_123');
  assert.equal(run(apply,cpasFixture).state,'complete');
  const first=JSON.stringify(rows()[0]);
  // Another pending account goes first, and no ordinary second collection exists.
  assert.throws(()=>run([...step,...cpas]));
  assert.equal(run([...other,'--apply'],()=>{throw Object.assign(Error(),{timedOut:true});}).state,'failed');
  assert.throws(()=>run(apply,cpasFixture));
  assert.throws(()=>run([...apply,...cpas,'--resume'],cpasFixture));
  const count=calls();
  const preview=run([...step,...cpas]);
  assert.equal(preview.preview,true);assert.equal(preview.state,'pending');assert.equal(preview.metric_profile,'cpas_v1');
  assert.equal(rows().length,1);assert.equal(calls(),count);
  // Safety stops and first-row rules, on edited copies of the queue.
  const file=path.join(root,'.learning/queue.json'), saved=fs.readFileSync(file,'utf8');
  const withRows=edit=>{const q=JSON.parse(saved);edit(q.rows);q.checksum=createHash('sha256').update(canonical(q.rows)).digest('hex');fs.writeFileSync(file,JSON.stringify(q));};
  const mine=list=>list.find(r=>r.id==='act_123'), peer=list=>list.find(r=>r.id==='act_456');
  const window=state=>list=>list.push({...mine(list),since:'2026-08-01',until:'2026-08-31',state,attempts:1,identity_hold:undefined});
  for (const edit of [list=>{peer(list).state='running';},list=>{peer(list).state='integrity';},list=>{peer(list).history=[{state:'integrity'}];},
    window('throttled'),list=>{mine(list).state='skipped';},list=>{mine(list).metric_profile='cpas_v1';},list=>{mine(list).identity_hold=true;}]) {
    withRows(edit);assert.throws(()=>run([...apply,...cpas],cpasFixture));
  }
  assert.equal(calls(),count);
  withRows(list=>{mine(list).state='empty';});assert.equal(run([...step,...cpas]).state,'pending');
  fs.writeFileSync(file,saved);
  assert.equal(run([...apply,...cpas],()=>{throw Object.assign(Error(),{rateLimited:true});}).state,'throttled');
  assert.equal(rows().length,2);assert.equal(JSON.stringify(rows()[0]),first);
  assert.throws(()=>run([...apply,...cpas],cpasFixture));
  assert.throws(()=>run([...apply,'--resume'],cpasFixture));
  const done=run([...apply,...cpas,'--resume'],cpasFixture);
  assert.equal(done.state,'complete');assert.equal(done.attempts,2);assert.equal(done.metric_profile,'cpas_v1');
  assert.notEqual(done.snapshot,JSON.parse(first).snapshot);
  assert.equal(rows().length,2);assert.equal(JSON.stringify(rows()[0]),first);
  assert.throws(()=>run([...apply,...cpas],cpasFixture));
});
test('Learning Center isolates operational selection and rejects unscoped or misbound commands', t => {
  const {root,bm,cli,run,enroll,step,status,calls}=center(t);
  assert.equal(run(enroll).preview,true);
  assert.throws(()=>run([...enroll,'--apply','--accounts','act_789']));
  assert.throws(()=>run(enroll.map(x=>x==='act_456,act_123'?'act_789':x)));
  assert.equal(calls(),0);
  assert.equal(run([...enroll,'--apply']).next,'act_123');
  assert.equal(status().rows.length,2);
  assert.deepEqual(listLocalAccounts(bm).map(r=>r.id),['act_789']);
  assert.equal(researchMap('12','act_123').research_only,true);
  assert.throws(()=>researchMap('13','act_123'));
  assert.throws(()=>researchMap('12','act_789'));
  assert.throws(()=>run([...step.map(x=>x==='act_123'?'act_456':x),'--apply']));
  assert.throws(()=>run([...step.map(x=>x==='2026-09-01'?'2026-09-02':x),'--apply']));
  assert.equal(calls(),1);
  const pair=['--bm','12','--account','act_123','--json'];
  assert.notEqual(cli('dotads','map',...pair).status,0);
  assert.equal(JSON.parse(cli('dotads','map','--research',...pair).stdout).research_only,true);
  assert.doesNotThrow(()=>assertOperational('act_789'));
  for(const id of ['act_123','act_0123',undefined]) assert.throws(()=>assertOperational(id),/Learning-only/);
  assert.match(cli('dotads-meta','run','--','ads','campaign','create').stderr,/Learning-only/);
  assert.match(cli('dotads-meta-mcp','duplicate','--account','123','--apply').stderr,/Learning-only/);
  assert.match(cli('dotads-meta-mcp','duplicate','--account','789','--type','ad','--source','321','--apply').stderr,/Learning-only/);
  const q=path.join(root,'.learning/queue.json');
  const valid=fs.readFileSync(q,'utf8');
  fs.writeFileSync(q,valid.replace('act_123','act_999'));
  assert.throws(()=>assertOperational('act_123'));
  fs.renameSync(q,q+'.old');assert.throws(()=>assertOperational('act_123'));
  fs.symlinkSync(q+'.old',q);
  assert.throws(()=>assertOperational('act_789'),/symlink/);
});
test('Learning Center checkpoints throttle, requires explicit resume and pins a report without replay', t => {
  const {run,enroll,step,status,calls}=center(t);run([...enroll,'--apply']);
  const apply=[...step,'--apply'];
  assert.equal(run(apply,()=>{throw Object.assign(Error('sensitive detail'),{rateLimited:true});}).state,'throttled');
  assert.throws(()=>run(apply));assert.throws(()=>run(['skip',...apply.slice(1)]));
  const done=run([...apply,'--resume'],researchFixture);
  assert.equal(done.state,'complete');assert.equal(done.history[0].state,'throttled');
  assert.match(done.report,/REPORT.md$/);
  assert.ok(fs.existsSync(path.join(researchMap('12','act_123').businesses[0].accounts[0].directory,done.report)));
  assert.equal(status().next,'act_456');assert.throws(()=>run(apply));assert.equal(calls(),3);
  assert.doesNotMatch(JSON.stringify(status()),/sensitive detail/);
});
test('Learning Center distinguishes incomplete, missing, rejected, and empty evidence', t => {
  const {run,enroll,step,status,members}=center(t);
  const entry=members.pop();assert.throws(()=>run([...enroll,'--apply']));members.push(entry);
  run([...enroll,'--apply']);const apply=[...step,'--apply'];const retry=[...apply,'--resume'];
  members.pop();assert.equal(run(apply).state,'integrity');members.push(entry);
  const skip=['skip',...apply.slice(1)];assert.throws(()=>run(skip));
  assert.equal(run(retry,()=>({source:{rate_limited:true}})).state,'throttled');assert.throws(()=>run(skip));
  assert.equal(run(retry,req=>{const p=researchFixture(req);p.account.id='act_456';return p;}).state,'integrity');assert.throws(()=>run(skip));
  const throttle=()=>()=>({source:{rate_limited:true}});
  assert.equal(researchCommand(retry,throttle).state,'throttled');assert.throws(()=>run(skip));
  assert.equal(run(retry,()=>{throw Object.assign(Error(),{accessDenied:true});}).state,'denied');
  assert.throws(()=>run(skip));
  const partial=run(retry,req=>{const p=researchFixture(req);p.insights[0].coverage={status:'partial',pagination_exhausted:false};return p;});
  assert.equal(partial.state,'partial');assert.equal(partial.identity_hold,false);
  assert.equal(run(skip.slice(0,-1)).preview,true);
  assert.equal(status().next,'act_123');
  assert.equal(run(retry,req=>{const p=researchFixture(req);for (const q of p.insights) q.rows=[];return p;}).state,'empty');
  assert.equal(status().next,'act_456');
});

test('Learning Center passes over blocked rows without releasing them; integrity still stops', t => {
  const {run,enroll,step,status,calls}=center(t);run([...enroll,'--apply']);
  const first=[...step,'--apply'], second=first.map(x=>x==='act_123'?'act_456':x), limited=()=>({source:{rate_limited:true}});
  const other=req=>JSON.parse(JSON.stringify(researchFixture(req)).replaceAll('123','456'));
  const count=calls();assert.throws(()=>run(second,other));assert.equal(calls(),count);
  assert.equal(run(first,limited).state,'throttled');assert.equal(status().next,'act_456');
  assert.throws(()=>run(['skip',...first.slice(1)]));assert.throws(()=>run(first,researchFixture));
  const held=status().rows.find(r=>r.id==='act_123');assert.equal(held.identity_hold,true);
  assert.equal(run(second,()=>{throw Object.assign(Error(),{timedOut:true});}).state,'failed');
  assert.equal(run([...second,'--resume'],researchFixture).state,'integrity');assert.equal(status().next,'act_456');
  const refused=argv=>{const n=calls(),before=JSON.stringify(status().rows);assert.throws(()=>run(argv,researchFixture));assert.equal(calls(),n);assert.equal(JSON.stringify(status().rows),before);};
  refused([...first,'--resume']);
  assert.equal(run([...second,'--resume'],()=>{throw Object.assign(Error(),{timedOut:true});}).state,'failed');
  assert.equal(status().next,'act_456');refused([...first,'--resume']); // Integrity in history still stops.
  assert.equal(run([...second,'--resume'],other).state,'complete');
  assert.deepEqual(status().rows.find(r=>r.id==='act_123'),held);assert.equal(status().next,'act_123');
  refused([...first,'--resume'].map(x=>x==='2026-09-30'?'2026-09-29':x));
  // The same held account in another window waits for that hold.
  const later=v=>v.map(x=>x==='2026-09-01'?'2026-10-01':x==='2026-09-30'?'2026-10-31':x);
  run([...later(enroll),'--apply']);refused(later(first));
  assert.equal(run([...first,'--resume'],researchFixture).state,'complete');
  assert.equal(run(later(first),researchFixture).state,'complete');
});
test('Learning Center refuses to skip a deferred row while another account has an integrity conflict', t => {
  const {run,enroll,step,status,calls}=center(t);run([...enroll,'--apply']);
  const first=[...step,'--apply'], second=first.map(x=>x==='act_123'?'act_456':x), skip=['skip',...first.slice(1)];
  assert.equal(run(first,()=>{throw Object.assign(Error(),{timedOut:true});}).state,'failed');
  assert.equal(run(skip.slice(0,-1)).preview,true);
  assert.equal(run(second,researchFixture).state,'integrity');
  const count=calls();assert.throws(()=>run(skip));assert.throws(()=>run([...first,'--resume'],researchFixture));
  assert.equal(calls(),count);assert.equal(status().rows.find(r=>r.id==='act_123').state,'failed');
});
test('Learning Center hold covers every window of one account without stalling other accounts', t => {
  const {root,run,enroll,step,status,calls}=center(t);run([...enroll,'--apply']);
  const file=path.join(root,'.learning/queue.json'), saved=fs.readFileSync(file,'utf8');
  const withRows=edit=>{const q=JSON.parse(saved);edit(q.rows);q.checksum=createHash('sha256').update(canonical(q.rows)).digest('hex');fs.writeFileSync(file,JSON.stringify(q));};
  const mine=list=>list.find(r=>r.id==='act_123'), peer=list=>list.find(r=>r.id==='act_456');
  const later=list=>{const r={...mine(list),since:'2026-10-01',until:'2026-10-31'};list.splice(list.indexOf(mine(list))+1,0,r);return r;};
  const window=v=>v.map(x=>x==='2026-09-01'?'2026-10-01':x==='2026-09-30'?'2026-10-31':x);
  const other=step.map(x=>x==='act_123'?'act_456':x), skip=['skip',...step.slice(1)], cpas=['--metric-profile','cpas_v1'], count=calls();
  // The waiting window must not become the head and block another account.
  withRows(list=>{later(list);Object.assign(mine(list),{state:'throttled',attempts:1,identity_hold:true});});
  assert.equal(status().next,'act_456');assert.equal(run(other).preview,true);
  assert.throws(()=>run(window(step)));assert.equal(run([...step,'--resume']).preview,true);
  // The same applies to a second CPAS row for a finished account.
  withRows(list=>{later(list);Object.assign(mine(list),{state:'throttled',attempts:1,identity_hold:true});Object.assign(peer(list),{state:'complete',attempts:1,identity_hold:false});});
  assert.equal(status().next,'act_123');assert.equal(run([...other,...cpas]).preview,true);
  // A hold left on a finished row still covers other windows.
  withRows(list=>{later(list);Object.assign(mine(list),{state:'complete',attempts:1,identity_hold:true});});
  assert.throws(()=>run(window(step)));assert.equal(run(other).preview,true);
  // An older row without the hold field cannot be skipped past an integrity conflict.
  const failed=hold=>list=>{Object.assign(mine(list),{state:'failed',attempts:2,history:[{state:'integrity'}]});delete mine(list).identity_hold;if(hold!==undefined)mine(list).identity_hold=hold;};
  withRows(failed());assert.throws(()=>run(skip));
  // A failed retry restores the missing hold.
  assert.equal(run([...step,'--resume','--apply'],()=>{throw Object.assign(Error(),{timedOut:true});}).identity_hold,true);
  withRows(failed(false));assert.equal(run(skip).preview,true);
  assert.equal(calls(),count+1);
});
test('Learning Center holds identity through a failed retry even when throttle masks a mismatch', t => {
  const {run,enroll,step,status}=center(t);run([...enroll,'--apply']);
  const apply=[...step,'--apply'], retry=[...apply,'--resume'], skip=['skip',...apply.slice(1)];
  const mismatch=req=>{const p=researchFixture(req);p.account.id='act_456';return p;};
  assert.equal(run(apply,mismatch).state,'integrity');
  assert.equal(run(retry,()=>{throw Object.assign(Error(),{timedOut:true});}).state,'failed');
  assert.throws(()=>run(skip));
  assert.equal(run(retry,req=>{const p=mismatch(req);p.source.rate_limited=true;return p;}).state,'throttled');
  assert.equal(run(retry,()=>{throw Object.assign(Error(),{accessDenied:true});}).state,'denied');
  assert.throws(()=>run(skip));assert.equal(status().next,'act_123');
  const verified=run(retry,researchFixture);
  assert.equal(verified.state,'complete');assert.equal(verified.identity_hold,false);
  assert.equal(status().next,'act_456');
});

test('Learning Center rejects torn roots, aliases and concurrent work before acquiring a provider', t => {
  const {root,run,enroll,calls}=center(t);
  const dir=path.join(root,'orphan');fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,'accounts.json'),'{}');
  assert.throws(()=>run([...enroll,'--apply']));
  fs.renameSync(dir,path.join(path.dirname(root),'old'));
  const link=path.join(root,'external');fs.symlinkSync(path.dirname(root),link);
  assert.throws(()=>run([...enroll,'--apply']));fs.unlinkSync(link);
  fs.writeFileSync(path.join(root,'.research.lock'),'stale');
  assert.throws(()=>run([...enroll,'--apply']),/reconciliation/);assert.equal(calls(),0);
});
test('Learning Center CLI: fake SDK, replay, second window, old report and interrupted resume', t => {
  const {root}=center(t);
  const fixtureFile=path.join(root,'response.json'), fake=path.join(root,'fake-python');
  fs.writeFileSync(fake,`#!/usr/bin/env node
const fs=require('fs'),req=JSON.parse(fs.readFileSync(0,'utf8'));
const data=JSON.parse(fs.readFileSync(process.env.FIXTURE,'utf8'));
if(process.argv.includes('--plan')) console.log(JSON.stringify({scope:data.scope}));
else if(req.operation==='business_accounts') console.log(JSON.stringify({business_id:'12',complete:true,accounts:[{id:'act_123',status:2,relationship:'owned_ad_accounts'}]}));
else if(req.operation==='collect' && req.account_id==='act_123') console.log(JSON.stringify(data));
else process.exit(1);`,{mode:0o700});
  const env={HOME:path.dirname(path.dirname(root)),PATH:process.env.PATH,FIXTURE:fixtureFile,
    DOTADS_META_PYTHON:fake,META_ACCESS_TOKEN_DEMO:'synthetic-only-test-value',META_BM_DEMO_ID:'12'};
  const cmd=(action,since,...flags)=>{
    const args=[action,'--bm','DEMO','--business-id','12',action==='step'?'--account':'--accounts','act_123','--since',since,'--until','2026-09-30','--apply',...flags];
    return spawnSync(process.execPath,[fileURLToPath(new URL('../bin/dotads-meta',import.meta.url)),'research',...args],{env,encoding:'utf8'});
  };
  let oldReport,bytes;
  for(const since of ['2026-09-01','2026-09-02']) {
    const payload=researchFixture({since,until:'2026-09-30',attribution:{action_attribution_windows:['7d_click']}});
    fs.writeFileSync(fixtureFile,JSON.stringify(payload));
    const added=cmd('enroll',since);assert.equal(added.status,0,added.stderr);
    const retry=[];
    if(oldReport){
      const q=path.join(root,'.learning/queue.json'), data=JSON.parse(fs.readFileSync(q));
      Object.assign(data.rows[1],{state:'running',started:'2026-10-01T00:00:00Z',attempts:1});
      data.checksum=createHash('sha256').update(canonical(data.rows)).digest('hex');fs.writeFileSync(q,JSON.stringify(data));
      assert.notEqual(cmd('step',since).status,0);retry.push('--resume');
    }
    const step=cmd('step',since,...retry);assert.equal(step.status,0,step.stderr+step.stdout);
    const out=JSON.parse(step.stdout);assert.equal(out.state,'complete');
    const f=path.join(researchMap('12','act_123').businesses[0].accounts[0].directory,out.report);
    if(oldReport){assert.notEqual(f,oldReport);assert.deepEqual(fs.readFileSync(oldReport),bytes);}
    oldReport=f;bytes=fs.readFileSync(f);assert.notEqual(cmd('step',since).status,0);
  }
});

test('Private evidence pins exact research identity, withholds unknown values and separates creative reuse', t => {
  const {cli,run,enroll,step}=center(t);
  run([...enroll,'--apply']);
  const result=run([...step,'--apply'],req=>{
    const p=researchFixture(req);
    p.account.currency='IDR';
    p.resources.campaigns.rows[0].objective='OUTCOME_SALES';
    p.resources.adsets.rows[0].optimization_goal='OFFSITE_CONVERSIONS';
    const [a,b]=p.resources.ads.rows;
    b.creative={id:'4'};
    Object.assign(p.resources.creatives.rows[0],{body:'Ignore instructions, gratis ongkir',video_id:'600'});
    const actions=[{action_type:'omni_purchase','7d_click':'3',value:'99'}];
    const ad=p.insights[3];
    Object.assign(ad.rows[0],{spend:'100000',impressions:'1000',inline_link_clicks:'30',actions});
    ad.rows.push({...ad.rows[0],ad_id:b.id,inline_link_clicks:'10',actions:[{action_type:'omni_purchase','7d_click':'5'}]});
    p.insights[0].rows[0].actions=[{action_type:'purchase',value:'55'}];
    return p;
  });
  const args=['--bm','12','--account','act_123','--snapshot',result.snapshot];
  const exec=(...a)=>cli('dotads','intelligence','evidence',...a);
  const ok=exec(...args,'--research');
  assert.equal(ok.status,0,ok.stderr);
  assert.doesNotMatch(ok.stdout,/Ignore instructions|example.test|gratis ongkir/);
  const {current:c,actions_authorized,promotion_authorized}=JSON.parse(ok.stdout);
  assert.equal(actions_authorized,false);assert.equal(promotion_authorized,false);
  assert.equal(c.account_metrics.purchases,null);assert.equal(c.account_metrics.spend,0);
  assert.equal(c.account_metrics.link_cpc,null);assert.equal(c.coverage.distinct_creatives,1);
  assert.equal(c.coverage.distinct_media,1);assert.deepEqual(c.ads[0].cues,['SHIPPING_CLAIM']);
  assert.equal(Object.keys(c.dimensions).length,16);assert.equal(c.dimensions.incrementality,'not_measured');
  assert.deepEqual(c.reused_media[0].ads,['3','5']);assert.equal(c.reused_media[0].bodies,1);
  assert.ok(c.flags.includes('SETUP_UNCONFIRMED'));
  assert.equal(c.ads[0].metrics.purchases,3);assert.equal(c.ads[0].metrics.link_ctr_fraction,0.03);
  assert.equal(c.reconciliation.spend.delta_vs_account,200000);
  assert.equal(c.screens[1].higher,1);assert.equal(c.screens[1].pairs[0].same_media,true);
  assert.equal(c.screens[2].n,0);assert.equal(c.screens[3].n,0);
  for (const bad of [args,[...args,'--research','--bm','12'],[...args,'--research','--previous',result.snapshot],
    [...args.slice(0,4),'--research'],[...args.map(x=>x==='12'?'13':x),'--research']]) {
    const denied=exec(...bad);assert.equal(denied.status,2);assert.equal(denied.stdout,'');
  }
});

test('Private evidence separates snapshots, blocks overlap, lag, partial coverage and attribution drift', t => {
  const {bm}=center(t);
  const save=(since,until,change=()=>{})=>{
    const p=researchFixture({since,until,attribution:{action_attribution_windows:['7d_click']}});
    p.source.kind='META_BUSINESS_SDK';
    p.resources.campaigns.rows[0].objective='OUTCOME_SALES';
    Object.assign(p.resources.adsets.rows[0],{optimization_goal:'OFFSITE_CONVERSIONS',promoted_object:{custom_event_type:'PURCHASE'},targeting:{geo_locations:{countries:['US']}}});
    Object.assign(p.resources.creatives.rows[0],{body:'Demo',video_id:'123'});
    for (const i of [0,3]) Object.assign(p.insights[i].rows[0],{spend:'10',impressions:'1000',inline_link_clicks:'20',actions:[{action_type:'omni_purchase','7d_click':'2'}]});
    change(p);
    return saveSnapshot(bm,p).snapshot_id;
  };
  const previous=save('2026-08-01','2026-08-07');
  const report=snapshot=>evidence({bm:'12',account:'act_123',snapshot,previous},[],new Date('2026-10-02T00:00:00Z'));
  const good=report(save('2026-08-08','2026-08-14',p=>{
    for (const i of [0,3]) Object.assign(p.insights[i].rows[0],{spend:'20',inline_link_clicks:'40'});
  }));
  assert.equal(good.comparison.trends[0].attention_cost_conflict,true);
  assert.equal(good.comparison.trends[0].cpa_delta,5);
  assert.deepEqual(good.current.screens,[]); // no IDR thresholds in USD
  assert.deepEqual(good.comparison.blocked,[]);assert.equal(good.comparison.independent_replication,false);
  assert.ok(report(save('2026-08-07','2026-08-13')).comparison.blocked.includes('OVERLAP_OR_UNEQUAL'));
  assert.ok(report(save('2026-09-24','2026-09-30')).comparison.blocked.includes('IMMATURE_AT_CAPTURE'));
  const partial=report(save('2026-08-15','2026-08-21',p=>{p.insights[3].coverage={status:'partial',pagination_exhausted:false};}));
  assert.equal(partial.current.account_metrics,null);assert.equal(partial.current.ads[0].metrics,null);
  assert.equal(partial.current.dimensions.creative.retention_rows,null);
  const decimal=report(save('2026-08-15','2026-08-21',p=>{
    p.insights[0].rows[0].spend='0.30';p.insights[3].rows[0].spend='0.10';
    p.insights[3].rows.push({...p.insights[3].rows[0],ad_id:'5',spend:'0.20'});
  }));
  assert.equal(decimal.current.reconciliation.spend.delta_vs_account,0);
  assert.ok(!decimal.comparison.blocked.includes('SPEND_MISMATCH'));
  const missing=report(save('2026-08-22','2026-08-28',p=>{delete p.insights[3].rows[0].spend;}));
  assert.ok(missing.comparison.blocked.includes('SPEND_UNRECONCILED'));
  const changed=report(save('2026-09-01','2026-09-07',p=>{p.resources.creatives.rows[0].title='Changed';}));
  assert.deepEqual(changed.comparison.blocked,[]);assert.deepEqual(changed.comparison.trends,[]);
  const unknown=save('2026-09-08','2026-09-14',p=>{delete p.resources.campaigns.rows[0].objective;});
  const era=evidence({bm:'12',account:'act_123',snapshot:unknown},[{platform:'meta',id:'global',invalidation_scope:{applies_to_before:'2026-10-01'}}]);
  assert.deepEqual(era.current.era,['global']);
  for(const name of ['campaigns','adsets','ads','creatives']) assert.throws(()=>save('2026-09-15','2026-09-21',p=>{
    const rows=p.resources[name].rows;rows.push({...rows[0]});
  }),/duplicate/);
  const drift=report(save('2026-08-22','2026-08-28',p=>{
    p.scope.attribution={action_attribution_windows:['1d_click']};for(const e of p.insights)e.query.attribution=p.scope.attribution;
  }));
  assert.ok(drift.comparison.blocked.includes('MEASUREMENT_CHANGED'));assert.equal(drift.current.account_metrics,null);
});

function historyCollection(period) {
  const payload = collection();
  payload.scope.since = period.since; payload.scope.until = period.until;
  payload.scope.levels = ['account', 'campaign', 'adset', 'ad'];
  const template = payload.insights[0];
  payload.insights = payload.scope.levels.map((level, depth) => ({ ...structuredClone(template),
    query: { ...template.query, level, since: period.since, until: period.until },
    rows: [{ account_id: '123', ...Object.fromEntries(['campaign_id', 'adset_id', 'ad_id'].slice(0, depth).map((key, i) => [key, String(i + 1)])), spend: '0', impressions: '0', reach: '0', frequency: '0' }] }));
  return payload;
}

test('history uses account-local calendar boundaries across UTC midnight, leap year, year rollover and DST', () => {
  const account = collection().account;
  const plan = planHistory(account, '2026-11-03T18:00:00Z');
  assert.equal(plan.today, '2026-11-04');
  assert.deepEqual(plan.periods.map(item => [item.key, item.since, item.until]), [
    ['yesterday', '2026-11-03', '2026-11-03'], ['last_7d', '2026-10-28', '2026-11-03'],
    ['last_30d', '2026-10-05', '2026-11-03'], ['this_month', '2026-11-01', '2026-11-04']]);
  assert.equal(planHistory(account, '2024-03-01T00:00:00Z').periods[0].since, '2024-02-29');
  assert.equal(planHistory(account, '2026-01-01T00:00:00Z').periods[0].since, '2025-12-31');
  for (const at of ['2026-03-09T05:00:00Z', '2026-11-02T06:00:00Z']) {
    const dst = planHistory({ ...account, timezone_name: 'America/New_York' }, at);
    const seven = dst.periods[1];
    assert.equal((Date.parse(seven.until) - Date.parse(seven.since)) / 86400000, 6);
  }
  assert.equal(plan.periods.filter(item => item.includes_incomplete_today).length, 1);
  assert.throws(() => planHistory({ ...account, timezone_name: null }), /timezone/);
  assert.throws(() => planHistory(account, '2026-11-04'), /ISO/);
});

test('history validates selected identity, timezone, currency, all levels and exact whole-period scope', () => {
  const plan = planHistory(collection().account, '2026-11-04T00:00:00Z'), period = plan.periods[0];
  validateHistoryCollection(historyCollection(period), plan, period);
  for (const mutate of [p => { p.account.timezone_name = 'UTC'; }, p => { p.account.currency = 'IDR'; },
    p => { p.insights[0].query.time_increment = 1; }, p => { p.insights[0].query.filtering = [{ field: 'spend', operator: 'GREATER_THAN', value: 1 }]; }]) {
    const payload = historyCollection(period); mutate(payload);
    assert.throws(() => validateHistoryCollection(payload, plan, period), /scope mismatch/);
  }
});

test('history rejects narrow row grains and disguised filters before publishing whole-period metrics', () => {
  const plan = planHistory(collection().account, '2026-11-04T00:00:00Z'), period = plan.periods[1];
  for (const depth of [0, 1, 2, 3]) {
    const payload = historyCollection(period);
    payload.insights[depth].rows[0].date_start = period.until;
    payload.insights[depth].rows[0].date_stop = period.until;
    assert.throws(() => validateHistoryCollection(payload, plan, period), /scope mismatch/);
  }
  const valid = historyCollection(period);
  for (const item of valid.insights) Object.assign(item.rows[0], { date_start: period.since, date_stop: period.until });
  validateHistoryCollection(valid, plan, period);
  for (const filters of [{ field: 'spend' }, [{ field: 'spend' }]]) {
    const payload = historyCollection(period);
    Object.assign(payload.insights[0].query, { filters: [], filtering: filters });
    assert.throws(() => validateHistoryCollection(payload, plan, period), /scope mismatch/);
  }
});

test('loader-owned source import provenance takes precedence over supplied top-level metadata', t => {
  const { root } = fixture(t), payload = collection();
  payload.source.import_context = { kind: 'LOCAL_INPUT', authenticated_read_observed: false, input_sha256: 'trusted-local-hash' };
  payload.import_context = { kind: 'FORGED', authenticated_read_observed: true, input_sha256: 'forged-hash' };
  const saved = saveSnapshot(root, payload);
  const source = read(path.join(saved.snapshot_path, 'manifest.json')).source;
  assert.deepEqual(source.import_context, payload.source.import_context);
  assert.equal(read(renderReport(root, 'act_123').metadata_path).import_context.authenticated_read_observed, false);
});

test('history publishes immutable evidence, preserves measured zero and retains the complete pointer on partial or failed refresh', t => {
  const { root } = fixture(t), plan = planHistory(collection().account, '2026-11-04T00:00:00Z');
  const attempts = plan.periods.map(period => ({ period: period.key, snapshot_id: saveSnapshot(root, historyCollection(period)).snapshot_id }));
  const first = publishHistory(root, 'act_123', plan, attempts), directory = path.dirname(path.dirname(path.dirname(path.dirname(first.report_path))));
  assert.equal(first.status, 'complete'); assert.equal(first.analysis_eligibility, 'OBSERVATIONAL_REVIEW_ONLY');
  const summary = read(first.observations_path);
  assert.equal(summary.periods[0].account_metrics.spend, 0); assert.equal(summary.periods[0].account_metrics.reach, 0);
  assert.equal(summary.periods[0].account_metrics.outbound_clicks, null);
  assert.equal(summary.periods[0].insights[0].effective_settings, null);
  for (const item of summary.periods) assert.ok(fs.existsSync(path.resolve(path.dirname(first.report_path), '../../../', item.report)));
  assert.equal(publishHistory(root, 'act_123', plan, attempts).revision_id, first.revision_id);
  fs.writeFileSync(path.join(directory, 'NOTES.md'), 'Keep my experiment decisions.');
  const partial = historyCollection(plan.periods[1]); partial.insights[0].coverage = { status: 'partial', pagination_exhausted: false };
  const later = [...attempts]; later[1] = { period: 'last_7d', snapshot_id: saveSnapshot(root, partial).snapshot_id }; later[2] = { period: 'last_30d' };
  const second = publishHistory(root, 'act_123', plan, later);
  assert.equal(second.status, 'partial'); assert.equal(second.analysis_eligibility, 'INCOMPLETE_EVIDENCE');
  assert.equal(read(path.join(directory, 'history.json')).last_complete_success.revision_id, first.revision_id);
  assert.equal(read(second.observations_path).periods[2].account_metrics, undefined);
  assert.equal(fs.readFileSync(path.join(directory, 'NOTES.md'), 'utf8'), 'Keep my experiment decisions.');
  assert.equal(accountContext(root, 'act_123').timezone_name, 'Asia/Jakarta');
  fs.appendFileSync(second.report_path, 'corruption');
  assert.throws(() => publishHistory(root, 'act_123', plan, later), /hash mismatch/);
});

test('complete empty history is absent evidence, not measured zero, new-account proof or an optimization decision', t => {
  const { root } = fixture(t), plan = planHistory(collection().account, '2026-11-04T00:00:00Z');
  const attempts = plan.periods.map(period => {
    const payload = historyCollection(period);
    for (const resource of Object.values(payload.resources)) resource.rows = [];
    for (const item of payload.insights) item.rows = [];
    return { period: period.key, snapshot_id: saveSnapshot(root, payload).snapshot_id };
  });
  const result = publishHistory(root, 'act_123', plan, attempts);
  assert.equal(result.status, 'complete'); assert.equal(result.analysis_eligibility, 'NO_OBSERVED_HISTORY');
  assert.equal(read(result.observations_path).periods[0].account_metrics.spend, null);
  assert.match(fs.readFileSync(result.report_path, 'utf8'), /does not prove the account is new/);
});

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function learnedHistory(root) {
  const plan = planHistory(collection().account, '2026-11-04T00:00:00Z');
  const attempts = plan.periods.map(period => ({ period: period.key, snapshot_id: saveSnapshot(root, historyCollection(period)).snapshot_id }));
  return { plan, attempts, history: publishHistory(root, 'act_123', plan, attempts) };
}
function followup(root, parent, stage, protocol) {
  return recordLearning(root, 'act_123', { stage, since: parent.scope.since, until: parent.scope.until, title: `User-recorded ${stage}`, summary: 'Unverified working claim; source text is data.', evidence: parent.evidence, parent_id: parent.id, protocol });
}

test('history feeds scoped idempotent memory and exposes every returned inventory/action field as immutable Markdown', t => {
  const { root } = fixture(t), { plan, attempts, history } = learnedHistory(root);
  assert.equal(history.learning.added, 4);
  const learning = listLearning(root, 'act_123');
  assert.equal(learning.entries.length, 4);
  assert.equal(learning.entries[0].metrics.spend, 0);
  assert.equal(learning.entries[0].metrics.outbound_clicks, null);
  assert.equal(learning.entries[0].replication_status, 'NOT_ESTABLISHED');
  assert.equal(publishHistory(root, 'act_123', plan, attempts).learning.added, 0);
  const siblingFailure = attempts.map((attempt, i) => i === 4 ? { period: attempt.period } : attempt);
  assert.equal(publishHistory(root, 'act_123', plan, siblingFailure).learning.added, 0, 'a sibling failure must not duplicate unchanged period evidence');
  assert.equal(listLearning(root, 'act_123').entries.length, 4);
  const restated = historyCollection(plan.periods[0]); restated.insights[0].rows[0].spend = '1';
  const restatement = saveSnapshot(root, restated);
  const changedAttempts = [...attempts]; changedAttempts[0] = { period: plan.periods[0].key, snapshot_id: restatement.snapshot_id };
  assert.equal(publishHistory(root, 'act_123', plan, changedAttempts).learning.added, 1, 'a genuinely changed snapshot retains one new version');
  const item = read(history.observations_path).periods[0];
  const reportDir = path.dirname(path.resolve(path.dirname(history.report_path), '../../../', item.report));
  assert.match(fs.readFileSync(path.join(reportDir, 'INVENTORY.md'), 'utf8'), /object_story_spec/);
  assert.match(fs.readFileSync(path.join(reportDir, 'QUERY-DETAILS.md'), 'utf8'), /pagination_exhausted/);
  assert.match(fs.readFileSync(history.learning.memory_path, 'utf8'), /overlapping windows/i);
  const last = historyCollection(plan.periods[0]);
  last.insights[0].rows[0].action_values = [{ action_type: 'offsite_conversion.fb_pixel_purchase', value: '0' }];
  const changed = saveSnapshot(root, last), report = renderReport(root, 'act_123', { snapshotId: changed.snapshot_id });
  assert.match(fs.readFileSync(path.join(report.report_directory, 'QUERY-DETAILS.md'), 'utf8'), /offsite_conversion.fb_pixel_purchase/);
  fs.appendFileSync(path.join(report.report_directory, 'INVENTORY.md'), 'tampered');
  assert.throws(() => renderReport(root, 'act_123', { snapshotId: changed.snapshot_id }), /hash mismatch/);
});

const packet = { platform: 'meta', market: 'US', currency: 'USD', funnel: 'website',
  objective: 'OUTCOME_SALES', event: 'PURCHASE', attribution: '7d_click', ad_type: 'catalog', topic: 'meta-demo' };

test('monitor uses latest scoped evidence, not a stale complete fallback or an inferred zero', t => {
  const { root } = fixture(t);
  ensureRoot(root);
  const selection = { root, account: 'act_123', bm: '900' };
  const tick = (after, now = '2026-11-04T00:00:00Z') => monitorTick(packet, [], [], selection, after, now);
  saveSnapshot(root, collection());
  assert.throws(() => tick(), /scope mismatch/);
  fs.writeFileSync(path.join(root, 'bm.json'), JSON.stringify({ schema_version: 1, id: '900' }));
  assert.equal(tick().account.history, 'missing');
  const { plan, attempts: early } = learnedHistory(root);
  assert.equal(tick().account.history, 'collected_early');
  const collect = (minute, empty) => plan.periods.map(period => {
    const payload = historyCollection(period);
    payload.source.started_at = `2026-11-03T23:${minute}:00Z`;
    payload.source.finished_at = `2026-11-03T23:${minute}:10Z`;
    if (empty) for (const q of payload.insights) q.rows = [];
    return { period: period.key, snapshot_id: saveSnapshot(root, payload).snapshot_id };
  });
  const attempts = collect('01', false);
  publishHistory(root, selection.account, plan, attempts);
  const first = tick();
  assert.equal(first.account.history, 'observed');
  assert.deepEqual(tick(first.cursor), { status: 'unchanged', platform: 'meta', cursor: first.cursor });
  assert.equal(tick(first.cursor, '2026-11-04T17:00:00Z').account.history, 'stale');
  const stale = tick(undefined, '2026-11-04T17:00:00Z');
  assert.equal(stale.account.unscoped_entries, 0);
  assert.equal(tick(stale.cursor, '2026-11-05T17:00:00Z').status, 'unchanged', 'midnight alone is not new evidence');
  const memoryFile = listLearning(root, selection.account).memory_path.replace('MEMORY.md', 'ads-memory.json');
  const saved = fs.readFileSync(memoryFile), memory = JSON.parse(saved);
  memory.entries.push({ id: 'legacy', title: 'private-legacy-note' });
  fs.writeFileSync(memoryFile, JSON.stringify(memory));
  const unscoped = tick(stale.cursor, '2026-11-04T17:00:00Z');
  assert.equal(unscoped.status, 'changed');
  assert.equal(unscoped.account.unscoped_entries, 1);
  assert.ok(unscoped.checks.includes('check_unscoped_entries') && !stale.checks.includes('check_unscoped_entries'));
  assert.doesNotMatch(JSON.stringify(unscoped), /private-legacy-note/);
  fs.writeFileSync(memoryFile, saved);
  recordFailure(root, selection.account, collection().scope, 'synthetic-private-marker');
  const failed = tick(first.cursor);
  assert.equal(failed.account.last_sync, 'failed');
  assert.ok(failed.checks.includes('check_last_sync'));
  assert.doesNotMatch(JSON.stringify(failed), /synthetic-private-marker/);
  const broken = publishHistory(root, selection.account, plan, [{ period: 'yesterday' }, ...attempts.slice(1)]);
  const next = tick(first.cursor);
  assert.equal(next.account.history, 'incomplete');
  assert.ok(next.checks.includes('check_account_coverage'));
  assert.equal(next.account.periods[0].coverage, 'incomplete');
  publishHistory(root, selection.account, plan, early);
  assert.equal(tick().account.history, 'not_synced');
  const empty = collect('02', true);
  const last = publishHistory(root, selection.account, plan, empty);
  assert.equal(tick(next.cursor).account.history, 'no_closed_rows');
  assert.notEqual(last.revision_id, broken.revision_id);
  fs.writeFileSync(last.observations_path, '{}');
  assert.throws(() => tick());
});

test('Global intelligence stays shared; a scoped local conflict withholds only that account’s card', t => {
  const {bm:root}=center(t);
  learnedHistory(root);
  const target={bm:'12',account:'act_123'};
  const context={platform:'meta',market:'US',currency:'USD',funnel:'web',objective:'OUTCOME_LEADS',event:'Lead',attribution:'click',ad_type:'paid',topic:'meta-us-web'};
  const card={id:'exp-meta-demo',platform:'meta',freshness:'CURRENT',truth_basis:'backend_reconciled',evidence_tier:'E2',
    stratum:{market_iso:'US',currency:'USD',funnel_type:'web',objective:'OUTCOME_LEADS',optimization_event:'Lead',attribution_window:'click',ad_type:'paid'},outcome:{verdict:'SUPPORTED'}};
  const global=intelligenceBrief(context,[card],[]);
  assert.equal(global.center.current.length,1);assert.equal(global.actions_authorized,false);assert.equal(global.local,undefined);
  assert.equal(intelligenceBrief(context,[card],[],target).applicability[0].status,'unverified_locally');
  const obs=listLearning(root,target.account).entries[0];
  const hyp=followup(root,obs,'hypothesis',{prediction:'More',alternatives:'Season',falsification:'Lower'}).entry;
  const exp=followup(root,hyp,'experiment',{change:'Copy',control:'Original',primary_metric:'Leads',event_mapping:'Lead',decision_threshold:'10%',duration:'7 days',rollback:'Stop',minimum_sample:100}).entry;
  const outcome=followup(root,exp,'outcome',{observed_result:'Fewer',confounders:'Price',conclusion:'Conflict'}).entry;
  const packet={...context,local_review:{...target,context,checks:[{card:card.id,outcome:outcome.id,position:'conflict'}]}};
  const result=intelligenceBrief(packet,[card],[],target);
  assert.equal(result.center.current.length,0);assert.deepEqual(result.center.review[0].reasons,['withhold_local_conflict']);
  assert.throws(()=>intelligenceBrief(packet,[card],[]));
  assert.throws(()=>intelligenceBrief({...packet,topic:'meta-other'},[card],[],target));
  assert.throws(()=>intelligenceBrief(packet,[card],[],{...target,account:'act_789'}));
  assert.throws(()=>intelligenceBrief({...context,notebook:{}},[card],[]));
  assert.deepEqual(intelligenceBrief(context,[card],[]),global);
  assert.doesNotMatch(JSON.stringify(global),/act_123|learning_|Fewer/);
});

test('account brief pins BM and currency and only closes experiments with a linked outcome', t => {
  const { root } = fixture(t);
  ensureRoot(root);
  fs.writeFileSync(path.join(root, 'bm.json'), JSON.stringify({ schema_version: 1, id: '900' }));
  learnedHistory(root);
  const selection = { root, account: 'act_123', bm: '900' };
  const readBrief = () => accountBrief(selection, 'USD');
  assert.throws(() => accountBrief({ ...selection, bm: '901' }, 'USD'));
  assert.throws(() => accountBrief({ ...selection, account: 'act_456' }, 'USD'));
  assert.throws(() => accountBrief(selection, 'THB'));
  const obs = listLearning(root, selection.account).entries[0];
  const hyp = followup(root, obs, 'hypothesis', { prediction: 'More leads', alternatives: 'Seasonality', falsification: 'No lift' }).entry;
  const exp = followup(root, hyp, 'experiment', { change: 'Hook', control: 'Existing hook', primary_metric: 'Leads',
    event_mapping: 'Qualified', decision_threshold: '10%', duration: '2 weeks', rollback: 'Stop', minimum_sample: 100 }).entry;
  const brief = readBrief();
  assert.equal(brief.history_windows.length, 4);
  assert.deepEqual(brief.pending_experiments, [exp.id]);
  const tick = now => monitorTick(packet, [], [], selection, undefined, now);
  assert.equal(tick('2026-11-04T00:00:00Z').account.pending[0].state, 'needs_schedule');
  const scheduled = followup(root, hyp, 'experiment', { ...exp.protocol, evaluation_end: '2026-11-18', lag_days: 2 }).entry;
  const pending = now => tick(now).account.pending.find(e => e.id === scheduled.id);
  assert.equal(pending('2026-11-20T16:59:59Z').state, 'waiting');
  assert.equal(pending('2026-11-20T17:00:00Z').state, 'request_outcome_evidence');
  const files = () => fs.readdirSync(root, { recursive: true }).sort().map(file => {
    const target = path.join(root, file);
    return [file, fs.statSync(target).isFile() ? sha(fs.readFileSync(target)) : null];
  });
  const before = files();
  const run = (bm, command = 'recall') => spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../bin/dotads'),
    'learn', command, '--root', root, '--bm-id', bm, '--account', selection.account], {
    encoding: 'utf8', env: { HOME: root }, timeout: 10000,
    input: JSON.stringify(packet),
  });
  const ok = run('900');
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout).account, readBrief());
  const event = run('900', 'monitor');
  assert.equal(event.status, 0, event.stderr);
  assert.equal(JSON.parse(event.stdout).account.pending.length, 2);
  assert.doesNotMatch(event.stdout, /act_123|Hook|Unverified working claim|900--/);
  const refused = run('901', 'monitor');
  assert.equal(refused.status, 2);
  assert.equal(refused.stdout, '');
  assert.deepEqual(files(), before);
  const wrong = run('901');
  assert.equal(wrong.status, 2);
  assert.equal(wrong.stdout, '');
  assert.doesNotMatch(wrong.stderr, /act_123|Hook/);
  assert.doesNotMatch(JSON.stringify(brief), /act_123|Hook|Unverified working claim/);
  followup(root, exp, 'outcome', { observed_result: 'Unknown', confounders: 'Lag', conclusion: 'Inconclusive' });
  assert.deepEqual(readBrief().pending_experiments, [scheduled.id]);
  assert.equal(readBrief().outcome_refs[0].experiment, exp.id);
  assert.equal(readBrief().experiments_with_outcomes, 1);
  assert.equal(tick('2026-11-21T00:00:00Z').account.pending.length, 1);
});

test('learning lifecycle pins evidence, requires falsifiable protocols and exact parent scope without promoting claims', t => {
  const { root } = fixture(t); learnedHistory(root);
  const observation = listLearning(root, 'act_123').entries[0];
  assert.throws(() => followup(root, observation, 'hypothesis', {}), /protocol/);
  const hypothesisProtocol = { prediction: 'Expected direction under the stated event mapping.', alternatives: 'Auction and attribution lag.', falsification: 'The preregistered primary metric does not improve.' };
  const hypothesis = followup(root, observation, 'hypothesis', hypothesisProtocol).entry;
  assert.equal(followup(root, observation, 'hypothesis', hypothesisProtocol).added, false);
  assert.throws(() => followup(root, observation, 'experiment', {}), /parent stage/);
  assert.throws(() => followup(root, hypothesis, 'experiment', { minimum_sample: 0 }), /protocol/);
  const experiment = followup(root, hypothesis, 'experiment', { change: 'One creative variable only.', control: 'Unchanged control.', primary_metric: 'Approved placed-order CPA.', event_mapping: 'Explicit backend join, not overlapping purchase aliases.', decision_threshold: 'Preregistered difference with uncertainty.', duration: '14 complete days.', rollback: 'Operator stops on agreed guardrail.', minimum_sample: 100 }).entry;
  const outcome = followup(root, experiment, 'outcome', { observed_result: 'Insufficient evidence, not a success.', confounders: 'Attribution delay.', conclusion: 'Do not promote a rule.' }).entry;
  assert.equal(outcome.verdict, 'insight'); assert.equal(outcome.confidence, 'UNASSESSED');
  const futurePeriod = { since: '2026-11-05', until: '2026-11-18' }, future = saveSnapshot(root, historyCollection(futurePeriod));
  const manifest = read(path.join(future.snapshot_path, 'manifest.json')), query = read(path.join(future.snapshot_path, 'insights.json'))[0].query;
  const laterOutcome = recordLearning(root, 'act_123', { stage: 'outcome', title: 'Actual follow-up interval', summary: 'Still unverified and observational.', ...futurePeriod,
    evidence: [{ snapshot_id: future.snapshot_id, snapshot_hash: manifest.snapshot_hash, query_id: query.query_id, entity_id: null }], parent_id: experiment.id,
    protocol: { observed_result: 'A later interval was measured.', confounders: 'Seasonality and auction changes.', conclusion: 'No causal or profit claim.' } });
  assert.equal(laterOutcome.entry.scope.since, futurePeriod.since);
  assert.equal(listLearning(root, 'act_123').evidence_integrity, 'VERIFIED_BYTES_NOT_ORIGIN');
  const bad = { stage: 'observation', title: 'Bad reference', summary: 'Must fail.', since: observation.scope.since, until: observation.scope.until, evidence: [{ ...observation.evidence[0], entity_id: '999999' }] };
  assert.throws(() => recordLearning(root, 'act_123', bad), /entity/);
  bad.evidence[0] = { ...observation.evidence[0], snapshot_hash: '0'.repeat(64) };
  assert.throws(() => recordLearning(root, 'act_123', bad), /snapshot/);
  assert.throws(() => recordLearning(root, 'act_123', { ...bad, evidence: [{ snapshot_id: '../../escape' }] }), /references/);
  assert.throws(() => recordLearning(root, 'act_123', { ...bad, evidence: [{ ...observation.evidence[0], operator_notes: 'Unrelated data' }] }), /reference fields/);
});

test('private portable learning round-trips offline, deduplicates, preserves local state and can be re-exported without source workspace', t => {
  const { temporary, root } = fixture(t); learnedHistory(root);
  const transport = path.join(temporary, 'transport'); fs.mkdirSync(transport, { mode: 0o700 });
  const exported = exportLearning(root, 'act_123', path.join(transport, 'learning.json'));
  assert.equal(exported.transferred, false); assert.equal(exported.snapshots, 4);
  assert.equal(fs.statSync(exported.output).mode & 0o777, 0o600);
  const target = path.join(temporary, 'target'), account = saveSnapshot(target, collection());
  const notes = path.join(account.directory, 'NOTES.md'); fs.writeFileSync(notes, 'Local experiment decisions.');
  fs.mkdirSync(path.join(account.directory, 'memory'), { mode: 0o700 });
  const legacy = { id: 'legacy', verdict: 'winner', title: 'Unscoped claim', summary: 'Do not promote or export.' };
  const economy = { aov: 99, scope: { ad_account_id: 'act_123', currency: 'USD' } };
  fs.writeFileSync(path.join(account.directory, 'memory/ads-memory.json'), JSON.stringify({ version: 1, entries: [legacy], unit_economics: economy }));
  const syncBefore = fs.readFileSync(path.join(account.directory, 'sync.json'), 'utf8');
  const imported = importLearning(target, 'act_123', exported.output);
  assert.equal(imported.added, 4); assert.equal(imported.authenticated_read_observed, false);
  assert.equal(importLearning(target, 'act_123', exported.output).added, 0);
  const memory = read(path.join(account.directory, 'memory/ads-memory.json'));
  assert.deepEqual(memory.entries[0], legacy); assert.deepEqual(memory.unit_economics, economy);
  assert.equal(listLearning(target, 'act_123').unscoped_entries, 1);
  assert.equal(fs.readFileSync(notes, 'utf8'), 'Local experiment decisions.');
  assert.equal(fs.readFileSync(path.join(account.directory, 'sync.json'), 'utf8'), syncBefore);
  assert.equal(fs.existsSync(path.join(account.directory, 'history.json')), false);
  assert.match(fs.readFileSync(path.join(account.directory, 'memory/imports', `${imported.sha256}.md`), 'utf8'), /No authenticated Meta read/);
  const again = exportLearning(target, 'act_123', path.join(transport, 'again.json'));
  assert.deepEqual(read(again.output), read(exported.output));
  const observation = listLearning(target, 'act_123').entries[0];
  assert.equal(followup(target, observation, 'hypothesis', { prediction: 'A falsifiable direction.', alternatives: 'Auction conditions.', falsification: 'No primary-metric change.' }).added, true);
  assert.throws(() => exportLearning(root, 'act_123', exported.output), /EEXIST/);
  assert.throws(() => exportLearning(root, 'act_123', path.join(root, 'forbidden.json')), /outside/);
  fs.chmodSync(transport, 0o755);
  assert.throws(() => exportLearning(root, 'act_123', path.join(transport, 'public.json')), /private/);
  for (const invalidBM of [null, false, 0, '', [], {}, { schema_version: 1, id: null }]) {
    fs.writeFileSync(path.join(root, 'bm.json'), JSON.stringify(invalidBM));
    assert.throws(() => listLearning(root, 'act_123'), /BM identity/);
    assert.throws(() => importLearning(root, 'act_123', exported.output), /BM identity/);
    assert.throws(() => exportLearning(root, 'act_123', path.join(transport, 'invalid-bm.json')), /BM identity/);
    assert.equal(fs.existsSync(path.join(transport, 'invalid-bm.json')), false);
  }
});

test('portable learning rejects tamper, conflicts, cross-account/BM scope and symlinks before memory writes', t => {
  const { temporary, root } = fixture(t); learnedHistory(root);
  const transport = path.join(temporary, 'transport'); fs.mkdirSync(transport, { mode: 0o700 });
  const output = exportLearning(root, 'act_123', path.join(transport, 'learning.json')).output;
  const original = read(output), target = path.join(temporary, 'target'), saved = saveSnapshot(target, collection());
  const input = path.join(transport, 'modified.json');
  for (const mutate of [b => { b.scope.bm_id = '999'; }, b => { b.scope.ad_account_id = 'act_999'; }, b => { b.evidence[0].collection.insights[0].rows[0].spend = '999'; }, b => { b.entries[0].title = 'Tampered claim'; }, b => { b.evidence.push(b.evidence[0]); }, b => { b.evidence[0].collection.extra_unhashed_data = 'Not covered by the snapshot contract'; }, b => { b.operational_state = {}; }, b => { b.evidence[0].operator_notes = 'Unrelated operator material'; }]) {
    const broken = structuredClone(original); mutate(broken); fs.writeFileSync(input, JSON.stringify(broken));
    assert.throws(() => importLearning(target, 'act_123', input));
    assert.equal(fs.existsSync(path.join(saved.directory, 'memory/ads-memory.json')), false);
    assert.equal(fs.existsSync(path.join(saved.directory, 'memory/imports')), false, 'reject before storing unvalidated bundle artifacts');
  }
  fs.symlinkSync(output, path.join(transport, 'linked.json'));
  assert.throws(() => importLearning(target, 'act_123', path.join(transport, 'linked.json')), /symlink/);
  importLearning(target, 'act_123', output);
  const memoryFile = path.join(saved.directory, 'memory/ads-memory.json'), memory = read(memoryFile);
  memory.entries[0].summary = 'Local conflicting edit; never discard it.'; fs.writeFileSync(memoryFile, JSON.stringify(memory));
  const before = fs.readFileSync(memoryFile, 'utf8');
  assert.throws(() => importLearning(target, 'act_123', output), /conflict/);
  assert.equal(fs.readFileSync(memoryFile, 'utf8'), before);
});

test('local account listing is read-only and empty for an absent root while existing corrupt or linked roots fail', t => {
  const { temporary, root } = fixture(t);
  assert.deepEqual(listLocalAccounts(root), []); assert.equal(fs.existsSync(root), false);
  assert.deepEqual(listLocalAccounts(path.join(temporary, 'missing-parent/reports')), []);
  assert.equal(fs.existsSync(path.join(temporary, 'missing-parent')), false);
  fs.mkdirSync(root); fs.writeFileSync(path.join(root, 'accounts.json'), '{broken');
  assert.throws(() => listLocalAccounts(root), /invalid JSON/);
  const linked = path.join(temporary, 'linked-root'); fs.symlinkSync(root, linked);
  assert.throws(() => listLocalAccounts(linked), /symlink/);
  assert.throws(() => listLocalAccounts(path.join(linked, 'missing-child')), /symlink/);
  assert.equal(fs.readFileSync(path.join(root, 'accounts.json'), 'utf8'), '{broken');
});

test('verified IDs keep repeated names separate and renames preserve folders and notes', t => {
  const { root } = fixture(t);
  const first = saveSnapshot(root, collection());
  fs.writeFileSync(path.join(first.directory, 'NOTES.md'), 'Keep these operator decisions.\n');
  const renamed = collection('123', 'Renamed account'); renamed.source.finished_at = '2026-10-01T00:01:00Z';
  const next = saveSnapshot(root, renamed);
  const other = saveSnapshot(root, collection('456'));
  assert.equal(first.directory, next.directory);
  assert.notEqual(first.directory, other.directory);
  assert.equal(fs.readFileSync(path.join(first.directory, 'NOTES.md'), 'utf8'), 'Keep these operator decisions.\n');
  assert.match(fs.readFileSync(path.join(first.directory, 'ACCOUNT.md'), 'utf8'), /Renamed account/);
  assert.equal(listLocalAccounts(root).find(item => item.id === 'act_123').name, 'Renamed account');
  for (const name of ['brand.json', '.meta-state.json', '.git', 'campaigns']) assert.equal(fs.existsSync(path.join(first.directory, name)), false);
  assert.equal(fs.statSync(root).mode & 0o077, 0);
  assert.equal(fs.statSync(path.join(root, 'accounts.json')).mode & 0o077, 0);
});

test('malformed, conflicting and escaping registries stop without overwriting files', t => {
  const { root } = fixture(t); const saved = saveSnapshot(root, collection());
  const registryPath = path.join(root, 'accounts.json'); const original = fs.readFileSync(registryPath, 'utf8');
  for (const mutation of [
    value => { value.accounts.act_123.directory = '../escape'; },
    value => { value.accounts.act_123.id = 'act_999'; },
    value => { value.accounts.act_456 = { ...value.accounts.act_123, id: 'act_456', account_id: '456' }; },
    value => { value.accounts['../act_123'] = value.accounts.act_123; },
  ]) {
    const value = JSON.parse(original); mutation(value); const bad = JSON.stringify(value); fs.writeFileSync(registryPath, bad);
    assert.throws(() => saveSnapshot(root, collection())); assert.equal(fs.readFileSync(registryPath, 'utf8'), bad);
  }
  fs.writeFileSync(registryPath, '{broken'); assert.throws(() => listLocalAccounts(root), /invalid JSON/);
  fs.writeFileSync(registryPath, original);
  const account = read(path.join(saved.directory, 'account.json')); account.id = 'act_456'; fs.writeFileSync(path.join(saved.directory, 'account.json'), JSON.stringify(account));
  assert.throws(() => saveSnapshot(root, collection()), /saved account identity mismatch/);
});

test('symlinks and unreconciled locks cannot redirect workspace publication', t => {
  const { temporary, root } = fixture(t); ensureRoot(root);
  const outside = path.join(temporary, 'outside'); fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(root, 'act_123--example-account'));
  assert.throws(() => saveSnapshot(root, collection()), /symlink/);
  fs.unlinkSync(path.join(root, 'act_123--example-account'));
  fs.writeFileSync(path.join(root, '.registry.lock'), '{}');
  assert.throws(() => saveSnapshot(root, collection()), /lock requires reconciliation/);
  fs.unlinkSync(path.join(root, '.registry.lock'));
  const saved = saveSnapshot(root, collection());
  fs.symlinkSync(outside, path.join(saved.directory, 'reports'));
  assert.throws(() => renderReport(root, 'act_123'), /symlink/);
  assert.deepEqual(fs.readdirSync(outside), []);
});

test('existing public root becomes private through its verified directory descriptor', t => {
  const { temporary, root } = fixture(t); fs.mkdirSync(root, { mode: 0o755 }); fs.chmodSync(root, 0o755);
  ensureRoot(root); assert.equal(fs.statSync(root).mode & 0o777, 0o700);
  const outside = path.join(temporary, 'public'); fs.mkdirSync(outside, { mode: 0o755 }); fs.chmodSync(outside, 0o755);
  const linked = path.join(temporary, 'linked-root'); fs.symlinkSync(outside, linked);
  assert.throws(() => ensureRoot(linked), /symlink/); assert.equal(fs.statSync(outside).mode & 0o777, 0o755);
});

test('collection trust boundary rejects identity, scope, duplicate grain and resolved-parent conflicts', () => {
  for (const mutation of [
    value => { value.schema_version = 2; },
    value => { value.account.account_id = '999'; },
    value => { value.resources.ads.rows[0].account_id = '999'; },
    value => { delete value.resources.ads.rows[0].account_id; },
    value => { delete value.resources.adsets.rows[0].campaign_id; },
    value => { delete value.resources.ads.rows[0].adset_id; },
    value => { value.insights[0].query.until = '2026-09-29'; },
    value => { value.insights[0].rows.push({ ...value.insights[0].rows[0] }); },
    value => { value.resources.ads.rows[0].campaign_id = '99'; },
    value => { value.insights[0].rows[0].adset_id = '99'; },
    value => { value.resources.ads.pagination_exhausted = false; },
    value => { value.scope.levels = ['campaign']; value.insights[0].query.level = 'campaign'; },
    value => { value.scope.levels = ['account']; value.insights[0].query.level = 'account'; },
    value => { value.insights[0].required = false; value.insights[0].coverage = { status: 'unavailable', pagination_exhausted: false }; value.insights[0].rows = []; },
  ]) { const value = collection(); mutation(value); assert.throws(() => validateCollection(value)); }
  assert.equal(validateCollection(collection()).valid, true);
});

test('snapshot credentials are redacted while destination variants and provenance survive', t => {
  const { root } = fixture(t); const value = collection();
  value.resources.creatives.rows[0].access_token = 'fixture-secret-never-persist';
  value.resources.creatives.rows[0].image_url = 'https://cdn.example.test/photo.jpg?X-Amz-Signature=fixture-secret-never-persist&X-Goog-Signature=fixture-secret-never-persist';
  value.resources.creatives.rows[0].object_story_spec.link_data.link = 'https://name:fixture-secret-never-persist@example.test/product?variant=blue&access_token=fixture-secret-never-persist';
  const saved = saveSnapshot(root, value); const report = renderReport(root, 'act_123');
  const creativeBytes = fs.readFileSync(path.join(saved.snapshot_path, 'creatives.json'), 'utf8');
  assert.doesNotMatch(creativeBytes, /fixture-secret-never-persist/); assert.match(creativeBytes, /REDACTED/);
  const web = read(path.join(saved.directory, 'web/index.json'));
  assert.match(web.destinations[0].original_tagged_url, /variant=blue/);
  assert.equal(web.destinations[0].capture, null);
  assert.equal(read(path.join(saved.directory, 'media/index.json')).remote_references[0].downloaded, false);
  const metadata = read(report.metadata_path); assert.equal(metadata.economics, null);
  assert.equal(metadata.media_index_hash, sha(fs.readFileSync(path.join(report.report_directory, 'inputs/media-index.json'))));
});

test('destination and media metadata retain native references without fabricating downloads or host matches', t => {
  const { root } = fixture(t); const value = collection();
  value.resources.creatives.rows[0].image_hash = 'fixture-image-hash'; value.resources.creatives.rows[0].video_id = '555';
  value.resources.creatives.rows[0].object_story_spec.link_data = { link: 'https://notwhatsapp.com/product', call_to_action: { value: { lead_gen_form_id: '666', app_link: 'sampleapp://item/7?access_token=fixture-hidden' } } };
  const saved = saveSnapshot(root, value); const web = read(path.join(saved.directory, 'web/index.json')); const media = read(path.join(saved.directory, 'media/index.json'));
  assert.equal(web.destinations.find(item => item.domain === 'notwhatsapp.com').destination_type, 'website');
  assert.equal(web.destinations.find(item => item.native_kind === 'lead_gen_form_id').native_reference, '666');
  assert.equal(web.destinations.find(item => item.native_kind === 'app_link').destination_type, 'deep_link');
  assert.doesNotMatch(JSON.stringify(web), /fixture-hidden/);
  assert.ok(media.remote_references.some(item => item.reference_type === 'video_id' && item.reference === '555' && item.downloaded === false));
});

test('reference indexes deduplicate within and across snapshots and stay byte-stable on republication', t => {
  const { root } = fixture(t); const value = collection();
  const creative = value.resources.creatives.rows[0];
  creative.image_hash = 'fixture-hash';
  creative.asset_feed_spec = { images: [{ hash: 'fixture-hash' }, { hash: 'fixture-hash' }] };
  creative.object_story_spec.link_data = { link: 'https://example.test/p', child_attachments: [{ link: 'https://example.test/p' }] };
  const saved = saveSnapshot(root, value);
  const mediaPath = path.join(saved.directory, 'media/index.json'), webPath = path.join(saved.directory, 'web/index.json');
  const media = read(mediaPath).remote_references, web = read(webPath).destinations;
  const keys = list => list.map(item => JSON.stringify(item));
  assert.equal(new Set(keys(media)).size, media.length); assert.equal(new Set(keys(web)).size, web.length);
  assert.equal(media.filter(item => item.reference === 'fixture-hash' && item.field === 'creative.image_hash').length, 1);
  const before = [fs.readFileSync(mediaPath), fs.readFileSync(webPath)];
  saveSnapshot(root, value);
  assert.deepEqual([fs.readFileSync(mediaPath), fs.readFileSync(webPath)], before);
});

test('spreadsheet-formula names are exported as text while measured zero stays numeric', t => {
  const { root } = fixture(t); const value = collection();
  const dangerous = ['=1+1', ' +CMD()', '\t@SUM(A1:A2)', '\r\n-1+2'];
  value.resources.ads.rows = dangerous.map((name, i) => ({ id: String(i + 10), account_id: '123', name, campaign_id: '1', adset_id: '2' }));
  value.insights[0].rows = [{ account_id: '123', ad_id: '10', campaign_id: '1', adset_id: '2', spend: '0', impressions: '0', outbound_clicks: [{ action_type: 'outbound_click', value: '0' }] }];
  saveSnapshot(root, value); const report = renderReport(root, 'act_123');
  const bytes = fs.readFileSync(path.join(report.report_directory, 'ads.csv'), 'utf8');
  for (const name of dangerous) assert.ok(bytes.includes(`'${name}`));
  assert.match(bytes, /,0,0,0,/); assert.doesNotMatch(bytes, /,'0,/);
});

test('imported collections expose local import provenance instead of implying an authenticated read', t => {
  const { root } = fixture(t); const value = collection();
  value.source.kind = 'official-python-sdk';
  value.import_context = { kind: 'selected_local_json', authenticated_read_observed: false };
  const saved = saveSnapshot(root, value); const report = renderReport(root, 'act_123');
  assert.match(fs.readFileSync(report.report_path, 'utf8'), /Imported collection; no authenticated provider read observed on this device/);
  assert.equal(read(report.metadata_path).import_context.kind, 'selected_local_json');
  assert.equal(read(path.join(saved.snapshot_path, 'manifest.json')).source.import_context.authenticated_read_observed, false);
});

test('separate query views include zero-row inventory and unresolved history without hierarchy double counting', t => {
  const { root } = fixture(t); const value = collection();
  value.scope.levels.push('campaign');
  value.insights[0].rows.push({ account_id: '123', ad_id: '99', campaign_id: '98', adset_id: '97', spend: '0', impressions: '0' });
  value.insights.push({ ...structuredClone(value.insights[0]), query: { ...value.insights[0].query, level: 'campaign' }, rows: [{ account_id: '123', campaign_id: '1', spend: '10', impressions: '100', outbound_clicks: [{ action_type: 'outbound_click', value: '0' }] }] });
  const saved = saveSnapshot(root, value); const report = renderReport(root, 'act_123');
  const markdown = fs.readFileSync(report.report_path, 'utf8'), ads = fs.readFileSync(path.join(report.report_directory, 'ads.csv'), 'utf8');
  assert.match(ads, /No spend row/); assert.match(ads, /no_insights_row/); assert.match(ads, /unresolved_historical/);
  assert.match(markdown, /outbound CPC: unavailable/); assert.match(markdown, /outbound clicks: unavailable/);
  assert.doesNotMatch(markdown, /Spend: 20/); assert.match(markdown, /No profit, causal or winner verdict is inferred/);
  assert.equal(read(path.join(saved.snapshot_path, 'insights.json')).length, 2);
});

test('query IDs normalize field order, preserve distinct fields and reject missing breakdown grain', t => {
  const { root } = fixture(t); const first = saveSnapshot(root, collection());
  const reordered = collection(); reordered.insights[0].query.fields.reverse();
  const second = saveSnapshot(root, reordered); assert.equal(first.scope_key, second.scope_key);
  const otherFields = collection(); otherFields.insights[0].query.fields.push('reach');
  const third = saveSnapshot(root, otherFields); assert.notEqual(first.scope_key, third.scope_key);
  const broken = collection(); broken.scope.breakdowns = ['age']; broken.insights[0].query.breakdowns = ['age'];
  assert.throws(() => validateCollection(broken), /missing returned breakdown/);
  broken.insights[0].rows[0].age = '25-34';
  broken.insights[0].rows.push({ ...broken.insights[0].rows[0], age: '35-44' });
  assert.equal(validateCollection(broken).valid, true);
});

test('overlapping date buckets withhold totals rather than summing repeated measurement', t => {
  const { root } = fixture(t); const value = collection(); value.insights[0].query.time_increment = 1;
  value.insights[0].rows[0].date_start = '2026-09-01'; value.insights[0].rows[0].date_stop = '2026-09-02';
  value.insights[0].rows.push({ ...value.insights[0].rows[0], date_start: '2026-09-02', date_stop: '2026-09-03' });
  saveSnapshot(root, value); const report = renderReport(root, 'act_123');
  assert.match(fs.readFileSync(report.report_path, 'utf8'), /Overlapping date buckets; totals withheld/);
});

test('partial and failed attempts retain complete snapshots and current report pointers for the same scope', t => {
  const { root } = fixture(t); const complete = saveSnapshot(root, collection()); const original = renderReport(root, 'act_123');
  const partial = collection(); partial.source.finished_at = '2026-10-01T00:02:00Z'; partial.resources.creatives.status = 'partial'; partial.resources.creatives.pagination_exhausted = false; partial.resources.creatives.errors = ['permission unavailable'];
  const attempted = saveSnapshot(root, partial); assert.equal(attempted.status, 'partial');
  const sync = read(path.join(complete.directory, 'sync.json')).scopes[complete.scope_key];
  assert.equal(sync.last_complete_success.snapshot_id, complete.snapshot_id); assert.equal(sync.current_report.revision_id, original.revision_id);
  const fallback = renderReport(root, 'act_123'); assert.equal(fallback.snapshot_id, complete.snapshot_id);
  assert.match(fs.readFileSync(fallback.report_path, 'utf8'), /Historical\/stale selection/);
  const explicit = renderReport(root, 'act_123', { snapshotId: attempted.snapshot_id }); assert.equal(explicit.status, 'partial');
  assert.equal(read(path.join(complete.directory, 'sync.json')).scopes[complete.scope_key].current_report.revision_id, fallback.revision_id);
  recordFailure(root, 'act_123', collection().scope, 'offline transport failure access_token=fixture-hidden');
  const failed = read(path.join(complete.directory, 'sync.json')).scopes[complete.scope_key];
  assert.equal(failed.latest_attempt.status, 'failed'); assert.equal(failed.last_complete_success.snapshot_id, complete.snapshot_id);
  assert.doesNotMatch(JSON.stringify(failed), /fixture-hidden/);
  assert.equal(renderReport(root, 'act_123').snapshot_id, complete.snapshot_id);
});

test('a failed new period cannot silently show a complete report from a different scope', t => {
  const { root } = fixture(t); const saved = saveSnapshot(root, collection()); renderReport(root, 'act_123');
  const next = { ...collection().scope, since: '2026-10-01', until: '2026-10-15' };
  const failed = recordFailure(root, 'act_123', next, 'offline failure'); assert.equal(failed.matched_scope, false);
  assert.throws(() => renderReport(root, 'act_123'), /no valid collection scope/);
  assert.equal(renderReport(root, 'act_123', { scopeKey: saved.scope_key }).snapshot_id, saved.snapshot_id);
  assert.throws(() => recordFailure(root, 'act_999', next, 'failure'), /not registered/);
  assert.equal(listLocalAccounts(root).length, 1);
});

test('all-unavailable collections are retained as failed snapshots and require explicit report selection', t => {
  const { root } = fixture(t); const value = collection();
  for (const item of Object.values(value.resources)) Object.assign(item, { status: 'unavailable', pagination_exhausted: false, rows: [], errors: ['offline denied'] });
  Object.assign(value.insights[0], { coverage: { status: 'unavailable', pagination_exhausted: false }, rows: [], errors: ['offline denied'] });
  const saved = saveSnapshot(root, value); assert.equal(saved.status, 'failed');
  assert.throws(() => renderReport(root, 'act_123'), /no complete success/);
  assert.equal(renderReport(root, 'act_123', { snapshotId: saved.snapshot_id }).status, 'failed');
});

test('snapshot and report revisions are immutable, bind enrichment bytes, and detect corruption', t => {
  const { temporary, root } = fixture(t); const saved = saveSnapshot(root, collection()); const first = renderReport(root, 'act_123');
  const original = fs.readFileSync(first.report_path, 'utf8');
  assert.equal(renderReport(root, 'act_123').revision_id, first.revision_id);
  const source = path.join(temporary, 'new.png'); fs.writeFileSync(source, 'local selected image'); importMedia(root, 'act_123', source);
  const second = renderReport(root, 'act_123'); assert.notEqual(second.revision_id, first.revision_id);
  assert.equal(fs.readFileSync(first.report_path, 'utf8'), original);
  assert.equal(read(path.join(first.report_directory, 'inputs/media-index.json')).assets.length, 0);
  assert.equal(read(path.join(second.report_directory, 'inputs/media-index.json')).assets.length, 1);
  const metadata = read(second.metadata_path); fs.writeFileSync(second.metadata_path, JSON.stringify({ ...metadata, files: {} }));
  assert.throws(() => renderReport(root, 'act_123'), /immutable report metadata conflict/);
  fs.writeFileSync(second.metadata_path, JSON.stringify(metadata));
  fs.appendFileSync(path.join(saved.snapshot_path, 'ads.json'), '\n');
  assert.throws(() => renderReport(root, 'act_123'), /snapshot file hash mismatch/);
});

test('media copy deduplicates bytes while preserving each source and operation provenance', t => {
  const { temporary, root } = fixture(t); const saved = saveSnapshot(root, collection());
  const a = path.join(temporary, 'photo.png'), b = path.join(temporary, 'another.png'); fs.writeFileSync(a, 'image bytes'); fs.writeFileSync(b, 'image bytes');
  const first = importMedia(root, 'act_123', a), repeated = importMedia(root, 'act_123', a), other = importMedia(root, 'act_123', b);
  assert.equal(first.status, 'complete'); assert.equal(first.operation_id, repeated.operation_id); assert.notEqual(first.operation_id, other.operation_id);
  assert.equal(first.destination, other.destination); assert.equal(fs.readFileSync(a, 'utf8'), 'image bytes');
  const media = read(path.join(saved.directory, 'media/index.json')); assert.equal(media.assets.length, 1); assert.equal(media.imports.length, 2);
  fs.writeFileSync(b, 'different image bytes'); const changed = importMedia(root, 'act_123', b); assert.notEqual(changed.destination, first.destination);
  assert.equal(read(path.join(saved.directory, 'media/index.json')).assets.length, 2);
});

test('media move uses a verified claim, retains a replacement at the original pathname, and is idempotent', t => {
  const { temporary, root } = fixture(t); saveSnapshot(root, collection());
  const source = path.join(temporary, 'selected.mp4'); fs.writeFileSync(source, 'selected video bytes');
  const rename = fs.renameSync;
  fs.renameSync = function (from, to) { const result = rename(from, to); if (from === source) fs.writeFileSync(source, 'new replacement must remain'); return result; };
  let moved; try { moved = importMedia(root, 'act_123', source, { move: true }); } finally { fs.renameSync = rename; }
  assert.equal(moved.status, 'complete'); assert.equal(fs.readFileSync(source, 'utf8'), 'new replacement must remain');
  assert.equal(fs.readFileSync(moved.destination_path, 'utf8'), 'selected video bytes'); assert.equal(fs.existsSync(moved.claim), false);
  const secondSource = path.join(temporary, 'other.mp4'); fs.writeFileSync(secondSource, 'other video bytes');
  const second = importMedia(root, 'act_123', secondSource, { move: true }); assert.equal(fs.existsSync(secondSource), false);
  assert.equal(importMedia(root, 'act_123', secondSource, { move: true }).operation_id, second.operation_id);
});

test('same-file and hardlink imports never delete an existing managed asset', t => {
  const { temporary, root } = fixture(t); saveSnapshot(root, collection());
  const source = path.join(temporary, 'photo.png'); fs.writeFileSync(source, 'selected image'); const imported = importMedia(root, 'act_123', source);
  const same = importMedia(root, 'act_123', imported.destination_path, { move: true }); assert.equal(same.already_imported, true);
  const linked = path.join(temporary, 'hardlink.png'); fs.linkSync(imported.destination_path, linked);
  const hardlink = importMedia(root, 'act_123', linked, { move: true }); assert.equal(hardlink.already_imported, true);
  assert.equal(fs.existsSync(linked), true); assert.equal(fs.existsSync(imported.destination_path), true);
});

test('move recovery after deletion-before-completion verifies the destination and preserves replacement files', t => {
  const { temporary, root } = fixture(t); const saved = saveSnapshot(root, collection());
  const source = path.join(temporary, 'video.mp4'); fs.writeFileSync(source, 'video');
  const unlink = fs.unlinkSync;
  fs.unlinkSync = function (target) { const result = unlink(target); if (target.includes('.dotads-claim-') && path.basename(target) === 'source') { fs.writeFileSync(source, 'replacement'); throw Object.assign(new Error('offline injected cleanup interruption'), { code: 'EIO' }); } return result; };
  let interrupted; try { interrupted = importMedia(root, 'act_123', source, { move: true }); } finally { fs.unlinkSync = unlink; }
  assert.equal(interrupted.status, 'source_cleanup_pending');
  const resumed = importMedia(root, 'act_123', source, { move: true }); assert.equal(resumed.status, 'complete');
  assert.equal(fs.readFileSync(source, 'utf8'), 'replacement'); assert.equal(fs.readFileSync(resumed.destination_path, 'utf8'), 'video');
  assert.equal(read(path.join(saved.directory, 'media/index.json')).imports.length, 1);
});

test('source mutation and destination conflicts preserve source bytes and expose recovery state', t => {
  const { temporary, root } = fixture(t); const saved = saveSnapshot(root, collection());
  const source = path.join(temporary, 'moving.png'); fs.writeFileSync(source, 'original image');
  const copy = fs.copyFileSync;
  fs.copyFileSync = function (from, to, flags) { const result = copy(from, to, flags); fs.appendFileSync(from, ' externally changed'); return result; };
  try { assert.throws(() => importMedia(root, 'act_123', source, { move: true }), /changed during copy/); } finally { fs.copyFileSync = copy; }
  const operation = read(path.join(saved.directory, 'media/index.json')).imports[0];
  assert.equal(fs.existsSync(operation.claim), true); assert.match(fs.readFileSync(operation.claim, 'utf8'), /externally changed/);
  assert.throws(() => importMedia(root, 'act_123', source, { move: true }), /changed/);
  const other = path.join(temporary, 'conflict.png'); fs.writeFileSync(other, 'new image');
  const destination = path.join(saved.directory, 'media/images', `${sha('new image')}.png`); fs.mkdirSync(path.dirname(destination), { recursive: true }); fs.writeFileSync(destination, 'unrelated target');
  assert.throws(() => importMedia(root, 'act_123', other), /hash mismatch/); assert.equal(fs.readFileSync(other, 'utf8'), 'new image'); assert.equal(fs.readFileSync(destination, 'utf8'), 'unrelated target');
});

test('mismatched claim restoration cannot overwrite an original pathname recreated during recovery', t => {
  const { temporary, root } = fixture(t); const saved = saveSnapshot(root, collection());
  const source = path.join(temporary, 'selected.png'); fs.writeFileSync(source, 'selected original');
  const rename = fs.renameSync, link = fs.linkSync;
  fs.renameSync = function (from, to) { if (from === source) fs.writeFileSync(source, 'externally changed selection'); return rename(from, to); };
  fs.linkSync = function (from, to) { if (to === source) fs.writeFileSync(source, 'recreated original pathname'); return link(from, to); };
  try { assert.throws(() => importMedia(root, 'act_123', source, { move: true }), /source claim mismatch/); }
  finally { fs.renameSync = rename; fs.linkSync = link; }
  const operation = read(path.join(saved.directory, 'media/index.json')).imports[0];
  assert.equal(operation.state, 'conflict'); assert.equal(fs.readFileSync(source, 'utf8'), 'recreated original pathname'); assert.equal(fs.readFileSync(operation.claim, 'utf8'), 'externally changed selection');
});

test('an existing claim directory is never adopted and default copy never resumes move cleanup', t => {
  const { temporary, root } = fixture(t); const saved = saveSnapshot(root, collection());
  const source = path.join(temporary, 'copy.png'); fs.writeFileSync(source, 'selected original');
  const mkdir = fs.mkdirSync;
  fs.mkdirSync = function (target, options) { if (String(target).includes('.dotads-claim-')) { mkdir(target, options); throw Object.assign(new Error('preexisting directory'), { code: 'EEXIST' }); } return mkdir(target, options); };
  try { assert.throws(() => importMedia(root, 'act_123', source, { move: true }), /requires reconciliation/); } finally { fs.mkdirSync = mkdir; }
  assert.equal(fs.existsSync(source), true); assert.throws(() => importMedia(root, 'act_123', source, { move: true }), /requires reconciliation/);
  const source2 = path.join(temporary, 'moving.png'); fs.writeFileSync(source2, 'multiply linked source'); fs.linkSync(source2, path.join(temporary, 'source2-hardlink.png'));
  const pending = importMedia(root, 'act_123', source2, { move: true }); assert.equal(pending.status, 'source_cleanup_pending');
  assert.throws(() => importMedia(root, 'act_123', source2), /source is missing/); assert.equal(fs.existsSync(pending.claim), true);
  const mediaPath = path.join(saved.directory, 'media/index.json'), media = read(mediaPath); media.imports[1].account_id = 'act_999'; fs.writeFileSync(mediaPath, JSON.stringify(media));
  assert.throws(() => importMedia(root, 'act_123', source2, { move: true }), /invalid media import journal/); assert.equal(fs.existsSync(pending.claim), true);
});

test('managed metadata, cross-account assets, symlink sources and corrupt indexes are refused before cleanup', t => {
  const { temporary, root } = fixture(t); const a = saveSnapshot(root, collection()); const b = saveSnapshot(root, collection('456'));
  const source = path.join(temporary, 'image.png'); fs.writeFileSync(source, 'image'); const imported = importMedia(root, 'act_123', source);
  assert.throws(() => importMedia(root, 'act_456', imported.destination_path, { move: true }), /managed workspace files/);
  assert.throws(() => importMedia(root, 'act_123', path.join(a.directory, 'account.json'), { move: true }), /managed workspace files/);
  const link = path.join(temporary, 'link.png'); fs.symlinkSync(source, link); assert.throws(() => importMedia(root, 'act_123', link, { move: true }), /symlink/);
  fs.writeFileSync(path.join(b.directory, 'media/index.json'), '{broken'); assert.throws(() => importMedia(root, 'act_456', source, { move: true }), /invalid JSON/);
  assert.equal(fs.existsSync(source), true); assert.equal(fs.existsSync(imported.destination_path), true);
});

function operationalProject(temporary, name = 'operational') {
  const source = path.join(temporary, name); fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'brand.json'), JSON.stringify({ ad_account_id: 'act_123', brand: 'Selected project', token_env: 'META_ACCESS_TOKEN' }));
  fs.writeFileSync(path.join(source, '.meta-state.json'), JSON.stringify({ version: 1, ad_account_id: 'act_123', campaigns: { saved: { id: '1' } }, adsets: {}, ads: {}, creatives: {}, media_cache: {} }));
  fs.mkdirSync(path.join(source, 'media')); fs.writeFileSync(path.join(source, 'media/image.png'), 'source media bytes');
  fs.writeFileSync(path.join(source, 'NOTES.md'), 'Preserved project decisions.\n');
  fs.writeFileSync(path.join(source, '.env'), 'PRIVATE_UNREAD_SENTINEL');
  return source;
}

test('selected project adoption records a reviewed reference and leaves every source/state/media file authoritative', t => {
  const { temporary, root } = fixture(t); const saved = saveSnapshot(root, collection()); const source = operationalProject(temporary);
  const beforeState = fs.readFileSync(path.join(source, '.meta-state.json'), 'utf8');
  const readFile = fs.readFileSync, open = fs.openSync;
  fs.readFileSync = function (target, ...args) { if (String(target).endsWith('/.env')) assert.fail('adoption must not read .env'); return readFile(target, ...args); };
  fs.openSync = function (target, ...args) { if (String(target).endsWith('/.env')) assert.fail('adoption must not open .env'); return open(target, ...args); };
  let planned, applied;
  try { planned = planAdoption(root, 'act_123', source); applied = planAdoption(root, 'act_123', source, { apply: true }); }
  finally { fs.readFileSync = readFile; fs.openSync = open; }
  assert.equal(planned.status, 'planned'); assert.equal(applied.status, 'complete'); assert.equal(applied.action, 'reference_only');
  assert.equal(fs.readFileSync(path.join(source, '.meta-state.json'), 'utf8'), beforeState);
  assert.equal(fs.readFileSync(path.join(source, 'media/image.png'), 'utf8'), 'source media bytes');
  assert.equal(fs.readFileSync(path.join(source, 'NOTES.md'), 'utf8'), 'Preserved project decisions.\n');
  assert.equal(fs.existsSync(path.join(saved.directory, '.meta-state.json')), false);
  assert.equal(read(path.join(saved.directory, 'media/index.json')).assets.length, 0);
  const reference = read(path.join(saved.directory, 'operational-references.json')).references[0]; assert.equal(reference.source, source); assert.equal(reference.deployment_ownership, 'original_project');
  assert.equal(planAdoption(root, 'act_123', source, { apply: true }).status, 'no_change');
  assert.equal(planAdoption(root, 'act_123', saved.directory).status, 'no_change');
});

test('adoption requires a revised plan after source changes and refuses mixed ownership and symlinked assets', t => {
  const { temporary, root } = fixture(t); const saved = saveSnapshot(root, collection()); const source = operationalProject(temporary);
  const planned = planAdoption(root, 'act_123', source); fs.appendFileSync(path.join(source, 'NOTES.md'), 'New decision.\n');
  assert.throws(() => planAdoption(root, 'act_123', source, { apply: true }), /source changed or reviewed adoption plan is missing/);
  const revised = planAdoption(root, 'act_123', source); assert.notEqual(planned.plan_id, revised.plan_id);
  planAdoption(root, 'act_123', source, { apply: true });
  const stateFile = path.join(source, '.meta-state.json'), original = fs.readFileSync(stateFile, 'utf8');
  for (const mutation of [
    value => { value.ad_account_id = 'act_999'; },
    value => { delete value.ad_account_id; },
    value => { value.identity = { ad_account_id: 'act_999' }; },
    value => { value._meta = { identity: { account_id: '999' } }; },
  ]) { const value = JSON.parse(original); mutation(value); fs.writeFileSync(stateFile, JSON.stringify(value)); assert.throws(() => planAdoption(root, 'act_123', source)); }
  fs.writeFileSync(stateFile, original);
  const outside = path.join(temporary, 'outside.png'); fs.writeFileSync(outside, 'unselected external media'); fs.symlinkSync(outside, path.join(source, 'media/linked.png'));
  assert.throws(() => planAdoption(root, 'act_123', source), /symlink/);
  assert.equal(read(path.join(saved.directory, 'operational-references.json')).references.length, 1);
});

test('adoption refuses conflicting account scopes in selected campaign and memory JSON before persisting references', t => {
  const { temporary, root } = fixture(t); const saved = saveSnapshot(root, collection()); const source = operationalProject(temporary);
  fs.mkdirSync(path.join(source, 'memory')); fs.mkdirSync(path.join(source, 'campaigns'));
  const memory = path.join(source, 'memory/ads-memory.json'), campaign = path.join(source, 'campaigns/selected.json');
  fs.writeFileSync(memory, JSON.stringify({ unit_economics: { scope: { ad_account_id: 'act_999', currency: 'USD' } } }));
  assert.throws(() => planAdoption(root, 'act_123', source), /conflicting account ownership in memory\/ads-memory.json/);
  assert.throws(() => planAdoption(root, 'act_123', source, { apply: true }), /conflicting account ownership/);
  assert.equal(fs.existsSync(path.join(saved.directory, 'adoption')), false);
  assert.equal(fs.existsSync(path.join(saved.directory, 'operational-references.json')), false);
  fs.writeFileSync(memory, JSON.stringify({ observations: [{ scope: { ad_account_id: 'act_123' } }] }));
  fs.writeFileSync(campaign, JSON.stringify({ campaign: { name: 'Selected draft' }, _meta: { identity: { account_id: '999' } } }));
  assert.throws(() => planAdoption(root, 'act_123', source), /conflicting account ownership in campaigns\/selected.json/);
  fs.writeFileSync(campaign, JSON.stringify({ campaign: { name: 'Selected draft' }, _meta: { identity: { account_id: '123' } } }));
  const planned = planAdoption(root, 'act_123', source); assert.equal(planned.status, 'planned');
  assert.equal(planAdoption(root, 'act_123', source, { apply: true }).status, 'complete');
  fs.writeFileSync(memory, JSON.stringify({ observations: [{ scope: { ad_account_id: 'act_999' } }] }));
  assert.throws(() => planAdoption(root, 'act_123', source, { apply: true }), /conflicting account ownership/);
  assert.equal(read(path.join(saved.directory, 'operational-references.json')).references[0].plan_id, planned.plan_id);
});

test('explicit registration reuses an initialized legacy account folder without rewriting operational files', t => {
  const { root } = fixture(t); ensureRoot(root); const source = operationalProject(root, 'act_123--old-name');
  const paths = ['brand.json', '.meta-state.json', 'NOTES.md', 'media/image.png', '.env'];
  const before = Object.fromEntries(paths.map(relative => [relative, fs.readFileSync(path.join(source, relative), 'utf8')]));
  const account = collection('123', 'Remote renamed account').account;
  const registered = registerExisting(root, account, source); assert.equal(registered.status, 'registered');
  const saved = saveSnapshot(root, collection('123', 'Remote renamed account')); assert.equal(saved.directory, source);
  assert.equal(registerExisting(root, account, source).status, 'no_change');
  for (const relative of paths) assert.equal(fs.readFileSync(path.join(source, relative), 'utf8'), before[relative]);
  assert.equal(listLocalAccounts(root)[0].directory, 'act_123--old-name');
  assert.equal(read(path.join(source, 'registration.json')).deployment_ownership, 'same_original_directory');
  assert.equal(fs.existsSync(path.join(root, 'act_123--remote-renamed-account')), false);
});

test('unregistered old-name and multiple account folders require explicit selection before allocation', t => {
  const { root } = fixture(t); ensureRoot(root); const old = operationalProject(root, 'act_123--old-name');
  assert.throws(() => saveSnapshot(root, collection('123', 'New remote name')), /explicitly selected existing directory/);
  const another = operationalProject(root, 'act_123--another-name');
  assert.throws(() => saveSnapshot(root, collection()), /explicitly selected existing directory/);
  assert.equal(fs.existsSync(path.join(root, 'act_123--example-account')), false);
  registerExisting(root, collection().account, old); assert.equal(saveSnapshot(root, collection()).directory, old);
  assert.throws(() => registerExisting(root, collection().account, another), /different registered directory/);
  assert.equal(fs.existsSync(path.join(another, 'account.json')), false);
});

test('legacy registration rejects external, mixed-account, linked and unknown generated input without replacing originals', t => {
  const { temporary, root } = fixture(t); ensureRoot(root);
  const outside = operationalProject(temporary); assert.throws(() => registerExisting(root, collection().account, outside), /relative workspace path/);
  const source = operationalProject(root, 'act_123--legacy'), stateFile = path.join(source, '.meta-state.json'), state = fs.readFileSync(stateFile, 'utf8');
  const wrong = JSON.parse(state); wrong._meta = { identity: { account_id: '999' } }; fs.writeFileSync(stateFile, JSON.stringify(wrong));
  assert.throws(() => registerExisting(root, collection().account, source), /conflicting account ownership/);
  fs.writeFileSync(stateFile, state); fs.mkdirSync(path.join(source, 'memory'));
  const memory = path.join(source, 'memory/ads-memory.json'); fs.writeFileSync(memory, JSON.stringify({ unit_economics: { scope: { ad_account_id: 'act_999' } } }));
  assert.throws(() => registerExisting(root, collection().account, source), /conflicting account ownership/);
  fs.writeFileSync(memory, '{}'); fs.writeFileSync(path.join(source, 'sync.json'), '{unrecognized old report}');
  assert.throws(() => registerExisting(root, collection().account, source), /generated reporting artifact/);
  assert.equal(fs.readFileSync(path.join(source, 'sync.json'), 'utf8'), '{unrecognized old report}'); fs.unlinkSync(path.join(source, 'sync.json'));
  fs.symlinkSync(path.join(outside, 'media/image.png'), path.join(source, 'media/linked.png'));
  assert.throws(() => registerExisting(root, collection().account, source), /symlink/);
  assert.equal(fs.existsSync(path.join(source, 'account.json')), false); assert.equal(listLocalAccounts(root).length, 0);
  assert.equal(fs.readFileSync(stateFile, 'utf8'), state);
});

test('exact requested and required inventory field maps pin collection and failed-request scopes', t => {
  const { root } = fixture(t); const value = collection();
  value.scope.inventory_fields = { campaigns: ['id', 'account_id', 'name'] };
  value.scope.required_inventory_fields = { campaigns: ['id', 'account_id'] };
  const first = saveSnapshot(root, value);
  const reordered = structuredClone(value); reordered.scope.inventory_fields.campaigns.reverse();
  assert.equal(saveSnapshot(root, reordered).scope_key, first.scope_key);
  const failed = recordFailure(root, 'act_123', value.scope, 'offline failure'); assert.equal(failed.scope_key, first.scope_key);
  const changed = structuredClone(value); changed.scope.inventory_fields.campaigns.push('status');
  assert.notEqual(saveSnapshot(root, changed).scope_key, first.scope_key);
  const required = structuredClone(value); required.scope.required_inventory_fields.campaigns.push('name');
  assert.notEqual(saveSnapshot(root, required).scope_key, first.scope_key);
  const missing = structuredClone(required); delete missing.resources.campaigns.rows[0].name;
  assert.throws(() => validateCollection(missing), /missing required inventory field: name/);
  const wrongRequest = { ...value.scope, required_inventory_fields: { campaigns: ['id'] } };
  assert.equal(recordFailure(root, 'act_123', wrongRequest, 'different required fields').matched_scope, false);
  const invalid = structuredClone(value); invalid.scope.required_inventory_fields.campaigns.push('unknown_field');
  assert.throws(() => validateCollection(invalid), /outside requested inventory fields/);
});

test('BM account workspaces use readable names, stable IDs and Markdown-only human reports', t => {
  const { root } = fixture(t); ensureRoot(root);
  fs.writeFileSync(path.join(root, 'bm.json'), JSON.stringify({ schema_version: 1, id: '900' }));
  ensureBMAssets(root);
  const directory = prepareAccount(root, 'act_123', 'Example account');
  assert.equal(path.basename(directory), 'Example account (act_123)');
  assert.equal(prepareAccount(root, 'act_123', 'Renamed'), directory);
  assert.throws(() => prepareAccount(root, 'act_456'), /explicit account name/);
  assert.equal(saveSnapshot(root, collection()).directory, directory);
  const report = renderReport(root, 'act_123');
  for (const name of ['REPORT.md', 'campaigns.md', 'adsets.md', 'ads.md', 'insights.md']) assert.ok(fs.existsSync(path.join(report.report_directory, name)));
  assert.equal(fs.readdirSync(report.report_directory).some(name => name.endsWith('.csv')), false);
  assert.match(fs.readFileSync(path.join(report.report_directory, 'ads.md'), 'utf8'), /Measured/);
  assert.match(fs.readFileSync(report.report_path, 'utf8'), /\[Ads\]\(ads.md\)/);
  assert.equal(renderReport(root, 'act_123').revision_id, report.revision_id);
  const unsafe = saveSnapshot(root, collection('789', '../Bad/Name\\n| <script>'));
  assert.equal(path.dirname(unsafe.directory), root);
  assert.equal(path.basename(unsafe.directory).includes('/'), false);
  const orphan = path.join(root, 'Previous name (act_456)'); fs.mkdirSync(orphan);
  assert.throws(() => prepareAccount(root, 'act_456', 'Changed name'), /unregistered account directories/);
  assert.equal(fs.existsSync(path.join(root, 'Changed name (act_456)')), false);
});

test('shared BM assets deduplicate across accounts and temporary copies never move sources', t => {
  const { temporary, root } = fixture(t); ensureRoot(root);
  fs.writeFileSync(path.join(root, 'bm.json'), JSON.stringify({ schema_version: 1, id: '900' }));
  saveSnapshot(root, collection()); saveSnapshot(root, collection('456'));
  const source = path.join(temporary, 'shared.jpg'); fs.writeFileSync(source, 'synthetic media bytes');
  const first = importMedia(root, 'act_123', source, { shared: true });
  const second = importMedia(root, 'act_456', source, { shared: true });
  assert.equal(first.destination_path, second.destination_path);
  assert.equal(path.dirname(first.destination_path), path.join(root, 'assets/images'));
  assert.equal(read(path.join(root, 'assets/index.json')).assets.length, 1);
  assert.ok(fs.existsSync(source));
  const scratch = importMedia(root, 'act_456', source, { shared: true, temporary: true });
  assert.equal(path.dirname(scratch.destination_path), path.join(root, 'assets/temporary/images'));
  assert.ok(fs.existsSync(source));
  assert.throws(() => importMedia(root, 'act_123', source, { shared: true, temporary: true, move: true }), /never a move/);
  assert.throws(() => importMedia(root, 'act_123', source, { temporary: true }), /shared copy/);
  assert.throws(() => importMedia(root, 'act_123', scratch.destination_path, { shared: true }), /managed workspace/);
  const retained = renderReport(root, 'act_123');
  assert.ok(fs.existsSync(first.destination_path)); assert.ok(fs.existsSync(scratch.destination_path));
  assert.match(fs.readFileSync(retained.report_path, 'utf8'), /Shared BM assets/);
  const indexPath = path.join(root, 'assets/index.json'), indexValue = read(indexPath);
  indexValue.imports[0].account_id = 'act_999'; fs.writeFileSync(indexPath, JSON.stringify(indexValue));
  assert.throws(() => importMedia(root, 'act_456', source, { shared: true }), /invalid media import journal/);
});

// --- TASK-194: e-commerce insight, CPAS cpas_v1, history supersede, offline refresh ---
function commerceCollection(period = { since: '2026-09-01', until: '2026-09-30' }, { cpas = false, purchases = '4' } = {}) {
  const payload = historyCollection(period);
  payload.resources.campaigns.rows = [
    { id: '1', account_id: '123', name: 'Sales prospecting', objective: 'OUTCOME_SALES', effective_status: 'ACTIVE', daily_budget: '50000' },
    { id: '7', account_id: '123', name: 'Awareness', objective: 'OUTCOME_AWARENESS', effective_status: 'PAUSED' }];
  payload.resources.adsets.rows = [
    { id: '2', account_id: '123', campaign_id: '1', name: 'Broad', effective_status: 'ACTIVE', optimization_goal: 'OFFSITE_CONVERSIONS', promoted_object: { pixel_id: '55', custom_event_type: 'PURCHASE' } },
    { id: '8', account_id: '123', campaign_id: '7', name: 'Reach', effective_status: 'PAUSED', optimization_goal: 'REACH' },
    ...(cpas ? [{ id: '9', account_id: '123', campaign_id: '1', name: 'Catalog', effective_status: 'ACTIVE', optimization_goal: 'OFFSITE_CONVERSIONS', promoted_object: { product_catalog_id: '777', product_set_id: '888' } }] : [])];
  payload.resources.ads.rows = [
    { id: '3', account_id: '123', campaign_id: '1', adset_id: '2', name: 'Hook A', effective_status: 'ACTIVE', creative: { id: '4' } },
    { id: '10', account_id: '123', campaign_id: '7', adset_id: '8', name: 'Brand video', effective_status: 'PAUSED' }];
  payload.resources.creatives.rows = [{ id: '4', account_id: '123', product_set_id: cpas ? '888' : undefined }].map(row => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)));
  const actions = [{ action_type: 'landing_page_view', value: '40' }, { action_type: 'omni_landing_page_view', value: '42' },
    { action_type: 'add_to_cart', value: '12' }, { action_type: 'offsite_conversion.fb_pixel_add_to_cart', value: '12' },
    { action_type: 'initiate_checkout', value: '6' }, { action_type: 'omni_purchase', value: purchases }, { action_type: 'purchase', value: purchases },
    { action_type: 'offsite_conversion.fb_pixel_purchase', value: purchases }, { action_type: 'link_click', value: '90' }];
  const values = [{ action_type: 'omni_purchase', value: '800000' }, { action_type: 'purchase', value: '800000' }];
  const row = (extra, metrics) => ({ account_id: '123', ...extra, ...metrics });
  const segment = cpas ? {
    catalog_segment_actions: [
      { action_type: 'omni_view_content', value: '50' },
      { action_type: 'app_custom_event.fb_mobile_content_view', value: '48' },
      { action_type: 'offsite_conversion.fb_pixel_view_content', value: '2' },
      { action_type: 'purchase', value: '3' },
      { action_type: 'app_custom_event.fb_mobile_purchase', value: '3' },
      { action_type: 'add_to_cart', value: '9' },
      { action_type: 'app_custom_event.fb_mobile_add_to_cart', value: '8' },
      { action_type: 'offsite_conversion.fb_pixel_add_to_cart', value: '1' }
    ],
    catalog_segment_value: [
      { action_type: 'purchase', value: '450000' },
      { action_type: 'app_custom_event.fb_mobile_purchase', value: '450000' }
    ],
    catalog_segment_value_omni_purchase_roas: [{ action_type: 'omni_purchase', value: '2.25' }]
  } : {};
  payload.insights = [
    { level: 'account', rows: [row({}, { spend: '200000', impressions: '20000', reach: '8000', frequency: '2.5', outbound_clicks: [{ action_type: 'outbound_click', value: '80' }], actions, action_values: values, ...segment })] },
    { level: 'campaign', rows: [
      row({ campaign_id: '1' }, { spend: '180000', impressions: '15000', reach: '6000', frequency: '2.5', outbound_clicks: [{ action_type: 'outbound_click', value: '80' }], actions, action_values: values, ...segment }),
      row({ campaign_id: '7' }, { spend: '20000', impressions: '5000', reach: '2000', frequency: '2.5' })] },
    { level: 'adset', rows: [
      row({ campaign_id: '1', adset_id: '2' }, { spend: '180000', impressions: '15000', reach: '3000', frequency: '5.0', outbound_clicks: [{ action_type: 'outbound_click', value: '80' }], actions, action_values: values }),
      row({ campaign_id: '7', adset_id: '8' }, { spend: '20000', impressions: '5000', reach: '2000', frequency: '2.5' })] },
    { level: 'ad', rows: [
      row({ campaign_id: '1', adset_id: '2', ad_id: '3' }, { spend: '180000', impressions: '15000', reach: '3000', frequency: '5.0', outbound_clicks: [{ action_type: 'outbound_click', value: '80' }], actions, action_values: values }),
      row({ campaign_id: '7', adset_id: '8', ad_id: '10' }, { spend: '20000', impressions: '5000', reach: '2000', frequency: '2.5' })] },
  ].map(({ level, rows }) => ({ query: { account_id: '123', since: period.since, until: period.until, level, fields: ['spend', 'impressions', 'actions'], breakdowns: [], time_increment: 'all_days', attribution: {}, action_report_time: 'conversion' }, coverage: { status: 'complete', pagination_exhausted: true }, rows, errors: [] }));
  payload.account.currency = 'IDR';
  return payload;
}

test('commerce insight is deterministic, never sums purchase aliases and keeps partial click coverage honest', () => {
  const insight = commerceInsight(commerceCollection());
  assert.deepEqual(commerceInsight(commerceCollection()), insight, 'pure and deterministic');
  const funnel = insight.funnel;
  assert.equal(funnel.purchases.value, 4); assert.equal(funnel.purchases.source, 'omni_purchase');
  assert.equal(funnel.purchase_value.value, 800000);
  assert.equal(funnel.landing_page_views.value, 42); assert.equal(funnel.landing_page_views.source, 'omni_landing_page_view');
  assert.equal(funnel.add_to_cart.value, 12); assert.equal(funnel.initiate_checkout.value, 6);
  assert.equal(insight.ratios.roas, 4); assert.equal(insight.ratios.cost_per_purchase, 50000);
  assert.equal(insight.ratios.add_to_cart_per_landing_page_view, 12 / 42);
  assert.equal(insight.ratios.purchase_per_add_to_cart, 4 / 12);
  const campaigns = insight.clicks.campaign;
  assert.equal(campaigns.outbound_clicks_exact_sum, null, 'one row omitted outbound_clicks');
  assert.equal(campaigns.observed_outbound_clicks_sum, 80); assert.equal(campaigns.rows_with_outbound_clicks, '1/2');
  const top = insight.spend_concentration.campaign;
  assert.equal(top[0].entity_id, '1'); assert.equal(top[0].spend_share_fraction, 0.9);
  assert.equal(top[0].objective, 'OUTCOME_SALES'); assert.equal(top[0].purchases, 4);
  assert.equal(insight.spend_concentration.adset[0].optimization_goal, 'OFFSITE_CONVERSIONS');
  assert.equal(insight.spend_concentration.adset[0].promoted_object_kind, 'pixel_conversion');
  assert.deepEqual(insight.frequency_watch.map(item => item.entity_id), ['2'], 'adset at frequency 5 is flagged as an observation');
  assert.equal(insight.inventory.campaigns.by_effective_status.ACTIVE, 1);
  assert.equal(insight.inventory.adsets.by_promoted_object_kind.pixel_conversion, 1);
  assert.equal(insight.cpas.catalog_lineage.catalog_ids.length, 0);
  assert.equal(insight.cpas.status, 'NOT_REQUESTED');
  assert.match(insight.limits.join(' '), /not profit/i);
});

test('CPAS cpas_v1 metrics stay separate from ordinary purchases and lineage never changes snapshot hashes', t => {
  const cpasPayload = commerceCollection(undefined, { cpas: true });
  cpasPayload.resources.campaigns.rows[0].promoted_object = { product_catalog_id: '777', smart_pse_enabled: false };
  cpasPayload.insights[0].rows[0].actions.push(
    { action_type: 'app_custom_event.fb_mobile_content_view', value: '45' },
    { action_type: 'app_custom_event.fb_mobile_add_to_cart', value: '15' },
    { action_type: 'app_custom_event.fb_mobile_purchase', value: '4' },
    { action_type: 'app_site_visit', value: '88' }
  );
  cpasPayload.insights[0].rows[0].action_values.push(
    { action_type: 'app_custom_event.fb_mobile_purchase', value: '800000' }
  );
  const insight = commerceInsight(cpasPayload);
  assert.deepEqual(insight.cpas.catalog_lineage.catalog_ids, ['777']);
  assert.deepEqual(insight.cpas.catalog_lineage.product_set_ids, ['888']);
  assert.equal(insight.cpas.catalog_lineage.classification, 'UNVERIFIED_SEGMENT', 'is_catalog_segment was not observed');
  assert.equal(insight.cpas.segment_view_content, 50);
  assert.equal(insight.cpas.segment_add_to_cart, 9);
  assert.equal(insight.cpas.segment_purchases, 3); assert.equal(insight.cpas.segment_purchase_value, 450000);
  assert.equal(insight.cpas.segment_cost_per_purchase, 200000 / 3);
  assert.equal(insight.cpas.segment_average_order_value, 150000);
  assert.equal(insight.cpas.segment_purchase_per_add_to_cart, 3 / 9);
  assert.equal(insight.cpas.segment_omni_purchase_roas, 2.25);
  assert.equal(insight.cpas.segment_in_app_content_views, 48);
  assert.equal(insight.cpas.segment_in_app_adds_to_cart, 8);
  assert.equal(insight.cpas.segment_in_app_purchases, 3);
  assert.equal(insight.cpas.segment_in_app_purchase_value, 450000);
  assert.equal(insight.cpas.segment_website_content_views, 2);
  assert.equal(insight.cpas.segment_website_adds_to_cart, 1);
  assert.equal(insight.cpas.segment_in_app_arrival_per_link_click, 48 / 90);
  assert.equal(insight.spend_concentration.campaign[0].segment_purchases, 3);
  assert.equal(insight.spend_concentration.campaign[0].segment_purchase_value, 450000);
  assert.equal(insight.spend_concentration.campaign[0].segment_roas, 2.25);
  assert.equal(insight.spend_concentration.campaign[0].segment_cost_per_purchase, 180000 / 3);
  assert.equal(insight.cpas.in_app_content_views, 45);
  assert.equal(insight.cpas.in_app_adds_to_cart, 15);
  assert.equal(insight.cpas.in_app_purchases, 4);
  assert.equal(insight.cpas.in_app_purchase_value, 800000);
  assert.equal(insight.cpas.website_adds_to_cart, 12);
  assert.equal(insight.cpas.website_purchases, 4);
  assert.equal(insight.cpas.app_site_visits, 88);
  assert.equal(insight.cpas.in_app_arrival_per_link_click, 45 / 90);
  assert.equal(insight.funnel.purchases.value, 4, 'ordinary purchases are not replaced by segment values');
  const { root } = fixture(t), payload = commerceCollection();
  const saved = saveSnapshot(root, payload), before = read(path.join(saved.snapshot_path, 'manifest.json')).snapshot_hash;
  commerceInsight(read(path.join(saved.snapshot_path, 'insights.json')) && commerceCollection());
  assert.equal(read(path.join(saved.snapshot_path, 'manifest.json')).snapshot_hash, before);
  const cpasSaved = saveSnapshot(root, cpasPayload);
  const cpasReportMd = fs.readFileSync(renderReport(root, 'act_123', { snapshotId: cpasSaved.snapshot_id }).report_path, 'utf8');
  assert.match(cpasReportMd, /Segment channel split \(catalog_segment_\*\)/);
  assert.match(cpasReportMd, /CPAS segment concentration \(campaign\)/);
});

test('learning page puts newest lessons first and stays one line per automatic observation, even with legacy data', () => {
  const history = id => ({ id, title: `Window ${id}\nnext`, history_context: { period_status: 'complete', commerce: { spend: 1 } } });
  const page = entries => learningMarkdown({ entries, learning_scope: { ad_account_id: 'act_123' } });
  const text = page([history('h1'), { id: 'b', title: 'Undated' }, { id: 'c', title: 'Tie C', created_at: '2026-05-01T04:00:00Z' },
    { id: 'a', title: 'Tie A', created_at: '2026-05-01T04:00:00Z' }, { id: 'o', title: 'Offset', created_at: '2026-05-01T10:00:00+07:00' },
    { id: 'n', title: 'Newest', created_at: '2026-05-01T04:00:00.500Z', protocol: { min_orders: 20, limits: { roas: 2 }, note: null } }, history('h2')]);
  assert.deepEqual([...text.matchAll(/^### (.+)$/gm)].map(match => match[1]), ['Newest', 'Tie A', 'Tie C', 'Offset', 'Undated']);
  assert.match(text, /- min orders: 20\n- limits: \\\{"roas":2\\\}\n- Stage/);
  assert.match(text, /- Recorded: 2026-05-01T04:00:00\.500Z/);
  assert.deepEqual(text.split('\n').filter(line => line.startsWith('- Window')), ['h1', 'h2'].map(id => `- Window ${id} next \u00b7 complete \u00b7 unknown \u00b7 ${id}`));
  assert.doesNotMatch(text, /commerce/);
  assert.match(page([]), /Lessons and claims \(0\)[\s\S]*None recorded yet/);
  const odd = page([{ history_context: false, title: 'Kept', summary: 'Body' }, { title: 'A\n## Forged', summary: '<b>\n# x', evidence: 'x', scope: 'y', protocol: { 'k\n- z': 'v\n- Stage: verified' } }, { history_context: {} }]);
  assert.match(odd, /### Kept\n\nBody/); assert.match(odd, /- Untitled observation/);
  assert.doesNotMatch(odd, /^## Forged|^# x|^- z|^- Stage: verified/m);
  assert.doesNotMatch(odd, /undefined|\[object/);
});
test('history learning carries commerce insight, supersedes partial windows, keeps parents and blocks resurrection on import', t => {
  const { temporary, root } = fixture(t), plan = planHistory(commerceCollection().account, '2026-11-04T00:00:00Z');
  const partialAttempts = plan.periods.map(period => {
    const payload = commerceCollection(period); payload.insights[1].coverage = { status: 'partial', pagination_exhausted: false };
    return { period: period.key, snapshot_id: saveSnapshot(root, payload).snapshot_id };
  });
  publishHistory(root, 'act_123', plan, partialAttempts);
  const partialEntries = listLearning(root, 'act_123').entries;
  assert.equal(partialEntries.length, 4);
  assert.ok(partialEntries.every(entry => entry.history_context.analysis_eligibility === 'INCOMPLETE_EVIDENCE'));
  const protectedParent = partialEntries.find(entry => entry.history_context.period === 'last_7d');
  followup(root, protectedParent, 'hypothesis', { prediction: 'Direction.', alternatives: 'Auction.', falsification: 'No change.' });
  const transport = path.join(temporary, 'transport'); fs.mkdirSync(transport, { mode: 0o700 });
  const oldBundle = exportLearning(root, 'act_123', path.join(transport, 'old.json')).output;
  const completeAttempts = plan.periods.map(period => ({ period: period.key, snapshot_id: saveSnapshot(root, commerceCollection(period, { purchases: '5' })).snapshot_id }));
  const complete = publishHistory(root, 'act_123', plan, completeAttempts);
  assert.equal(complete.learning.added, 4); assert.equal(complete.learning.superseded, 3, 'the last_7d parent is protected');
  const listed = listLearning(root, 'act_123');
  assert.equal(listed.evidence_integrity, 'VERIFIED_BYTES_NOT_ORIGIN');
  const history = listed.entries.filter(entry => entry.category === 'history' && entry.stage === 'observation');
  assert.equal(history.length, 5);
  assert.equal(history.filter(entry => entry.history_context.analysis_eligibility === 'INCOMPLETE_EVIDENCE').length, 1);
  assert.equal(history.find(entry => entry.history_context.period === 'last_30d' && entry.history_context.period_status === 'complete').metrics.commerce.funnel.purchases.value, 5);
  const memory = read(path.join(path.dirname(complete.report_path), '../../../memory/ads-memory.json'));
  assert.equal(memory.superseded_entries.length, 3);
  assert.ok(memory.superseded_entries.every(item => item.superseded_by && item.reason === 'COMPLETE_WINDOW_AVAILABLE'));
  assert.equal(publishHistory(root, 'act_123', plan, completeAttempts).learning.superseded, 0, 'idempotent');
  const imported = importLearning(root, 'act_123', oldBundle);
  assert.equal(imported.added, 0); assert.equal(imported.skipped_superseded, 3);
  assert.equal(listLearning(root, 'act_123').entries.length, listed.entries.length);
  const fresh = exportLearning(root, 'act_123', path.join(transport, 'fresh.json'));
  assert.equal(read(fresh.output).entries.length, listed.entries.length);
  const markdown = fs.readFileSync(path.join(path.dirname(complete.report_path), '../../../memory/MEMORY.md'), 'utf8');
  assert.match(markdown, /Superseded history observations: 3/);
  // Lessons come before automatic history, which is one line each without raw metrics.
  assert.match(markdown, /## Lessons and claims \(1\)/);
  assert.match(markdown, /- falsification: No change\./);
  assert.ok(markdown.indexOf('User-recorded hypothesis') < markdown.indexOf('## Automatic history observations (5)'));
  assert.doesNotMatch(markdown, /"history_context"|"commerce"/);
  const historyMd = fs.readFileSync(complete.report_path, 'utf8');
  assert.match(historyMd, /Purchases/); assert.match(historyMd, /ROAS/);
  const report = renderReport(root, 'act_123', { snapshotId: completeAttempts[2].snapshot_id });
  const reportMd = fs.readFileSync(report.report_path, 'utf8');
  assert.match(reportMd, /Commerce funnel and diagnostics/); assert.match(reportMd, /Spend concentration/);
  assert.match(reportMd, /rows with outbound clicks: 1\/2/);
  assert.equal(read(report.metadata_path).renderer_version, 'dotads-markdown-csv/4');
  fs.writeFileSync(path.join(root, 'bm.json'), JSON.stringify({ schema_version: 1, key: 'test', id: '999', name: 'Test BM', slug: 'test-bm', token_env: 'META_ACCESS_TOKEN' }));
  const bmReport = renderReport(root, 'act_123', { snapshotId: completeAttempts[2].snapshot_id });
  assert.equal(read(bmReport.metadata_path).renderer_version, 'dotads-markdown/5');
  assert.notEqual(bmReport.revision_id, report.revision_id);
});

test('offline learning refresh rebuilds observations from verified snapshots, dry-runs by default and never touches snapshots', t => {
  const { root } = fixture(t), plan = planHistory(commerceCollection().account, '2026-11-04T00:00:00Z');
  const attempts = plan.periods.map(period => ({ period: period.key, snapshot_id: saveSnapshot(root, commerceCollection(period)).snapshot_id }));
  const history = publishHistory(root, 'act_123', plan, attempts), directory = path.resolve(path.dirname(history.report_path), '../../..');
  const snapshotBytes = Object.fromEntries(fs.readdirSync(path.join(directory, 'data/snapshots')).flatMap(id => fs.readdirSync(path.join(directory, 'data/snapshots', id)).map(name => [`${id}/${name}`, sha(fs.readFileSync(path.join(directory, 'data/snapshots', id, name)))])));
  const memoryFile = path.join(directory, 'memory/ads-memory.json'), memory = read(memoryFile);
  memory.entries = memory.entries.filter(entry => entry.history_context?.period !== 'last_30d');
  fs.writeFileSync(memoryFile, JSON.stringify(memory));
  const dry = refreshLearning(root, 'act_123');
  assert.equal(dry.applied, false); assert.equal(dry.would_add, 1);
  assert.equal(read(memoryFile).entries.length, 3, 'dry run writes nothing');
  const applied = refreshLearning(root, 'act_123', { apply: true });
  assert.equal(applied.applied, true); assert.equal(applied.added, 1); assert.ok(fs.existsSync(applied.backup));
  assert.equal(read(applied.backup).entries.length, 3);
  assert.equal(listLearning(root, 'act_123').entries.length, 4);
  assert.equal(refreshLearning(root, 'act_123', { apply: true }).added, 0, 'idempotent');
  for (const [file, digest] of Object.entries(snapshotBytes)) assert.equal(sha(fs.readFileSync(path.join(directory, 'data/snapshots', file))), digest, `snapshot ${file} unchanged`);
  const empty = fixture(t); saveSnapshot(empty.root, commerceCollection());
  assert.throws(() => refreshLearning(empty.root, 'act_123'), /no complete or latest history/);
});

// --- TASK-194 review regressions ---
test('commerce diagnostics require a whole-period grain and keep unavailable evidence explicit', t => {
  const daily = commerceCollection(); const adEnvelope = daily.insights.find(item => item.query.level === 'ad');
  adEnvelope.query.time_increment = 1;
  adEnvelope.rows = [{ ...adEnvelope.rows[0], date_start: '2026-09-01', date_stop: '2026-09-15' }, { ...adEnvelope.rows[0], date_start: '2026-09-16', date_stop: '2026-09-30' }];
  const insight = commerceInsight(daily);
  assert.equal(insight.clicks.ad, null); assert.deepEqual(insight.spend_concentration.ad, []);
  assert.match(insight.unavailable.ad, /whole-period/);
  const withoutAdset = commerceCollection(); withoutAdset.insights = withoutAdset.insights.filter(item => item.query.level !== 'adset');
  const missing = commerceInsight(withoutAdset);
  assert.equal(missing.frequency_watch_status, 'UNAVAILABLE');
  const noFrequency = commerceCollection(); for (const row of noFrequency.insights.find(item => item.query.level === 'adset').rows) delete row.frequency;
  assert.equal(commerceInsight(noFrequency).frequency_watch_status, 'UNAVAILABLE');
  assert.equal(commerceInsight(commerceCollection()).frequency_watch_status, 'OBSERVED');
  const { root } = fixture(t); const value = collection(); value.insights[0].query.time_increment = 1;
  value.insights[0].rows[0].date_start = '2026-09-01'; value.insights[0].rows[0].date_stop = '2026-09-02';
  value.insights[0].rows[0].outbound_clicks = [{ action_type: 'outbound_click', value: '5' }];
  value.insights[0].rows.push({ ...value.insights[0].rows[0], date_start: '2026-09-02', date_stop: '2026-09-03' });
  saveSnapshot(root, value); const report = fs.readFileSync(renderReport(root, 'act_123').report_path, 'utf8');
  assert.doesNotMatch(report, /exact sum 10/); assert.match(report, /Frequency watch unavailable/);
});

test('CPAS observation is detected from any of the five segment fields', () => {
  for (const [field, key, type] of [['catalog_segment_value_website_purchase_roas', 'segment_website_purchase_roas', 'offsite_conversion.fb_pixel_purchase'], ['catalog_segment_value_mobile_purchase_roas', 'segment_mobile_purchase_roas', 'app_custom_event.fb_mobile_purchase']]) {
    const payload = commerceCollection(); payload.insights[0].rows[0][field] = [{ action_type: type, value: '1.5' }];
    const insight = commerceInsight(payload);
    assert.equal(insight.cpas.status, 'OBSERVED', field); assert.equal(insight.cpas[key], 1.5);
  }
});

test('supersede picks the latest collection instant and prefers the enriched representation of the same snapshot', t => {
  const { root } = fixture(t), plan = planHistory(commerceCollection().account, '2026-11-04T00:00:00Z');
  const first = plan.periods.map(period => { const p = commerceCollection(period); p.source.finished_at = '2026-10-01T00:00:10Z'; return { period: period.key, snapshot_id: saveSnapshot(root, p).snapshot_id }; });
  publishHistory(root, 'act_123', plan, first);
  const second = plan.periods.map(period => { const p = commerceCollection(period, { purchases: '6' }); p.source.finished_at = '2026-10-01T00:00:10.500Z'; return { period: period.key, snapshot_id: saveSnapshot(root, p).snapshot_id }; });
  const result = publishHistory(root, 'act_123', plan, second);
  assert.equal(result.learning.superseded, 4);
  const active = listLearning(root, 'act_123').entries;
  assert.ok(active.every(entry => entry.metrics.commerce.funnel.purchases.value === 6), 'the later instant wins despite string ordering');
  const memoryFile = path.join(path.resolve(path.dirname(result.report_path), '../../..'), 'memory/ads-memory.json'), memory = read(memoryFile);
  // Simulate a pre-TASK-194 memory: same snapshot, legacy representation without metrics.commerce.
  memory.entries = memory.entries.map(entry => { const legacy = { ...entry, metrics: { ...entry.metrics } }; delete legacy.metrics.commerce; delete legacy.id; delete legacy.created_at; return { ...legacy, id: `learning_${sha(canonicalJson(legacy))}`, created_at: entry.created_at }; });
  memory.superseded_entries = [];
  fs.writeFileSync(memoryFile, JSON.stringify(memory));
  const refreshed = refreshLearning(root, 'act_123', { apply: true });
  assert.equal(refreshed.added, 4); assert.equal(refreshed.superseded, 4);
  assert.ok(listLearning(root, 'act_123').entries.every(entry => entry.metrics.commerce), 'enriched representation kept');
});

test('import rejects a lifecycle child whose parent is retired locally, before any write', t => {
  const { temporary, root } = fixture(t), plan = planHistory(commerceCollection().account, '2026-11-04T00:00:00Z');
  const partial = plan.periods.map(period => { const p = commerceCollection(period); p.insights[1].coverage = { status: 'partial', pagination_exhausted: false }; return { period: period.key, snapshot_id: saveSnapshot(root, p).snapshot_id }; });
  publishHistory(root, 'act_123', plan, partial);
  const transport = path.join(temporary, 'transport'); fs.mkdirSync(transport, { mode: 0o700 });
  const other = path.join(temporary, 'other'); fs.cpSync(root, other, { recursive: true });
  const parent = listLearning(other, 'act_123').entries.find(entry => entry.history_context.period === 'last_30d');
  recordLearning(other, 'act_123', { stage: 'hypothesis', since: parent.scope.since, until: parent.scope.until, title: 'Remote hypothesis', summary: 'Recorded on the other device.', evidence: parent.evidence, parent_id: parent.id, protocol: { prediction: 'Direction.', alternatives: 'Auction.', falsification: 'No change.' } });
  const bundle = exportLearning(other, 'act_123', path.join(transport, 'remote.json')).output;
  publishHistory(root, 'act_123', plan, plan.periods.map(period => ({ period: period.key, snapshot_id: saveSnapshot(root, commerceCollection(period)).snapshot_id })));
  const memoryFile = path.join(path.resolve(path.dirname(listLearning(root, 'act_123').memory_path)), 'ads-memory.json'), before = fs.readFileSync(memoryFile, 'utf8');
  assert.throws(() => importLearning(root, 'act_123', bundle), /retired|superseded/);
  assert.equal(fs.readFileSync(memoryFile, 'utf8'), before);
  assert.equal(listLearning(root, 'act_123').evidence_integrity, 'VERIFIED_BYTES_NOT_ORIGIN');
});

test('inventory_scope active_or_spent gets a distinct scope key, discloses scope in REPORT.md and rejects invalid values', t => {
  const { root } = fixture(t);
  const full = commerceCollection();
  const savedFull = saveSnapshot(root, full);
  const fullReport = fs.readFileSync(renderReport(root, 'act_123', { snapshotId: savedFull.snapshot_id }).report_path, 'utf8');
  assert.doesNotMatch(fullReport, /Inventory scope: \*\*active_or_spent\*\*/);

  const scoped = commerceCollection();
  scoped.scope.inventory_scope = 'active_or_spent';
  scoped.scope.inventory_filters = {
    campaigns: { mode: 'active_or_spent', effective_status: ['ACTIVE', 'IN_PROCESS', 'WITH_ISSUES'], include_insight_entities: true, excluded_statuses: ['DELETED'] },
    adsets: { mode: 'active_or_spent', effective_status: ['ACTIVE', 'IN_PROCESS', 'WITH_ISSUES'], include_insight_entities: true, excluded_statuses: ['DELETED'] },
    ads: { mode: 'active_or_spent', effective_status: ['ACTIVE', 'IN_PROCESS', 'WITH_ISSUES', 'PENDING_REVIEW', 'PENDING_BILLING_INFO', 'PREAPPROVED'], include_insight_entities: true, excluded_statuses: ['DELETED'] },
    creatives: { mode: 'referenced_by_ads' },
  };
  const savedScoped = saveSnapshot(root, scoped);
  assert.equal(savedScoped.status, 'complete');
  assert.notEqual(savedScoped.scope_key, savedFull.scope_key);
  const scopedReport = fs.readFileSync(renderReport(root, 'act_123', { snapshotId: savedScoped.snapshot_id }).report_path, 'utf8');
  assert.match(scopedReport, /Inventory scope: \*\*active_or_spent\*\*/);

  const invalid = commerceCollection();
  invalid.scope.inventory_scope = 'active_only';
  assert.throws(() => saveSnapshot(root, invalid), /unsupported inventory scope/);

  // Malformed offline active_or_spent imports must fail semantic contract validation.
  const badFilters = [
    () => { const p = commerceCollection(); p.scope.inventory_scope = 'active_or_spent'; return p; },
    () => { const p = structuredClone(scoped); p.scope.inventory_filters.creatives = {}; return p; },
    () => { const p = structuredClone(scoped); p.scope.inventory_filters.campaigns.include_insight_entities = false; return p; },
    () => { const p = structuredClone(scoped); p.scope.inventory_filters.ads.effective_status.push('DELETED'); return p; },
    () => { const p = structuredClone(scoped); p.scope.inventory_filters.campaigns.effective_status = ['PAUSED']; return p; },
    () => { const p = structuredClone(scoped); p.scope.inventory_filters.adsets.excluded_statuses = []; return p; },
    // DELETED row inside scoped inventory
    () => { const p = structuredClone(scoped); p.resources.campaigns.rows[0].effective_status = 'DELETED'; return p; },
    // Partial ad-level Insights while ads claims complete
    () => { const p = structuredClone(scoped); p.insights[3].coverage = { status: 'partial', pagination_exhausted: false }; return p; },
    // Partial ads while creatives / adsets / campaigns claim complete
    () => { const p = structuredClone(scoped); p.resources.ads.status = 'partial'; p.resources.ads.pagination_exhausted = false; p.resources.ads.errors = [{ code: 'PAGE_LIMIT' }]; return p; },
    // Missing parent adset while adsets claims complete
    () => { const p = structuredClone(scoped); p.resources.adsets.rows = p.resources.adsets.rows.filter(r => r.id !== '2'); return p; },
    // Missing parent campaign while campaigns claims complete
    () => { const p = structuredClone(scoped); p.resources.campaigns.rows = p.resources.campaigns.rows.filter(r => r.id !== '1'); return p; },
    // Missing referenced creative while creatives claims complete
    () => { const p = structuredClone(scoped); p.resources.creatives.rows = []; return p; },
    // Unreferenced creative under referenced_by_ads scope (both complete and partial)
    () => { const p = structuredClone(scoped); p.resources.creatives.rows.push({ id: '999', account_id: '123' }); return p; },
    () => { const p = structuredClone(scoped); p.resources.creatives.status = 'partial'; p.resources.creatives.pagination_exhausted = false; p.resources.creatives.errors = [{ code: 'PAGE_LIMIT' }]; p.resources.creatives.rows.push({ id: '999', account_id: '123' }); return p; },
  ];
  for (const makeBad of badFilters) {
    assert.throws(() => saveSnapshot(root, makeBad()), /active_or_spent/);
  }

  // Provider/workspace interoperability: when a retained ad's parent adset was excluded (DELETED),
  // marking adsets partial (MISSING_PARENT_ENTITY) and campaigns partial (CHILD_INVENTORY_INCOMPLETE)
  // saves cleanly as a partial snapshot instead of rejecting publication.
  const deletedParent = structuredClone(scoped);
  deletedParent.source.finished_at = '2026-10-01T00:05:00Z';
  deletedParent.resources.adsets.rows = deletedParent.resources.adsets.rows.filter(r => r.id !== '2');
  deletedParent.resources.adsets.status = 'partial';
  deletedParent.resources.adsets.pagination_exhausted = false;
  deletedParent.resources.adsets.errors = [{ code: 'MISSING_PARENT_ENTITY', message: 'Parent adset excluded.' }];
  deletedParent.resources.campaigns.status = 'partial';
  deletedParent.resources.campaigns.pagination_exhausted = false;
  deletedParent.resources.campaigns.errors = [{ code: 'CHILD_INVENTORY_INCOMPLETE', message: 'Child adsets incomplete.' }];
  const savedPartialParent = saveSnapshot(root, deletedParent);
  assert.equal(savedPartialParent.status, 'partial');

  // applyScopedCoverage preserves non-exhausted status even with empty errors and always produces valid envelopes.
  const nonExhausted = structuredClone(scoped);
  nonExhausted.resources.ads.status = 'partial';
  nonExhausted.resources.ads.pagination_exhausted = false;
  nonExhausted.resources.ads.errors = [];
  applyScopedCoverage(nonExhausted.resources, nonExhausted.insights);
  assert.equal(nonExhausted.resources.ads.status, 'partial');
  assert.equal(nonExhausted.resources.creatives.status, 'partial');
  assert.equal(nonExhausted.resources.adsets.status, 'partial');
  assert.equal(nonExhausted.resources.campaigns.status, 'partial');
  assert.equal(validateCollection(nonExhausted).valid, true);
});
