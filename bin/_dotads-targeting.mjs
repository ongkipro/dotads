const list = value => Array.isArray(value) ? value : [];
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const join = parts => parts.filter(Boolean).join('; ');
const field = (label, value) => value ? `${label}: ${value}` : '';
const sample = values => values.slice(0, 5).join(', ') + (values.length > 5 ? ` +${values.length - 5}` : '');
const digits = value => (typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)) || (Number.isSafeInteger(value) && value > 0);

function demographics(t) {
  const age = n => Number.isInteger(n) && n > 0 && n <= 100 ? n : null;
  const min = age(t.age_min), max = age(t.age_max);
  const genders = list(t.genders).map(n => n === 1 ? 'men' : n === 2 ? 'women' : '').filter(Boolean);
  return join([min || max ? `${min ?? '?'}–${max ?? '?'}` : '', genders.join(', '),
    field('Language locales', sample(list(t.locales).filter(n => digits(n) && n <= 9999)))]);
}

function location(geo) {
  const countries = list(geo?.countries).filter(code => typeof code === 'string' && /^[A-Z]{2}$/.test(code));
  return join([sample(countries), ...['country_groups', 'regions', 'cities', 'zips', 'geo_markets', 'neighborhoods',
    'places', 'custom_locations', 'location_clusters', 'subcities', 'electoral_districts'].map(key =>
    field(key.replaceAll('_', ' '), list(geo?.[key]).length))]);
}

// Taxonomy IDs only. Neither free-form labels nor custom audience identifiers are safe to print.
function details(spec) {
  return join(['interests', 'behaviors'].map(key => {
    const entries = list(spec?.[key]).filter(record);
    const ids = entries.map(item => item.id).filter(digits);
    return entries.length && `${key}: ${entries.length}${ids.length ? ` (${sample(ids)})` : ''}`;
  }));
}

function audiences(items) {
  const entries = list(items).filter(record);
  const lookalikes = entries.filter(item => item.subtype === 'LOOKALIKE' || item.type === 'LOOKALIKE' ||
    (record(item.lookalike_spec) && Object.keys(item.lookalike_spec).length)).length;
  return entries.length && `custom: ${entries.length}${lookalikes ? ` (${lookalikes} lookalike)` : ''}`;
}

function audience(t) {
  const flexible = list(t.flexible_spec).map((group, i) => field(`Flexible ${i + 1}`, details(group))).filter(Boolean);
  const excluded = join([details(t.exclusions), audiences(t.excluded_custom_audiences)]);
  return join([details(t), ...flexible, audiences(t.custom_audiences), field('Exclude', excluded)]);
}

const platforms = { facebook: 'Facebook', instagram: 'Instagram', messenger: 'Messenger', audience_network: 'Audience Network', threads: 'Threads' };
const positions = ['feed', 'right_hand_column', 'instant_article', 'marketplace', 'video_feeds', 'story', 'search',
  'instream_video', 'facebook_reels', 'facebook_reels_overlay', 'reels_overlay', 'profile_feed', 'stream', 'explore',
  'explore_home', 'reels', 'profile_reels', 'ig_search', 'instagram_reels', 'messenger_home', 'inbox', 'sponsored_messages',
  'classic', 'instream_banner', 'rewarded_video', 'threads_feed'];

function placements(t) {
  const publishers = list(t.publisher_platforms).filter(p => typeof p === 'string' && Object.hasOwn(platforms, p));
  return join([field('Publishers', publishers.map(p => platforms[p]).join(', ')),
    ...Object.entries(platforms).map(([key, name]) => field(name,
      list(t[`${key}_positions`]).filter(p => positions.includes(p)).join(', '))),
    field('Devices', list(t.device_platforms).filter(p => ['desktop', 'mobile'].includes(p)).join(', '))]);
}

export function targetingView(value) {
  const rows = value.resources.adsets.rows;
  let configured = 0;
  const table = rows.map(row => {
    const t = record(row.targeting) ? row.targeting : {};
    const flag = t.targeting_automation?.advantage_audience;
    const cells = [demographics(t), join([location(t.geo_locations), field('Exclude', location(t.excluded_geo_locations))]),
      audience(t), flag === 1 ? 'On' : flag === 0 ? 'Off' : '', placements(t)];
    if (cells.some(Boolean)) configured++;
    return `| ${digits(row.id) ? row.id : '—'} | ${cells.map(cell => cell || '—').join(' | ')} |`;
  });
  const markdown = ['## Ad set targeting', '',
    `${configured} of ${rows.length} ad sets configured (at least one reportable setting in this snapshot).`,
    'Setup only, not delivery. Missing or unrecognized settings (— or ?) are unknown, not broad or automatic.',
    'Interest and behavior counts include sample taxonomy IDs. Custom audiences and finer locations are counts only.', '',
    '| Ad set ID | Age, gender, languages | Location | Audience | Advantage+ Audience | Placement fields |',
    '| --- | --- | --- | --- | --- | --- |', ...table, ''].join('\n');
  return { adsets: rows.length, configured, markdown };
}
