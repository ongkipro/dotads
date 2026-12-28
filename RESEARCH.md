# Ads learning: source and decision record

Checked 2026-12-29 for the [learning requirements](PRD.md). These are capability and access findings, not evidence of campaign lift. No authenticated requests or account, customer or notebook content were used.

## What already works

At dotads `accf4ee`, `dotads learn lint` validated five Meta records: three ID marketplace merchant CPAS, one ID marketplace affiliate CPAS and one ID COD lead generation. Three supported and two refuted **different** hypotheses; four E2, one E1. This is not a success rate. No cross-market replication follows from this corpus. A Thai merchant search returning no local precedent is a valid result. Never fabricate global benchmarks to fill that gap.

| Question | Evidence | Design consequence |
|---|---|---|
| What counts as historical evidence? | [Workspace](bin/_dotads-workspace.mjs): publishHistory, historyLearning, listLearning. Saved observations carry snapshot/query identity, BM/account, currency, time zone and dates. | Reuse verified entries, retain partial/empty labels. A hash confirms retained bytes, not origin, profitability or independence. |
| Does an ongoing campaign teach itself? | [Runtime](skills/meta-ads-cli/references/account-workspace-runtime.md): sync does not initiate history. History windows overlap. [Analyzer](bin/dotads-meta) needs explicit recording. | Separate observed windows from independent tests. Pair a decision with a later outcome; pending is not failure. No new scheduled reads. |
| Does the watcher change strategy? | [Registry watcher](packages/registry/watch.mjs), [schedule](.github/workflows/changelog-watch.yml): version discovery for Google, TikTok and Meta, plus Meta out-of-cycle and engineering updates. | Issue discovery is not adoption. Reuse the reviewed era checks. An untracked market or algorithm is unknown, not unchanged. |
| Can a private note become an experiment? | Private dotmemory README and mind.py at `f839a0d`: lookup emits status and matches; retired dependencies leave search. Device selection and sync are separate. | No. Accept only an explicitly supplied lookup for one term/context as advice. A pasted snapshot cannot prove freshness or origin. Do not crawl devices, publish notes or infer permissions. |

## Primary sources and limits

| Source consulted | Finding | Policy for this slice |
|---|---|---|
| [Meta Collaborative Ads](https://developers.facebook.com/docs/marketing-api/collaborative-ads/) | A partner shares a catalog segment. The brand can build product sets but cannot edit the shared segment. | Separate merchant CPAS, affiliate CPAS and owned catalog. A working product set does not prove a retailer purchase, an attributed sale or a settled commission. |
| [Meta out-of-cycle 2026](https://developers.facebook.com/documentation/ads-commerce/marketing-api/out-of-cycle-changes/occ-2026.md) | Oct 22: PCA Unified at creation requires OUTCOME_SALES; Nov 5: partnership creator breakdown. | Version alone misses changes. Keep partnership creator reporting distinct from catalog partnerships; check eligibility. |
| [Google Merchant Center product specification](https://support.google.com/merchants/answer/7052112?hl=en) | Unique item identifiers and product data requirements affect matching. | Check availability, item identity and landing consistency before blaming creative. Not evidence for Meta auction mechanics. |
| [YouTube captions.download](https://developers.google.com/youtube/v3/docs/captions/download) | Caption download requires permission to edit captions. | A public video is not permission to download captions. Use a permitted original summary and a reference, not a mirrored transcript. |
| [Reddit Data API Terms §3.1](https://redditinc.com/policies/data-api-terms) | Commercial Data API use needs a separate agreement. | No automated commercial ingestion without the required agreement. No scraping fallback. |
| [Threads keyword search](https://developers.facebook.com/docs/threads/keyword-search/) | Requires permissions including threads_keyword_search; some queries can return empty due to sensitivity. | No automatic connector. Empty retrieval is not absence of discussion. |
| [Meta Catalogue](https://github.com/facebookincubator/catalogue-of-api-solutions/tree/5fe1c5a) and [community research](skills/meta-ads-cli/references/meta-official-sources.md) | Blueprints describe possible implementations; third-party heuristics have different provenance. | Treat thresholds as local, not official. Verify API errors at the current endpoint, not from old anecdotes. |

For forums, GitHub issues, research papers, agency posts and social threads record the original author/publication reference locally, date, conditions, disconfirming evidence and a reproducible test. Check terms, rights and deletion requirements before any collection. No community post was treated as a validated performance finding. A video and five threads quoting it have one origin. Different origins are not necessarily independent.

## Measurement pitfalls reproduced on the baseline

Synthetic only. With 10,000 impressions, 80 clicks, two conversions, spend 500,000 and frequency 1.8 in 7 days versus 40,000, 800, 50, 1,500,000 and 2 across 28 days, the old flag was false despite a 60% relative CTR drop. Cumulative frequency is not a comparable baseline. At zero conversions with spend, undefined CPA also hid a collapse. Omitting engaged-view from 15 view and 25 click conversions emitted zero engaged-view and 37.5% as though complete. Unknown coverage is not zero, and window columns do not prove disjointness.

Compare equal, non-overlapping, lag-mature windows for the same delivery context. Keep zero-result spend observable without inferring fatigue. Report partial attribution without inventing totals. No share or frequency threshold is a license to pause.

## Decision and research gaps

Choose a local evidence view, not a shared vector database: five records cannot justify new infrastructure, and notebook recall is not an authorization boundary. Before expanding, evaluate retrieval against known positives, wrong-market negatives, old claims, affiliate vs merchant, organic vs paid, copy chains and conflicting definitions. Require zero wrong-scope matches on the synthetic suite. Measure usefulness separately with reviewed decisions and mature outcomes. This research does not establish live API access, broad market coverage or ROI.
