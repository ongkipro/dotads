# Decision Register — dotads

Updated: 2026-12-02

| ID | Status | Decision | Drivers | Evidence | Supersedes |
|---|---|---|---|---|---|
| DEC-001 | Accepted | Extract `dotads` into standalone companion repo synced by `dotfiles/bin/dot-eco` (no Git submodules) | `dotads-meta*` reached 10.2K LOC + Python SDK drift in `dotfiles` CI; needed independent cadence for multi-platform ads and multi-user learning | `~/Documents/work/research/2026-12-02-dot-ecosystem-dotads-and-uiux-architecture.md` | — |
| DEC-002 | Accepted | Keep web tracking skills (`*-ads-signal-engine`) in `dotfiles`; host campaign-ops skills (`dotads`, `meta-ads-cli`, `meta-ads-scout`) in `dotads` | Storefront/web devs need Pixel/CAPI/GTM skills even on machines without ad-ops credentials | Architecture blueprint §4.1 | — |
| DEC-003 | Accepted | Enforce 3-Tier memory isolation + `E0–E4` evidence tiers + automatic `invalidation_scope` era-shift downgrades | Prevent survivorship bias, Simpson's paradox, temporal era drift, and client PII/NDA leakage as user count grows | `packages/registry/index.mjs`, `packages/learning/index.mjs`, `tests/dotads-learning-registry-test.mjs` | — |
