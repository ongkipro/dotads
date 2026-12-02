# Status — dotads

Updated: 2026-12-02
Status: Active standalone ecosystem repository (Wave 3 extracted from `~/dotfiles`)
State: READY

## Now
- Meta Ads CLI (`dotads-meta`, `dotads-meta-mcp`), workspace engine, Python SDK adapter, and skills (`meta-ads-cli`, `meta-ads-scout`, `dotads`) extracted cleanly from `~/dotfiles`.
- Algorithm & Measurement Era Registry (`packages/registry/`) seeded with 7 primary-sourced 2026 changelogs across Meta, Google, and TikTok.
- Collective Anti-Bias Learning Engine (`packages/learning/`) live with `dotads learn query|lint|contribute`.
- Published at `ongkipro/dotads` (public) with green CI. Dotfiles clones it automatically (`autoClone: true`) into `~/.local/share/dot/repos/dotads`; edit and push from a development checkout such as `~/Projects/dotads`, and the next `dotsync pull` updates every device.
- Weekly `changelog-watch.yml` (Monday 02:17 UTC) runs `dotads changelog watch` against the official Google Ads, Meta, and TikTok changelog pages and opens one issue per new API version. First manual run 2026-12-02 (run 46886261554): no new version. The issue-creating step has not run live yet; it first runs on the next real release.

## Next
- T-003 `dotads-google` is deferred by owner decision (checkpoint 2026-12-02); resume it from `TASKS.md` when asked.
- Later in Wave 4: SQLite FTS5 corpus indexing.

## Blockers
- None.
