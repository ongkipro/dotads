import { parseArgs } from 'node:util';
import { researchMap } from './_dotads-center.mjs';
import { adsMap, mapSnapshot, mapRevisions } from './_dotads-workspace.mjs';

const edges = { campaign: 'campaigns', adset: 'adsets', ad: 'ads', creative: 'creatives' };
const glossary = {
  campaign: 'Campaign objective and parent of ad sets',
  adset: 'Delivery group under a campaign',
  ad: 'Ad under an ad set; links to a creative when saved',
  creative: 'Search saved title, body, link and video copy plus dynamic text variants',
  catalog: 'Product catalog ID referenced by a saved object, not a product listing',
  product_set: 'Product group ID referenced by a saved object',
  pixel: 'Pixel ID in a promoted object',
  page: 'Page ID in a promoted object or creative story'
};
const usage = `AdsMap | offline Meta navigation
  dotads map [--bm KEY|ID [--account act_ID]] [--json]
  dotads map --research --bm ID --account act_ID --json      isolated learning only
  dotads map --bm KEY --account act_ID --objects                 summary
  dotads map --bm KEY --account act_ID --type ad --find TEXT     search
  dotads map --bm KEY --account act_ID --type ad --id ID         exact record
  dotads map --bm KEY --account act_ID --related catalog:ID      direct links
  Use --snapshots for saved scope pointers (not every historical revision).
  Add --snapshot ID to pin a revision; --limit 1..100 and --offset N page results.
  Default: last complete snapshot in the last selected scope. No live access.
  IDs and names are local evidence, never authorization. References are not ownership.`;
const fold = text => text.normalize('NFKC').toLowerCase();
const label = text => JSON.stringify(text).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '?');

function options(argv) {
  const strings = ['bm', 'account', 'type', 'id', 'find', 'related', 'snapshot', 'limit', 'offset'];
  const spec = Object.fromEntries(strings.map(k => [k, { type: 'string', multiple: true }]));
  const { values } = parseArgs({ args: argv, options: { ...spec, research: { type: 'boolean' }, objects: { type: 'boolean' }, snapshots: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean' } } });
  for (const key of strings) if (values[key]) {
    if (values[key].length !== 1 || !values[key][0].trim()) throw Error();
    values[key] = values[key][0];
  }
  const v = values;
  if (v.related) {
    const [type, id, ...extra] = v.related.split(':');
    if (!Object.hasOwn(glossary, type) || !/^\d+$/.test(id) || extra.length) throw Error();
  }
  if ((v.id && (!v.type || !/^\d+$/.test(v.id))) || (v.type && !Object.hasOwn(glossary, v.type)) ||
      (v.limit && !/^(?:[1-9]\d?|100)$/.test(v.limit)) || (v.offset && !/^\d{1,9}$/.test(v.offset)) ||
      (v.snapshot && !/^s_\d{14,17}_[a-f0-9]{20}$/.test(v.snapshot))) throw Error();
  if (v.snapshots && (v.objects || v.type || v.id || v.find || v.snapshot || v.related)) throw Error();
  v.objects ||= v.snapshots || strings.slice(2).some(k => v[k] !== undefined);
  if (v.objects && (!v.bm || !v.account)) throw Error();
  return v;
}

// Project only the selected snapshot. Never copy raw creatives, targeting, URLs or metrics into the index.
function search(account, opts) {
  const offset = Number(opts.offset ?? 0), limit = Number(opts.limit ?? 20);
  if (opts.snapshots) {
    const pointers = mapRevisions(account.directory);
    return { total: pointers.length, offset, verified: false, pointers: pointers.slice(offset, offset + limit) };
  }
  const { resources, ...info } = mapSnapshot(account.directory, account.id, opts.snapshot);
  if (!resources) return info;
  const nodes = new Map();
  const counts = Object.fromEntries(Object.keys(glossary).map(key => [key, 0]));
  const coverage = {};
  function node(type, id) {
    const key = `${type}:${id}`;
    if (!nodes.has(key)) {
      nodes.set(key, { type, id, links: new Set(), evidence: 'reference' });
      if (!Object.hasOwn(edges, type)) counts[type]++;
    }
    return nodes.get(key);
  }
  for (const [type, resource] of Object.entries(edges)) {
    coverage[type] = resources[resource].status;
    for (const [index, row] of resources[resource].rows.entries()) {
      const item = node(type, row.id);
      counts[type]++;
      item.evidence = 'record';
      item.source = `data/snapshots/${info.snapshot}/${resource}.json#/rows/${index}`;
      if (typeof row.name === 'string') item.name = row.name;
      const status = row.effective_status ?? row.status;
      if (typeof status === 'string') item.status = status;
      if (opts.find && type === 'creative') {
        const story = row.object_story_spec;
        const texts = [row.title, row.body];
        for (const part of [story?.link_data, story?.video_data, story?.template_data, story?.photo_data]) {
          texts.push(part?.name, part?.title, part?.message, part?.description, part?.link_description, part?.caption);
        }
        for (const variants of [row.asset_feed_spec?.bodies, row.asset_feed_spec?.titles, row.asset_feed_spec?.descriptions]) {
          if (Array.isArray(variants)) for (const variant of variants) texts.push(variant?.text);
        }
        item.copy = texts.filter(x => typeof x === 'string');
      }
      function connect(kind, value) {
        if (value == null) return;
        if (Number.isSafeInteger(value)) value = String(value);
        if (typeof value !== 'string' || !/^\d+$/.test(value)) { info.invalid_references = true; return; }
        const target = node(kind, value);
        item.links.add(`${kind}:${value}`);
        target.links.add(`${type}:${row.id}`);
      }
      if (type === 'adset' || type === 'ad') connect('campaign', row.campaign_id);
      if (type === 'ad') {
        connect('adset', row.adset_id);
        connect('creative', row.creative?.id ?? row.creative_id);
      }
      const promoted = row.promoted_object;
      connect('catalog', promoted?.product_catalog_id);
      connect('product_set', promoted?.product_set_id);
      connect('product_set', row.product_set_id);
      connect('pixel', promoted?.pixel_id);
      connect('page', promoted?.page_id);
      connect('page', row.object_story_spec?.page_id);
    }
  }
  const missing_records = {};
  for (const { type, evidence } of nodes.values()) {
    if (evidence === 'reference' && Object.hasOwn(edges, type)) missing_records[type] = (missing_records[type] ?? 0) + 1;
  }
  const result = { ...info, counts, coverage, missing_records, references_only: ['catalog', 'product_set', 'pixel', 'page'] };
  if (!opts.type && !opts.find && !opts.related && !opts.id && !opts.limit && !opts.offset) return result;
  const query = opts.find && fold(opts.find.trim());
  const hits = [];
  let total = 0;
  for (const { copy, links, ...item } of nodes.values()) {
    if ((opts.type && item.type !== opts.type) || (opts.id && item.id !== opts.id) || (opts.related && !links.has(opts.related))) continue;
    if (query) {
      const fields = [item.name, item.id, ...(copy ?? [])];
      if (item.type === 'ad') for (const key of links) if (key.startsWith('creative:')) {
        const creative = nodes.get(key);
        fields.push(creative.name, ...(creative.copy ?? []));
      }
      if (!fields.some(s => s && fold(s).includes(query))) continue;
    }
    if (total++ < offset || hits.length >= limit) continue;
    hits.push({ ...item, links: Array.from(links).slice(0, 12), link_count: links.size });
  }
  return { ...result, total, offset, hits };
}

function printMap(map) {
  console.log(`AdsMap | Meta | ${map.mode} | ${map.research_only ? "learning-only" : "local only"}`);
  for (const bm of map.businesses) {
    console.log(`${bm.key} | ${label(bm.name)} (${bm.id})`);
    for (const account of bm.accounts ?? []) {
      console.log(`  ${account.id} | ${label(account.name)}`);
      if (account.directory) console.log(`  Directory: ${label(account.directory)}`);
    }
    if (bm.accounts?.length === 0) console.log('  No registered accounts.');
  }
  if (!map.businesses.length) console.log('No registered businesses.');
  const data = map.inventory;
  if (!data) return;
  if (data.pointers) {
    console.log(`${data.total} unverified snapshot pointers | offset ${data.offset}`);
    for (const p of data.pointers) console.log(`${p.snapshot} | ${p.since} to ${p.until} | ${p.status} | ${label(p.finished_at)}`);
    return;
  }
  console.log(`Selection: ${data.selection} | latest attempt: ${data.latest_attempt}`);
  if (!data.snapshot) return console.log('No complete snapshot in the selected scope. Not evidence of an empty account.');
  console.log(`${data.snapshot} | ${data.status} | ${data.since} to ${data.until} | saved source time ${label(data.finished_at)} | ${label(data.inventory_scope)}`);
  console.log(Object.entries(data.counts).map(([k, n]) => `${k}: ${n} (${data.coverage[k] ?? 'references only'})`).join(' | '));
  for (const [type, count] of Object.entries(data.missing_records)) console.log(`Referenced without a saved record: ${type} × ${count}`);
  if (data.invalid_references) console.log('Warning: invalid references omitted.');
  if (!data.hits) return;
  console.log(`${data.total} matches | offset ${data.offset} | showing ${data.hits.length}`);
  for (const item of data.hits) {
    console.log(`${item.type}:${item.id} ${label(item.name ?? '')} ${label(item.status ?? '')} | ${item.source ?? 'reference only'}`);
    if (item.link_count) console.log(`  Links (${item.link_count}): ${item.links.join(', ')}${item.link_count > item.links.length ? ' … use --related' : ''}`);
  }
}

export function runMap(argv) {
  let opts;
  try { opts = options(argv); }
  catch { console.error('Invalid AdsMap options. Run dotads map --help.'); process.exitCode = 2; return; }
  if (opts.help) {
    console.log(opts.json ? JSON.stringify({ usage, glossary }) : usage + '\n' + Object.entries(glossary).map(([k,v]) => `  ${k}: ${v}`).join('\n'));
    return;
  }
  try {
    const map = opts.research ? researchMap(opts.bm, opts.account) : adsMap(opts.bm, opts.account);
    if (opts.objects) map.inventory = search(map.businesses[0].accounts[0], opts);
    if (opts.json) console.log(JSON.stringify(map));
    else printMap(map);
  } catch {
    console.error('AdsMap: check workspace status, exact BM/account registration and snapshot integrity. Do not switch accounts.');
    process.exitCode = 1;
  }
}
