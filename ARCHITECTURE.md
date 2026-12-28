# Architecture — dotads

Updated: 2026-12-29

## System Shape

1. **Control-plane contract (`dot-module.json`)**: Plugs into `~/dotfiles` via `bin/dot-eco` without Git submodules.
2. **Platform execution layer (`bin/dotads-<platform>`)**:
   - **Meta (`dotads-meta`, `dotads-meta-mcp`, `_dotads-workspace.mjs`, `_dotads-meta-provider.py`)**: Migrated from `~/dotfiles` (Wave 3). Offline manifest validation, dry-run default, `PAUSED` default on `--apply`, SHA-256 media caching, BM workspace isolation (`0700`), 4-stage local learning lifecycle.
   - **Google (`dotads-google`)**: Offline Google Ads API v26.3 manifest validation, validate-only ordering and read-only diagnostic query preparation. It does not install clients, read credentials, call the network, mutate accounts, or claim MCP reachability; live API/MCP integration is separate authorized work.
   - **TikTok (`dotads-tiktok`, planned Phase 3)**: TikTok Business API v1.3 + My Agentic Hub MCP bridge.
3. **Algorithm & Measurement Era Registry (`packages/registry/index.mjs` + `knowledge/algorithms/`)**:
   - Tracks dated official changes with `invalidation_scope` (`applies_to_before`, `applies_to_objectives`, `applies_to_truth_basis`, `downgrade_status`).
   - Automatically flags older records `WATCH_ERA_SHIFT` or `STALE_RETEST_REQUIRED` while sparing `backend_reconciled` records from platform-only attribution shifts.
   - `dotads changelog watch` (`packages/registry/watch.mjs`) reads the official Google Ads release notes, Meta Marketing API changelog, and TikTok "What's New" pages and reports API versions newer than the registry records, plus Meta out-of-cycle (all-version) dates from the yearly `occ-YYYY` pages, because the cross-year index lags them. Each source has a canary (the recorded version must still be readable), so a changed layout fails instead of passing silently. `.github/workflows/changelog-watch.yml` runs it weekly and opens one issue per new version with a draft entry that `changelog check` rejects until a human fills `summary`. Ranking and delivery changes are announced on Engineering at Meta, so it also reads that RSS feed for ads posts newer than the registry cites; posts reviewed as not advertiser-facing are listed with a reason in `knowledge/watch-reviewed.json`.
4. **3-Tier Anti-Bias Learning Engine (`packages/learning/index.mjs` + `knowledge/experiments/`)**:
   - Tier 1 (Local Private `0700`): raw snapshots, `ads-memory.json`, `NOTES.md`.
   - Tier 2 (Optional Org Private): reviewed team playbooks. No shared platform credentials or account snapshots. A selected dotmemory definition can enter a local brief as advisory text only.
   - Tier 3 (Collective Corpus in `knowledge/`): de-identified, stratified, secret-scanned JSON cards storing `SUPPORTED`, `REFUTED`, and `INCONCLUSIVE` outcomes equally.
5. **Offline learning brief** ([contract](PLAN.md)): `dotads learn recall` composes reviewed registry changes, scoped experiment cards, operator-tagged citations and optional notebook/account context. No background reads, cache, write-back, automatic approval or ad actions. Account history is not evidence of a specific market until independently matched.
