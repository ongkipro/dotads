# Tasks — dotads

Updated: 2026-12-02

## Open

### T-001: Publish `ongkipro/dotads` remote and enable `autoClone` across devices
- **Risk:** R1 (remote repo creation + push require explicit owner approval).
- **Acceptance:** `ongkipro/dotads` exists on GitHub, CI `.github/workflows/ci.yml` passes green, and `dotsync pull` clones + links `dotads` on a second machine.

### T-002: Add weekly official changelog monitor workflow (`.github/workflows/changelog-watch.yml`)
- **Risk:** R1.
- **Acceptance:** Read-only weekly schedule polls Meta, Google Ads, and TikTok official changelog feeds and opens structured draft PRs in `knowledge/algorithms/`.

### T-003: Implement `dotads-google` (Google Ads API v26.2 + official Google Ads MCP bridge)
- **Risk:** R2.
- **Acceptance:** Offline manifest validator (MCC isolation, micro-unit budgets, Consent Mode v2 prerequisite), dry-run planner, read-only diagnostics, and offline regression suite.
