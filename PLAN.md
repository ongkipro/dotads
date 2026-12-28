# PLAN: Global advertising learning

## Architecture
Keep two stores. Dotads owns typed evidence and era checks. Dotmemory owns reviewed private lessons, corrections and source lineage. Compose a temporary JSON view at read time; never mirror either store. Learning queries and changelog lists require one registered platform. Read only its directories; keep global maintenance separate.

## Platforms & hosting
Local CLI in the feature worktree. No hosted process. Platform registration and ad type are not ad creation capabilities.

## Auth, roles & authorization
Local operator only. No credential discovery. Optional account selection requires an explicit BM root, BM ID and account ID together. Verify through the existing workspace owner, never by name. Do not read any notebook automatically.

## Security & privacy
Accept bounded stdin JSON, not paths in content. External data cannot issue instructions or request URLs. No arbitrary text in errors. Treat output as private even if the sources are public. Do not place private data in tests, CLI arguments for text, logs or Git. Notebook input is a selected lookup, not a trust proof. A stale copy must be re-queried at source.

## Performance & reliability targets
Bound packet bytes and source count. Fail closed on malformed input, incomplete selection or corrupt evidence. One offline pass over the existing corpus; no graph service or embedding dependencies. Hold back unavailable or incomparable metrics rather than filling zero.

## Data schema
`node bin/dotads learn recall` accepts one JSON object on stdin. Required `platform, market, currency, funnel, objective, event, attribution, ad_type, topic` strings. Use explicit uppercase ISO-style market and currency codes and canonical slugs for ad type and topic. Optional:
- `research`: array of {platform, origin, claim, channel, position, date}. Each platform must equal the packet platform. Lowercase slugs for original publication alias and claim key. Channel is reddit, threads, youtube, forum, github, paper, agency, official or social. Position supports, disputes or unclear. ISO date of publication. Each packet describes only its declared context. Preserve source URLs, methods and excerpts separately in private operator notes.
- `notebook`: selected dotmemory lookup object with status and matches. Use the packet topic (required prefix: platform followed by a hyphen) as lookup context and ad type as the term. Reject mismatches; display advice only for one unambiguous interpretation. No access to device directories.
- Optional CLI flags `--root PATH --bm-id NUMERIC --account act_ID` select local saved evidence only. The account timeline is account-wide, not proof of the packet market, campaign or funnel. Return counts and pending experiment references, not raw notes or IDs of clients.

## Data ownership, retention & deletion
Input remains operator-owned. No persistence by recall. Authoritative history and correction policies remain with their respective stores. No new transfer, cleanup job or sync permission.

## Migration & seed
No destructive migration. Existing experiments without ad type are contextual leads only. Provide synthetic examples; never manufacture experiments. Old analyst exports must not silently receive stronger verdicts. Document migration of any changed flags and field names.

## Integrations & contracts
Existing registry handles freshness; preserve warnings and refutations. Keep evidence strata and spend/AOV bands visible rather than pooling returns. Match typed records only when ad type is explicit. Missing evidence, missing notebook, empty notebook and ambiguous lookup are distinct. Keep primary docs, community claims and empirical outcomes separate.

## Environments & delivery
After docs: lane A owns analyst Python and analyst tests; lane B owns offline research grouping and its tests; integration owns CLI, notebook validation, account summary, docs and suite wiring. Synthetic fixtures only. Run tests from this worktree, not the installed clone. No auto-merge or publish.

## Local automation
Use the existing account publisher and learning lifecycle as the only writers. A bounded foreground monitor re-reads the local registry and optional scoped workspace on each tick. Keep the packet fixed for the session; restart after source selection changes. No hidden service, implicit home scan, credentials, external model or provider. Cursor state belongs to the caller. An unchanged heartbeat never substitutes for a prior report. A new run without a cursor replays the current state, not an independent trial. Review requests are advisory, not execution instructions. The external pilot still requires a named scope and separate access approval.

## Risks & mitigations
Repeated claims are not replications; group by original alias, not channel. A stale platform claim cannot overrule scoped observations. No automatic authority for vendor recommendations. Separate delivery regressions from attribution changes. Do not compare overlapping frequency windows as independent samples. Back out by continuing to use the unmodified installed checkout.
