# dotads

Multi-platform performance advertising CLI family, primary-sourced platform algorithm ledger, and collective anti-bias empirical learning repository in the `dot*` ecosystem.

## Companion Integration (`~/dotfiles`)

`dotads` exposes a standard [`dot-module.json`](dot-module.json) contract consumed automatically by `dotfiles` (`bin/dot-eco`, `bin/dotsync`, `skills/agents-bin/skill-update`):
- **Commands linked to `~/.local/bin`:** `dotads`, `dotads-meta`, `dotads-meta-mcp`, `dotads-reconcile`, `dotads-doctor`.
- **Skills exposed across all 6 AI runtimes via Unified Skill Farm:** `skills/dotads`, `skills/meta-ads-cli`, `skills/meta-ads-scout`.
- **Offline post-pull hook:** `bin/dotads-reconcile` prepares `~/Documents/dotads-meta-report` (`0700`), reconciles BM workspaces offline (`dotads-meta setup --workspace-only`), and lints `knowledge/` without network calls or package installs.

## Architecture

- `bin/` — Executable CLIs (`dotads`, `dotads-meta`, `dotads-meta-mcp`, `dotads-reconcile`, `dotads-doctor`) and private runtime adapters (`_dotads-workspace.mjs`, `_dotads-meta-provider.py`).
- `packages/registry/` — Platform algorithm & measurement changelog registry with automatic era-shift freshness evaluation (`CURRENT`, `WATCH_ERA_SHIFT`, `STALE_RETEST_REQUIRED`).
- `packages/learning/` — 3-Tier Anti-Bias Collective Learning engine (`E0–E4` evidence tiers, mandatory context stratification, survivorship-bias detection, client-side PII/secret leak guard).
- `knowledge/` — Primary-sourced dated changelogs (`algorithms/{meta,google,tiktok}/`) and de-identified empirical experiment cards (`experiments/`).
- `skills/` — Platform operational skills (`dotads`, `meta-ads-cli`, `meta-ads-scout`). Web tracking engineering skills (`*-ads-signal-engine`) stay in `~/dotfiles`.

## Quick Verification

```bash
npm run lint
npm test
npm run doctor
```

## Security & Privacy Boundary

- Never commit client snapshots, media, account IDs, BM IDs, domains, or tokens into this repository.
- Local private workspaces live outside Git under `~/Documents/dotads-meta-report/` (`0700`).
- Tokens are injected per child process via `secrets-env`; never passed on argv or stored in repo files.
