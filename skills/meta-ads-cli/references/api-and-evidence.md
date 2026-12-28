# Meta Ads API and Evidence Record

Reviewed: **2026-12-28**. Read this for changing API/algorithm claims, then fetch
the relevant current official page and installed command help. Documentation
dates do not prove a live account's eligibility or successful request.

## Primary sources and scope

| Source | Verified fact / application |
| --- | --- |
| [Marketing API changelog](https://developers.facebook.com/documentation/ads-commerce/marketing-api/marketing-api-changelog/) | Rechecked 2026-11-13: **v27.0** (released **2026-11-04**) is latest; **v24.0** retired on **2026-11-10**; **v25.0** supported until **2027-02-23**; **v26.0** cross-version rules active since **2026-10-27**. 2026-05-04: access tiers renamed Limited/Full; auto-approval at 500 calls in 15 days. Recheck before use. |
| [v25 changes](https://developers.facebook.com/documentation/ads-commerce/marketing-api/marketing-api-changelog/version25.0/) | Legacy ASC/AAC creation, duplication, and updates retired in v25; all versions since 2026-05-19. The earlier claim that updates were first blocked in v26 was wrong. |
| [v26 changes](https://developers.facebook.com/documentation/ads-commerce/marketing-api/marketing-api-changelog/version26.0/) | Active across versions from **2026-10-27**: poll creative retirement, Web+App `applink_treatment=web_only` block, explicit HEF audience choice, removal of Instagram Explore Feed (`explore` in `instagram_positions`) and Messenger Stories (`messenger_positions`), and removal of `daily_outcomes_curve`, `estimate_dau`, and `budget_guardrail` from `/delivery_estimate`. |
| [v27 changes](https://developers.facebook.com/documentation/ads-commerce/marketing-api/marketing-api-changelog/version27.0/) | Released **2026-11-04**: legacy Graph API patterns blocked for new apps/new usage (multi-ID `?ids=`, async batch, HTTP method override, field aliases, date/time format overrides, JSONP); Catalog `POST /{catalog-id}/batch` deprecated for `POST /{catalog-id}/items_batch`; `lookalike_spec` drops embedded location (inherits geo dynamically from target ad sets); new `OUTCOME_SALES` ad sets with specific mobile OS/device filters auto-enable *Expanded Mobile Device Reach* unless set to `0`; *Product showcase* auto-enrollment controlled via `creative_features_spec.product_extensions` (`OPT_OUT`); `meta_moment_maker_spec` removed for third-party apps (request `ADS_BURST`/`ADS_SUPER_BURST` via `reachfrequencypredictions` `product_type`); lead form `phone_otp_verification_type`. Rechecked 2026-12-17: the device default and lookalike location rejection reach **all versions about 90 days after launch (date TBC)**, so pass `device=0` explicitly where strict device targeting matters. |
| [2026 out-of-cycle changes](https://developers.facebook.com/documentation/ads-commerce/marketing-api/out-of-cycle-changes/occ-2026) | All versions. 2026-10-19 creative audience pairing (opt-in `targeting_automation.creative_audience_pairing=1`, persona on ad or media asset); 2026-10-22 `is_pca_unified` (OUTCOME_SALES, immutable); 2026-11-05 Insights `pa_creator_ig_handle` breakdown (no other breakdowns combined). `dotads changelog watch` reports later dates from the yearly page. |
| [Official CLI command reference](https://developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-cli/command-reference.md) | Incremental attribution and explicit attribution windows are mutually exclusive. Verify actual flag support with installed help. |
| [Ad set creation reference](https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-account/adsets/) | The engaged-video attribution event is ENGAGED_VIDEO_VIEW, not ENGAGED_VIEW. Windows and optimization goals have their own compatibility rules. |
| [Advantage Audience reference](https://developers.facebook.com/documentation/ads-commerce/marketing-api/audiences/reference/targeting-expansion/advantage-audience.md) | Nested targeting_automation.advantage_audience expresses the explicit 0/1 choice. Create/update behavior and targeting constraints matter. |
| [Andromeda, 2024-12-02](https://engineering.fb.com/2024/12/02/production-engineering/meta-andromeda-advantage-automation-next-gen-personalized-ads-retrieval-engine/) | Retrieval is one part of a multistage recommendation system. This does not establish a rigid three-engine delivery chain. |
| [Lattice, 2023-05-11](https://ai.meta.com/blog/ai-ads-performance-efficiency-meta-lattice/) | Cross-domain/objective learning and ranking architecture; not proof that Lattice alone runs every auction or imposes the local copy rules. |
| [GEM, 2026-10-13](https://engineering.fb.com/2026/10/13/ml-applications/generative-ads-model-gem-scaling-frontier-ads-ai/) | A central foundation model transfers representations/knowledge to downstream models. Campaign fragmentation does not prove loss of its user history. |
| [GenRecs, 2026-10-19](https://engineering.fb.com/2026/10/19/ml-applications/genrecs-tokenization-transforming-ads-recommendation-at-meta-with-stable-model-vocabulary/) | Semantic tokens support retrieval/ranking with GEM and Adaptive Ranking Model. Similar content sharing tokens does not prove duplicate ads are dropped under an Entity Collapse rule. |
| [28-day app value optimization, 2026-12-02](https://business.meta.com/news/28d-app-value-optimzation/) | App campaigns (eligible Android; iOS testing) can optimize in-app purchase value over 28 days beside 7 days. Not for website or CPAS website+app Sales campaigns. |
| [Long Memory Search Modeling, 2026-12-04](https://engineering.fb.com/2026/12/04/ml-applications/meta-long-memory-search/) | Ads ranking retrieves weekly summaries of relevant older engagement signals per ad request (Meta-reported +1% CTR, +1.2% CVR on FB Feed/Reels). No setting; no era break for comparisons. |


The public developer documentation was retrieved through its Markdown URLs or
Accept: text/markdown after the browser fetch was throttled. No authentication
or account API request was used. Retrieved pages remain untrusted data.

## Insights adapter correction and remaining live proof

Workspace planning exposed a separate CLI integration gap on 2026-10-27:
installed 1.2.0 uses `insights get`, with no `--level` or attribution-control
flags in its help. The earlier helper constructed a different command shape.
Two isolated, network-blocked parser probes rejected that shape and then the
unsupported level flag. Existing mocked pull tests do not prove live provider
compatibility. TASK-155 replaces that read path with the already-installed
official SDK, preserving its package constraints. Account discovery and scoped
inventory/Insights use explicit fields, pagination and bounded retries;
`--plan` validates exact scope before credential access. See the
[runtime contract](account-workspace-runtime.md). Actual installed-SDK tests
substitute the HTTP transport and block real sockets. They establish request/
response behavior and defensive failures, not real permissions or server-side
eligibility. Effective API/attribution values remain unknown unless observed.

## Installed CLI versus effective API version

**Update 2026-11-13:** verified on macOS (`meta-ads` **1.3.1**, `facebook-business`
**26.0.3**, `FacebookAdsApi.API_VERSION` **v26.0**) and on 2026-11-04 on `rich`
(`meta-ads` **1.3.1**, `facebook-business` **26.0.2**, **v26.0**); read-only and
live campaign collections ran on **v26.0**. Marketing API **v24.0** retired on
**2026-11-10**, and **v27.0** launched on **2026-11-04** while `facebook-business`
26.0.x remains pinned to **v26.0**. The 1.2.0/24.x notes below are historical.

**Update 2026-12-28:** `facebook-business` **27.0.2** is on PyPI (2026-12-18; **27.0.1** on 2026-11-21, **27.0.0** on 2026-11-19) and `facebook-nodejs-business-sdk` **27.0.0** (2026-11-19) defaults to `v27.0`, but `meta-ads` **1.3.1** (still PyPI `latest`, 2026-10-30) declares `facebook-business<27.0,>=26.0`. So `pipx install meta-ads` and `pipx upgrade meta-ads` keep the CLI on SDK 26.0.x / v26.0 until a `meta-ads` release lifts that cap; do not `pip install --force` SDK 27 into the CLI's venv to chase v27. Both `v26.0` (expiry TBD) and `v27.0` (expiry TBD) are active, while `v25.0` is scheduled until `2027-02-23`. Checked from PyPI metadata and official Meta docs.

The inspected local package was meta-ads **1.2.0**, with facebook-business
**24.0.1**. Package metadata requires facebook-business >=24.0,<25.0; the
generated CLI schema identifies v24.0. An offline probe with a synthetic token,
mocked FacebookAdsApi.init, and blocked network/config/credential reads observed
meta.api.client.get_api() omitting api_version. The SDK therefore selects its
v24.0 default. These are dated local observations, not portable runtime facts.

The helper does not set a Graph API version or provide a version override. No
real request header or server auto-upgrade was inspected. Do not infer v26/v27 wire
compatibility from the CLI release number or replace its constrained SDK without
an upstream-compatible migration (historical Marketing API v24.0 retired on 2026-11-10).

## Bounded helper coverage

- **Attribution:** incremental true rejects any non-null explicit spec, including
  inline, JSON-string, and @file input. False permits a separate valid spec.
  Supported incremental goals/bids follow installed help; under CBO the campaign
  bid strategy is authoritative. The helper's manifest name maps through the CLI
  to is_incremental_attribution_enabled, not an identically named API field.
  JSON/file windows are inspected for the existing retired 7d/28d view guard,
  malformed entries, and the incorrect ENGAGED_VIEW event. This is not a complete
  goal-by-window or account-eligibility validator.
- **Polls:** direct poll_spec / interactive_components_spec manifest fields are
  unsupported and rejected rather than ignored. The raw object_story_spec and
  asset_feed_spec paths reject recognized poll_spec keys or type:poll under
  interactive_components_spec, including JSON/file forms. Copy containing the
  word poll is unrelated. This does not cover every raw CLI/API operation; an
  unrelated update to an existing non-mutated creative has a different scope.
- **Web and App:** applink_treatment=web_only emits a scoped review warning;
  the helper cannot establish the account's actual conversion locations offline.
  The documented alternatives are automatic and deeplink_with_web_fallback.
  Do not invent a WEBSITE_AND_APP destination enum or silently migrate routing.
- **HEF targeting:** current CLI resolution fills a missing nested audience
  value with 0, or 1 from opt-in; a supplied nested value overrides the shortcut.
  Thus absent top-level advantage_audience alone is not a failure. The helper
  rejects malformed explicit booleans/nested 0/1 choices, preserves valid raw
  targeting, and keeps the local candidate unverified. JSON/file targeting not
  inspected for candidate inference cannot establish confirmed automation.
- **Other raw JSON/features:** flags being forwarded do not prove all nested
  fields are supported. Value Rules and arbitrary API payloads remain upstream
  operations; inspect their command/API contract before making a live plan.

## Local conventions versus platform facts

ID/MY vocabulary, copy-length suggestions, CTA repetition, creative diversity,
hook/hold/frequency thresholds, cost-cap suggestions, and scaling increments are
local review heuristics. They do not reveal hidden model state, establish
causality, guarantee lower costs/profit, or approve spend changes. Ad longevity
in a library does not establish competitor budget, scaling, or profitability.
Observe conversion lag, attribution, sample size, backend reconciliation, and
the approved business constraints before proposing an experiment.

## Indonesia baseline and performance analysis contract

The maintained [Indonesia reference](indonesia-market.md) and
[source data](indonesia-baseline.json) keep source dates, measurement periods,
denominators, lineage, and missing coverage explicit. The BPS publication released
in 2026 measures Susenas 2025; its date is not 2026 campaign performance. NEXT is
an original reanalysis sharing Susenas lineage, not independent replication of
BPS. BI quarterly transaction aggregates are a third metric family.

`dotads-meta baseline --market ID` reads this public snapshot offline. Filters
retain observed versus inherited geographic context. No Meta location keys,
account reach, product demand, optimal age, or geographic spend allocations are
inferred. It does not refresh itself: revisit the linked source and its refresh
trigger when a correction/new release appears or a decision needs newer data.
Do not overwrite historical periods or relabel old measurements as current.

The current analyzer distinguishes unknown/invalid metrics from measured zero,
requires an explicit coherent order basis for financial interpretation, and
keeps economic coverage and partial backend reconciliation visible. Saved costs
are scoped to their account and currency; changed or unscoped context requires
explicit reconfiguration rather than silent cost reuse. COD delivery
adjustment is applied once. Contribution estimates are not realized net profit.
Automated classifications and deduplicated memory entries remain observations;
there are no generated scale/pause commands or automatic proven verdicts.
See [performance interpretation](roas-cpr-profit-intelligence.md).

TASK-152's executable checks and independent review own evidence for this change.
Public-source and offline behavior checks do not prove a live account's targeting
eligibility, current effective age controls, causal ad lift, or brand profit.

## Historical evaluation: TASK-146

Capability scenarios defined before that earlier change (classifier behavior
below describes that historical snapshot, superseded by TASK-152):

1. Conflicting attribution fails validate/dry-run before any remote creation;
   each compatible mode remains accepted, including supported JSON/file forms.
2. Current poll inputs fail while ordinary poll wording stays valid; web_only
   gets a scoped review warning; HEF valid raw-targeting defaults stay accepted.
3. Architecture advice distinguishes documented components, dated CLI/SDK facts,
   and operational hypotheses; it does not claim model switches or guaranteed lift.
4. Performance diagnostics retain the eight classifier keys but state heuristic
   limits, tentative causes, and approval requirements for proposed commands.

Regression scenarios: dry-run makes zero API calls; mocked apply remains PAUSED
and preserves state/media idempotency; Flexible multi-ad versus DCO single-ad,
existing conversion/budget guards, and ID/MY warning behavior remain intact.

The new attribution regression reproduced the old false acceptance before the
fix. Independent adversarial review also found JSON arrays/primitives were still
accepted as targeting/raw creative specs. Parsed targeting, its automation object,
and raw creative specs now enforce the applicable object boundary; inline, string,
and file probes cover rejection and valid alternatives. Final command results and independent review are recorded by TASK-146's
delivery run; fixture/reference success is not live API, account, causal lift,
or general model-reliability proof.

A fresh read-only decision trial by /root/meta_skill_trial used the updated
entrypoint and selected API/tutorial references. It selected mutually exclusive
attribution modes and safe validate/dry-run checks, rejected guaranteed Entity
Collapse/reset/CPR claims, and distinguished package version, SDK default, and
unverified account eligibility. Parent rubric review passed all three responses;
no account action or repair execution occurred in this decision trial. The worker
reported codex-cli 0.164.0; exact model ID was unavailable. This is one observed
trial, not a reliability estimate or API behavior test.

Independent scoped review by /root/meta_guidance_review returned APPROVE after
the object-shape repair, with 18 negative shape probes and three valid @file
object probes. Provider: OpenAI; exact model/reasoning were unavailable. It
excludes unrelated 9Router/shared-map baseline failures and unobserved live
API, account, or business outcomes. Delivery evidence binds final checks and
boundary approval; the global policy gate remains separately visible.

## API compatibility and delivery architecture

Reviewed **2026-11-13**. Meta operates the recommendation systems on its servers;
there is no Andromeda/GEM/Lattice switch to install in this helper. Official
sources describe retrieval, foundation-model knowledge transfer, cross-domain
ranking, and newer semantic tokenization. They do not establish a fixed
Andromeda → GEM → Lattice execution chain or a rule that similar ads receive the
same Entity ID and are dropped. Creative diversity, consolidation, copy style,
and budget experiments remain context-dependent operational hypotheses.

Historical (2026-10-27): the latest reviewed Marketing API changelog was v26.0;
installed `meta-ads 1.2.0` used SDK 24.x with default **v24.0**. See the
2026-11-04 update above for the current device. Delivery-system and learning
guidance now lives in [algorithm and learning](algorithm-and-learning.md). Package freshness does
not prove v26 request compatibility. No real account request/version header was
observed. Preserve the upstream dependency constraints; do not patch SDK versions
or invent a CLI version flag to claim synchronization.

| Helper surface | Contract and limit |
| --- | --- |
| Standard objectives / audience | Reject retired legacy `smart_promotion_type`. `algorithmAlignment.advantageStateCandidate` is an unverified local candidate, not server eligibility. Raw targeting may override the shortcut audience flag. |
| Multi-asset creative | Ad-level `AUTOMATIC_FORMAT` or classic DCO; a DCO ad set permits one ad. Retain media/state checks. |
| Attribution | Choose incremental optimization **or** explicit windows. Incremental true conflicts with `attribution_spec`, including JSON-string / @file input; supported goal and effective bid strategy are checked. False permits explicit windows. |
| Creative features | Preserve granular `degrees_of_freedom_spec`; feature names and eligibility must match current API/CLI docs. A bundle warning does not validate all nested features. |
| v26 changes / raw JSON | Review poll retirement, Web and App `web_only` scope, and HEF targeting requirements against the source record. Offline checks cover the declared helper surface, not every raw API payload or account condition. |
| Guidance / Value Rules | Account recommendations are evidence to assess. Value Rules are not a first-class helper manifest feature; verify the actual upstream operation and limits before use. |

---

## 4. The 10 Critical Meta Ads API & Conversion Traps

1. **Minor Currency Units (Cents Trap):** Meta's `--daily-budget`, `--lifetime-budget`, `--spend-cap`, and `--bid-amount` are integers in **minor currency units** (`5000` = `$50.00` USD). Always verify the ad account's currency and minor-unit scale before applying budgets.
2. **Development Mode App Failure (`Error 1885183`):** If the Meta App in `developers.facebook.com` is in `Development` mode, `campaign create` may succeed while `creative create` fails with `Ads creative post was created by an app that is in development mode`. Switch the App to **Live** mode.
3. **CBO vs ABO Budget Collision (`Error 1885621`):** Never set a budget on both the campaign (CBO) and an ad set (ABO). Furthermore, on plain ABO campaigns, omit `--bid-strategy` and `--pacing-type` on the campaign and set them on the ad set instead.
4. **Retired Legacy `smart_promotion_type`:** Never pass `smart_promotion_type=AUTOMATED_SHOPPING_ADS` or `SMART_APP_PROMOTION`. Use Unified Advantage+ (`OUTCOME_SALES` + CBO + `"advantage_audience": true`).
5. **DCO Multi-Ad Collision vs Flexible Format:** An ad set with `"dynamic_creative": true` rejects a second ad. To test multiple multi-asset creatives in one consolidated ad set, set `"ad_format": "AUTOMATIC_FORMAT"` on each creative and keep `"dynamic_creative"` off on the ad set.
6. **Deprecated `standard_enhancements` & `7d_view`/`28d_view`:** Use granular `creative_features_spec` keys inside `degrees_of_freedom_spec`, and choose windows supported by the current optimization goal. Do not combine explicit windows with incremental attribution.
7. **Partial Build Orphans:** Meta has no multi-resource transaction across Campaign -> Creative -> Ad Set -> Ad. Always use `dotads-meta deploy --apply` so `.meta-state.json` records each step's ID immediately and prevents duplicate orphans on retry.
8. **Sales & Conversion Completeness:** For `OUTCOME_SALES` / `OFFSITE_CONVERSIONS`, the ad set requires `--pixel-id` + `--custom-event-type` (e.g. `PURCHASE`), and the ad requires `--conversion-domain` (e.g. `example.com`).
9. **Local Copy and Market Conventions (`ID` vs `MY`):** Review repetitive CTAs and destination mismatch; a WhatsApp campaign may intentionally use messaging copy. Keep natural market-specific wording and the existing ID/MY warnings. These checks do not prove a hidden ranking penalty or prohibit all CTA text.
10. **Binary Flag Verification:** Never invent flags from third-party blog posts. Verify against the installed binary (`meta ads <resource> <action> --help`) before running custom commands.

---

## 5. Operational API Mechanics: Rate-Limit Headers, Async Insights & High-Impact Subcodes

Verified against Meta `facebookincubator/catalogue-of-api-solutions` v2.1.0 (`5fe1c5a`, CC BY 4.0) and audited operational checks from `YSY-99/meta-ads-api-field-guide` (`077a52b`, MIT).

### Rate-limit headers & stop-on-throttle
- **Inspect usage headers instead of guessing:**
  - `X-Business-Use-Case-Usage`: JSON per business ID with `call_count`, `total_cputime`, `total_time`, `estimated_time_to_regain_access` (minutes), and `ads_api_access_tier`.
  - `x-fb-ads-insights-throttle`: `app_id_util_pct` and `acc_id_util_pct` for `/insights`.
  - `x-Fb-Ads-Insights-Reach-Header`: when reach utilization hits 100%, Meta can **silently omit `reach`** from Insights rows without failing the request.
- **Stop, do not burst-retry on throttle codes (`4`, `17`, `32`, `613`, `80004`, `80014`, HTTP `429`):** immediate retries extend the block window. Wait for `estimated_time_to_regain_access`.

### Asynchronous Insights API 4-step gate
Use async (`POST act_<ID>/insights`) for large date ranges, multi-breakdown pulls, or heavy ad-level queries:
1. Submit `POST act_<ID>/insights` → receive `report_run_id` (~30-day lifetime; store results, not the handle).
2. Poll `GET <report_run_id>?fields=async_status,async_percent_completion` on a sensible cadence (several seconds, exponential backoff on long runs).
3. **Completion gate:** `async_percent_completion == 100` alone does **not** prove success (a failed job can report `100`). Require **BOTH** `async_status == "Job Completed"` **AND** `async_percent_completion == 100` before fetching. From v25.0, failed runs return `error_code` / `error_message` by default.
4. Fetch `GET <report_run_id>/insights` and paginate via `paging.cursors`.

### Signals / Dataset Quality snapshot boundaries
- `dataset_quality?dataset_id=<DATASET_ID>&fields=web,offline` returns snapshots **as of yesterday 00:00 UTC** (label accordingly); Web EMQ (`composite_score`, recommended `>= 6.0`) and Offline Dataset Quality are separate surfaces.
- `<PIXEL_ID>/stats` retains only **~7 days** and requires separate requests for `event_source=WEB_ONLY` and `event_source=SERVER_ONLY`.

### High-impact error subcodes & silent operational gotchas
| Code / Subcode or Field | Operational Cause & Mitigation |
| --- | --- |
| `10 / 1341012` | System User lacks explicit asset assignment for the referenced `page_id` or `instagram_user_id` even inside the same BM → assign the Page/IG asset in Business Settings. |
| `100 / 1487225` | Ad set budget edit rate limit (max 4 changes/hour per ad set) → wait 60 minutes; batch budget changes instead of rapid loops. |
| `100 / 1487124` | Cross-account `image_hash` invalid or renders wrong/placeholder asset → always re-upload media into the target ad account's `/adimages` (our SHA-256 media cache is account-local). |
| `100 / 1815508`, `100 / 1885050` | Invalid/retired placement value in `instagram_positions` or `facebook_positions` (e.g. retired `explore` feed, `video_feeds`, invalid `search`). |
| `190` / `data_access_expires_at` | User tokens have a separate ~90-day `data_access_expires_at` that silently breaks reads even before `expires_at` → use Business System User tokens for automation. |
| `effective_status` vs `status` | `status` is only configured intent; always filter/monitor delivery by `effective_status`. |
| `attribution_spec` on copies | Cross-account or donor campaign copies silently fall back to the destination account's default attribution → always pass `attribution_spec` explicitly. |
| `excluded_custom_audiences` | Use top-level `targeting.excluded_custom_audiences` (not legacy nested `targeting.exclusions.custom_audiences`). |
| Ads Manager deep links | Unofficial URL pattern (`CONVENTIONS.md`): `https://adsmanager.facebook.com/adsmanager/manage/ads?act=<BARE_ACCOUNT_ID>&selected_campaign_ids=<CID>&selected_adset_ids=<ASID>&selected_ad_ids=<ADID>` (verify links open the expected object). |

---
