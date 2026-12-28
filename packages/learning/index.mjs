/**
 * packages/learning/index.mjs — Collective Anti-Bias Empirical Learning Engine.
 *
 * Enforces:
 *   1. Evidence tiers (E0-E4) & truth_basis separation (platform_attributed vs backend_reconciled vs incremental_lift)
 *   2. Mandatory Context Stratification Keys (preventing Simpson's paradox across funnels/markets/spend bands)
 *   3. Pre-registered hypothesis + confounders + equal storage of SUPPORTED, REFUTED, and INCONCLUSIVE outcomes
 *   4. Automatic Survivorship Bias detection when matching corpus contains zero negative/inconclusive findings
 *   5. Strict client-side PII / secret / client-identity leakage scanner before any record enters knowledge/
 *   6. Automatic Algorithm Era Freshness evaluation via packages/registry/index.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { VALID_PLATFORMS, VALID_TRUTH_BASIS, evaluateEraFreshness, matchesEra, calendarDay, parseEvidenceJson } from "../registry/index.mjs";

export const VALID_TIERS = new Set(["E0", "E1", "E2", "E3", "E4"]);
export { VALID_TRUTH_BASIS };
export const VALID_VERDICTS = new Set(["SUPPORTED", "REFUTED", "INCONCLUSIVE"]);

const REQUIRED_STRATUM_KEYS = [
  "market_iso",
  "currency",
  "funnel_type",
  "objective",
  "optimization_event",
  "attribution_window",
  "aov_band_usd",
  "daily_spend_band_usd",
];

// Client-side de-identification leak patterns (must NEVER appear in collective corpus keys or values).
const LEAK_PATTERNS = [
  { name: "meta_access_token", re: /\bEAA[A-Za-z0-9]{20,}\b/ },
  { name: "ad_account_id", re: /\bact_\d{5,}\b/i },
  { name: "bm_folder_id", re: /\bbm_\d{5,}\b/i },
  { name: "url_or_domain", re: /\bhttps?:\/\/[^\s"']+/i },
  { name: "bare_domain", re: /\b(?:www\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|co\.id|my\.id|biz\.id|id|net|org|io|shop|store|app|dev|ai)\b/i },
  { name: "email_address", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ },
  { name: "phone_number", re: /(?:^|[^\d])(?:\+?62|08)[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,5}\b/ },
  { name: "secret_assignment", re: /\b(?:ACCESS_TOKEN|META_ACCESS_TOKEN|GOOGLE_ADS_DEVELOPER_TOKEN|TIKTOK_ACCESS_TOKEN)\s*[:=]/i },
];

function scanStringForLeaks(str, location) {
  const leaks = [];
  for (const pat of LEAK_PATTERNS) {
    if (pat.re.test(str)) {
      leaks.push(`${location} matched forbidden pattern '${pat.name}'`);
    }
  }
  return leaks;
}

function scanForLeaks(value, keyPath = "") {
  const leaks = [];
  if (typeof value === "string") {
    return scanStringForLeaks(value, keyPath || "<root>");
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => leaks.push(...scanForLeaks(item, `${keyPath}[${idx}]`)));
    return leaks;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      const childPath = keyPath ? `${keyPath}.${k}` : k;
      leaks.push(...scanStringForLeaks(k, `${childPath} (key)`));
      leaks.push(...scanForLeaks(v, childPath));
    }
  }
  return leaks;
}

export function validateExperimentRecord(record, filePath = "<memory>", changelogs) {
  const errors = [];
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return [`${filePath}: experiment record must be a JSON object`];
  }
  if (record.schemaVersion !== 1) errors.push(`${filePath}: schemaVersion must be 1`);
  if (typeof record.id !== "string" || !/^exp-[a-z0-9-]{4,90}$/.test(record.id)) {
    errors.push(`${filePath}: id must match ^exp-[a-z0-9-]{4,90}$`);
  }
  if (!VALID_PLATFORMS.has(record.platform)) {
    errors.push(`${filePath}: invalid platform ${JSON.stringify(record.platform)}`);
  }
  if (typeof record.id === "string" && !record.id.startsWith(`exp-${record.platform}-`)) {
    errors.push(`${filePath}: experiment id must match platform`);
  }
  if (!matchesEra(record.platform, record.algorithm_era)) {
    errors.push(`${filePath}: algorithm_era must match platform`);
  } else if (changelogs && !changelogs.some(c => c.platform === record.platform && c.era_tag === record.algorithm_era)) {
    errors.push(`${filePath}: algorithm_era not registered on this platform`);
  }
  for (const section of ["stratum", "hypothesis", "design", "outcome"]) {
    const value = record[section];
    if (value && Object.hasOwn(value, "platform") && value.platform !== record.platform) {
      errors.push(`${filePath}: ${section}.platform conflicts with platform`);
    }
  }
  if (!VALID_TIERS.has(record.evidence_tier)) {
    errors.push(`${filePath}: invalid evidence_tier ${JSON.stringify(record.evidence_tier)}`);
  }
  if (!VALID_TRUTH_BASIS.has(record.truth_basis)) {
    errors.push(`${filePath}: invalid truth_basis ${JSON.stringify(record.truth_basis)}`);
  }
  if ((record.evidence_tier === "E3" || record.evidence_tier === "E4")
      && record.truth_basis !== "backend_reconciled"
      && record.truth_basis !== "incremental_lift") {
    errors.push(`${filePath}: evidence_tier ${record.evidence_tier} requires backend_reconciled or incremental_lift truth_basis`);
  }
  if (typeof record.period_month !== "string" || !calendarDay(record.period_month + "-01")) {
    errors.push(`${filePath}: period_month must be YYYY-MM`);
  } else {
    for (const field of ["period_start", "period_end"]) {
      if (record[field] != null) {
        if (!calendarDay(record[field])) {
          errors.push(`${filePath}: ${field} must be YYYY-MM-DD`);
        } else if (!record[field].startsWith(`${record.period_month}-`)) {
          errors.push(`${filePath}: ${field} (${record[field]}) must fall within period_month (${record.period_month})`);
        }
      }
    }
    if (typeof record.period_start === "string" && typeof record.period_end === "string" && record.period_start > record.period_end) {
      errors.push(`${filePath}: period_start (${record.period_start}) must be <= period_end (${record.period_end})`);
    }
  }

  // Context Stratification Key (anti-Simpson's paradox)
  if (!record.stratum || typeof record.stratum !== "object") {
    errors.push(`${filePath}: stratum object is required`);
  } else {
    for (const k of REQUIRED_STRATUM_KEYS) {
      if (typeof record.stratum[k] !== "string" || !record.stratum[k].trim()) {
        errors.push(`${filePath}: stratum.${k} must be a non-empty string`);
      }
    }
  }

  // Pre-registered hypothesis protocol
  const hyp = record.hypothesis;
  if (!hyp || typeof hyp !== "object") {
    errors.push(`${filePath}: hypothesis object is required`);
  } else {
    for (const f of ["prediction", "alternatives", "falsification"]) {
      if (typeof hyp[f] !== "string" || hyp[f].trim().length < 5) {
        errors.push(`${filePath}: hypothesis.${f} is required`);
      }
    }
  }

  // Experiment design
  const des = record.design;
  if (!des || typeof des !== "object") {
    errors.push(`${filePath}: design object is required`);
  } else {
    if (typeof des.control !== "string" || !des.control.trim()) errors.push(`${filePath}: design.control is required`);
    if (typeof des.treatment !== "string" || !des.treatment.trim()) errors.push(`${filePath}: design.treatment is required`);
    if (!Number.isInteger(des.duration_days) || des.duration_days < 1) errors.push(`${filePath}: design.duration_days must be >= 1`);
  }

  // Outcome + confounders (anti-cherry-picking)
  const out = record.outcome;
  if (!out || typeof out !== "object") {
    errors.push(`${filePath}: outcome object is required`);
  } else {
    if (!VALID_VERDICTS.has(out.verdict)) {
      errors.push(`${filePath}: outcome.verdict must be SUPPORTED, REFUTED, or INCONCLUSIVE`);
    }
    if (!Array.isArray(out.confounders) || out.confounders.length === 0 ||
        out.confounders.some(value => typeof value !== "string" || !value.trim())) {
      errors.push(`${filePath}: outcome.confounders must list at least one limitation or confounder`);
    }
    if (typeof out.reusable_takeaway !== "string" || out.reusable_takeaway.trim().length < 10) {
      errors.push(`${filePath}: outcome.reusable_takeaway is required`);
    }
  }

  // Privacy / secret leakage gate
  for (const leak of scanForLeaks(record)) {
    errors.push(`${filePath}: PRIVACY/SECRET LEAK: ${leak}`);
  }

  return errors;
}

// Omit changelogs to skip the registered-era check; pass [] to require one.
export function loadExperiments(knowledgeRoot, changelogs, platform) {
  const expRoot = path.join(knowledgeRoot, "experiments");
  const records = [];
  const errors = [];
  const seenIds = new Set();

  if (!fs.existsSync(expRoot)) return { records, errors };

  for (const platformDir of fs.readdirSync(expRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!platformDir.isDirectory() || (platform !== undefined && platformDir.name !== platform)) continue;
    const pDir = path.join(expRoot, platformDir.name);
    for (const file of fs.readdirSync(pDir).filter((f) => f.endsWith(".json")).sort()) {
      const full = path.join(pDir, file);
      let parsed;
      try {
        parsed = parseEvidenceJson(fs.readFileSync(full, "utf8"));
      } catch (err) {
        errors.push(`${full}: invalid JSON (${err.message})`);
        continue;
      }
      const errs = validateExperimentRecord(parsed, full, changelogs);
      if (parsed && parsed.platform && parsed.platform !== platformDir.name) {
        errs.push(`${full}: platform '${parsed.platform}' does not match directory '${platformDir.name}'`);
      }
      if (parsed && parsed.id) {
        if (file !== `${parsed.id}.json`) {
          errs.push(`${full}: filename '${file}' must match id '${parsed.id}.json'`);
        }
        if (seenIds.has(parsed.id)) errs.push(`${full}: duplicate experiment id '${parsed.id}'`);
        seenIds.add(parsed.id);
      }
      if (errs.length) {
        errors.push(...errs);
      } else {
        const era = evaluateEraFreshness(parsed, changelogs ?? []);
        records.push({ ...parsed, freshness: era.freshness, era_triggers: era.triggers, _file: full });
      }
    }
  }
  return { records, errors };
}

const TIER_RANK = { E4: 4, E3: 3, E2: 2, E1: 1, E0: 0 };
const FRESHNESS_RANK = { CURRENT: 2, WATCH_ERA_SHIFT: 1, STALE_RETEST_REQUIRED: 0 };

/**
 * Stratified query with anti-bias summary statistics.
 * Never silently collapses different funnels/markets; reports survivorship warnings and contradiction counts.
 */
function reviewReasons(record) {
  const reasons = [];
  if (!record.stratum.ad_type) reasons.push("UNTYPED");
  if (record.truth_basis === "vendor_claim") reasons.push("VENDOR_CLAIM");
  if (record.evidence_tier === "E0") reasons.push("E0");
  if (record.freshness !== "CURRENT") reasons.push(record.freshness);
  return reasons;
}

export function queryExperiments(records, filter = {}) {
  if (!VALID_PLATFORMS.has(filter.platform)) throw new Error("Select exactly one registered platform");
  const matches = records.filter((r) => {
    if (r.platform !== filter.platform) return false;
    if (filter.market && r.stratum?.market_iso?.toUpperCase() !== filter.market.toUpperCase()) return false;
    if (filter.funnel && r.stratum?.funnel_type !== filter.funnel) return false;
    if (filter.objective && r.stratum?.objective !== filter.objective) return false;
    if (filter.freshOnly && r.freshness !== "CURRENT") return false;
    if (filter.q) {
      const needle = filter.q.toLowerCase();
      const hay = JSON.stringify([r.id, r.stratum, r.hypothesis, r.design, r.outcome]).toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  matches.sort((a, b) =>
    (FRESHNESS_RANK[b.freshness] - FRESHNESS_RANK[a.freshness])
    || (TIER_RANK[b.evidence_tier] - TIER_RANK[a.evidence_tier])
    || b.period_month.localeCompare(a.period_month)
    || a.id.localeCompare(b.id)
  );

  const counts = { SUPPORTED: 0, REFUTED: 0, INCONCLUSIVE: 0 };
  const freshnessCounts = { CURRENT: 0, WATCH_ERA_SHIFT: 0, STALE_RETEST_REQUIRED: 0 };
  for (const m of matches) {
    counts[m.outcome.verdict] = (counts[m.outcome.verdict] || 0) + 1;
    freshnessCounts[m.freshness] = (freshnessCounts[m.freshness] || 0) + 1;
  }

  const warnings = [];
  if (counts.SUPPORTED >= 3 && counts.REFUTED === 0 && counts.INCONCLUSIVE === 0) {
    warnings.push("SURVIVORSHIP_WARNING: matching corpus contains only SUPPORTED outcomes (0 refuted/inconclusive); treat win rates with caution.");
  }
  if (freshnessCounts.WATCH_ERA_SHIFT > 0 || freshnessCounts.STALE_RETEST_REQUIRED > 0) {
    warnings.push(
      `ERA_SHIFT_WARNING: ${freshnessCounts.WATCH_ERA_SHIFT} WATCH_ERA_SHIFT and ${freshnessCounts.STALE_RETEST_REQUIRED} STALE_RETEST_REQUIRED record(s) predate a platform algorithm/measurement change.`
    );
  }

  return {
    platform: filter.platform,
    total: matches.length,
    verdicts: counts,
    freshness: freshnessCounts,
    warnings,
    records: matches.map(({ _file, ...rest }) => ({ ...rest, review_reasons: reviewReasons(rest) })),
  };
}
