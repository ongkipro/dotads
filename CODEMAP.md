# Code Map - dotads

Run `codemap --find <terms>` here, not in dotfiles. Verify the reported
owner in this checkout. Without codemap, follow these links and search the
owner and its callers with `rg`. Use `node bin/dotads` for this revision:
the installed command can point at a different clone.

<!-- codemap:coverage
*
bin/*
workspace/*
packages/*/*
skills/*/SKILL.md
knowledge/algorithms/*
knowledge/experiments/*
tests/*
.github/workflows/*
!.gitignore
!CODEMAP.md
!.delivery
!**/__pycache__
-->

<!-- codemap:inventory:start (rendered by codemap; do not edit) -->

| Coverage pattern | Members |
|---|---|
| `*` | 18 |
| `bin/*` | 17 |
| `workspace/*` | 5 |
| `packages/*/*` | 6 |
| `skills/*/SKILL.md` | 3 |
| `knowledge/algorithms/*` | 3 |
| `knowledge/experiments/*` | 1 |
| `tests/*` | 11 |
| `.github/workflows/*` | 2 |

<!-- codemap:inventory:end -->

## CodeMap or AdsMap?

Use `codemap --find` in this Git checkout for implementation questions.
For a client, account, campaign or creative, read the private workspace's
`CODEMAP.md` directly and run `dotads map` (AdsMap). Never index the private
workspace with the source-code tool.

## Quick find

- [Private workspace guide templates](workspace/): install missing copies with `dotads-meta workspace install`; never run repository indexing in the private data tree.
- [Agent entry](workspace/agent.md): shared Pi and Claude isolation instructions.
- [Workspace start](workspace/home.md): private root README.
- [Workspace map](workspace/index.md): platform routing.
- [Meta operator guide](workspace/meta.md): private Meta README.
- [Meta data map](workspace/meta-map.md): AdsMap navigation and snapshots.

- [Offline analyst MER, ab-test, breakdown, cohort, fatigue and view-share](bin/_dotads-analyst.py): local aggregates only, invoked by `dotads-meta analyst`.
- [Google offline validation and planning](bin/dotads-google): MCC isolation, micro budgets, consent declaration, validate-only ordering and diagnostic GAQL without network or credentials.

- [dotads](bin/dotads): CLI dispatch, offline AdsMap selection, changelog list/check and learn query/recall/monitor/lint. Google and TikTok have registry data; Google has an offline planner, TikTok has no campaign executor.
- [Private evidence](bin/_dotads-evidence.mjs): pinned Meta snapshot coverage, creative identity, sensitivity and window checks.
- [Global and account briefs](bin/_dotads-brief.mjs): platform-bound shared evidence and private account applicability checks.
- [Private delivery](bin/_dotads-delivery.mjs): pinned research and private archive breakdown receipts.
- [Placement evidence](bin/_dotads-placement.mjs): within-query delivery metrics and creative joins.
- [Placement tests](tests/placement-test.mjs): coverage, grouping and explicit purchase evidence.
- [Targeting evidence](bin/_dotads-targeting.mjs): configuration only.
- [Targeting tests](tests/targeting-test.mjs): redaction and missing audience settings.
- [Meta Learning Center](bin/_dotads-center.mjs): separate research registry, serial checkpoints, operational exclusions and scoped AdsMap lookup.
- [Meta campaign manifest validation](bin/dotads-meta): offline plan, inventory scope and ad set goal checks. Never apply from discovery.
- [Meta MCP bridge](bin/dotads-meta-mcp): Meta tool transport; use the loopback fixture for tests.
- [Ads Intelligence](bin/_dotads-intelligence.mjs): account-scoped snapshot health, paired trends, observed product sets and experiment screens.
- [AdsMap](bin/_dotads-map.mjs): local object dictionary, search, lineage and CLI output.
- [BM workspace isolation](bin/_dotads-workspace.mjs): local Meta root routing, staged migration, account workspace selection and persistence.
- [Python SDK provider](bin/_dotads-meta-provider.py): Meta request adapter; test against substituted HTTP.
- [CPAS collaborative ads](skills/meta-ads-cli/references/cpas-collaborative-ads.md): catalog and audience constraints, not website tracking.
- [Algorithm era freshness](packages/registry/index.mjs): source validation and historical comparison rules.
- [Experiment learning and survivorship bias](packages/learning/index.mjs): de-identification, strata and outcome checks.
- [Changelog watch](packages/registry/watch.mjs): online version, Meta out-of-cycle and ads Engineering at Meta discovery ([reviewed exclusions](knowledge/watch-reviewed.json)); test parsers offline, do not run the watcher to validate a map.

- [Learning monitor](packages/learning/monitor.mjs): local change cursor, coverage checks and lagged review queue.
- [Hybrid recall](packages/learning/recall.mjs): exact strata, notebook advice, account-wide pending experiments.
- [Research grouping](packages/research/index.mjs): origin aliases and conflicting citations, no source fetch.
- [Research tests](tests/research-test.mjs): input and duplicate-origin checks.

## Contracts

- [PRD.md](PRD.md): global learning requirements and offline acceptance criteria.
- [PLAN.md](PLAN.md): recall interface, boundaries and parallel lane ownership.
- [RESEARCH.md](RESEARCH.md): source limitations and diagnostic counterexamples.
- Delivery ledger (`.delivery/`, local to a worktree and not committed): change boundaries, checks and required reviews.

- [AGENTS.md](AGENTS.md): private AdsMap routing and account scope rules.
- [README.md](README.md): companion integration and local checks.
- [STATUS.md](STATUS.md): current handoff, not release evidence.
- [TASKS.md](TASKS.md): work queue including deferred integrations.
- [DECISIONS.md](DECISIONS.md): accepted engineering constraints.
- [ARCHITECTURE.md](ARCHITECTURE.md): ownership and private versus collective data.
- [dot-module.json](dot-module.json): exported commands, skills and lifecycle hooks.
- [package.json](package.json): test and lint scripts; Python provider tests are separate.
- [bin/](bin/): executable entry points and private adapters.
- [bin/dotads-doctor](bin/dotads-doctor): local installation checks.
- [bin/dotads-reconcile](bin/dotads-reconcile): post-pull workspace reconciliation, not a read-only check.

## Skills and data

- [skills/](skills/): companion skills; web tracking belongs to the dotfiles signal engines.
- [skills/dotads/SKILL.md](skills/dotads/SKILL.md): select a platform or offline evidence workflow.
- [skills/meta-ads-cli/SKILL.md](skills/meta-ads-cli/SKILL.md): Meta operations and review gates.
- [skills/meta-ads-scout/SKILL.md](skills/meta-ads-scout/SKILL.md): public ad library research.
- [packages/](packages/): registry and learning modules used by the CLI.
- [knowledge/](knowledge/): reviewed public data only; no private reports.
- [knowledge/algorithms/meta/](knowledge/algorithms/meta/): Meta attribution and delivery changes.
- [knowledge/algorithms/google/](knowledge/algorithms/google/): Google version and measurement notes.
- [knowledge/algorithms/tiktok/](knowledge/algorithms/tiktok/): TikTok platform notices.
- [knowledge/experiments/meta/](knowledge/experiments/meta/): de-identified Meta observations; compare like markets, objectives and funnels.

## Offline verification and automation

- [tests/analyst-test.py](tests/analyst-test.py): synthetic aggregate math, invalid inputs and stratum separation.
- [tests/google-test.py](tests/google-test.py): synthetic Google manifest contracts, operation ordering and mutation rejection.

- [tests/](tests/): synthetic fixtures; never use customer accounts.
- [tests/dotads-learning-registry-test.mjs](tests/dotads-learning-registry-test.mjs): registry and experiment semantics.
- [tests/dotads-changelog-watch-test.mjs](tests/dotads-changelog-watch-test.mjs): saved responses and layout canaries.
- [tests/_dotads-workspace-test.mjs](tests/_dotads-workspace-test.mjs): workspace isolation.
- [tests/dotads-meta-test](tests/dotads-meta-test): CLI validation and planning regressions.
- [tests/dotads-meta-mcp-test](tests/dotads-meta-mcp-test): local mock bridge.
- [tests/_dotads-meta-provider-test.py](tests/_dotads-meta-provider-test.py): Python SDK contracts with no live account.
- [.github/](.github/): repository automation.
- [.github/workflows/ci.yml](.github/workflows/ci.yml): hosted verification including provider contracts.
- [.github/workflows/changelog-watch.yml](.github/workflows/changelog-watch.yml): scheduled external checks and issue reporting.
