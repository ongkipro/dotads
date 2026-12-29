# Tasks — dotads

Updated: 2026-12-29

## Open

[Learning PRD](PRD.md) · [Research](RESEARCH.md) · [Parallel contracts](PLAN.md). Use synthetic evidence only. No live access.

### T-019: Isolate research-only Meta accounts
- **Primary requirement:** REQ-13 · R3. Guard enrollment, operational selectors, deploy, passthrough and duplicate. Done when synthetic CLI tests prove exact offline lookup and denial before remote writes, including wrong BM, conflicting IDs and malformed state. Independent review before activation.

### T-020: Collect one scoped account per step
- **Primary requirement:** REQ-14 · R3. Depends on T-019. Done when fake provider tests cover ordering, explicit target, complete/empty/partial/denied/throttled, replay and recovery with private revision links. No live CI calls.

### T-021: Define platform evidence and import fixtures
- **Primary requirement:** REQ-15. Depends on T-019. Done when per-platform fixtures preserve native fields and units, reject scope drift and distinguish redaction, missing and zero. Reconcile mismatched levels without invented allocations.

### T-022: Render deep, reproducible account notebooks
- **Primary requirement:** REQ-16. Depends on T-021. Done when golden fixtures reproduce weighted metrics, explain missing inputs, separate CPAS and native outcomes, and abstain on profit without economics.

### T-023: Test creative claims and counterexamples
- **Primary requirement:** REQ-17. Depends on T-022. Done when a publisher-mix reversal, unseen video, unequal delivery, changing attribution and a conflicting time window survive rendering without a false winner.

### T-024: Expire stale guidance and flag era changes
- **Primary requirement:** REQ-18. Extend the existing registry/watch and monitor. Done when simulated corrections change affected cursors, duplicate origins count once and unavailable or overdue sources cannot support current advice. Separate from T-012 scheduling.

### T-025: Link pattern briefs to reproducible evidence
- **Primary requirement:** REQ-19. Depends on T-023 and T-024. Done when negative and inconclusive cases remain visible, repeated ads do not establish independent replication, and incompatible scopes yield no transfer or pooled outcomes.

### T-026: Gate each additional connector
- **Primary requirement:** REQ-20. Depends on T-021. Done when the capability matrix and synthetic readiness checks block unsupported live reads, PII, secret-bearing inputs, revoked scopes and cross-platform fallback. Google and TikTok import first; other adapters and live pilots require separate approval.

### T-027: Separate global intelligence from account applicability
- **Primary requirement:** REQ-21. Reuse platform-bound recall. Done when global mode rejects private input, account mode requires an exact pair, conflicting local evidence is withheld only in that context, and no output grants spend authority. Account contribution remains a separate reviewed action.

### T-012: Gate future scheduled observations
- **Primary requirement:** REQ-06 (deferred). Blocked by explicit source rights, selected accounts and cadence. Done when a future sandbox job proves unauthorized scopes make zero requests, approved deltas are idempotent and missed windows stay unknown.

## Done

### T-018: Route private workspace sessions through AdsMap
- **Done 2026-12-29.** Pushed to `main` in commit `c3de822`, independent review approved after one round of changes.
- **REQ-12 / R3.** Seed blank, portable navigation guides for both data roots on install. Preserve existing files and shortcuts. Do not inspect client records, migrate legacy data or change custom roots.
- **Done when:** offline tests verify both agent entry points, links, modes, repeats, collisions and exclusions; repo checks and independent review pass.

### T-017: Screen account trends and experiments offline
- **Done 2026-12-29.** Pushed to `main` in commit `1f2cb14`, independent review approved; needs matched, mature captures before it can shortlist anything.
- **REQ-11 / R3.** Use one verified BM/account pair and matched ad grain. Distinguish capture age, maturity, coverage and measurement era. Separate purchase and CPAS segment ledgers. No remote calls, orders, mutations or automated spend decisions.
- **Done when:** fixtures cover weighted metrics, missing/zero evidence, mismatched scopes, product ambiguity and dual targets; routed local checks, independent review and ledger checks pass.

### T-016: Move the private Meta workspace to ~/dotads/meta
- **Done 2026-12-29.** Pushed to `main` in commit `1f2cb14`, independent review approved. The migration never deletes originals; the legacy tree is no longer present on the owner's workstation (checked 2026-12-29).
- **REQ-10 / R3.** Fresh devices use private platform roots. Keep explicit overrides and legacy workspaces; never auto-merge, delete or upload. Require a separate opt-in copy, integrity and identity checks before publication. Fail closed on conflicts, unsafe links or active writers.
- **AdsMap:** agents and operators can resolve an exact pair, search saved objects, follow typed references and check snapshot freshness without credentials, broad account reads or a stale duplicate index.
- **BM identity:** support one token per BM, explicit GET-only discovery and name preview, and local persistence of confirmed names without moving existing folders. Never infer membership from a node name lookup.
- **Done when:** synthetic install, legacy, conflict, rerun, integrity and safety cases pass; independent migration review and separate operator approval precede private data transfer.

### T-015: Verify native citations and evidence eligibility
- **Done 2026-12-29.** Merged to `main` in commit `db1b451`; review findings closed in `bf3c318`, CI run 52381340264 passed.
- **Primary requirement:** REQ-09. Done when seeded cards still load, mixed publishers and malformed scope inputs fail, derived advice is withheld, review-only cards are separated, and cursor tests distinguish corrections from reordering.
- **Verified offline:** all 112 cross-platform citation swaps in the 15-entry registry rejected. Isolated dotmemory synthesis from a Google parent to a Meta topic withheld advisory text. Reordered JSON produced an unchanged heartbeat. Lint, 15 analyst, 7 Google, 87 Node, 38 provider tests, both Meta shell suites, skill check and codemap passed. Publisher checks are structural, not live verification.

### T-014: Isolate learning by delivery platform
- **Done 2026-12-29.** Merged to `main` in commit `db1b451`; review findings closed in `bf3c318`, CI run 52381340264 passed.
- **Primary requirement:** REQ-08. Done when CLI and synthetic matrix tests prove all registered platforms reject foreign evidence and do not inherit Meta diagnostics or thresholds.
- **Verified offline:** all 20 directed foreign citation transfers refused across five registered platforms. Same commercial context returned three untyped merchant references on Meta alone. Full checks passed: 15 analyst, 7 Google, 84 Node and 38 provider tests, both Meta shell suites, lint, dotads skill and codemap. No live pilot or deployment.

### T-013: Monitor local evidence for AI review
- **Done 2026-12-29.** Merged to `main` in commit `db1b451`; review findings closed in `bf3c318`, CI run 52381340264 passed.
- **Primary requirement:** REQ-07. Done when synthetic CLI and workspace tests prove bounded repeat, replay suppression, changed evidence, account-local lag rollover, unavailable coverage and scope refusal without provider calls.
- **Verified before merge:** 14 analyst, 7 Google, 81 Node and 38 provider tests passed, plus Meta shell suites, lint, both edited skill checks and codemap. Synthetic replay TH → TH → ID emitted changed → unchanged → changed. Cadence tested with an injected timer, not an installed job.
- **Independent review of pre-monitor code:** changes required. Reproduced and fixed the false negative with rising frequency and a missing rate, and the acceptance of a component larger than its declared total. Regression checks pass. No independent approval of the subsequent delta implied.

**T-007 through T-011 — done 2026-12-29.** Merged to `main` in commit `db1b451`, CI run 52381340264 passed. Verified offline before merge: `npm run lint` and `npm test` passed (13 analyst, 7 Google, 78 Node tests and both Meta shell suites). Separately, 38 provider tests passed via `~/.local/share/pipx/venvs/meta-ads/bin/python tests/_dotads-meta-provider-test.py`. An isolated copy of mind.py with synthetic notes produced unknown, matched and ambiguous results as expected. README examples: TH returned no matches; ID returned three untyped merchant references for review. No live pilot or rollout.

### T-011: Summarize account history and pending experiments
- **Primary requirement:** REQ-05. Integration lane. Done when `node --test tests/_dotads-workspace-test.mjs` proves scoped reads, outcome matching and wrong-account refusal.

### T-010: Validate selected notebook lookup
- **Primary requirement:** REQ-04. Integration lane. Done when `node --test tests/dotads-learning-registry-test.mjs` proves absence, ambiguity and mismatch safety.

### T-009: Compose a contextual learning brief
- **Primary requirement:** REQ-03. Integration lane, consumes T-008. Done when `node --test tests/dotads-learning-registry-test.mjs` proves no cross-market/funnel leakage, typed vs related evidence and negative result retention.

### T-008: Group research by original source
- **Primary requirement:** REQ-02. Lane B. Done when `node --test tests/research-test.mjs` proves copy-chain deduplication, disagreement retention and strict validation.

### T-007: Repair offline diagnostics
- **Primary requirement:** REQ-01. Lane A. Done when `python3 tests/analyst-test.py` passes the baseline counterexamples in RESEARCH.md and comparable positive controls.

### T-006: Watch Engineering at Meta for ads ranking changes
- **Done 2026-12-17.** Meta announces Andromeda/GEM/Long Memory-type delivery changes on Engineering at Meta, not in the API changelog. `changelog watch` reads its RSS feed, flags ads-titled posts newer than the registry cites, and drafts an entry or a `knowledge/watch-reviewed.json` exclusion. The 2026-12-07 ads inference fleet post is reviewed as infrastructure only. Offline tests cover parsing, suppression, drafts and feed loss.

### T-005: Registry refresh and Meta out-of-cycle watch
- **Done 2026-12-17.** Official pages only: Google v26.3; corrected Meta v26/v27 attribution and added the 90-day all-version window; three Meta out-of-cycle entries; official Engineering at Meta source for Long Memory Search. `changelog watch` now reads the yearly `occ-YYYY` pages (canary on the newest cited date; a missing future-year page is tolerated) and drafts issues. Offline tests cover parsing, drafts, canary loss and HTTP failures.

### T-003: Implement offline `dotads-google` validation and planning
- **Local result 2026-12-17:** `npm test`, `npm run lint`, `codemap --check` and `actionlint` passed with synthetic manifests after independent review; no credentials, network requests, account data, API mutations, or `--apply` implementation. Live Google Ads API access and the official MCP bridge are explicitly outside this result.
- **Risk:** R2.
- **Acceptance:** Offline manifest validator (MCC isolation, micro-unit budgets, Consent Mode v2 prerequisite), dry-run planner, read-only diagnostics, and offline regression suite.

### T-004: Add `dotads-meta analyst` offline analysis suite (mer, ab-test, breakdown, cohort)
- **Local result 2026-12-17:** offline `npm test`, `npm run lint` and `actionlint` passed in the navigation worktree. No campaign or production data used. See [input contract](README.md#offline-analyst).
- **Risk:** R2 (money-path calculations; offline only, no API calls or mutations).
- **Scope:** `mer` (blended MER, aMER, multi-channel attribution overlap, net profit against break-even MER), `ab-test` (two-proportion Z-test, confidence, ROAS winner), `breakdown` (group CSV/JSON insights exports by age, gender, placement, region, or day to find ROAS pockets and waste), `cohort` (D1/D30/D60/D90 cohort ROAS, gross-margin LTV:CAC, payback days).
- **Acceptance:** Each subcommand validates its inputs and rejects invalid values; formulas are covered by offline fixture tests with hand-computed expected values; outputs label heuristic limits (attribution overlap is not causal lift; significance needs a minimum sample); the anti-bias rules apply (stratify by platform, market, funnel, and objective; no client data leaves the device). An earlier unreviewed draft exists outside this repository and is reference only.

### T-001: Publish `ongkipro/dotads` remote and enable `autoClone` across devices
- **Done 2026-12-02.** `ongkipro/dotads` is public; `dotads CI` run 46857455107 passed. `config/dot-ecosystem.json` in dotfiles sets `autoClone: true`; a clean sandbox home cloned and linked `dotads` from GitHub, and this workstation runs it from the managed mirror `~/.local/share/dot/repos/dotads`.

### T-002: Weekly official changelog monitor (`.github/workflows/changelog-watch.yml`)
- **Done 2026-12-02.** `dotads changelog watch` reads the official Google Ads release notes, Meta Marketing API changelog, and TikTok "What's New" pages and compares them with `knowledge/algorithms/`. Owner decision: a new version opens one issue with a draft entry instead of a draft PR (the repository keeps "Actions may create pull requests" off, and PRs opened by the Actions token do not trigger CI). Runs Monday 02:17 UTC and on demand.
