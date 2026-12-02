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

/** Check every source; one failing source never hides findings from the others. */
export async function runWatch({ entries, fetchText = fetchOfficialPage, today }) {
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
  return results;
}

/** One file per finding: issue title on line 1, a blank line, then the body. */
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
