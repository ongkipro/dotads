# Tasks — dotads

Updated: 2026-12-02

## Open

### T-003: Implement `dotads-google` (Google Ads API v26.2 + official Google Ads MCP bridge)
- **Risk:** R2.
- **Acceptance:** Offline manifest validator (MCC isolation, micro-unit budgets, Consent Mode v2 prerequisite), dry-run planner, read-only diagnostics, and offline regression suite.

## Done

### T-001: Publish `ongkipro/dotads` remote and enable `autoClone` across devices
- **Done 2026-12-02.** `ongkipro/dotads` is public; `dotads CI` run 46857455107 passed. `config/dot-ecosystem.json` in dotfiles sets `autoClone: true`; a clean sandbox home cloned and linked `dotads` from GitHub, and this workstation runs it from the managed mirror `~/.local/share/dot/repos/dotads`.

### T-002: Weekly official changelog monitor (`.github/workflows/changelog-watch.yml`)
- **Done 2026-12-02.** `dotads changelog watch` reads the official Google Ads release notes, Meta Marketing API changelog, and TikTok "What's New" pages and compares them with `knowledge/algorithms/`. Owner decision: a new version opens one issue with a draft entry instead of a draft PR (the repository keeps "Actions may create pull requests" off, and PRs opened by the Actions token do not trigger CI). Runs Monday 02:17 UTC and on demand.
