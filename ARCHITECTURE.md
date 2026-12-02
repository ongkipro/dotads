# Architecture — dotads

Updated: 2026-12-02

## System Shape

1. **Control-plane contract (`dot-module.json`)**: Plugs into `~/dotfiles` via `bin/dot-eco` without Git submodules.
2. **Platform execution layer (`bin/dotads-<platform>`)**:
   - **Meta (`dotads-meta`, `dotads-meta-mcp`, `_dotads-workspace.mjs`, `_dotads-meta-provider.py`)**: Migrated from `~/dotfiles` (Wave 3). Offline manifest validation, dry-run default, `PAUSED` default on `--apply`, SHA-256 media caching, BM workspace isolation (`0700`), 4-stage local learning lifecycle.
   - **Google (`dotads-google`, planned Phase 2)**: Google Ads API v26.x + official Google Ads MCP bridge.
   - **TikTok (`dotads-tiktok`, planned Phase 3)**: TikTok Business API v1.3 + My Agentic Hub MCP bridge.
3. **Algorithm & Measurement Era Registry (`packages/registry/index.mjs` + `knowledge/algorithms/`)**:
   - Tracks dated official changes with `invalidation_scope` (`applies_to_before`, `applies_to_objectives`, `applies_to_truth_basis`, `downgrade_status`).
   - Automatically flags older records `WATCH_ERA_SHIFT` or `STALE_RETEST_REQUIRED` while sparing `backend_reconciled` records from platform-only attribution shifts.
4. **3-Tier Anti-Bias Learning Engine (`packages/learning/index.mjs` + `knowledge/experiments/`)**:
   - Tier 1 (Local Private `0700`): raw snapshots, `ads-memory.json`, `NOTES.md`.
   - Tier 2 (Optional Org Private): team playbooks.
   - Tier 3 (Collective Corpus in `knowledge/`): de-identified, stratified, secret-scanned JSON cards storing `SUPPORTED`, `REFUTED`, and `INCONCLUSIVE` outcomes equally.
