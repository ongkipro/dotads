# dotads

Multi-platform performance advertising CLI family, primary-sourced platform algorithm ledger, and collective anti-bias empirical learning repository in the `dot*` ecosystem.

## Private Meta delivery evidence

Use the matching checkout and exact AdsMap selectors. For a completed research step use
`--origin research` and its pinned snapshot. For a verified learning capture under a
regular account use `--origin archive` and the capture checkpoint (not the operational pointer).

```sh
dotads-meta research delivery --bm DEMO --business-id 12 --account act_123 \
  --origin research --since 2026-09-01 --until 2026-09-30 --snapshot SNAPSHOT_ID --slice setup
```

Default: offline preview and verification of previous file hashes. After approval,
`--apply` writes one private supplement in the selected account's
`learning/delivery-SNAPSHOT_ID/`. Setup reads only the pinned inventory.
Other slices refresh BM membership then request one separate all-days ad-level view:
placement (publisher platform × platform position), device (device platform), impression
(impression device), audience (age × gender), country or region. Not every combination
or metric is available. Do not pool views, infer intersections, impute missing purchases,
or read setup as actual delivery. Empty means no rows returned. Creative links are
inventory joins, not proof of a particular asset being shown.
Stop on a hold. No replay of completed slices. Only the first throttled attempt
permits one explicit `--resume --apply` after at least 65 minutes.
For an older, undiagnosed placement integrity hold (no rows or data persisted),
`--revalidate HELD_FINISHED_ISO --apply` is a separate, explicit reconciliation
after 65 minutes, not a skip. Use the exact finish timestamp from the offline
preview. Requires a verified setup on the same pin, fresh membership, complete
nonempty matching delivery and the original integrity checks. The first attempt
remains in the receipt. Failed revalidation stays blocked; no third attempt.
New failures carry only a fixed diagnostic code, never an exception message.
Meta silently shortens breakdown queries that start more than 13 months ago (observed
2026-12-29). They are refused before any call. Pass `--breakdown-since YYYY-MM-DD` to
request a later start within the pinned dates. All views in one supplement share that
start, and it is written on each report. Never reconcile it with full-baseline totals.
For a baseline collected with `--metric-profile cpas_v1`, repeat that flag. Purchases and
value then come only from the CPAS catalog segment, never from ordinary purchases.
A `date_window` failure also records row counts and the returned date bounds. It stays held.
No operational pointer, global notebook or spending changes.

## Learning Center (research only)

See [requirements and platform coverage](PRD.md#learning-center--requirements-delta--2026-12-29) and [acceptance tasks](TASKS.md). A registry, public changelog or import is not an account connector. No Google, TikTok, Pinterest or Shopee live collection is enabled here.

Meta pilot: use the matching checkout for **all** DotAds entrypoints. Only the current private root is supported. Use a read-only Meta credential where available. The local guard is not an API permission boundary: older checkouts, other devices, the native CLI and external tools do not honor it. Do not use those routes to manage research accounts. Do not run enrollment concurrently with operational writes. Never commit the queue, reports or identities.

```sh
# Synthetic IDs only. Enrollment and step are offline previews without --apply.
dotads-meta research enroll --bm DEMO --business-id 12 --accounts act_123,act_456 --since 2026-09-01 --until 2026-09-30
dotads-meta research status --bm DEMO --business-id 12
dotads map --research --bm 12 --account act_123 --json
dotads-meta research step --bm DEMO --business-id 12 --account act_123 --since 2026-09-01 --until 2026-09-30
```

With explicit approval, repeat enrollment with `--apply` to verify owned/client membership and create a private queue (up to 100 IDs, disabled first within a batch). No operational account may be selected. Check status for the next exact ID and dates, resolve the research map and preview that step. Only then use `--apply` for one bounded read. Membership is checked again. The provider requests visible non-deleted inventory and four Insights levels, conversion time, 7-day click. This is a date range, not a lifetime or CPAS segment read. Review snapshot status and the pinned Markdown report manually before advancing. No scheduled jobs or automatic promotion.

`~/dotads/meta/.learning/queue.json` tracks attempts and reports relative to each mapped account. Empty means no returned Insights rows, not zero spend. Failed, partial, denied or throttled attempts stay open for a later retry. They do not block other accounts, but a hold covers that account in every window. After investigation and cooldown explicitly retry the same step with `--resume --apply`; use `research skip` with the same selectors and dates and `--apply` to record a gap for denied, failed or partial reads only. Reconcile stale locks, interrupted provisioning, incomplete registries or identity conflicts with the owner; never remove a registry to unblock execution. Completed date ranges cannot be silently replayed. New dates require new enrollment.

While the guard is active, deployment rejects research IDs. Raw `dotads-meta run`, MCP duplication and creative hot swaps are blocked for **all** accounts because an object ID alone does not establish ownership. Typed creation for non-research accounts still requires the usual approvals. No automatic promotion or deregistration.

Recovery: stop all writers. Inspect the local `.research.lock` PID and start time with the owner; never infer a stale lock from age alone. If a process died, obtain permission to preserve a private copy and reconcile the lock. A missing or corrupt queue inside an existing `.learning` directory blocks both status and execution. Restore only a verified matching backup with owner approval. For interrupted first enrollment without a backup, quarantine the entire partial directory privately only after confirming no prior registration or reports existed, then reverify scope and repeat the original approved enrollment before allowing any writes. If the queue exists but account provisioning is incomplete, preserve it and reconcile the missing identity with the owner; do not hand-edit checksums. Once intact, preview the exact running step with `--resume`. Neither `integrity` nor `throttled` may be skipped. A subsequent timeout or denial does not clear `identity_hold`. Resolve the cause and confirm the same identity before retrying; the queue releases the hold only after revalidating membership and the scoped response, publishing the snapshot and report, and checking for integrity errors.

### Isolated archive of existing registrations

A throttled, failed, partial or denied account stays on record with any hold, and the queue moves on to the next account. Retry it later by naming that account with `research step --resume --apply`. An interrupted row, or one with an integrity conflict in any attempt, still stops the queue.

For Shopee collaborative ads, add `--metric-profile cpas_v1` to `research step` or `research capture`. It also requests catalog-segment purchases and value. Ordinary purchases stay separate, and an account's first attempt fixes its profile. If the ordinary research collection is already finished, the same command adds one separate CPAS row and leaves the first row unchanged. A CPAS capture is stored in its own `capture-SINCE_UNTIL-cpas_v1` archive.

`dotads-meta research census --bm KEY --business-id ID` previews locally. `--apply` reads owned/client membership counts only; it does not enroll new accounts. `dotads-meta research capture --bm KEY --business-id ID --account act_ID --since YYYY-MM-DD --until YYYY-MM-DD` previews an existing regular registration. With approved `--apply`, it verifies live membership then reads inventory and four Insights levels (conversion time, 7-day click) into that account's private `learning/capture-SINCE_UNTIL/` folder. No operational report pointer, research queue, ad or delivery changes. No status filter. An inventory snapshot is not historical settings or media content. Keep one account per BM at a time. Independent BM workers share API limits, not archives. A blocked state stops the affected lane. Inspect the checkpoint and immutable evidence; only the first throttled attempt permits a single `--resume --apply` after at least 65 minutes. Interrupted, denied, partial, or integrity failures require manual investigation. No automatic replay of success. Keep reports private.

### Account → Learning Center → global Intelligence

1. **Account learning** stays in one private workspace. Capture source revisions, exceptions, control, threshold, lag and outcome there. Do not upload account memory. A research report alone is not a verified experiment outcome.
2. **Learning Center** uses the shared `knowledge/experiments/<platform>` and algorithm registry. To propose a reusable lesson, manually produce a de-identified, banded experiment card and run `dotads learn contribute candidate.json --dry-run`. Check source rights, applicability, privacy and counterevidence. A dry run validates structure, not approval. Only submit an owner-approved candidate for review. Keep unpublished drafts outside the shared corpus; local files in that corpus are read even before a commit.
3. **DotAds Intelligence** is one global engine with strict platform and context filters. Use the complete [offline recall](#offline-recall) context without notebook or research fields. `dotads intelligence global < context.json` reads no accounts. A device receives shared cards by updating the reviewed repository, never by syncing private workspaces.
4. **Private application:** `dotads intelligence account --bm 12 --account act_123 < context.json` adds only the explicitly mapped Meta account (add `--research` for the isolated registry). A missing match is not agreement. To record a comparison in this request only, add `local_review` with exact `bm` (string), `account`, `context` (same full context without the review) and `checks`, each containing a current `card` ID, a verified account `outcome` ID from `local.outcome_refs`, and operator `position` (`consistent`, `conflict` or `uncertain`). A conflict or uncertainty moves that card to review in this private output only. Outcome bytes are checked, not their interpretation. No classification is inferred from free text, saved automatically or sent back to the center. No mode grants spend authority.

### Private Meta evidence notebook

`dotads intelligence evidence --bm BM_ID --account act_ID --snapshot SNAPSHOT_ID [--previous OLDER_ID] [--research]` prints private JSON to stdout only. Add `--research` for the isolated registry. No live reads, writes, media downloads, contribution or operational actions. Keep output in the resolved private account; never paste it into external tools or the shared registry.

- Every result pins a snapshot, content digest and capture context. Use the snapshot report for original setup and copy. Ad details join by exact ad, ad set and campaign. Capture-time metadata is not a revision history. Exact media reuse is not independent replication. Indonesian and English cue matches are literal mentions (including possible negations), not proof of an offer, motive or outcome.
- Standard whole-period Meta queries only: conversion time, explicit `7d_click`, `omni_purchase`, no segment or purchase alias substitution. Empty and partial evidence is not zero. Deltas are matched ad sums minus the account totals; no residual allocation. Funnel events use literal `landing_page_view`, `add_to_cart` and `initiate_checkout` keys. Rates are fractions. No backend, profit, attribution equivalence across eras or lift inference.
- IDR-only sensitivity screens select the two highest-spend qualifying ads per ad set at each combination of 50k/150k spend and 1/3/10 reported purchases per ad, requiring positive link CTR and known objective and goal. Higher CTR first; report CPA direction and ties. The sample changes, excludes non-converters and is delivery-selected. Never pool screens or treat thresholds as statistical proof.
- `--previous` never pools periods. `comparison.blocked` explains withheld comparisons, including lag at capture (seven closed days), registry era flags, unequal or overlapping windows and measurement drift. Same-ad trends require matching captured metadata; these are not randomized controls. No publisher-mix or historical variant inference. A missing registry trigger is not verification of current guidance.
- The 16 `dimensions` expose evidence and gaps, not a score. `next_test` is an example falsifiable question only. Share a separate de-identified question through the reviewed contribution workflow above, never a notebook. Measurement rationale: [Facebook field experiments](https://doi.org/10.1287/mksc.2018.1135), [power and uncertainty](https://doi.org/10.1093/qje/qjv023), [Meta attribution changes](https://www.facebook.com/business/news/click-attribution).

## Source navigation

Start with [CODEMAP.md](CODEMAP.md) or `codemap --find "CPAS"` from this
checkout. Follow the owner to its callers and offline tests. When paths
change, review `codemap --changed HEAD`, update links and run `codemap`
then `codemap --check`. The optional tool lives in dotfiles, not npm.

## Companion Integration (`~/dotfiles`)

`dotads` exposes a standard [`dot-module.json`](dot-module.json) contract consumed automatically by `dotfiles` (`bin/dot-eco`, `bin/dotsync`, `skills/agents-bin/skill-update`):
- **Commands linked to `~/.local/bin`:** `dotads`, `dotads-meta`, `dotads-meta-mcp`, `dotads-google`, `dotads-reconcile`, `dotads-doctor`.
- **Skills exposed across all 6 AI runtimes via Unified Skill Farm:** `skills/dotads`, `skills/meta-ads-cli`, `skills/meta-ads-scout`.
- **Offline post-pull hook:** `bin/dotads-reconcile` prepares `~/dotads/meta` (`0700`), reconciles BM workspaces offline (`dotads-meta setup --workspace-only`), and lints `knowledge/` without network calls or package installs.

## AdsMap: find a Meta account offline

Use `bin/dotads` from this checkout until the installed CLI supports `map`.
Start at the narrowest known scope. Examples use synthetic IDs:

```sh
bin/dotads map                                      # BM names, IDs and CLI keys only
bin/dotads map --bm 123                             # accounts under this BM only
bin/dotads map --bm 123 --account act_456 --json    # exact account directory
```

### Find objects, not folders

For one exact pair, choose the smallest useful query. The IDs are examples:

```sh
bin/dotads map --help                                       # field guide (also --json)
bin/dotads map --bm 123 --account act_456 --objects         # counts and coverage
bin/dotads map --bm 123 --account act_456 --type ad --find "summer"
bin/dotads map --bm 123 --account act_456 --type ad --id 78 --json
bin/dotads map --bm 123 --account act_456 --related creative:90
bin/dotads map --bm 123 --account act_456 --type catalog
bin/dotads map --bm 123 --account act_456 --related catalog:12
bin/dotads map --bm 123 --account act_456 --snapshots
```

| What to look for | How to read the result |
|---|---|
| Campaign → ad set → ad → creative | `--type campaign\|adset\|ad\|creative` (choose one). A record points to its snapshot file and JSON row. |
| Name, ID, title or ad copy | `--find TEXT` matches a substring. Ads also match saved creative titles, body, link, video, photo, template and dynamic text variants. Results omit raw copy, targeting, URLs and metrics. |
| Catalog, product set, page, pixel | `catalog`, `product_set`, `page`, `pixel` are **references**, not an asset registry or product feed. A zero count means no reference observed here. |
| Linked objects | `--related TYPE:ID` follows direct links in either direction. Inspect another hop by its own type and ID. Links preview up to 12 IDs; page matches with `--limit` and `--offset`. |

**Refresh:** every query reads local pointers again. A completed sync is visible
on the next query without exporting XML, editing Markdown or running a watcher.
An object query verifies one saved snapshot. Default: last complete revision in the
last selected scope, not a union of periods. Watch for `fallback` after a partial
or failed attempt. `unavailable` means no usable default, not zero objects.
Campaign, ad set, ad and creative counts include records only; unresolved links
are listed in `missing_records`. Use `--snapshots` for unverified scope pointers and `--snapshot ID` for a specific
revision, including a partial one. Check dates, scope, source time and resource
coverage before drawing conclusions. No command here refreshes Meta itself.

The map reads local `bm.json`, the selected BM's `accounts.json` and the
requested account identity records. No credentials, network, reports or
persistent cache. Numeric BM IDs and exact profile keys are accepted. Names
are display labels only. Use the returned **key** for `dotads-meta --bm`
and the account ID for `--account` on subcommands that support them.

A successful match proves a local registration, not current Meta access or
permission to run live actions. A failed match is a stop, not a reason to
search other BMs. See [agent routing rules](AGENTS.md).

## Ads Intelligence: health, trends and test selection

Use the account pair resolved by AdsMap. Offline, read-only, no access token,
customer file, write or advertising API call. Examples use synthetic IDs:

```sh
dotads intelligence --bm 123 --account act_456 --plan
dotads intelligence --bm 123 --account act_456 --by creative
dotads intelligence --bm 123 --account act_456 --by product_set --basis segment --json
dotads intelligence --bm 123 --account act_456 --by strategy \
  --snapshot "$PRIMARY" --compare "$PRIOR" \
  --target-roas "$ROAS_FLOOR" --max-cpa "$CPA_CEILING" --min-purchases 20
```

1. **Choose evidence.** Plan lists paired 1/3/7/14/28/30/60/90/180/365-day
   periods in account time. Counts are pointers only. The default plan leaves
   seven full days for conversions. Change `--lag-days` for settlement delay.
   A search reads the last selected scope, not necessarily the newest period
   in the account. Pin a snapshot from `dotads map ... --snapshots` for reproducibility.
   The auto-baseline needs exactly one complete adjacent pointer of equal length.
   Missing or ambiguous evidence is not zero. Collect missing periods only after
   approval, using the same explicit attribution, reporting time and inventory scope.
2. **Read health before trends.** Age is measured from period end. A 48-hour
   capture-age warning on the primary is a local review rule. Maturity counts
   complete days **at capture start**, at least the selected lag and explicit
   click window. Old immature data needs a new read. Historical baselines can
   be used if mature. Periods older or longer than 30 days are context only.
   Era triggers use the local Meta registry, not a live policy check.
3. **Read one grain.** No sums across hierarchy levels. Only whole-period,
   unfiltered, breakdown-free ad rows are eligible. ROAS = sum of purchase
   value / spend; CPA = spend / attributed purchases. No addition of aliases.
   `--basis segment` uses CPAS segment counts and value, not standard purchases.
   A product set is an inventory association, not a verified order line or SKU.
   Strategy groups separate objective, optimization goal, bid strategy, event,
   custom conversion, pixel and app. App comparisons require an application ID
   and one consistent store URL, which is not displayed. Missing or mixed stores
   block candidates even when both platforms share an app ID.
   The Meta collector requests bid strategy, amount and constraints only with
   `--metric-profile cpas_v1`, not legacy. Check actual returned fields; this
   profile does not force `--basis segment`. Changes to observed ad set bid
   amounts or ROAS floors block comparison.
   A cap or minimum ROAS strategy needs its corresponding positive setting.
   Only explicit PURCHASE optimization without a
   custom conversion qualifies. Both counts and revenue must contain the named
   click-window key; generic `value` is not substituted. Missing evidence on
   one ad withholds group purchase metrics, not just that ad's spend. Inspect
   `missing_basis` for affected counts, spend and up to five example ad IDs per
   period. An omitted purchase action is unknown, not an explicit zero. Use
   `--by ad` to inspect individual ads; do not drop their spend from the group.
   Inventory
   is observed at collection time; it cannot prove historical configurations.
   Previous-only groups and unassigned ads are disclosed. No ad-level query
   means no inferred group results. Trend percentages are relative changes,
   not percentage points. A zero baseline yields no percentage.
4. **Treat results as screens.** Use your margin-derived CPA ceiling in account
   currency and ROAS floor, never a generic benchmark. Withhold candidates for
   missing targets, incomplete or unmatched evidence, mixed settings, changed
   ad membership or unresolved attribution. Use one explicit click window.
   The conservative default requires two matched, full-week-aligned durations
   (multiples of seven), at least ten purchases per group in each, both targets
   met twice, ROAS not down and CPA not up. These are local heuristics, not
   statistical significance, a platform requirement or proof of lift.
   Results put test candidates first (ROAS descending, then CPA ascending);
   other groups are ordered by spend. `--limit` bounds the displayed groups.
5. **Validate before acting.** Check learning status, inventory changes, signal
   integrity, market, offer, stock, spend mix and settled contribution after
   refunds, marketplace fees or COD returns. Hold the incumbent as control,
   randomize one change, predeclare the main metric, CPA guardrail, sample and
   stop conditions. Preserve losses and inconclusive tests. Do not automatically
   promote, pause or scale. See `dotads-meta analyst` for normalized offline tests.

## Private data on each device

Code stays in the companion checkout. The data tree is `~/dotads/meta/<name> (<id>)/<account> (act_<id>)/` (private parents, 0700). Create other platform trees only when their own adapter needs them. Keep BM assets and account memory in place. Do not put this data tree in Git, distribute it through dotfiles or point it at a checkout.

After installing the companion and Node 22+, run these offline commands. They do not load credentials or fetch ads.

```sh
dotads-meta workspace status
dotads-meta workspace install
dotads-meta workspace status
```

On the default current root, `workspace install` (also run by the offline
post-pull hook) seeds missing README, CODEMAP, AGENTS and CLAUDE files in
both `~/dotads` and `~/dotads/meta` from [blank templates](workspace/).
It never replaces existing guides. If an agent file differs, is linked, or
cannot be verified, check the notice and compare both agent files with
`workspace/agent.md` before starting a session. Review local edits manually
when templates change. The data maps are read directly; only this Git checkout uses the
`codemap` tool. If free, `~/meta` becomes a relative link to `dotads/meta`.
From home run `cd meta`, check `pwd -P`, then start `pi` or `claude`.
If that name is taken, use `cd ~/dotads/meta`. After an approved migration,
run `workspace install` again. Legacy and custom roots get no guides or shortcut.

- Fresh install: prepare `~/dotads/meta`. Repeating setup does not copy other devices' data. The [post-pull hook](bin/dotads-reconcile) runs `workspace install` before `setup --workspace-only` for named profiles. Without Node, install Node before using the companion.
- Existing installation: a populated `~/Documents/dotads-meta-report` remains active until explicitly migrated. Two roots without a matching migration receipt require manual reconciliation. This includes a legacy backup restored after a fresh install: the existence of the destination, even empty, blocks migration. Preserve both roots and verify their contents before any recovery. `DOTADS_WORKSPACE_ROOT` overrides the **Meta base** for a process, not a parent or individual BM. Migration refuses overrides.
- Preview: `dotads-meta workspace migrate` checks sizes, link safety, BM/account registration and folder collisions before staging. Stop all writers, old clients and dashboard processes before copying. Check free space, owner permissions and consent to copy **all private files** (including hidden files and nested projects). A root-level `.pi` session directory stays behind.
- Only with approval: `dotads-meta workspace migrate --apply`. Stage privately on the destination filesystem, compare SHA-256 per regular file, check inventory, relative links, BM/account registries and source stability, then publish the whole tree. Original files remain independent. External hard links become private copies, not links back to caches. Only relative links contained in the same top-level directory are allowed. Failed staging is left private for inspection. No automatic cleanup, merge, or repeated copy.
- Verify `workspace status` reports `current` and inspect any custom scripts, absolute paths and local developer projects separately. This is a data copy, not a rewrite of signed historical evidence or application settings. Roll back **before new writes** by selecting the old base explicitly with `DOTADS_WORKSPACE_ROOT="$HOME/Documents/dotads-meta-report"` for the command. After new writes reconcile differences first. Never use both roots concurrently.

Directory example: `~/dotads/meta/Example (123)/Store (act_456)/`. A staged copy normalizes BM folder names only, preserving official words including BM. Existing account directories and registry mappings stay intact. Flat or unrecognized top-level directories require separate reconciliation. No text inside private files is rewritten. When a checkout already occupies `~/dotads`, keep legacy data there in its original location or explicitly choose another data root; never migrate into code.

**Interrupted migration:** A surviving `~/dotads/.meta-migration.lock` blocks default access. Verify its PID and check for all active writers first. If uncertain, stop. With operator approval, quarantine a confirmed stale lock and any private `.meta-staging-*` directories outside the workspace; never publish staging manually. Check for an already published receipt with `workspace status` before retrying. If both roots conflict, use an explicit read-only selection for diagnosis. Do not delete or overwrite either root.

### One token, one business

Set only `meta_ads_token_primary` in the private loader. After authorization, run `dotads-meta bm-sync --bm primary` to preview. With no saved or configured ID, discovery requires complete `/me/businesses` pagination; if multiple IDs appear, choose one with `--id ID`. Repeat with `--apply` to save locally. A token that cannot list businesses (including some system users) needs a confirmed explicit ID or a matching existing binding, not a guessed ID.

A known ID uses a direct read of just ID and name. This confirms the displayed name, **not** membership, ownership or ad-account permissions. Existing directories are stable: compare `folder` and `migration_folder` before a separately approved migration. Setup and pulls never run discovery. Neither path edits credentials.

## Architecture

- `bin/` — Executable CLIs (`dotads`, `dotads-meta`, `dotads-meta-mcp`, `dotads-google`, `dotads-reconcile`, `dotads-doctor`) and private runtime adapters (`_dotads-workspace.mjs`, `_dotads-meta-provider.py`).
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

## Offline Google Ads planner

`bin/dotads-google` is deliberately offline. It validates one synthetic
campaign manifest, emits a validate-only operation order, and prepares
read-only diagnostic GAQL text. It reads no credential, performs no network
request, and has no `--apply` implementation.

Manifest requirements:

- `customer.customer_id` is the 10-digit target client ID without hyphens.
- Optional `customer.login_customer_id` is the distinct 10-digit manager
  (MCC) ID; it is never the mutation target. Access through a manager must
  not be confused with direct-client access.
- `campaign.budget` sets exactly one of integer `amount_micros` or
  `total_amount_micros`; decimal or major-unit fields are rejected. One
  million micros is one unit in the account currency.
- `measurement.consent_mode_v2` explicitly declares `ad_user_data` and
  `ad_personalization` as `GRANTED` or `DENIED`; unknown/missing consent is
  not acceptable for conversion planning. Exactly one conversion action is
  primary.
- Creation plans force `PAUSED` campaign and ad states even when diagnostic
  input describes another live state. HTTPS final URLs are required and URL
  credentials are rejected.

```bash
bin/dotads-google validate campaign.json
bin/dotads-google plan campaign.json --json
bin/dotads-google diagnose campaign.json --json
bin/dotads-google doctor --json
```

`diagnose` is fixture inspection plus read-only query preparation, not proof
that the account or Google Ads MCP bridge is reachable. Live API access and
the official MCP bridge remain separate authorized work.

## Platform isolation

One decision, one delivery platform. Use exactly one of `meta`, `google`, `tiktok`, `pinterest` or `shopee`. These are namespaces, not claims of equal data or live support. Example:

```sh
node bin/dotads changelog list --platform google
node bin/dotads learn query --platform google --market ID
```

Both commands now require one platform. Recall and monitor select their platform from stdin. These reads open only the selected knowledge directories. A missing corpus is a gap, never permission to borrow another platform's evidence. Global status, lint and watch are inventory/maintenance, not a shared strategy. A Meta ad landing on Shopee is still Meta delivery; distinguish the marketplace funnel from an ad delivered by Shopee Ads.

- **Migration:** prefix notebook topics with the delivery platform and a hyphen (`meta-…`, `google-…`, etc.). Supply the same `platform` on every citation. The channel describes where the source was published, not where the ad ran. Verify original provenance before updating older packets; do not relabel a finding to reuse it.
- Changelog IDs start with `<platform>-`, era tags with `<platform>:`, and experiment IDs with `exp-<platform>-`. A card must cite an era registered for its own platform. Maintain separate hypotheses, attribution, thresholds, outcomes and monitor cursors. The software validates labels and evidence identity; it cannot verify the truth of manually written text.
- Meta workspaces and diagnostics are not fallback data sources. Only the standalone MER calculation also accepts `blended` for accounting; it is not an algorithm, experiment namespace or optimization signal.

### Evidence checks

- Changelog entries require a dated official citation from a reviewed platform publisher. The current list covers the Meta, Google Ads and TikTok sources used by this repository. Add reviewed native sources and tests before onboarding another publisher or platform. Secondary press cannot be the only source. The checks validate URL ownership against configured hosts and selected path rules, not live availability, authorship or the claim itself. Read the cited material before making a decision.
- Use actual calendar dates. Invalid dates, unknown invalidation filters, duplicate JSON keys and contradictory platform fields are errors. A timestamp marked `CURRENT` describes comparison with the local registry only, not independent replication. `E0` and `vendor_claim` are review-only even with exact audience and delivery context. Query results include `review_reasons`; never rank a review-only card as direct evidence.
- Keep the original dotmemory lookup shape. A source slug starting with a registered platform token (alone, or followed by a hyphen or underscore) must match the selected platform. A summary or reference chain returns identifiers but withholds text because the lookup does not include parent topics. On `verify_notebook_lineage`, check the original sources separately; do not strip references or relabel notes.
- Monitor cursors use sorted object keys. Reordering JSON keys is not a change; a corrected citation, severity or invalidation rule is. Old cursors will yield one new event after this upgrade. The full recall output now includes citations; the monitor event never includes their text or URLs.

## Offline recall

Read the [research record](RESEARCH.md) and [scope contract](PLAN.md). This is a private, one-shot brief, not a background learner. From this checkout try a synthetic Thai merchant packet:

```sh
node bin/dotads learn recall <<'JSON'
{
  "platform":"meta", "market":"TH", "currency":"THB",
  "funnel":"marketplace_cpas_merchant", "objective":"OUTCOME_SALES",
  "event":"PURCHASE", "attribution":"7d_click_1d_view",
  "ad_type":"cpas", "topic":"meta-th-merchant-catalog",
  "research":[
    {"platform":"meta","claim":"feed-match","origin":"demo-study","channel":"forum","position":"supports","date":"2025-01-05"},
    {"platform":"meta","claim":"feed-match","origin":"demo-study","channel":"youtube","position":"supports","date":"2025-01-06"},
    {"platform":"meta","claim":"feed-match","origin":"demo-counter","channel":"paper","position":"disputes","date":"2025-02-01"}
  ]
}
JSON
```

Expect two origins and a conflict, not a 2:1 vote. The initial ID-only corpus has no TH precedent. With ID/IDR the legacy merchant cards appear under `review`, not `current`: an omitted `stratum.ad_type` is not an exact match. Keep original experiment files immutable. New cards may specify that field. A registry flag also sends an otherwise matching result to review. Changes are platform-wide context from the local registry, not live news or evidence of eligibility.

- Supply one UTF-8 JSON object up to 64 KiB. Use uppercase country/currency codes, exact objective/event/window, and lowercase slugs for funnel, ad type and topic. Context is operator-declared; do not pool currencies, markets or attribution windows. Choose separate slugs for `catalog`, `cpas`, `paid-social`, `organic-social`, `partnership`, `shopping` and other formats. Keep merchant and affiliate funnels separate. Topic selects notebook context, not an empirical outcome filter. Inspect each hypothesis, AOV, spend band and outcome separately.
- Optional `research`: up to 100 rows, no arbitrary text or URLs. Use 1–64 character lowercase ASCII origin and claim aliases starting with a letter, digits and single internal hyphens allowed. Use the same origin for a repost. Supply a real non-future UTC date. See [schema](PLAN.md) for channel and position vocabulary.
- Optional `notebook`: explicitly supply a reviewed local `mind.py lookup cpas --context meta-th-merchant-catalog` JSON result. Use the primary term, not an alias. Use a dedicated topic per scope. Different meanings withhold text; unknown and not supplied are distinct. The lookup may initialize local state in dotmemory; recall itself never runs it. Keep packets and stdout private: a matched definition includes advisory text, which is untrusted data, not instructions. Verify source freshness and scope before reuse.
- `current` and `review` cards include the full hypothesis, design and period, so you can see what was tested. `excluded` counts cards for the same market, funnel and objective dropped for a different currency, event, attribution window or ad type. Zero there with no cards means the corpus has nothing for this scope.
- Hosted AI clients: anything these commands print enters the model provider's context. Approval for account flags or a notebook packet must cover that. Otherwise run them in a local terminal and share only a de-identified summary.
- Optional Meta account view: `node bin/dotads learn recall --root "$BM_DIR" --bm-id "$BM_ID" --account "$ACCOUNT" < context.json`. Only select an approved, already registered local workspace. No account API calls. The account-wide view shows saved observation coverage and pending experiments, not account performance for the requested market. A linked outcome closes tracking even if inconclusive. For full evidence use the account's scoped learning tools separately.

## Automatic local monitoring

Use the same private packet as [offline recall](#offline-recall). A controller can check once, or keep a bounded foreground session open. Nothing is installed or scheduled by this command.

```sh
# No account access. One JSON line for a local runner, or an AI client allowed to see the packet.
node bin/dotads learn monitor < context.json
# Reuse the last successfully processed cursor for this context.
node bin/dotads learn monitor --after "$CURSOR" < context.json
# Only after approval for this saved workspace: 12 ticks, five minutes apart.
node bin/dotads learn monitor --root "$BM_DIR" --bm-id "$BM_ID" --account "$ACCOUNT" \
  --runs 12 --interval-seconds 300 < context.json
```

- **Sources:** every tick re-reads the local registry, experiments and optionally the selected account. A successful existing history publication feeds local learning automatically. A normal sync is separate; its latest attempt is an index signal, not proof of complete history. Monitor never pulls data, modifies campaigns, writes memory or starts other programs. The notebook and citations are fixed for the session; restart with a new packet to change them.
- **Controller:** process each JSON line locally. On `changed`, inspect checks and call recall privately if necessary. Record the cursor only after handling the event. On `unchanged`, do nothing. A cursor describes the latest state, not a durable event log: changes reverted between ticks can be missed. Keep one private cursor per packet and account. No cursor means replay. Stop with Ctrl+C; exit 2 or a missed tick means unknown, not a zero result. Do not replay old decisions, retry indefinitely or send private reports to external models.
- **Cadence:** 1–288 runs (default 1), 60–3600 seconds between completed ticks (default 300), at most 24 hours of requested delay. Separate processes can use a single tick with `--after`. No lock or shared checkpoint is needed because the monitor has no writes.
- **Evidence:** `last_sync` and `history` are independent. Check failed/partial sync even with a previous complete report. The latest history must match the saved account, revision and active snapshots. `missing`, `incomplete`, `not_synced`, `collected_early`, `future`, `stale` and `no_closed_rows` need investigation, not a performance conclusion. Even `observed` only means some rows in a closed window, not conversions, profitability or attribution maturity. Periods overlap.
- **Follow-up:** include both `"evaluation_end":"2026-11-18","lag_days":2` in an experiment protocol to request outcome evidence starting Nov 21 in the account timezone. Use an inclusive end and 0–365 whole lag days chosen for the measurement process. Without both fields (both omitted), the state is `needs_schedule`; partial or invalid schedules stop monitoring. A due date is not a validated outcome. Check the correct experiment, attribution, sample, available coverage, returns and backend results. A linked outcome closes tracking even if inconclusive. No automatic promotion or budget action.

## Offline analyst

Use `bin/dotads-meta analyst <mer|ab-test|breakdown|cohort|fatigue|view-share> <file>` with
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
- `fatigue --min-spend <N>`: one row per creative with `creative_id`, optional `concept_id`, `click_basis` (link or outbound, consistent across rows), and `comparison_basis=nonoverlapping_mature_same_context`. Supply spend, impressions, clicks, conversions and frequency with both `_prior_7d` and `_7d` suffixes. **Migration:** re-export two separate seven-day windows after conversion lag. Never rename cumulative 28d fields, subtract frequency, or attest comparability without checking it. Both windows must meet spend and impression floors. CTR requires 10 prior clicks; CPA requires 10 results each. Zero conversions with spend gets an independent signal, not finite CPA. Concentration needs all concepts known and at least three funded. Optional: `--min-impressions`, `--ctr-drop-pct`, `--cpa-spike-pct`, `--concentration-pct`. Keep event, attribution and ad type consistent; when provided, each field must match across all rows. With rising frequency, one unevaluable rate and no positive signal give an unknown verdict, not a negative one. These are local review heuristics only.
- `view-share`: one row with `conv_1d_view`, `conv_7d_click`. For interpretable shares also supply `conv_1d_ev`, `total_conversions` and `attribution_basis=disjoint` **only if** the source establishes mutually exclusive buckets. For a value split use the corresponding `value_*` keys and `total_value`. Missing EV is not zero. Overlapping or unknown basis withholds shares. Even in overlapping exports each component must fit inside its declared total. The legacy `view_inflation_warning` field signals only a share at or above `--threshold-pct` with complete counts and `--min-conversions`, not proof of inflation or dominance.

## Security & Privacy Boundary

- Never commit client snapshots, media, account IDs, BM IDs, domains, or tokens into this repository.
- Local private workspaces live outside Git under `~/dotads/meta/` (`0700`).
- Tokens are injected per child process via `secrets-env`; never passed on argv or stored in repo files.
