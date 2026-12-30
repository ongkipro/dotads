import { measured } from './_dotads-workspace.mjs';

const placement = ['publisher_platform', 'platform_position', 'impression_device', 'device_platform'];
const supported = [...placement, 'age', 'gender', 'country', 'region'];
const div = (x, y) => x != null && y > 0 && Number.isFinite(x / y) ? x / y : null;
const plus = (x, y) => x != null && y != null && Number.isFinite(x + y) ? x + y : null;
const fmt = n => n == null ? '—' : String(Number(n.toPrecision(8)));
const pct = n => n == null || !Number.isFinite(n * 100) ? '—' : `${fmt(n * 100)}%`;

function amount(value) {
  if (typeof value === 'string' && value.trim()) value = Number(value);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function purchase(list) {
  const hits = Array.isArray(list) ? list.filter(x => x?.action_type === 'omni_purchase') : [];
  return hits.length === 1 ? amount(hits[0]['7d_click']) : null;
}

function observation(row, segment) {
  const outbound = row.outbound_clicks;
  const clicks = Array.isArray(outbound) ? outbound.map(x => ({ action_type: x?.action_type, value: amount(x?.value) })) : amount(outbound);
  const { spend, impressions, outbound_clicks } = measured({ spend: amount(row.spend), impressions: amount(row.impressions), outbound_clicks: clicks });
  return { spend, impressions, outbound_clicks, inline_link_clicks: amount(row.inline_link_clicks),
    purchases: purchase(segment ? row.catalog_segment_actions : row.actions),
    purchase_value: purchase(segment ? row.catalog_segment_value : row.action_values) };
}

// Once a component is missing, its total and dependent ratios stay unknown.
function add(total, item) {
  for (const key of Object.keys(item)) total[key] = plus(total.row_count ? total[key] : 0, item[key]);
  total.row_count++;
}

function metrics(total, spend) {
  const { impressions, inline_link_clicks, outbound_clicks, purchases, purchase_value } = total;
  const { cpm } = measured(total);
  return { ...total, spend_mix_fraction: div(total.spend, spend), link_ctr_fraction: div(inline_link_clicks, impressions),
    link_cpc: div(total.spend, inline_link_clicks), cpm: Number.isFinite(cpm) ? cpm : null,
    outbound_ctr_fraction: div(outbound_clicks, impressions), cpa: div(total.spend, purchases), roas: div(purchase_value, total.spend) };
}

function creativeLookup(resources) {
  const index = name => new Map(resources[name].rows.map(row => [row.id, row]));
  const ads = index('ads'), sets = index('adsets'), campaigns = index('campaigns'), creatives = index('creatives');
  return row => {
    const ad = ads.get(row.ad_id), set = sets.get(row.adset_id);
    if (!ad || !set || !campaigns.has(row.campaign_id) || ad.adset_id !== row.adset_id ||
        ad.campaign_id !== row.campaign_id || set.campaign_id !== row.campaign_id) return null;
    const id = ad.creative?.id ?? ad.creative_id;
    return typeof id === 'string' && /^[1-9]\d{0,31}$/.test(id) && creatives.has(id) &&
      (ad.creative_id == null || ad.creative_id === id) ? id : null;
  };
}

function label(key, value, ordinal) {
  const pattern = key === 'region' ? /^[\p{L}\p{M}][\p{L}\p{M} '-]{0,79}$/u : /^[a-zA-Z0-9_+-]{1,80}$/;
  return typeof value === 'string' && pattern.test(value) && !/\d{7}/.test(value) ? value : `redacted #${ordinal}`;
}

function table(keys, detail = false) {
  const header = [...keys, ...(detail ? ['Creative ID'] : []), 'Rows', 'Spend', 'Spend mix', 'Impressions',
    'Link clicks', 'Link CTR', 'Link CPC', 'CPM', 'Outbound clicks', 'Outbound CTR', 'Purchases', 'Purchase value', 'CPA', 'ROAS'];
  return [`| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`];
}

function line(labels, m) {
  return `| ${[...labels, m.row_count, fmt(m.spend), pct(m.spend_mix_fraction), fmt(m.impressions),
    fmt(m.inline_link_clicks), pct(m.link_ctr_fraction), fmt(m.link_cpc), fmt(m.cpm), fmt(m.outbound_clicks),
    pct(m.outbound_ctr_fraction), fmt(m.purchases), fmt(m.purchase_value), fmt(m.cpa), fmt(m.roas)].join(' | ')} |`;
}

// One validated ad Insights envelope. Never combine other queries from the pinned snapshot.
export function deliveryView(value, envelope) {
  const { query, coverage, rows, errors } = envelope, keys = query.breakdowns ?? [];
  if (coverage.status !== 'complete' || !coverage.pagination_exhausted || errors.length ||
      query.level !== 'ad' || query.time_increment !== 'all_days' || !keys.length || keys.some(k => !supported.includes(k)) ||
      rows.some(r => (r.date_start ?? query.since) !== query.since || (r.date_stop ?? query.until) !== query.until ||
        (r.account_currency != null && r.account_currency !== value.account.currency))) {
    return { status: 'partial', groups: [], markdown: `Coverage: partial or incompatible. Rows: ${rows.length}. Metrics withheld.` };
  }
  if (!rows.length) return { status: 'empty', groups: [], markdown: 'Coverage: complete. Rows: 0. No observations.' };

  // CPAS sales are reported by the retailer's catalog segment. Never mix them with ordinary purchases.
  const segment = value.scope?.metric_profile === 'cpas_v1';
  const lookup = keys.some(k => placement.includes(k)) ? creativeLookup(value.resources) : null;
  const buckets = new Map(), matched = { row_count: 0, spend: 0 }, unmatched = { row_count: 0, spend: 0 };
  let spend = 0;
  for (const row of rows) {
    const tuple = keys.map(k => row[k]), key = JSON.stringify(tuple);
    if (!buckets.has(key)) {
      // Group by the actual tuple before redacting any untrusted display labels.
      const dimensions = Object.fromEntries(keys.map((k, i) => [k, label(k, tuple[i], buckets.size + 1)]));
      buckets.set(key, { dimensions, total: { row_count: 0 }, details: new Map() });
    }
    const bucket = buckets.get(key), item = observation(row, segment);
    add(bucket.total, item);
    spend = plus(spend, item.spend);
    if (lookup) {
      const id = lookup(row), tally = id ? matched : unmatched;
      tally.row_count++;
      tally.spend = plus(tally.spend, item.spend);
      if (!bucket.details.has(id)) bucket.details.set(id, { row_count: 0 });
      add(bucket.details.get(id), item);
    }
  }

  const groups = [], lines = [`Coverage: complete. Rows: ${rows.length}. Spend mix uses this query's total spend.`,
    `Link clicks: \`inline_link_clicks\`. Purchases and value: ${segment ? 'CPAS catalog segment ' : ''}\`omni_purchase\`, explicit \`7d_click\` only. — = unavailable.`, '', ...table(keys)];
  const detail = [];
  for (const { dimensions, total, details } of buckets.values()) {
    const group = { dimensions, ...metrics(total, spend) }, labels = Object.values(dimensions);
    groups.push(group);
    lines.push(line(labels, group));
    for (const [id, part] of details) detail.push(line([...labels, id ?? 'unmatched'], metrics(part, spend)));
  }
  if (lookup) {
    lines.push('', '#### Placement × creative ID', '',
      `Matched rows: ${matched.row_count}, spend ${fmt(matched.spend)}. Unmatched rows: ${unmatched.row_count}, spend ${fmt(unmatched.spend)}. Spend coverage: ${pct(div(matched.spend, spend))}.`,
      '', ...table(keys, true));
  }
  return { status: 'complete', groups, markdown: lines.concat(detail).join('\n') };
}
