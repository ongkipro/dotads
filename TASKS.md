# Tasks — dotads

Updated: 2026-12-02

## Open

### T-002: Add weekly official changelog monitor workflow (`.github/workflows/changelog-watch.yml`)
- **Risk:** R1.
- **Acceptance:** Read-only weekly schedule polls Meta, Google Ads, and TikTok official changelog feeds and opens structured draft PRs in `knowledge/algorithms/`.

### T-003: Implement `dotads-google` (Google Ads API v26.2 + official Google Ads MCP bridge)
- **Risk:** R2.
- **Acceptance:** Offline manifest validator (MCC isolation, micro-unit budgets, Consent Mode v2 prerequisite), dry-run planner, read-only diagnostics, and offline regression suite.

## Done

### T-001: Publish `ongkipro/dotads` remote and enable `autoClone` across devices
- **Done 2026-12-02.** `ongkipro/dotads` is public; `dotads CI` run 46857455107 passed. `config/dot-ecosystem.json` in dotfiles sets `autoClone: true`; a clean sandbox home cloned and linked `dotads` from GitHub, and this workstation runs it from the managed mirror `~/.local/share/dot/repos/dotads`.
