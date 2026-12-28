/**
 * packages/registry/index.mjs — Platform Algorithm & Measurement Changelog Registry.
 *
 * Tracks primary-sourced platform algorithm, API, and measurement shifts across
 * Meta, Google, TikTok, and Pinterest, and computes automatic era-shift freshness
 * (`CURRENT` | `WATCH_ERA_SHIFT` | `STALE_RETEST_REQUIRED`) for empirical records.
 */
import fs from "node:fs";
import path from "node:path";

export const VALID_PLATFORMS = new Set(["meta", "google", "tiktok", "pinterest", "shopee"]);
export const VALID_TRUTH_BASIS = new Set(["vendor_claim", "platform_attributed", "backend_reconciled", "incremental_lift"]);
export const VALID_CATEGORIES = new Set(["algorithm", "measurement", "api", "targeting", "policy"]);
export const VALID_SEVERITIES = new Set(["info", "breaking_comparability", "breaking_api", "breaking_delivery"]);
export const VALID_DOWNGRADES = new Set(["WATCH_ERA_SHIFT", "STALE_RETEST_REQUIRED"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Native JSON.parse silently keeps the last duplicate key, including escaped aliases.
// In valid JSON every colon outside a string represents exactly one object member.
export function parseEvidenceJson(text) {
  let members = 0;
  const parsed = JSON.parse(text, (_, value) => {
    if (value && typeof value === "object" && !Array.isArray(value)) members += Object.keys(value).length;
    return value;
  });
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    if (quoted && text[i] === "\\") i++;
    else if (text[i] === '"') quoted = !quoted;
    else if (!quoted && text[i] === ":") members--;
  }
  if (members !== 0) throw new Error("Duplicate JSON member");
  return parsed;
}

export function calendarDay(value) {
  if (typeof value !== "string" || !DATE_RE.test(value) || value.startsWith("0000")) return false;
  const day = new Date(value);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

// Only sources already reviewed in this registry. Add new publishers with a cited fixture.
const publishers = new Map([
  ["developers.facebook.com", "meta"], ["engineering.fb.com", "meta"],
  ["www.facebook.com", "meta"], ["business.meta.com", "meta"],
  ["developers.google.com", "google"], ["business-api.tiktok.com", "tiktok"],
]);

function sourceKind(src, platform) {
  if (!src || typeof src.title !== "string" || !src.title.trim() || !calendarDay(src.date) ||
      typeof src.url !== "string" || !/^https:\/\/[^\s\\]+$/.test(src.url) ||
      (Object.hasOwn(src, "platform") && src.platform !== platform)) return null;
  let url;
  try { url = new URL(src.url); } catch { return null; }
  if (url.username || url.password || url.port) return null;
  const owner = publishers.get(url.hostname);
  if (owner && owner !== platform) return null;
  if (src.type === "secondary_press") return "secondary";
  if (owner !== platform || typeof src.type !== "string" || !/^official_[a-z_]+$/.test(src.type)) return null;
  if (platform === "google" && !/^\/(google-ads|ads)\//.test(url.pathname)) return null;
  if (platform === "tiktok" && !url.pathname.startsWith("/portal/docs/")) return null;
  if (url.hostname === "www.facebook.com" && !url.pathname.startsWith("/business/")) return null;
  if (url.hostname === "developers.facebook.com" && !/^\/(docs\/marketing-api|documentation\/ads-commerce)(\/|$)/.test(url.pathname)) return null;
  return "primary";
}

export function matchesEra(platform, tag) {
  return VALID_PLATFORMS.has(platform) && typeof tag === "string" &&
    tag.startsWith(`${platform}:`) && /^[a-z]+:[a-z0-9][a-z0-9_-]*$/.test(tag);
}

// Nobody can verify in the future; UTC+14 is the earliest local day. Source and effective dates may be
// future because release notes list announced changes under their planned date.
export function validateChangelogEntry(entry, filePath = "<memory>",
  today = new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10)) {
  if (!calendarDay(today)) throw new RangeError("today must be YYYY-MM-DD");
  const errors = [];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return [`${filePath}: entry must be a JSON object`];
  }
  if (typeof entry.id !== "string" || !/^[a-z0-9][a-z0-9-]{2,95}$/.test(entry.id)) {
    errors.push(`${filePath}: invalid id`);
  }
  if (!VALID_PLATFORMS.has(entry.platform)) {
    errors.push(`${filePath}: invalid platform ${JSON.stringify(entry.platform)}`);
  }
  if (!VALID_CATEGORIES.has(entry.category)) {
    errors.push(`${filePath}: invalid category ${JSON.stringify(entry.category)}`);
  }
  if (!calendarDay(entry.effective_date)) {
    errors.push(`${filePath}: effective_date must be YYYY-MM-DD`);
  }
  if (typeof entry.id === "string" && !entry.id.startsWith(`${entry.platform}-`)) {
    errors.push(`${filePath}: changelog id must match platform`);
  }
  if (!matchesEra(entry.platform, entry.era_tag)) {
    errors.push(`${filePath}: era_tag must be '<platform>:<slug>'`);
  }
  if (!VALID_SEVERITIES.has(entry.severity)) {
    errors.push(`${filePath}: invalid severity ${JSON.stringify(entry.severity)}`);
  }
  if (typeof entry.summary !== "string" || entry.summary.trim().length < 10) {
    errors.push(`${filePath}: summary must be a descriptive string`);
  }
  if (!Array.isArray(entry.sources) || entry.sources.length === 0) {
    errors.push(`${filePath}: sources must be a non-empty array of primary sources`);
  } else {
    const kinds = entry.sources.map(src => sourceKind(src, entry.platform));
    if (kinds.includes(null) || !kinds.includes("primary")) {
      errors.push(`${filePath}: require dated HTTPS citations and a reviewed primary source for this platform`);
    }
  }
  if (!calendarDay(entry.last_verified) || entry.last_verified > today) errors.push(`${filePath}: invalid last_verified date`);
  if (entry.invalidation_scope != null) {
    const sc = entry.invalidation_scope;
    if (typeof sc !== "object" || !VALID_DOWNGRADES.has(sc.downgrade_status)) {
      errors.push(`${filePath}: invalidation_scope.downgrade_status must be WATCH_ERA_SHIFT or STALE_RETEST_REQUIRED`);
    }
    const filters = ["applies_to_objectives", "applies_to_truth_basis", "applies_to_funnels"];
    if (Object.keys(sc).some(key => !["downgrade_status", "applies_to_before", ...filters].includes(key)) ||
        filters.some(key => Object.hasOwn(sc, key) && (!Array.isArray(sc[key]) ||
          !sc[key].length || sc[key].some(value => typeof value !== "string" || !value.trim())))) {
      errors.push(`${filePath}: invalid or unknown invalidation_scope filter`);
    }
    if (Array.isArray(sc.applies_to_truth_basis) && sc.applies_to_truth_basis.some(value => !VALID_TRUTH_BASIS.has(value))) {
      errors.push(`${filePath}: unknown invalidation_scope truth basis`);
    }
    if (!calendarDay(sc.applies_to_before)) {
      errors.push(`${filePath}: invalidation_scope.applies_to_before must be YYYY-MM-DD`);
    }
  }
  return errors;
}

export function loadChangelogs(knowledgeRoot, platform) {
  const algoRoot = path.join(knowledgeRoot, "algorithms");
  const entries = [];
  const errors = [];
  const seenIds = new Set();

  if (!fs.existsSync(algoRoot)) return { entries, errors };

  for (const platformDir of fs.readdirSync(algoRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!platformDir.isDirectory() || (platform !== undefined && platformDir.name !== platform)) continue;
    const pDir = path.join(algoRoot, platformDir.name);
    for (const file of fs.readdirSync(pDir).filter((f) => f.endsWith(".json")).sort()) {
      const full = path.join(pDir, file);
      let parsed;
      try {
        parsed = parseEvidenceJson(fs.readFileSync(full, "utf8"));
      } catch (err) {
        errors.push(`${full}: JSON parse error: ${err.message}`);
        continue;
      }
      const errs = validateChangelogEntry(parsed, full);
      if (parsed && parsed.platform && parsed.platform !== platformDir.name) {
        errs.push(`${full}: platform '${parsed.platform}' does not match directory '${platformDir.name}'`);
      }
      if (parsed && parsed.id) {
        if (seenIds.has(parsed.id)) errs.push(`${full}: duplicate changelog id '${parsed.id}'`);
        seenIds.add(parsed.id);
      }
      if (errs.length) {
        errors.push(...errs);
      } else {
        entries.push({ ...parsed, _file: full });
      }
    }
  }
  entries.sort((a, b) => b.effective_date.localeCompare(a.effective_date) || a.id.localeCompare(b.id));
  return { entries, errors };
}

function recordComparisonDate(record) {
  // Use the conservative window start so any record overlapping pre-shift days
  // is flagged for era review rather than falsely passing as CURRENT.
  if (calendarDay(record.period_start)) return record.period_start;
  if (typeof record.period_month === "string" && calendarDay(`${record.period_month}-01`)) return `${record.period_month}-01`;
  return "1970-01-01";
}

/**
 * Evaluate an empirical record against platform algorithm/measurement changelogs.
 * Returns { freshness: "CURRENT"|"WATCH_ERA_SHIFT"|"STALE_RETEST_REQUIRED", triggers: [...] }.
 */
export function evaluateEraFreshness(record, changelogs) {
  const recDate = recordComparisonDate(record);
  const triggers = [];
  let rank = 0; // 0 = CURRENT, 1 = WATCH_ERA_SHIFT, 2 = STALE_RETEST_REQUIRED

  for (const ch of changelogs) {
    if (ch.platform !== record.platform) continue;
    const scope = ch.invalidation_scope;
    if (!scope) continue;
    if (recDate >= scope.applies_to_before) continue;

    if (Array.isArray(scope.applies_to_objectives) && scope.applies_to_objectives.length > 0) {
      const obj = record.stratum?.objective;
      if (!obj || !scope.applies_to_objectives.includes(obj)) continue;
    }
    if (Array.isArray(scope.applies_to_truth_basis) && scope.applies_to_truth_basis.length > 0) {
      if (!scope.applies_to_truth_basis.includes(record.truth_basis)) continue;
    }
    if (Array.isArray(scope.applies_to_funnels) && scope.applies_to_funnels.length > 0) {
      const fnl = record.stratum?.funnel_type;
      if (!fnl || !scope.applies_to_funnels.includes(fnl)) continue;
    }

    const r = scope.downgrade_status === "STALE_RETEST_REQUIRED" ? 2 : 1;
    if (r > rank) rank = r;
    triggers.push({
      changelog_id: ch.id,
      effective_date: ch.effective_date,
      category: ch.category,
      downgrade_status: scope.downgrade_status,
      summary: ch.summary,
    });
  }

  const freshness = rank === 2 ? "STALE_RETEST_REQUIRED" : rank === 1 ? "WATCH_ERA_SHIFT" : "CURRENT";
  return { freshness, triggers };
}
