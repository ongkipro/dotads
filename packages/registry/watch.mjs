/**
 * packages/registry/watch.mjs — detect new platform API versions on the official
 * changelog pages and compare them with the versions knowledge/algorithms/ records.
 *
 * Every source has a canary: the version the registry already records must still be
 * readable on the page. If it is not, the page layout changed and the source reports
 * an error instead of silently finding nothing. The caller supplies fetchText(url),
 * so the logic runs offline in tests.
 */
import fs from "node:fs";
import path from "node:path";

export const SOURCES = {
  google: "https://developers.google.com/google-ads/api/docs/release-notes",
  meta: "https://developers.facebook.com/docs/marketing-api/marketing-api-changelog/",
  tiktok: "https://business-api.tiktok.com/portal/docs/whats-new/",
};

/** Meta changes outside version releases ("Applies to all versions"), one page per year.
 * The cross-year index lags these pages, so read the year pages themselves. */
export const metaOutOfCyclePage = (year) =>
  `https://developers.facebook.com/documentation/ads-commerce/marketing-api/out-of-cycle-changes/occ-${year}.md`;
/** Meta ranking and delivery changes are announced on Engineering at Meta, not the API changelog. */
export const META_ENGINEERING_FEED = "https://engineering.fb.com/feed/";
// Broad on purpose: a false positive costs one reviewed-list line, a miss loses a delivery change.
const ADS_TITLE_RE = /\b(ads?|advertis\w*|ranking|recommend\w*|advantage\+?|andromeda|lattice|gem|genrecs)(?![\w+])/i;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const SOURCE_TITLES = {
  google: "Google Ads API Release Notes",
  meta: "Meta Marketing API Changelog",
  tiktok: "What's New — TikTok API for Business",
};

const USER_AGENT = "dotads-changelog-watch/1.0 (+https://github.com/ongkipro/dotads)";
const VERSION_RE = /^v(\d+)\.(\d+)$/;

export function parseVersion(v) {
  const m = VERSION_RE.exec(String(v));
  return m ? [Number(m[1]), Number(m[2])] : null;
}

export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  return x[0] - y[0] || x[1] - y[1];
}

/** Highest API version each platform's registry entries record. */
export function knownVersions(entries) {
  const known = {};
  for (const e of entries) {
    for (const v of e.api_versions_affected || []) {
      if (!parseVersion(v)) continue;
      if (!known[e.platform] || compareVersions(v, known[e.platform]) > 0) known[e.platform] = v;
    }
  }
  return known;
}

/** Google release notes: one <h3 id="v26-2-2026-11-11"> heading per version ("v26-2026-10-14" is v26.0). */
export function parseGoogleReleases(html) {
  const out = [];
  for (const m of html.matchAll(/<h3[^>]*\bid="v(\d+)(?:-(\d{1,2}))?-(\d{4}-\d{2}-\d{2})"/g)) {
    out.push({ version: `v${m[1]}.${m[2] ?? "0"}`, date: m[3] });
  }
  return out;
}

/** Meta changelog: the page state carries latestApiVersion (JSON-escaped inside the HTML). */
export function parseMetaLatest(html) {
  const m = /latestApiVersion\\?"\s*:\s*\\?"(v\d+\.\d+)/.exec(html);
  return m ? m[1] : null;
}

/** TikTok renders content client-side; only a real "What's New" page for a version carries that SEO title. */
export function isTikTokWhatsNewPage(html) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) return false;
  try {
    return /^What's New\b/.test(JSON.parse(m[1])?.props?.pageProps?.seoTitle || "");
  } catch {
    return false;
  }
}

/** Out-of-cycle year page: one "### Month D, YYYY" heading per change date. */
export function parseMetaOutOfCycleDates(text) {
  const dates = new Set();
  for (const m of text.matchAll(/^#{2,4} (January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})\s*$/gm)) {
    dates.add(`${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`);
  }
  return [...dates].sort();
}

/** Latest out-of-cycle date the registry already cites as a Meta source. */
export function knownMetaOutOfCycle(entries) {
  let known = null;
  for (const e of entries) {
    if (e.platform !== "meta" || !(e.sources || []).some((s) => /\/out-of-cycle-changes\//.test(s.url))) continue;
    if (!known || e.effective_date > known) known = e.effective_date;
  }
  return known;
}

/** Engineering at Meta RSS: items whose title concerns ads, with the date taken from the URL path. */
export function parseMetaEngineeringFeed(xml) {
  const posts = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const link = /<link>\s*(https:\/\/engineering\.fb\.com\/(\d{4})\/(\d{2})\/(\d{2})\/[^<\s]+)\s*<\/link>/.exec(m[1]);
    if (!link) continue;
    const title = (/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/.exec(m[1])?.[1] || "").trim()
      .replace(/&#8217;|&#039;/g, "'").replace(/&amp;/g, "&").replace(/&#8211;|&#8212;/g, "-");
    posts.push({ url: link[1], date: `${link[2]}-${link[3]}-${link[4]}`, title, ads: ADS_TITLE_RE.test(title) });
  }
  return posts;
}

/** Latest Engineering at Meta post date the registry already cites. */
export function knownMetaEngineering(entries) {
  let known = null;
  for (const e of entries) {
    if (e.platform !== "meta" || !(e.sources || []).some((s) => /^https:\/\/engineering\.fb\.com\//.test(s.url))) continue;
    if (!known || e.effective_date > known) known = e.effective_date;
  }
  return known;
}

export async function fetchOfficialPage(url) {
  const res = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.text();
}

const CHECKS = {
  async google(known, fetchText) {
    const releases = parseGoogleReleases(await fetchText(SOURCES.google));
    if (!releases.some((r) => r.version === known)) {
      throw new Error(`release notes no longer list the recorded ${known}; the page layout may have changed`);
    }
    return releases.filter((r) => compareVersions(r.version, known) > 0).map((r) => ({ ...r, url: SOURCES.google }));
  },
  async meta(known, fetchText) {
    const latest = parseMetaLatest(await fetchText(SOURCES.meta));
    if (!latest) throw new Error("latestApiVersion not found; the page layout may have changed");
    return compareVersions(latest, known) > 0 ? [{ version: latest, date: null, url: SOURCES.meta }] : [];
  },
  async tiktok(known, fetchText) {
    if (!isTikTokWhatsNewPage(await fetchText(SOURCES.tiktok + known))) {
      throw new Error(`the What's New page for the recorded ${known} is gone; the page layout may have changed`);
    }
    const [major, minor] = parseVersion(known);
    const found = [];
    for (const version of [`v${major}.${minor + 1}`, `v${major + 1}.0`]) {
      const url = SOURCES.tiktok + version;
      if (isTikTokWhatsNewPage(await fetchText(url))) found.push({ version, date: null, url });
    }
    return found;
  },
};

/**
 * A registry entry skeleton for a newly detected version. summary (and effective_date when
 * the source gives none) stay empty on purpose: `dotads changelog check` rejects the file
 * until a human fills them from the official notes.
 */
export function buildDraft(platform, finding, known, today) {
  const slug = finding.version.replace(/\./g, "-");
  const date = finding.date || "";
  const stem = `${date || "YYYY-MM-DD"}-api-${slug}`;
  const entry = {
    id: `${platform}-${stem}`,
    platform,
    category: "api",
    effective_date: date,
    rollout: "immediate",
    api_versions_affected: [finding.version],
    era_tag: `${platform}:api-${slug}`,
    severity: "info",
    summary: "",
    sources: [{ type: "official_changelog", title: SOURCE_TITLES[platform], date: date || today, url: finding.url }],
    last_verified: today,
  };
  const file = `knowledge/algorithms/${platform}/${stem}.json`;
  const title = `changelog-watch: ${platform} ${finding.version}`;
  const body = [
    `New ${platform} API version detected: **${finding.version}**${date ? ` (released ${date})` : ""}. The registry records ${known}.`,
    "",
    `Official source: ${finding.url}`,
    "",
    `Draft for \`${file}\`. \`summary\`${date ? "" : ", `effective_date` and the date in `id` and the filename"} are left empty on purpose: \`dotads changelog check\` rejects the file until they are filled from the official notes. Also decide \`severity\` and whether an \`invalidation_scope\` applies.`,
    "",
    "```json",
    JSON.stringify(entry, null, 2),
    "```",
  ].join("\n");
  return { file, entry, title, body };
}

/** Draft for an undocumented out-of-cycle date; summary and category stay for a human to fill. */
export function buildOutOfCycleDraft(date, known, today) {
  const year = date.slice(0, 4);
  const [, month, day] = date.split("-").map(Number);
  const url = `https://developers.facebook.com/documentation/ads-commerce/marketing-api/out-of-cycle-changes/occ-${year}#${MONTHS[month - 1].toLowerCase()}-${day}-${year}`;
  const entry = {
    id: `meta-${date}-out-of-cycle`,
    platform: "meta",
    category: "api",
    effective_date: date,
    rollout: "immediate",
    api_versions_affected: [],
    era_tag: `meta:occ-${date}`,
    severity: "info",
    summary: "",
    sources: [{ type: "official_changelog", title: `${year} Out-Of-Cycle Changes`, date, url }],
    last_verified: today,
  };
  const file = `knowledge/algorithms/meta/${date}-out-of-cycle.json`;
  const title = `changelog-watch: meta out-of-cycle ${date}`;
  const body = [
    `New Meta out-of-cycle change dated **${date}** (applies to all API versions). The registry cites out-of-cycle changes through ${known}.`,
    "",
    `Official source: ${url}`,
    "",
    `Draft for \`${file}\`. Rename the id and file after the change, choose \`category\` and \`severity\`, and fill \`summary\` from the official text: \`dotads changelog check\` rejects the empty summary. Skip changes with no delivery, measurement or API effect on our workflows, but record that decision in the issue.`,
    "",
    "```json",
    JSON.stringify(entry, null, 2),
    "```",
  ].join("\n");
  return { file, entry, title, body };
}

async function checkMetaOutOfCycle(known, fetchText, today) {
  const knownYear = Number(known.slice(0, 4));
  const dates = parseMetaOutOfCycleDates(await fetchText(metaOutOfCyclePage(knownYear)));
  if (!dates.includes(known)) {
    throw new Error(`out-of-cycle page for ${knownYear} no longer lists the recorded ${known}; the page layout may have changed`);
  }
  // A new year's page may not exist yet (HTTP 404 or an empty/soft-404 page): warn, never pass silently.
  const warnings = [];
  for (let year = knownYear + 1; year <= Number(today.slice(0, 4)); year++) {
    let found = [];
    try {
      found = parseMetaOutOfCycleDates(await fetchText(metaOutOfCyclePage(year)));
    } catch (err) {
      if (!/HTTP 404/.test(String(err?.message || err))) throw err;
    }
    if (!found.length) warnings.push(`no out-of-cycle dates readable for ${year}; check ${metaOutOfCyclePage(year)} by hand`);
    dates.push(...found);
  }
  const found = dates.filter((d) => d > known).map((date) => {
    const draft = buildOutOfCycleDraft(date, known, today);
    return { version: `occ-${date}`, date, url: draft.entry.sources[0].url, draft };
  });
  return { found, warnings };
}

export function buildEngineeringDraft(post, known, today) {
  const slug = post.url.replace(/\/$/, "").split("/").pop().slice(0, 60).replace(/-+$/, "");
  const entry = {
    id: `meta-${post.date}-${slug}`.slice(0, 96).replace(/-+$/, ""),
    platform: "meta",
    category: "algorithm",
    effective_date: post.date,
    rollout: "production",
    api_versions_affected: [],
    era_tag: `meta:eng-${post.date}`,
    severity: "info",
    summary: "",
    sources: [{ type: "official_engineering_blog", title: post.title, date: post.date, url: post.url }],
    last_verified: today,
  };
  const file = `knowledge/algorithms/meta/${post.date}-${slug}.json`;
  const title = `changelog-watch: meta engineering ${post.date} ${slug}`;
  const body = [
    `New Engineering at Meta post about ads: **${post.title}** (${post.date}). The registry cites engineering posts through ${known}.`,
    "",
    `Official source: ${post.url}`,
    "",
    `Read the post. If it changes delivery, ranking, measurement or advertiser settings, add \`${file}\` (fill \`summary\`, choose \`severity\` and any \`invalidation_scope\`; \`dotads changelog check\` rejects the empty summary). If it does not, add the URL with a reason to \`knowledge/watch-reviewed.json\`.`,
    "",
    "```json",
    JSON.stringify(entry, null, 2),
    "```",
  ].join("\n");
  return { file, entry, title, body };
}

async function checkMetaEngineering(known, fetchText, today, skip) {
  const posts = parseMetaEngineeringFeed(await fetchText(META_ENGINEERING_FEED));
  if (!posts.length) throw new Error("Engineering at Meta feed has no readable posts; the feed layout may have changed");
  // Same-day posts count: skip by URL (cited or reviewed), not by date alone.
  return posts
    .filter((p) => p.ads && p.date >= known && !skip.has(p.url))
    .map((p) => {
      const draft = buildEngineeringDraft(p, known, today);
      return { version: `eng-${draft.entry.id.slice(5)}`, date: p.date, url: p.url, draft };
    });
}

/** Check every source; one failing source never hides findings from the others. */
export async function runWatch({ entries, fetchText = fetchOfficialPage, today, reviewed = [] }) {
  const known = knownVersions(entries);
  const results = [];
  for (const platform of Object.keys(CHECKS)) {
    const k = known[platform] ?? null;
    try {
      if (!k) throw new Error(`the registry records no ${platform} API version to compare against`);
      const found = await CHECKS[platform](k, fetchText);
      results.push({ platform, known: k, found: found.map((f) => ({ ...f, draft: buildDraft(platform, f, k, today) })) });
    } catch (err) {
      results.push({ platform, known: k, found: [], error: String(err?.message || err) });
    }
  }
  const occ = knownMetaOutOfCycle(entries);
  try {
    if (!occ) throw new Error("the registry cites no Meta out-of-cycle change to compare against");
    const { found, warnings } = await checkMetaOutOfCycle(occ, fetchText, today);
    results.push({ platform: "meta", source: "out_of_cycle", known: occ, found, ...(warnings.length ? { warnings } : {}) });
  } catch (err) {
    results.push({ platform: "meta", source: "out_of_cycle", known: occ, found: [], error: String(err?.message || err) });
  }
  const eng = knownMetaEngineering(entries);
  try {
    if (!eng) throw new Error("the registry cites no Engineering at Meta post to compare against");
    const cited = entries.filter(e => e.platform === "meta").flatMap(e => e.sources.map(s => s.url));
    const found = await checkMetaEngineering(eng, fetchText, today, new Set([...reviewed, ...cited]));
    results.push({ platform: "meta", source: "engineering", known: eng, found });
  } catch (err) {
    results.push({ platform: "meta", source: "engineering", known: eng, found: [], error: String(err?.message || err) });
  }
  return results;
}

/** One file per finding: issue title on line 1, a blank line, then the body. */
/** URLs a human already reviewed as not advertiser-facing (knowledge/watch-reviewed.json). */
export function loadReviewed(knowledgeRoot) {
  const file = path.join(knowledgeRoot, "watch-reviewed.json");
  if (!fs.existsSync(file)) return [];
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (data?.schema_version !== 1 || !Array.isArray(data.reviewed)
    || data.reviewed.some((r) => !/^https:\/\//.test(r?.url || "") || typeof r.reason !== "string" || r.reason.trim().length < 10)) {
    throw new Error(`${file}: reviewed entries need an https url and a reason`);
  }
  return data.reviewed.map((r) => r.url);
}

export function writeIssueFiles(results, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const written = [];
  for (const r of results) {
    for (const f of r.found) {
      const file = path.join(dir, `${r.platform}-${f.version.replace(/\./g, "-")}.md`);
      fs.writeFileSync(file, `${f.draft.title}\n\n${f.draft.body}\n`);
      written.push(file);
    }
  }
  return written;
}
