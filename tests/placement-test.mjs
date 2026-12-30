import test from 'node:test';
import assert from 'node:assert/strict';
import { deliveryView } from '../bin/_dotads-placement.mjs';

const resources = {
  campaigns: { rows: [{ id: '1' }] },
  adsets: { rows: [{ id: '2', campaign_id: '1' }] },
  ads: { rows: [
    { id: '3', campaign_id: '1', adset_id: '2', creative: { id: '4' }, name: 'PRIVATE' },
    { id: '5', campaign_id: '1', adset_id: '2', creative_id: '4' },
  ] },
  creatives: { rows: [{ id: '4', body: 'PRIVATE', image_url: 'https://private.example' }] },
};
const stats = n => [{ action_type: 'omni_purchase', '7d_click': n, value: '999', '1d_view': '888' },
  { action_type: 'purchase', '7d_click': '777' }];
const row = {
  ad_id: '3', campaign_id: '1', adset_id: '2', publisher_platform: 'facebook', platform_position: 'feed',
  spend: '10', impressions: '100', inline_link_clicks: '4', clicks: '30',
  outbound_clicks: [{ action_type: 'outbound_click', value: '2' }], actions: stats('2'), action_values: stats('40'),
};
function fixture(rows = [row], breakdowns = ['publisher_platform', 'platform_position']) {
  const query = { level: 'ad', time_increment: 'all_days', since: '2026-01-01', until: '2026-01-31', breakdowns };
  const envelope = { query, coverage: { status: 'complete', pagination_exhausted: true }, rows, errors: [] };
  const value = { account: { currency: 'USD' }, resources: structuredClone(resources), scope: query,
    insights: [{ ...envelope, rows: [{ ...row, spend: '5000' }] }, envelope] };
  return { value, envelope };
}

test('deliveryView refuses untrusted creative identifiers even when both inventories agree', () => {
  for (const id of ['', 'unmatched', '4 | [injected](https://private.example)\n# Injected', null, ['4']]) {
    const { value, envelope } = fixture();
    value.resources.ads.rows[0].creative.id = id;
    value.resources.creatives.rows[0].id = id;
    const { markdown } = deliveryView(value, envelope);
    assert.match(markdown, /Matched rows: 0, spend 0\. Unmatched rows: 1/);
    assert.match(markdown, /\| unmatched \|/);
    assert.doesNotMatch(markdown, /injected|private\.example/i);
  }
});

test('deliveryView reads CPAS sales only from the catalog segment', () => {
  const segment = { ...row, catalog_segment_actions: stats('5'), catalog_segment_value: stats('100') };
  const ordinary = fixture([segment]);
  assert.equal(deliveryView(ordinary.value, ordinary.envelope).groups[0].purchases, 2);
  for (const [item, purchases, roas] of [[segment, 5, 10], [row, null, null]]) {
    const { value, envelope } = fixture([item]);
    value.scope = { ...value.scope, metric_profile: 'cpas_v1' };
    const view = deliveryView(value, envelope);
    assert.equal(view.groups[0].purchases, purchases);
    assert.equal(view.groups[0].roas, roas);
    assert.match(view.markdown, /CPAS catalog segment/);
  }
});

test('deliveryView groups one envelope by full tuple; ratios use totals, not averages', () => {
  const { value, envelope } = fixture([row, { ...row, ad_id: '5', spend: '20', impressions: '400',
    inline_link_clicks: '6', outbound_clicks: '3', actions: stats('1'), action_values: stats('20') },
  { ...row, platform_position: 'story' }, { ...row, publisher_platform: 'instagram' }]);
  const before = structuredClone(value);
  const view = deliveryView(value, envelope);
  assert.deepEqual(value, before);
  assert.deepEqual(JSON.parse(JSON.stringify(view)), view);
  assert.equal(view.status, 'complete');
  assert.equal(view.groups.length, 3);
  assert.deepEqual(view.groups[0], {
    dimensions: { publisher_platform: 'facebook', platform_position: 'feed' }, row_count: 2,
    spend: 30, spend_mix_fraction: 0.6, impressions: 500, inline_link_clicks: 10, link_ctr_fraction: 0.02,
    link_cpc: 3, cpm: 60, outbound_clicks: 5, outbound_ctr_fraction: 0.01,
    purchases: 3, purchase_value: 60, cpa: 10, roas: 2,
  });
  assert.match(view.markdown, /facebook \| feed \| 4 \| 2 \| 30 \| 60% \| 500/);
  assert.match(view.markdown, /Matched rows: 4, spend 50.*Spend coverage: 100%/);
  assert.doesNotMatch(JSON.stringify(view), /private|https:|999|777|888/i);
});

test('deliveryView keeps missing separate from zero, never substitutes aliases or other windows', () => {
  const zero = { ...row, actions: stats('0'), action_values: stats('0'), inline_link_clicks: '0', outbound_clicks: '0' };
  const missing = { ...row, platform_position: 'reels', actions: [{ action_type: 'omni_purchase', value: '12' }, stats('2')[1]],
    action_values: [...stats('3'), stats('5')[0]], inline_link_clicks: null, outbound_clicks: [] };
  const { value, envelope } = fixture([zero, { ...zero, platform_position: 'story', spend: '0', impressions: '0' },
    missing, { ...row, platform_position: 'reels', ad_id: '5' }]);
  const [a, b, c] = deliveryView(value, envelope).groups;
  assert.deepEqual([a.purchases, a.purchase_value, a.roas, a.link_ctr_fraction, a.outbound_ctr_fraction], [0, 0, 0, 0, 0]);
  assert.deepEqual([a.link_cpc, a.cpa, b.cpm, b.roas, b.link_ctr_fraction], Array(5).fill(null));
  assert.equal(c.spend, 20);
  assert.deepEqual([c.purchases, c.purchase_value, c.roas, c.cpa, c.inline_link_clicks, c.outbound_clicks], Array(6).fill(null));
});

test('deliveryView reports missing spend and exact creative join coverage without dropping rows', () => {
  const { value, envelope } = fixture([row, { ...row, ad_id: '6', spend: '30' }]);
  const view = deliveryView(value, envelope);
  assert.equal(view.groups[0].spend, 40);
  assert.match(view.markdown, /Matched rows: 1, spend 10.*Unmatched rows: 1, spend 30.*Spend coverage: 25%/);
  assert.match(view.markdown, /feed \| unmatched \| 1 \| 30 \| 75%/);
  envelope.rows[1].spend = null;
  const missing = deliveryView(value, envelope);
  assert.equal(missing.groups[0].spend, null);
  assert.equal(missing.groups[0].spend_mix_fraction, null);
  assert.match(missing.markdown, /Spend coverage: —/);
  for (const change of [r => r.campaigns.rows.pop(), r => r.adsets.rows.pop(), r => r.creatives.rows.pop(),
    r => { r.ads.rows[0].creative_id = '5'; }, r => { r.adsets.rows[0].campaign_id = '7'; },
    r => { r.ads.rows[0].adset_id = '6'; }, r => { r.ads.rows[0].campaign_id = '7'; }]) {
    const f = fixture();
    change(f.value.resources);
    assert.match(deliveryView(f.value, f.envelope).markdown, /Matched rows: 0.*Unmatched rows: 1/);
  }
});

test('deliveryView redacts unsafe tuple data without merging groups; demographics do not expose creative IDs', () => {
  const { value, envelope } = fixture(['a|b\n<script>', 'https://private.example', 'private@example.test', 'West Java']
    .map(region => ({ ...row, region, age: '65+' })), ['age', 'region']);
  const view = deliveryView(value, envelope);
  assert.equal(new Set(view.groups.map(x => x.dimensions.region)).size, 4);
  assert.match(view.markdown, /65\+ \| West Java/);
  assert.doesNotMatch(JSON.stringify(view), /private|script|a\|b|creative/i);
});

test('deliveryView withholds partial, unsupported or inconsistent observations; exhausted empty is distinct', () => {
  const { value, envelope } = fixture();
  for (const patch of [{ coverage: { status: 'partial', pagination_exhausted: true } },
    { coverage: { status: 'complete', pagination_exhausted: false } }, { errors: ['PRIVATE'] },
    { query: { ...envelope.query, breakdowns: ['ad_name'] } }, { query: { ...envelope.query, breakdowns: [] } },
    { rows: [{ ...row, date_start: '2026-01-02' }] }, { rows: [{ ...row, account_currency: 'EUR' }] }]) {
    const view = deliveryView(value, { ...envelope, ...patch });
    assert.equal(view.status, 'partial');
    assert.deepEqual(view.groups, []);
    assert.doesNotMatch(view.markdown, /facebook|PRIVATE|\||10|ROAS/i);
  }
  const empty = deliveryView(value, { ...envelope, rows: [] });
  assert.equal(empty.status, 'empty');
  assert.deepEqual(empty.groups, []);
});
