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
export const VALID_CATEGORIES = new Set(["algorithm", "measurement", "api", "targeting", "policy"]);
export const VALID_SEVERITIES = new Set(["info", "breaking_comparability", "breaking_api", "breaking_delivery"]);
export const VALID_DOWNGRADES = new Set(["WATCH_ERA_SHIFT", "STALE_RETEST_REQUIRED"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

export function validateChangelogEntry(entry, filePath = "<memory>") {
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
  if (typeof entry.effective_date !== "string" || !DATE_RE.test(entry.effective_date)) {
    errors.push(`${filePath}: effective_date must be YYYY-MM-DD`);
  }
  if (typeof entry.era_tag !== "string" || !entry.era_tag.includes(":")) {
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
    for (const src of entry.sources) {
      if (!src || typeof src.title !== "string" || typeof src.url !== "string" || !/^https:\/\//.test(src.url)) {
        errors.push(`${filePath}: every source requires title and https:// url`);
      }
    }
  }
  if (entry.invalidation_scope != null) {
    const sc = entry.invalidation_scope;
    if (typeof sc !== "object" || !VALID_DOWNGRADES.has(sc.downgrade_status)) {
      errors.push(`${filePath}: invalidation_scope.downgrade_status must be WATCH_ERA_SHIFT or STALE_RETEST_REQUIRED`);
    }
    if (typeof sc.applies_to_before !== "string" || !DATE_RE.test(sc.applies_to_before)) {
      errors.push(`${filePath}: invalidation_scope.applies_to_before must be YYYY-MM-DD`);
    }
  }
  return errors;
}

export function loadChangelogs(knowledgeRoot) {
  const algoRoot = path.join(knowledgeRoot, "algorithms");
  const entries = [];
  const errors = [];
  const seenIds = new Set();

  if (!fs.existsSync(algoRoot)) return { entries, errors };

  for (const platformDir of fs.readdirSync(algoRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!platformDir.isDirectory()) continue;
    const pDir = path.join(algoRoot, platformDir.name);
    for (const file of fs.readdirSync(pDir).filter((f) => f.endsWith(".json")).sort()) {
      const full = path.join(pDir, file);
      let parsed;
      try {
        parsed = JSON.parse(fs.readFileSync(full, "utf8"));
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
  if (typeof record.period_start === "string" && DATE_RE.test(record.period_start)) return record.period_start;
  if (typeof record.period_month === "string" && MONTH_RE.test(record.period_month)) return `${record.period_month}-01`;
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
