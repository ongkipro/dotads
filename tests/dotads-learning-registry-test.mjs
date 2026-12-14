#!/usr/bin/env node
/**
 * tests/dotads-learning-registry-test.mjs
 * Offline behavioral tests for dotads algorithm registry, era-shift staleness,
 * anti-bias collective learning validation, PII/secret leak guards, and CLI hooks.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadChangelogs, evaluateEraFreshness } from "../packages/registry/index.mjs";
import { loadExperiments, queryExperiments, validateExperimentRecord } from "../packages/learning/index.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KNOWLEDGE = path.join(ROOT, "knowledge");

function validExperiment(overrides = {}) {
  return {
    id: "exp-meta-id-test-0001",
    schemaVersion: 1,
    platform: "meta",
    api_version: "v26.0",
    algorithm_era: "meta:2026q4-andromeda-gem",
    evidence_tier: "E2",
    truth_basis: "backend_reconciled",
    period_month: "2026-11",
    stratum: {
      market_iso: "ID",
      currency: "IDR",
      funnel_type: "cod_landing_page",
      objective: "OUTCOME_LEADS",
      optimization_event: "Lead",
      attribution_window: "7d_click_1d_view",
      aov_band_usd: "10-25",
      daily_spend_band_usd: "50-150",
    },
    hypothesis: {
      prediction: "Treatment improves backend CPA by at least 15 percent.",
      alternatives: "Weekend auction volatility or creative novelty.",
      falsification: "Backend CPA does not drop by more than 5 percent after 7 days.",
    },
    design: {
      control: "Broad ad set without cap",
      treatment: "Broad ad set with bid cap",
      duration_days: 7,
    },
    outcome: {
      verdict: "SUPPORTED",
      confounders: ["Single niche test"],
      reusable_takeaway: "Bid cap reduced auction bleed on high daily budgets.",
    },
    ...overrides,
  };
}

test("seeded knowledge/algorithms and knowledge/experiments validate cleanly", () => {
  const cl = loadChangelogs(KNOWLEDGE);
  assert.equal(cl.errors.length, 0, cl.errors.join("\n"));
  assert.ok(cl.entries.length >= 7, "expected >= 7 primary-sourced 2026 changelogs");

  const exp = loadExperiments(KNOWLEDGE, cl.entries);
  assert.equal(exp.errors.length, 0, exp.errors.join("\n"));
  assert.ok(exp.records.length >= 2, "expected >= 2 seeded experiments");
});

test("era-shift invalidation downgrades same-month overlap and rejects forged period_end while sparing backend_reconciled", () => {
  const { entries } = loadChangelogs(KNOWLEDGE);

  // Same-month overlap: 2026-10 record overlaps days 1-27 before 2026-10-28 Andromeda shift.
  const octOverlap = validExperiment({
    id: "exp-meta-oct-overlap",
    evidence_tier: "E2",
    truth_basis: "backend_reconciled",
    period_month: "2026-10",
  });
  const eraOct = evaluateEraFreshness(octOverlap, entries);
  assert.equal(eraOct.freshness, "WATCH_ERA_SHIFT");
  assert.ok(eraOct.triggers.some((t) => t.changelog_id === "meta-2026-10-28-andromeda-gem-genrecs"));

  // Forged period_end outside period_month must be rejected by validator.
  const forged = validateExperimentRecord(validExperiment({ period_month: "2026-02", period_end: "2099-01-01" }));
  assert.ok(forged.some((e) => e.includes("must fall within period_month")));

  // Pre-March platform_attributed record is STALE_RETEST_REQUIRED.
  const preShiftPlatform = validExperiment({
    id: "exp-meta-pre-2026-02",
    evidence_tier: "E1",
    truth_basis: "platform_attributed",
    period_month: "2026-02",
  });
  const eraPlat = evaluateEraFreshness(preShiftPlatform, entries);
  assert.equal(eraPlat.freshness, "STALE_RETEST_REQUIRED");
  assert.ok(eraPlat.triggers.some((t) => t.changelog_id === "meta-2026-03-03-link-click-attribution"));

  // Device-side conversion shift (2026-11-12) applies only to platform_attributed,
  // so a 2026-11-05 backend_reconciled record stays CURRENT.
  const novBackend = validExperiment({
    id: "exp-meta-nov-backend",
    evidence_tier: "E2",
    truth_basis: "backend_reconciled",
    period_start: "2026-11-01",
    period_end: "2026-11-08",
    period_month: "2026-11",
  });
  const eraBack = evaluateEraFreshness(novBackend, entries);
  assert.equal(eraBack.freshness, "CURRENT");

  // Same window but platform_attributed IS flagged WATCH_ERA_SHIFT by device-side conversions.
  const novPlatform = validExperiment({
    id: "exp-meta-nov-platform",
    evidence_tier: "E1",
    truth_basis: "platform_attributed",
    period_start: "2026-11-01",
    period_end: "2026-11-08",
    period_month: "2026-11",
  });
  const eraNovPlat = evaluateEraFreshness(novPlatform, entries);
  assert.equal(eraNovPlat.freshness, "WATCH_ERA_SHIFT");
  assert.ok(eraNovPlat.triggers.some((t) => t.changelog_id === "meta-2026-11-12-device-side-conversions"));
});

test("privacy/secret guard rejects account IDs, BM IDs, tokens, URLs, bare domains, separated phones, emails, and leaked keys", () => {
  const leaks = [
    { outcome: { ...validExperiment().outcome, reusable_takeaway: "Worked on act_123456789 account." } },
    { outcome: { ...validExperiment().outcome, reusable_takeaway: "See https://client-store.example.com/lp for funnel." } },
    { outcome: { ...validExperiment().outcome, reusable_takeaway: "Tested landing on brand.co.id and www.client.com." } },
    { outcome: { ...validExperiment().outcome, reusable_takeaway: "Token EAA1234567890abcdefghijklmno leaked." } },
    { outcome: { ...validExperiment().outcome, reusable_takeaway: "Contact owner@brand.co.id or +62 812-3456-7890." } },
    { outcome: { ...validExperiment().outcome, reusable_takeaway: "WhatsApp 6281234567890 converted well." } },
    { stratum: { ...validExperiment().stratum, act_12345678: "sneaky-key" } },
  ];
  for (const patch of leaks) {
    const errs = validateExperimentRecord(validExperiment(patch));
    assert.ok(errs.some((e) => e.includes("PRIVACY/SECRET LEAK")), `expected leak error, got: ${errs.join("; ")}`);
  }
});

test("E3/E4 require backend_reconciled or incremental_lift and survivorship warning fires on all-win sets", () => {
  const badE3 = validateExperimentRecord(validExperiment({ evidence_tier: "E3", truth_basis: "platform_attributed" }));
  assert.ok(badE3.some((e) => e.includes("requires backend_reconciled")));

  const threeWins = [1, 2, 3].map((i) => ({
    ...validExperiment({ id: `exp-meta-win-${i}` }),
    freshness: "CURRENT",
    era_triggers: [],
  }));
  const res = queryExperiments(threeWins, { platform: "meta", market: "ID" });
  assert.ok(res.warnings.some((w) => w.startsWith("SURVIVORSHIP_WARNING")));

  const balanced = [
    ...threeWins,
    { ...validExperiment({ id: "exp-meta-loss-1", outcome: { ...validExperiment().outcome, verdict: "REFUTED" } }), freshness: "CURRENT", era_triggers: [] },
  ];
  const resBal = queryExperiments(balanced, { platform: "meta", market: "ID" });
  assert.ok(!resBal.warnings.some((w) => w.startsWith("SURVIVORSHIP_WARNING")));
});

test("dotads CLI and dotads-reconcile run offline cleanly in an isolated temp home", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dotads-cli-test-"));
  try {
    const ws = path.join(tmp, "ws");
    const env = { ...process.env, HOME: tmp, DOTADS_WORKSPACE_ROOT: ws, SECRETS_ENV_FILE: path.join(tmp, "missing-secrets.env") };

    const st = spawnSync(process.execPath, [path.join(ROOT, "bin/dotads"), "status"], { encoding: "utf8", env });
    assert.equal(st.status, 0, st.stderr);
    assert.match(st.stdout, /algo changelogs/);

    const q = spawnSync(process.execPath, [path.join(ROOT, "bin/dotads"), "learn", "query", "--platform", "meta", "--market", "ID", "--json"], { encoding: "utf8", env });
    assert.equal(q.status, 0, q.stderr);
    const parsed = JSON.parse(q.stdout);
    // corpus grows over time: assert both outcomes stay represented, not exact counts
    assert.ok(parsed.verdicts.SUPPORTED >= 1);
    assert.ok(parsed.verdicts.REFUTED >= 1);

    const rec = spawnSync(path.join(ROOT, "bin/dotads-reconcile"), [], { encoding: "utf8", env });
    assert.equal(rec.status, 0, rec.stderr + rec.stdout);
    assert.equal(fs.statSync(ws).mode & 0o777, 0o700);

    const doc = spawnSync(path.join(ROOT, "bin/dotads-doctor"), [], { encoding: "utf8", env });
    assert.equal(doc.status, 0, doc.stderr + doc.stdout);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
