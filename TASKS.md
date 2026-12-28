# Tasks — dotads

Updated: 2026-12-17

## Open

### T-018: Route private workspace sessions through AdsMap
- **REQ-12 / R3.** Seed blank, portable navigation guides for both data roots on install. Preserve existing files and shortcuts. Do not inspect client records, migrate legacy data or change custom roots.
- **Done when:** offline tests verify both agent entry points, links, modes, repeats, collisions and exclusions; repo checks and independent review pass.

### T-017: Screen account trends and experiments offline
- **REQ-11 / R3.** Use one verified BM/account pair and matched ad grain. Distinguish capture age, maturity, coverage and measurement era. Separate purchase and CPAS segment ledgers. No remote calls, orders, mutations or automated spend decisions.
- **Done when:** fixtures cover weighted metrics, missing/zero evidence, mismatched scopes, product ambiguity and dual targets; routed local checks, independent review and ledger checks pass.

### T-016: Move the private Meta workspace to ~/dotads/meta
- **REQ-10 / R3.** Fresh devices use private platform roots. Keep explicit overrides and legacy workspaces; never auto-merge, delete or upload. Require a separate opt-in copy, integrity and identity checks before publication. Fail closed on conflicts, unsafe links or active writers.
- **AdsMap:** agents and operators can resolve an exact pair, search saved objects, follow typed references and check snapshot freshness without credentials, broad account reads or a stale duplicate index.
- **BM identity:** support one token per BM, explicit GET-only discovery and name preview, and local persistence of confirmed names without moving existing folders. Never infer membership from a node name lookup.
- **Done when:** synthetic install, legacy, conflict, rerun, integrity and safety cases pass; independent migration review and separate operator approval precede private data transfer.

## Done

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
