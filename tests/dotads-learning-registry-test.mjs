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
import { loadChangelogs, evaluateEraFreshness, validateChangelogEntry, VALID_PLATFORMS, parseEvidenceJson } from "../packages/registry/index.mjs";
import { loadExperiments, queryExperiments, validateExperimentRecord } from "../packages/learning/index.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
import { monitor, monitorTick } from "../packages/learning/monitor.mjs";
import { recall } from "../packages/learning/recall.mjs";
const KNOWLEDGE = path.join(ROOT, "knowledge");

const context = { platform: "meta", market: "ID", currency: "IDR", funnel: "cod_landing_page",
  objective: "OUTCOME_LEADS", event: "Lead", attribution: "7d_click_1d_view",
  ad_type: "paid-social", topic: "meta-id-leads" };

test("recall keeps exact strata, contrary results and era warnings separate from leads", () => {
  const seed = validExperiment({ freshness: "CURRENT" });
  const typed = { ...seed, id: "current", stratum: { ...seed.stratum, ad_type: "paid-social" },
    outcome: { ...seed.outcome, verdict: "REFUTED" } };
  const stale = { ...typed, id: "old", freshness: "STALE_RETEST_REQUIRED" };
  assert.deepEqual(recall(context, [typed, seed], []).warnings, []);
  const rows = [typed, seed, stale];
  const brief = recall(context, rows, []);
  assert.deepEqual(brief.current.map(r => r.outcome.verdict), ["REFUTED"]);
  assert.deepEqual(brief.review.map(r => r.reasons), [["UNTYPED"], ["STALE_RETEST_REQUIRED"]]);
  assert.equal(brief.warnings.length, 1);
  assert.match(brief.warnings[0], /^ERA_SHIFT_WARNING: 0 WATCH_ERA_SHIFT and 1 STALE_RETEST_REQUIRED/);
  assert.deepEqual(brief.current[0].design, typed.design);
  assert.deepEqual(brief.current[0].hypothesis, typed.hypothesis);
  assert.equal(brief.excluded, 0);
  assert.equal(recall({ ...context, event: "Purchase" }, [typed], []).excluded, 1);
  assert.equal(recall({ ...context, market: "TH" }, [typed], []).excluded, 0);
  for (const change of [{ market: "TH" }, { currency: "USD" }, { platform: "google", topic: "google-id-leads" },
    { event: "Purchase" }, { attribution: "1d_click" }, { funnel: "marketplace_cpas_affiliate" },
    { objective: "OUTCOME_SALES" }, { ad_type: "organic-social" }]) {
    const other = recall({ ...context, ...change }, [typed], []);
    assert.equal(other.current.length + other.review.length, 0);
  }
});

test("reposts keep one origin and a 2:1 split stays a conflict, not a vote", () => {
  const cite = (origin, channel, position, date) => ({ platform: "meta", claim: "feed-match", origin, channel, position, date });
  const { research } = recall({ ...context, research: [cite("demo-study", "forum", "supports", "2025-01-05"),
    cite("demo-study", "youtube", "supports", "2025-01-06"), cite("demo-counter", "paper", "disputes", "2025-02-01")] }, [], []);
  assert.equal(research.length, 1);
  assert.equal(research[0].conflict, true);
  assert.deepEqual(research[0].origins.map(o => [o.origin, o.evidence.length]), [["demo-counter", 1], ["demo-study", 2]]);
  assert.deepEqual(Object.keys(research[0]).sort(), ["claim", "conflict", "origins"]);
});

test("monitor wakes when only a matched experiment's design or dates are corrected", () => {
  const row = validExperiment({ freshness: "CURRENT", stratum: { ...validExperiment().stratum, ad_type: context.ad_type } });
  const first = monitorTick(context, [row], []);
  assert.equal(monitorTick(context, [{ ...row, _file: "/moved" }], [], undefined, first.cursor).status, "unchanged");
  for (const patch of [{ design: { ...row.design, duration_days: 3 } }, { design: { ...row.design, treatment: "Cost cap" } },
    { period_end: "2026-11-20" }, { hypothesis: { ...row.hypothesis, falsification: "Changed rule" } }, { api_version: "v27.0" }]) {
    const next = monitorTick(context, [{ ...row, ...patch }], [], undefined, first.cursor);
    assert.equal(next.status, "changed");
    assert.doesNotMatch(JSON.stringify(next), /Cost cap|Changed rule/);
  }
});

test("monitor cursor ignores record order and foreign twins but sees withheld notebook edits", () => {
  const row = validExperiment({ freshness: "CURRENT", stratum: { ...validExperiment().stratum, ad_type: context.ad_type } });
  const other = { ...row, id: "exp-meta-id-test-0002" };
  const first = monitorTick(context, [row, other], []);
  for (const rows of [[other, row], [row, other, { ...row, platform: "google" }]]) {
    assert.equal(monitorTick(context, rows, [], undefined, first.cursor).status, "unchanged");
  }
  const wider = monitorTick(context, [row, other, { ...row, id: "exp-meta-id-test-0003",
    stratum: { ...row.stratum, currency: "USD" } }], [], undefined, first.cursor);
  assert.deepEqual([first.excluded, wider.status, wider.excluded], [0, "changed", 1]);
  const note = { id: "a".repeat(16) + "/" + "b".repeat(16), context: context.topic, term: context.ad_type,
    source: "summary", from: [], meaning: "Private original" };
  const tick = (after, ...matches) => monitorTick({ ...context,
    notebook: { status: matches.length > 1 ? "ambiguous" : "matched", matches } }, [], [], undefined, after);
  const second = { ...note, id: note.id.replaceAll("b", "c"), source: "synthetic", meaning: "Private second" };
  for (const rest of [[], [second]]) {
    const before = tick(undefined, note, ...rest);
    const next = tick(before.cursor, { ...note, meaning: "Private corrected" }, ...rest);
    assert.equal(next.status, "changed");
    assert.doesNotMatch(JSON.stringify(next), /Private/);
  }
});

test("selected notebook context can abstain and ambiguous meanings withhold text", () => {
  const match = { id: "a".repeat(16) + "/" + "b".repeat(16), context: context.topic, term: context.ad_type,
    source: "synthetic", from: [], meaning: "Private example" };
  const second = { ...match, id: match.id.replaceAll("b", "c"), meaning: "Different example" };
  const read = (status, ...matches) => recall({ ...context, notebook: { status, matches } }, [], []).notebook;
  assert.equal(recall(context, [], [], undefined).notebook.status, "not_supplied");
  assert.equal(read("unknown").status, "unknown");
  assert.equal(read("matched", match).advisory_text, match.meaning);
  const ambiguous = read("ambiguous", match, second);
  assert.equal(ambiguous.review_required, true);
  assert.equal(ambiguous.advisory_text, null);
  assert.ok(!JSON.stringify(ambiguous).includes("example"));
  assert.throws(() => read("matched", match, second));
  assert.throws(() => read("matched", match, match));
  assert.throws(() => read("matched", { ...match, context: "other" }));
  assert.throws(() => read("matched", { ...match, term: "catalog" }));
  assert.equal(read("matched", { ...match, source: "meta-ads" }).advisory_text, match.meaning);
  for (const source of ["google", "tiktok-ads", "shopee_ads"]) {
    assert.throws(() => read("matched", { ...match, source }), /notebook/);
  }
  // Unknown keys are refused, including a well-meant native platform label.
  for (const platform of ["google", "meta"]) assert.throws(() => read("matched", { ...match, platform }), /notebook/);
  const summary = { ...match, source: "summary", from: [second.id] };
  const advice = read("matched", summary);
  assert.equal(advice.advisory_text, null);
  assert.equal(advice.review_required, true);
  const monitor = monitorTick({ ...context, notebook: { status: "matched", matches: [summary] } }, [], []);
  assert.ok(monitor.checks.includes("verify_notebook_lineage"));
  assert.doesNotMatch(JSON.stringify(monitor), /Private example/);
});

test("monitor revisits changing evidence, suppresses replays and stops on errors", async () => {
  const events = [], delays = [];
  const run = options => monitor(options, after => {
    if (events.length === 3) throw new Error("bad evidence");
    const packet = events.length < 2 ? context : { ...context, research: [
      { platform: "meta", origin: "first", claim: "creative", channel: "paper", position: "supports", date: "2024-01-01" },
      { platform: "meta", origin: "second", claim: "creative", channel: "forum", position: "disputes", date: "2024-01-02" },
    ] };
    return monitorTick(packet, [], [], undefined, after);
  }, event => events.push(event), ms => delays.push(ms));
  for (const options of [{ runs: "0" }, { runs: "289" }, { after: "bad" }, { "interval-seconds": "1" },
    { runs: "100", "interval-seconds": "3600" }]) await assert.rejects(run(options));
  assert.deepEqual(events, []);
  await assert.rejects(run({ runs: "5" }), /bad evidence/);
  assert.deepEqual(delays, [300000, 300000, 300000]);
  assert.deepEqual(events.map(e => e.status), ["changed", "unchanged", "changed"]);
  assert.ok(events[2].checks.includes("check_conflicting_sources"));
});

test("monitor CLI emits only safe state and accepts a previous cursor", () => {
  const input = JSON.stringify(context);
  const run = (...args) => spawnSync(process.execPath, [path.join(ROOT, "bin/dotads"), "learn", "monitor", ...args],
    { input, encoding: "utf8", timeout: 10000 });
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const event = JSON.parse(first.stdout);
  assert.equal(event.mode, "review_only");
  assert.equal(event.account, null);
  assert.deepEqual(JSON.parse(run("--after", event.cursor).stdout), { status: "unchanged", platform: "meta", cursor: event.cursor });
  for (const args of [["--runs", "1", "--runs", "1"], ["--after", "private-marker"], ["--account", "act_123"]]) {
    const bad = run(...args);
    assert.equal(bad.status, 2);
    assert.equal(bad.stdout, "");
    assert.doesNotMatch(bad.stderr, /private-marker/);
  }
});

test("offline recall CLI accepts only bounded local context; no secret reflection or fallback", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dotads-recall-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const run = (input, ...args) => spawnSync(process.execPath, [path.join(ROOT, "bin/dotads"), "learn", "recall", ...args],
    { input, cwd: dir, env: { HOME: dir }, encoding: "utf8", timeout: 10000 });
  const good = run(JSON.stringify({ ...context, market: "TH", currency: "THB", research: [
    { platform: "meta", origin: "post-a", claim: "offer-change", date: "2024-01-01", channel: "forum", position: "unclear" }] }));
  assert.equal(good.status, 0, good.stderr);
  const brief = JSON.parse(good.stdout);
  assert.equal(brief.account, null);
  assert.equal(brief.research[0].origins.length, 1);
  assert.ok(brief.platform_changes.every(c => c.id.startsWith("meta-")));
  assert.ok(brief.platform_changes.length);
  for (const input of ["private-marker", '{"platform":"google",' + JSON.stringify(context).slice(1), " ".repeat(65536) + JSON.stringify(context),
    ...[{ platform: "unsupported" }, { market: "" }, { research: [{}] }, { extra: "private-marker" }].map(o => JSON.stringify({ ...context, ...o }))]) {
    const bad = run(input);
    assert.equal(bad.status, 2);
    assert.equal(bad.stdout, "");
    assert.doesNotMatch(bad.stderr, /private-marker/);
  }
  assert.equal(run(JSON.stringify(context), "--account", "act_123").status, 2);
  assert.deepEqual(fs.readdirSync(dir), []);
});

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

test("each platform sees only its own era, experiment, advice, research and cursor", () => {
  const platforms = [...VALID_PLATFORMS];
  const changes = platforms.map(platform => ({
    platform, id: platform + "-test", era_tag: platform + ":test", effective_date: "2026-12-01",
    category: "algorithm", summary: platform + " synthetic change",
    invalidation_scope: { applies_to_before: "2026-12-01", downgrade_status: "WATCH_ERA_SHIFT" },
  }));
  const records = platforms.map(platform => validExperiment({ platform, algorithm_era: platform + ":test",
    id: "exp-" + platform + "-fixture", stratum: { ...validExperiment().stratum, ad_type: context.ad_type },
    freshness: "CURRENT" }));
  const cursors = new Set();
  for (const platform of platforms) {
    const topic = platform + "-id-leads";
    const research = [{ platform, origin: "studio", claim: "format", channel: "forum", date: "2024-01-01", position: "supports" }];
    const notebook = { status: "matched", matches: [{ id: "a".repeat(16) + "/" + "b".repeat(16),
      context: topic, source: "synthetic", from: [], term: context.ad_type, meaning: platform + " example" }] };
    const packet = { ...context, platform, topic, notebook, research };
    const brief = recall(packet, records, changes);
    assert.deepEqual(brief.current.map(r => r.platform), [platform]);
    assert.deepEqual(brief.platform_changes.map(c => c.id), [platform + "-test"]);
    assert.equal(brief.notebook.advisory_text, platform + " example");
    const first = monitorTick(packet, records, changes);
    assert.equal(first.platform, platform);
    cursors.add(first.cursor);
    const own = records.find(r => r.platform === platform);
    assert.deepEqual(validateExperimentRecord(own, "fixture", changes), []);
    assert.deepEqual(evaluateEraFreshness(own, changes).triggers.map(t => t.changelog_id), [platform + "-test"]);
    const foreign = changes.filter(c => c.platform !== platform);
    assert.equal(evaluateEraFreshness(own, foreign).freshness, "CURRENT");
    assert.equal(monitorTick(packet, [own], changes.filter(c => c.platform === platform), undefined, first.cursor).status, "unchanged");
    if (platform !== "meta") {
      assert.throws(() => recall(packet, records, changes, {}), /Meta context/);
      assert.throws(() => monitorTick(packet, records, changes, {}), /Meta only/);
    }
    for (const other of foreign) {
      assert.throws(() => recall({ ...packet, topic: other.platform + "-id-leads", notebook: undefined }, records, changes), /Topic/);
      assert.throws(() => recall({ ...packet, research: [{ ...research[0], platform: other.platform }] }, records, changes), /platform/);
      assert.throws(() => recall({ ...packet, notebook: { ...notebook, matches: [
        { ...notebook.matches[0], context: other.platform + "-id-leads" }] } }, records, changes), /notebook/);
      assert.ok(validateExperimentRecord({ ...own, algorithm_era: other.era_tag }).some(e => e.includes("algorithm_era")));
    }
  }
  assert.equal(cursors.size, platforms.length);
  assert.throws(() => queryExperiments(records), /platform/);
});

test("evidence parsing refuses duplicate platform keys even in nested or escaped forms", () => {
  const good = { nested: [{ platform: "meta", title: 'Title: "platform": \\ and : punctuation' }, { platform: "google" }] };
  assert.deepEqual(parseEvidenceJson(JSON.stringify(good)), good);
  assert.throws(() => parseEvidenceJson('{"platform":"meta","platform":"google"}'), /Duplicate/);
  assert.throws(() => parseEvidenceJson('{"nested":[{"platform":"meta","plat\\u0066orm":"google"}]}'), /Duplicate/);
});

test("algorithm sources must include a native primary publisher; bad dates and scope typos fail closed", () => {
  const { entries } = loadChangelogs(KNOWLEDGE);
  const google = entries.find(c => c.platform === "google");
  const meta = entries.find(c => c.platform === "meta" && c.invalidation_scope);
  const source = google.sources[0];
  for (const entry of [google, meta]) assert.deepEqual(validateChangelogEntry(entry), []);
  // Announced changes carry their planned date, but nobody can verify them in the future.
  assert.deepEqual(validateChangelogEntry({ ...google, effective_date: "2099-01-01", sources: [{ ...source, date: "2099-01-01" }] }), []);
  const invalid = [
    { sources: meta.sources }, { sources: [source, ...meta.sources] },
    { sources: [{ ...source, type: "secondary_press" }] },
    { sources: [{ ...source, platform: "tiktok" }] },
    { sources: [{ ...source, date: "2026-02-29" }] },
    { effective_date: "2026-02-31" }, { last_verified: "2026-13-01" },
    { last_verified: "2099-01-01" },
    ...["https://developers.google.com.example.org/ads/release", "https://developers.google.com@www.facebook.com/business/",
      "https://developer.example.org/google-ads/test", "https://developers.google.com/maps/docs",
      "https://developers.google.com:8080/ads/docs", "https://[bad"].map(url => ({ sources: [{ ...source, url }] })),
  ];
  for (const patch of invalid) assert.ok(validateChangelogEntry({ ...google, ...patch }).length > 0);
  for (const patch of [{ platform: "google" }, { applies_to_before: "2025-02-29" },
    { applies_to_objectives: "SALES" }, { applies_to_objective: ["SALES"] }, { applies_to_truth_basis: ["platfrm_attributed"] }, { applies_to_funnels: [] }]) {
    assert.ok(validateChangelogEntry({ ...meta, invalidation_scope: { ...meta.invalidation_scope, ...patch } }).length);
  }
  for (const patch of [{ period_month: "2026-99" }, { period_start: "2026-11-31" },
    { design: { ...validExperiment().design, platform: "google" } },
    { outcome: { ...validExperiment().outcome, confounders: [" "] } }]) {
    assert.ok(validateExperimentRecord(validExperiment(patch)).length);
  }
  assert.deepEqual(validateExperimentRecord(validExperiment({ period_month: "2024-02", period_end: "2024-02-29" })), []);
});

test("vendor and E0 claims remain visible without becoming exact evidence; provenance changes wake the monitor", () => {
  const { entries } = loadChangelogs(KNOWLEDGE);
  const native = entries.find(c => c.platform === "meta");
  const typed = validExperiment({ freshness: "CURRENT", stratum: { ...validExperiment().stratum, ad_type: context.ad_type } });
  const rows = [{ ...typed, evidence_tier: "E0" }, { ...typed, id: "exp-meta-other", truth_basis: "vendor_claim" }];
  const brief = recall(context, rows, [native]);
  assert.deepEqual(brief.current, []);
  assert.deepEqual(brief.review.map(r => r.reasons), [["VENDOR_CLAIM"], ["E0"]]);
  assert.deepEqual(brief.platform_changes[0].sources, native.sources);
  const first = monitorTick(context, rows, [native]);
  assert.equal(first.exact, 0);
  assert.equal(first.related, 2);
  assert.ok(first.checks.includes("no_exact_precedent"));
  const reordered = Object.fromEntries(Object.entries(context).reverse());
  assert.equal(monitorTick(reordered, rows, [native], undefined, first.cursor).status, "unchanged");
  const updated = { ...native, sources: native.sources.map(s => ({ ...s, title: "Corrected citation" })) };
  const next = monitorTick(context, rows, [updated], undefined, first.cursor);
  assert.equal(next.status, "changed");
  assert.doesNotMatch(JSON.stringify(next), /Corrected citation|https:/);
});

test("registry rejects foreign tags, mismatched IDs and unregistered eras; loaders skip unrelated files", t => {
  const { entries } = loadChangelogs(KNOWLEDGE);
  const google = entries.find(c => c.platform === "google");
  assert.ok(validateChangelogEntry({ ...google, era_tag: "meta:test" }).some(e => e.includes("era_tag")));
  assert.ok(validateChangelogEntry({ ...google, id: "meta-test" }).some(e => e.includes("id must match")));
  assert.ok(validateExperimentRecord(validExperiment({ id: "exp-google-wrong" })).some(e => e.includes("id must match")));
  assert.ok(validateExperimentRecord(validExperiment({ algorithm_era: "meta:unreviewed" }), "test", entries)
    .some(e => e.includes("not registered")));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "isolated-knowledge-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const area of ["algorithms", "experiments"]) {
    fs.mkdirSync(path.join(root, area, "meta"), { recursive: true });
    fs.writeFileSync(path.join(root, area, "meta", "broken.json"), "{");
  }
  assert.equal(loadChangelogs(root, "google").errors.length, 0);
  assert.equal(loadExperiments(root, [], "google").errors.length, 0);
  assert.equal(loadChangelogs(root, "meta").errors.length, 1);
  assert.equal(loadExperiments(root, [], "meta").errors.length, 1);
  const dir = path.join(root, "experiments", "google");
  fs.mkdirSync(dir);
  const row = validExperiment({ platform: "google", id: "exp-google-fixture", algorithm_era: "google:unreviewed" });
  fs.writeFileSync(path.join(dir, row.id + ".json"), JSON.stringify(row));
  assert.deepEqual(loadExperiments(root, undefined, "google").records.map(r => r.id), [row.id]);
  assert.match(loadExperiments(root, [], "google").errors.join(), /not registered/);
});

test("CLI requires one platform and never borrows Meta defaults for empty platforms", () => {
  const run = (...args) => spawnSync(process.execPath, [path.join(ROOT, "bin/dotads"), ...args, "--json"],
    { encoding: "utf8", timeout: 10000 });
  for (const cmd of [["changelog", "list"], ["learn", "query"]]) {
    for (const args of [[], ["--platform", "other"], ["--platform", "meta", "--platform", "google"], ["--platform", "meta", "tiktok"]]) {
      const bad = run(...cmd, ...args);
      assert.equal(bad.status, 2);
      assert.equal(bad.stdout, "");
    }
    for (const platform of VALID_PLATFORMS) {
      const ok = run(...cmd, "--platform", platform);
      assert.equal(ok.status, 0, ok.stderr);
      const body = JSON.parse(ok.stdout);
      const items = cmd[0] === "learn" ? body.records : body;
      assert.ok(items.every(item => item.platform === platform));
      if (platform === "meta") assert.ok(items.length);
      if (cmd[0] === "learn") {
        assert.equal(body.platform, platform);
        assert.ok(items.every(item => Array.isArray(item.review_reasons)));
      }
      const all = loadChangelogs(KNOWLEDGE).entries;
      const corpus = cmd[0] === "learn" ? loadExperiments(KNOWLEDGE, all).records : all;
      assert.deepEqual(items.map(item => item.id).sort(), corpus.filter(item => item.platform === platform).map(item => item.id).sort());
    }
  }
});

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
