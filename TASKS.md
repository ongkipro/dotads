# Tasks — dotads

Updated: 2026-12-29

## Open

[Learning PRD](PRD.md) · [Research](RESEARCH.md) · [Parallel contracts](PLAN.md). Use synthetic evidence only. No live access.

### T-012: Gate future scheduled observations
- **Primary requirement:** REQ-06 (deferred). Blocked by explicit source rights, selected accounts and cadence. Done when a future sandbox job proves unauthorized scopes make zero requests, approved deltas are idempotent and missed windows stay unknown.

## Done

### T-015: Verify native citations and evidence eligibility
- **Primary requirement:** REQ-09. Done when seeded cards still load, mixed publishers and malformed scope inputs fail, derived advice is withheld, review-only cards are separated, and cursor tests distinguish corrections from reordering.
- **Verified offline:** all 112 cross-platform citation swaps in the 15-entry registry rejected. Isolated dotmemory synthesis from a Google parent to a Meta topic withheld advisory text. Reordered JSON produced an unchanged heartbeat. Lint, 15 analyst, 7 Google, 87 Node, 38 provider tests, both Meta shell suites, skill check and codemap passed. Publisher checks are structural, not live verification.

### T-014: Isolate learning by delivery platform
- **Primary requirement:** REQ-08. Done when CLI and synthetic matrix tests prove all registered platforms reject foreign evidence and do not inherit Meta diagnostics or thresholds.
- **Verified offline:** all 20 directed foreign citation transfers refused across five registered platforms. Same commercial context returned three untyped merchant references on Meta alone. Full checks passed: 15 analyst, 7 Google, 84 Node and 38 provider tests, both Meta shell suites, lint, dotads skill and codemap. No live pilot or deployment.

### T-013: Monitor local evidence for AI review
- **Primary requirement:** REQ-07. Done when synthetic CLI and workspace tests prove bounded repeat, replay suppression, changed evidence, account-local lag rollover, unavailable coverage and scope refusal without provider calls.
- **Verified in the worktree:** 14 analyst, 7 Google, 81 Node and 38 provider tests passed, plus Meta shell suites, lint, both edited skill checks and codemap. Synthetic replay TH → TH → ID emitted changed → unchanged → changed. Cadence tested with an injected timer, not an installed job.
- **Independent review of pre-monitor code:** changes required. Reproduced and fixed the false negative with rising frequency and a missing rate, and the acceptance of a component larger than its declared total. Regression checks pass. No independent approval of the subsequent delta implied.

**T-007 through T-011 — verified offline in the feature worktree.** `npm run lint` and `npm test` passed (13 analyst, 7 Google, 78 Node tests and both Meta shell suites). Separately, 38 provider tests passed via `~/.local/share/pipx/venvs/meta-ads/bin/python tests/_dotads-meta-provider-test.py`. An isolated copy of mind.py with synthetic notes produced unknown, matched and ambiguous results as expected. README examples: TH returned no matches; ID returned three untyped merchant references for review. No live pilot or rollout.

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
