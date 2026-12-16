# dotads

Multi-platform performance advertising CLI family, primary-sourced platform algorithm ledger, and collective anti-bias empirical learning repository in the `dot*` ecosystem.

## Source navigation

Start with [CODEMAP.md](CODEMAP.md) or `codemap --find "CPAS"` from this
checkout. Follow the owner to its callers and offline tests. When paths
change, review `codemap --changed HEAD`, update links and run `codemap`
then `codemap --check`. The optional tool lives in dotfiles, not npm.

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

## Offline analyst

Use `bin/dotads-meta analyst <mer|ab-test|breakdown|cohort> <file>` with
Python 3.9+. No BM, SDK, network, account or writes. Use normalized,
de-identified aggregates outside Git. A JSON object or array is accepted;
flat rows also accept UTF-8 CSV with a header. Keep the same `platform`,
`market`, `funnel`, `objective`, `currency` and `window` on every row. Use
one revenue basis and attribution era per file. Check the era registry first.
Use unformatted nonnegative amounts, not percentages or locale separators.
Money and decimal ratios are JSON strings; unavailable ratios are null.

```json
{"platform":"blended","market":"ID","funnel":"COD","objective":"sales","currency":"IDR","window":"2026-Q1","revenue":400,"new_revenue":150,"spend":100,"margin":0.4,"fixed_cost":20,"attributed":{"social":250,"search":200}}
```

- `mer`: one JSON row as above. MER = reconciled revenue / total ad spend;
  aMER uses new-customer revenue over the same spend. Margin is the fraction
  left after variable costs, before ads and fixed costs. Estimated profit
  subtracts both; break-even MER includes both. Channel excess above actual
  revenue is a warning, not a count of duplicated orders.
- `ab-test`: two rows with `arm` A/B, `visitors`, unique `converted` visitors,
  `revenue`, `spend`. Pooled conversion Z-test, two-sided 5% threshold,
  independent randomized groups and a fixed horizon. No significance claim
  for ROAS or sparse groups. Do not repeatedly peek or optimize from this alone.
- `breakdown --by region` (also `age`, `gender`, `placement`, `day`): supply
  the chosen column plus `spend` and `revenue`. Use non-overlapping rows,
  no totals. Group ROAS divides sums rather than averaging row ratios.
- `cohort`: one mature acquisition cohort with `customers`, `spend`,
  gross `margin` fraction and cumulative gross revenue `d1`, `d30`, `d60`,
  `d90`. Missing future observations are not zeros. Payback is the first
  observed checkpoint with gross margin covering spend, not interpolation.

## Security & Privacy Boundary

- Never commit client snapshots, media, account IDs, BM IDs, domains, or tokens into this repository.
- Local private workspaces live outside Git under `~/Documents/dotads-meta-report/` (`0700`).
- Tokens are injected per child process via `secrets-env`; never passed on argv or stored in repo files.
