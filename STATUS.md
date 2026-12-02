# Status — dotads

Updated: 2026-12-02
Status: Active standalone ecosystem repository (Wave 3 extracted from `~/dotfiles`)
State: READY

## Now
- Meta Ads CLI (`dotads-meta`, `dotads-meta-mcp`), workspace engine, Python SDK adapter, and skills (`meta-ads-cli`, `meta-ads-scout`, `dotads`) extracted cleanly from `~/dotfiles`.
- Algorithm & Measurement Era Registry (`packages/registry/`) seeded with 7 primary-sourced 2026 changelogs across Meta, Google, and TikTok.
- Collective Anti-Bias Learning Engine (`packages/learning/`) live with `dotads learn query|lint|contribute`.

## Next
- Create GitHub repository `ongkipro/dotads` (private initially, public-safe hygiene enforced), push `main`, and flip `autoClone: true` in `~/dotfiles/config/dot-ecosystem.json` if desired.
- Wave 4: add `dotads-google` (Google Ads API v26.2 + official Google Ads MCP), weekly `changelog-watch.yml`, and SQLite FTS5 corpus indexing.

## Blockers
- None locally. Remote `origin` (`ongkipro/dotads`) awaits owner creation/push authorization.
