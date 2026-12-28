# Status — dotads

Updated: 2026-12-29
Status: Active standalone ecosystem repository (Wave 3 extracted from `~/dotfiles`)
State: READY

## Now
- Local controller: [foreground monitor](README.md#automatic-local-monitoring) reads saved evidence only. No live pilot, automatic promotion, cross-device sync or installed schedule.
- Private data workspace: [AdsMap](README.md#adsmap-find-a-meta-account-offline) resolves one BM/account pair; Ads Intelligence screens matched snapshots. Both offline.
- [Offline recall](README.md#offline-recall), research origin grouping and stricter [diagnostic inputs](README.md#offline-analyst). Do not reuse nested 7d/28d exports. This is not evidence of installation or live access.
- Registry refreshed 2026-12-20 from official pages (15 entries): Google v26.3 + PMax `GENERATE_IMAGE_EXTRACTION` default opt-in (2026-12-04); TikTok v1.3 Dec 2026 Upgraded Smart+ updates & 2027-01-01 Legacy Manual Flow sunset; Meta v26/v27 attribution, three Meta out-of-cycle changes, and primary Engineering at Meta source for Long Memory Search Modeling. Meta device expansion and lookalike rejection reach all versions about 90 days after v27.0 (date TBC).
- `dotads-meta analyst` computes MER, A/B conversion significance, grouped ROAS and mature cohort payback offline. `dotads-google` validates synthetic Google Ads manifests and emits validate-only plans offline. Both are on `main`; verify the installed revision before use.
- Meta Ads CLI (`dotads-meta`, `dotads-meta-mcp`), workspace engine, Python SDK adapter, and skills (`meta-ads-cli`, `meta-ads-scout`, `dotads`) extracted cleanly from `~/dotfiles`.
- [Source map](CODEMAP.md) covers commands, skills, data and offline tests. Use `npm run lint` for current registry and experiment counts.
- Collective Anti-Bias Learning Engine (`packages/learning/`) live with `dotads learn query|lint|contribute`.
- Published at `ongkipro/dotads` (public). Check CI for the exact revision. Dotfiles manages the installed clone at `~/.local/share/dot/repos/dotads`; edit a development worktree and compare revisions before relying on installed commands.
- Weekly `changelog-watch.yml` (Monday 02:17 UTC) runs `dotads changelog watch` against the official Google Ads, Meta, and TikTok changelog pages and opens one issue per new API version, Meta out-of-cycle date or ads Engineering at Meta post. First manual run 2026-12-02 (run 46886261554): no new version. The issue-creating step has not run live yet; it first runs on the next real release.

## Next
- T-012: scheduled sources and account monitoring require separate approval. No automatic notebook reader or publishing.
- T-003 offline `dotads-google` validator/planner is on `main`. Live Google Ads API access and the official MCP bridge remain separate authorized work.
- Later in Wave 4: SQLite FTS5 corpus indexing.

## Blockers
- None.
