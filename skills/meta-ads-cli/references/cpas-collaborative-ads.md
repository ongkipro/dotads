# CPAS (Meta Collaborative Ads) with Shopee

Reviewed **2026-11-07** from a five-lane parallel study (Meta API/SDK, Shopee
Indonesia, attribution/reconciliation, operating practice, dotads-meta design)
plus one dated observational audit of two Indonesia Shopee CPAS accounts under one
owner (scope, limits and shares in §7; absolute spend, value and order counts are
kept out of this public file). Full evidence, quotes and conflicts live privately in
`~/Documents/work/research/Shopee CPAS Meta ads system/` (report and
`research_notes/`). Read this before planning, reading or judging any campaign
that sends traffic to a Shopee catalog.

Labels: **[Meta]** / **[SDK]** official documentation or pinned
facebook-business 26.0.2 source; **[Shopee ID]** Shopee Indonesia (mostly
indexed excerpts: Seller Centre pages are JavaScript-rendered);
**[Shopee other-region]** SG/MY/PH/TH material; **[third-party]** agency or
tool writing; **[inference]** analysis; **[proposal]** this skill's rule.

## 1. What CPAS is, and what it is not

[Meta] CPAS is ordinary Advantage+ catalog advertising against a
**retailer-shared catalog segment**. There is no separate campaign type. The
brand cannot edit the segment but can build product sets from it; the
retailer's pixel/SDK reports the events; Meta advises **one ad account per
retailer**, and a linked account can only select that retailer's segments.

[inference] It is **not** "an ad that links to Shopee", a Sales objective, a
campaign named "Shopee", or IDR spend. Ad copy mentioning Shopee in a non-CPAS
account was observed locally.

| Dimension | Ordinary Meta sales | Shopee CPAS |
| --- | --- | --- |
| Catalog | Advertiser-owned | Shopee's segment; read-only for the brand [Meta] |
| Signal | Advertiser Pixel/CAPI, fixable | Shopee's pixel/SDK; the brand cannot repair it [Meta] |
| Identification | Objective/product set are not proof | Catalog lineage → `is_catalog_segment = true` [Meta]/[SDK], plus an explicit shop binding [proposal] |
| Results | `actions`, `action_values`, `purchase_roas` | Dedicated `catalog_segment_*` and `converted_product_*` arrays, requested separately [Meta]/[SDK] |
| Revenue truth | Own backend | Shopee settlement after fees, vouchers, cancellations, later adjustments [inference] |
| Competing claims | Other ad platforms | Also Shopee Ads and Shopee Affiliate (AMS) [Shopee]/[third-party] |
| Commercial levers | Site, offer | Shopee price, voucher, stock, shipping, sale slot, program fees — change results without an ad edit [proposal] |

## 2. Identify CPAS by lineage

- [Meta] The CPAS guide's example uses campaign `objective =
  PRODUCT_CATALOG_SALES` and `promoted_object.product_catalog_id =
  <segment id>`; modern sales guidance uses `OUTCOME_SALES`. Generic catalog
  ads put `product_set_id` in the ad-set promoted object and the creative.
  An ad-set-only catalog lookup is therefore not a universal classifier.
- [proposal] Collect campaign and ad-set promoted objects and creative
  `product_set_id`; resolve product sets to catalogs; read `id, name,
  is_catalog_segment` once per distinct catalog.
- [SDK] `is_catalog_segment` (bool), `catalog_segment_filter`,
  `catalog_segment_product_set_id`, `parent_catalog_id` exist on
  ProductCatalog. No readable `is_collaborative_ads` flag on campaign, ad set,
  ad or ad account was found; `AdAccount.ClaimObjective.collaborative_ads` is an
  operation enum, not a classifier.
- [proposal] Bind retailer/market/shop explicitly. A denied or ambiguous
  lookup is **unknown**, never "not CPAS". A segment with unknown retailer is
  shared-catalog evidence, not "Shopee verified".
- [Meta] The reporting recipe lists `ads_management` + `business_management`
  and a user entitled to view reports; `ads_read` alone is not verified
  sufficient.

## 3. Read results correctly

[Meta]/[SDK] Segment fields are `list<AdsActionStats>` (not scalars), at
account, campaign, ad-set and ad level, and are **estimated**:

| Field | Meaning |
| --- | --- |
| `catalog_segment_actions` | Actions (purchase, add-to-cart, view) attributed to the shared segment, by action type |
| `catalog_segment_value` | Value of those actions across website/mobile/omni; select the purchase action, do not sum all |
| `catalog_segment_value_omni_purchase_roas` / `_website_` / `_mobile_` | Shared-item purchase ROAS by source |

[Meta]/[SDK] Product reporting is a **separate capability**:
`converted_product_quantity` (units, not orders) and `converted_product_value`,
plus channel variants (`converted_product_omni_purchase`,
`converted_product_omni_purchase_values` — plural,
`_website_pixel_purchase[_value]`,
`_app_custom_event_fb_mobile_purchase[_value]`,
`_offline_purchase[_value]`). They need
`action_breakdowns=action_converted_product_id` (or with `action_type`),
**not at account level**, and return product IDs only.

**Known incompatibility** [Meta]/[SDK]: the CPAS guide documents
`action_converted_product_id`, but the generic Insights enum and SDK
`AdsInsights.ActionBreakdowns` omit it (the response schema has it). Strict SDK
checks can throw. Capability-test it and keep the error; never turn it into
zero sales.

Rules [proposal]:

- Keep missing, empty, invalid and explicit zero apart. Do not sum omni with
  website/app/offline, overlapping windows, or entity levels; recompute period
  ROAS from value and spend, never average daily ROAS.
- **Critical CPAS Purchase Conversion column rule (`catalog_segment_*` vs ordinary `actions`)**:
  - On the audited Collaborative Ads (CPAS) accounts, **99.9%+ of purchase conversions were NOT reported in ordinary `actions` or `action_values`** (an observation, not a proven rule for every account). Ordinary `actions` (`omni_purchase`, `purchase`) only capture events fired on an ad-account-owned pixel/dataset (often `0` in 7d/30d windows on pure Shopee CPAS accounts), creating a false "0 Purchase" diagnosis if inspected alone.
  - Real CPAS Purchase Conversions live in the **Partner Catalog Segment fields**:
    - **`catalog_segment_actions`**:
      - Total CPAS Purchase Conversions: `action_type: "omni_purchase"` (or `"purchase"`)
      - In-App Shopee SDK Purchases: `action_type: "app_custom_event.fb_mobile_purchase"` (and `"onsite_app_purchase"`)
      - Website Pixel Purchases: `action_type: "offsite_conversion.fb_pixel_purchase"`
      - CPAS Add to Cart: `action_type: "omni_add_to_cart"`, `"app_custom_event.fb_mobile_add_to_cart"`, `"offsite_conversion.fb_pixel_add_to_cart"`
      - CPAS Content Views: `action_type: "omni_view_content"`, `"app_custom_event.fb_mobile_content_view"`, `"offsite_conversion.fb_pixel_view_content"`
    - **`catalog_segment_value`**:
      - Total CPAS purchase value (Meta-attributed `catalog_segment_value`, not GMV or settlement): `action_type: "omni_purchase"` (or `"purchase"`)
      - In-app purchase value (Meta-attributed): `action_type: "app_custom_event.fb_mobile_purchase"`
      - Website purchase value (Meta-attributed): `action_type: "offsite_conversion.fb_pixel_purchase"`
    - **ROAS & Result Indicators**:
      - `catalog_segment_value_omni_purchase_roas`, `catalog_segment_value_mobile_purchase_roas`, `catalog_segment_value_website_purchase_roas`
      - At Campaign/AdSet/Ad level, Meta Insights sets `results` indicator to `"catalog_segment_actions:omni_purchase"` and `result_values_performance_indicator` to `"catalog_segment_value:omni_purchase"` (whereas Account-level `results` defaults to `actions:omni_purchase` and misses CPAS purchases).
      - `converted_product_quantity` (`purchase` / `omni_purchase`) reports total units sold (which exceeds `catalog_segment_actions:omni_purchase` order count when buyers purchase multiple units per order).
- **Mandatory Attribution Window Split (`7d_click` vs `1d_view`) on `catalog_segment_actions`**:
  - Always request `action_attribution_windows=['1d_click','7d_click','1d_view','default']` when auditing CPAS purchase conversions.
  - In the audited Retargeting (`RMK`) CPAS campaigns, **about 80%–86% of `catalog_segment_actions:omni_purchase` were `1d_view`** (impression-only view-through credit on warm marketplace shoppers who already had items in their Shopee cart/history), whereas in Cold Prospecting (`NV`), `7d_click` share is 2x higher (`~28%+`) and `CPA_7d_click` can be **cheaper than `RMK` `CPA_7d_click`**.
  - Never judge placement or creative traffic quality by `1d_view`-inflated total ROAS alone; always evaluate **Click-Through Purchase Conversion (`catalog_segment_actions:omni_purchase` `7d_click`, `CPA_7d_click`, and `ROAS_7d_click`)** alongside Total Segment Purchases.
- [inference] Value composition is **not established**: current Meta pixel
  specs do not say "whole basket incl. shipping and tax"; one vendor describes
  shared-item value as item price × quantity. Do not treat any CPAS value as
  seller net.
- Attribution [Meta]: `action_attribution_windows` sets windows,
  `action_report_time` sets the date basis, `use_unified_attribution_setting`
  aligns with Ads Manager. `7d_view`/`28d_view` stopped returning
  2026-01-12. The 2026 link-click-only click definition is scoped to
  website/in-store conversion campaigns; application to Shopee app CPAS is
  unproven. General Insights support for these parameters is documented;
  per-CPAS-field and per-account compatibility is **not verified** — test it.
  Record requested and effective settings; never label a default.
- Platform changes [Meta]: v26 (2026-07-29) forbids `applink_treatment=web_only`
  for Website+App (all versions 2026-10-27) — check Shopee deep links; v27
  (2026-11-04) can default product showcase on and expand devices. Catalog
  appearance is not CPAS identity.

## 4. Three ledgers — never mixed

| Ledger | Establishes | Does not establish |
| --- | --- | --- |
| **Meta claim** [Meta] | Estimated shared-item events/value/ROAS under a stated window and date basis | Payout, unique orders, incrementality |
| **Shopee channel claims** [Shopee other-region]/[third-party] | Shopee Ads direct/broad credit (PH/TH: 7-day click or 1-day GMV Max view; placed includes later cancellations), AMS commission | Non-overlapping totals, completion, profit |
| **Orders/settlement** [inference] | Distinct orders/items, releases, refunds, fees, pending receivables | Which ad caused the order |

[proposal]

- Never divide one ledger's revenue by another's spend; never add channel
  claims. Broad includes direct; repeated campaign order counts are not
  distinct orders.
- Join only on real keys: `(market, shop_id, order_sn)` plus line/item/model
  IDs; all IDs are strings. Normal aggregated CPAS reports need not expose
  Shopee order IDs; without a legitimate order bridge in the supplied data,
  exact Meta→order matching is unavailable. Label method:
  `EXACT_LEDGER_JOIN`, `AGGREGATE_COMPARISON`, `MODELED_ALLOCATION`,
  `UNAVAILABLE`.
- Two date views: order cohort (followed to an `as_of` cutoff) and
  cash/settlement period. Pending is not zero; missing COGS is not free.
- Optional exclusive allocation (e.g. charged affiliate → Shopee Ads → CPAS →
  residual) is a disclosed **model**, not causality.
- Incrementality needs a design (Conversion Lift if eligible, geo holdout,
  balanced switchback); one pause is not proof.

## 5. Shopee Indonesia economics (dated scenarios)

All rates below are **[third-party] transcriptions of Shopee tables, checked
October 2026**; re-read Seller Centre before use. Fees are SKU-subcategory,
seller type, upload date, enrollment and size specific — never one "Shopee %".

- **Biaya Administrasi** (table updated 2026-07-31): Non-Star/Star/Star+
  2.50–10.00%, Mall 2.50–11.70%; base = price after **seller-funded**
  discounts, excluding shipping. Mall payment fee 1.80% (cap Rp50,000/qty).
- **Biaya Proses Pesanan** Rp1,250 per completed order (allocated across
  items). Scope conflict: "all sellers from 2026-08-01" vs earlier start with
  exemptions — unresolved.
- **Gratis Ongkir XTRA** (optional, charged on all completed orders of enrolled
  sellers):

  | Scenario | Normal size | Special size (≥5 kg or ≥60 cm side or ≥20,000 cm³) |
  | --- | --- | --- |
  | Nov 2026 (from 2026-05-02) | 1–8%, cap Rp40,000/qty | 2.5–9.5%, cap Rp60,000/qty |
  | Non-Mall from **2026-12-01** | 1.5–11%, cap Rp60,000/qty | 3.5–13%, cap Rp80,000/qty |
  | Mall from **2027-01-01** | same as above | same as above |

  No "old + N points" rule; higher caps can raise cost even where a % drops.
  12.12 Non-Mall planning uses the December scenario.
- Other optional lines (not automatic): Promo XTRA, Promo XTRA+, Live/Video
  XTRA, SPayLater XTRA, Pre-Order. **AMS** commission only on qualifying
  affiliate orders.
- **PPh 22** (DJP release, government source cited in a third-party lane):
  marketplace withholding from **2026-10-01** at 0.5% of gross turnover
  **excluding PPN/PPnBM**; individuals with annual turnover up to Rp500 million
  avoid withholding when they submit the required declaration. A
  cash-flow/tax item, not an automatic second expense.
- **Iklan Affiliate Meta** [Shopee ID, indexed excerpt 2026-10-16]: AMS
  affiliate content run as Meta ads (Reels from 2026-10-08; content needs ≥1
  order). [third-party] The seller pays media **plus** commission — budget it
  separately from catalog CPAS.
- **Routes** [third-party, citing Shopee ID 12270/12268]: Seller Centre (Pusat
  Promosi → Iklan Eksternal Shopee, "Saldo Iklan Meta" wallet; reported
  Rp144,000/day × ≥3 days) vs Ads Manager (Meta payment method). Do not carry
  one route's settings to the other. Indonesian eligibility thresholds are
  **unknown**. [Shopee other-region, indexed excerpts only] SG: ≥4 active SKUs,
  >USD 30 GMV/month.
- **Settlement** [third-party]: Pending → Sudah Dilepas → Saldo Penjual → bank; income export
  in Keuangan → Penghasilan Saya (sheets include Penghasilan and Penyesuaian
  for later AMS/refund changes). Exact release trigger/timing is
  low-confidence.

Per-order headroom [proposal]:

```text
headroom = seller-net product revenue (after seller-funded discounts)
           - applicable fees (dated, SKU-level) - expected return loss
           - COGS - packing/fulfilment - target contribution
max CPA  = headroom
```

Do not divide Meta's shared-item value by this CPA and call it break-even;
use compatible bases and settled fees for mature orders.

## 6. Operating playbook (graded)

Grades: **A** documented constraint or data-integrity control; **B** qualified
regional/historical practice with rationale; **C** local hypothesis to test;
**Hold** unverified entitlement. No representative Indonesia 2024–2026 CPAS
benchmark exists in the evidence.

- **A — readiness first**: accepted segment, correct retailer account,
  permissions, shop binding, eligible stock, working destinations on iOS,
  Android and web, requested vs returned coverage. Signal defects go to
  Shopee, not a brand pixel.
- **B — structure**: consolidated; always-on acquisition plus retargeting when
  the audience supports it; a spike campaign for mega sales (MY 2021 handbook,
  SG guidance). **C**: ABO for bounded comparisons.
- **B — optimization**: judge on purchases and contribution. Low volume →
  consolidate, check signal/link, then offer and margin. **C**: view-content /
  add-to-cart experiments still judged downstream. The ~50 events/week figure
  is a planning heuristic, not a launch minimum; "≤20% budget edits" and
  "restart within 14 days keeps learning" are **not verified**.
- **B — product sets**: broadest commercially coherent set with stock, valid
  variants and acceptable realized margin; split only for different CPA
  limits or messages. **Unverified lead:** a Meta Help Center excerpt (page
  unreadable, discovery-only) suggests filtering product sets by brand/product
  name rather than IDs; validate on a live account before relying on it.
- **B — audiences**: broad acquisition is the consistent regional baseline;
  separate viewed/carted non-buyers from repeat buyers. **Hold**: lookalikes,
  retailer custom audiences, Extended Audience Retargeting, Basket Insights
  until granted.
- **B — creative**: the segment is read-only but primary text, carousel,
  collection, frames are usable; keep a BAU control, teaser, valid
  price/voucher and real final-hours assets. No verified refresh cadence.
- **B — mega sales**: start at least one month ahead (Shopee Marketing
  Solutions); approve SKU economics at the actual discounted price, voucher
  funding, stock, spend ceiling and rollback owner first. Fixed budget splits
  are illustrative only. 2026 dates (third-party): 11.11 and 12.12
  (Harbolnas); check platform windows.
- **Diagnose in order**: account/segment/products → price/stock upstream →
  link/offer friction (`InApp_VC / link_click` via `app_custom_event.fb_mobile_content_view`) → metric scope → overlap and settled contribution →
  marginal economics. High Meta ROAS with flat shop sales is an alignment
  question before a verdict.

## 7. Observed Indonesia Shopee CPAS architecture (`1-1-1` Direct-to-App; dynamic across niches)

**Evidence label: [observation, 2026-11-07] one dated audit of two Indonesia Shopee
CPAS accounts under one owner; Account A supplied about 98% of the orders and about
81% of the spend. Every figure is a Meta claim (`catalog_segment_*`, estimated and
retailer-reported) under `7d_click` + `1d_view`, not settlement and not net seller
revenue (§3, §4). The rules below are [proposal]: defaults for every Shopee CPAS
campaign until an account's own read contradicts them; they are not platform law and
not causal findings (§8).** Absolute spend, value and order counts are deliberately
not copied here; the private report holds them, and this file keeps shares, ratios
and rounded bands.

The **technical, column-measurement and placement rules (§7.1–§7.4)** are the default
for every Shopee CPAS campaign regardless of brand or category; the **commercial,
audience, catalog and budget parameters (§7.5)** adapt to each brand's niche, catalog
size, AOV and unit economics.

### 7.1 Forensic Purchase Conversion columns (`catalog_segment_*`), `7d_click` vs `1d_view`, & deep-link rule

- **In the audit, 99.9%+ of CPAS purchases were in `catalog_segment_actions` and `catalog_segment_value`**:
  - On the two audited accounts, ordinary `actions:omni_purchase` held a negligible
    share (well under 0.1% of purchases) while `catalog_segment_actions:omni_purchase`
    held the rest (Account A about 98%; Meta-claimed `catalog_segment_value` ROAS
    about 19x in Account A and about 3x in Account B, both inflated by view-through,
    see below). This is not proof that ordinary fields are zero everywhere: still
    request and read both, and note that an account running its own pixel next to
    CPAS can show more. Always query `--metric-profile cpas_v1`
    (`catalog_segment_actions`, `catalog_segment_value`,
    `catalog_segment_value_*_purchase_roas`).
- **In the audit, the mobile app SDK carried essentially all purchases**:
  - Inside `catalog_segment_actions`, `app_custom_event.fb_mobile_purchase` held all
    but one purchase and `offsite_conversion.fb_pixel_purchase` held one: for
    Shopee, count purchases from the app SDK event, not the website pixel.
- **Separate `7d_click` (Click-Through Purchase) vs `1d_view` (View-Through Purchase)**:
  - In Retargeting (`RMK`), about 86% of `catalog_segment_actions:omni_purchase`
    came from `1d_view`; the blended Meta-claimed CPA was roughly one seventh of the
    `7d_click` CPA and the blended Meta-claimed ROAS about 6x the `7d_click` ROAS.
  - In Cold Prospecting (`NV`), the `7d_click` CPA was about 25% lower than in
    Retargeting. Reading only the blended `1d_view` + `7d_click` number can lead to
    over-allocating to `RMK` and under-funding `NV`.
- **`app_site_visit` is NOT proof the native Shopee App opened**: when Instagram
  WebView intercepts a Shopee universal link
  (`https://shopee.co.id/universal-link/product/...`) into the Instagram In-App
  Browser (IAB), Meta logs `app_site_visit` on the universal-link hit while
  actual Shopee App SDK arrival (`app_custom_event.fb_mobile_content_view`,
  `InApp_VC`) collapses (about 1% or less on IG Feed Carousel and IG Stories in the audit).
- **Mandatory deep-link health check**: always verify true native Shopee App
  arrival via `catalog_segment_actions` / `actions`
  `app_custom_event.fb_mobile_content_view / link_click` (alarm floor 25%;
  observed healthy band 35%–60%+ on Facebook Feed/Reels in Account A),
  `app_custom_event.fb_mobile_add_to_cart`,
  and `catalog_segment_actions:omni_purchase` (`7d_click` + `1d_view`), never
  `app_site_visit` alone.

### 7.2 Placement & device architecture by `7d_click` Purchase Conversion (`Mobile Only`, `FB Feed + FB Reels`; Threads untested)

- **Device**: `device_platforms: ["mobile"]` (`0%` desktop).
- **Placements observed best on `7d_click` purchases in Account A (not a winner claim)**:
  - `publisher_platforms: ["facebook"]`; `facebook_positions: ["feed", "facebook_reels"]`.
  - Threads (`threads_stream`) has no row in the audit: [proposal] test it on its own
    `7d_click` read before giving it budget.
  - In Cold Prospecting (`NV`), `facebook_reels` had the lowest `7d_click` CPA (about
    Rp 9K, `CVR_7d_click` about 7%) and `facebook | feed` the largest `7d_click`
    volume (about Rp 15K CPA).
- **Default: exclude Instagram (`0%` budget) until an account's own read says otherwise**:
  - In the audit, even with `applink_treatment: "deeplink_with_web_fallback"` and
    `template_url_spec` (Shopee Indonesia's published Meta app id, see §7.4),
    Instagram's WebView intercepted Dynamic Product Carousel (`CAROUSEL_DPA`) clicks
    into the Instagram In-App Browser: `InApp_VC` was about 1% or less.
  - On Cold Prospecting `7d_click` purchases, Instagram placements cost about 1.3x
    (Instagram Reels against Facebook Feed) to about 5x (Instagram Feed against
    Facebook Reels) more per click-through purchase. Instagram Reels was positive
    (Meta-claimed `7d_click` ROAS above 2x in Account A) and was weak in Account B,
    so the exclusion rests mainly on the in-app-browser mechanism, not on cost alone.
- **Default: exclude Audience Network and Messenger (`0%` budget)**:
  - In the audit, Audience Network third-party banner and rewarded-video clicks
    produced `InApp_VC` near zero (a handful of native app views from tens of
    thousands of link clicks) and, in Cold Prospecting, a `7d_click` CPA several
    times the Facebook placements with Meta-claimed `7d_click` ROAS below 1x, while
    about 97% of the purchases credited there were `1d_view`.
- **Excluded Facebook positions**: `story`, `instream_video`, `marketplace`,
  `profile_feed`, `right_hand_column`, `search`.

### 7.3 `1-1-1` Structure & Format Rules by Funnel Stage (`CAROUSEL_DPA` vs `COLLECTION_VIDEO` vs `SINGLE_IMAGE_DPA`)

- **Structure note [proposal]**: `1-1-1` is a testing and isolation structure (one format, one read per campaign).
  It splits learning events across campaigns; at about 2 purchases a day per unit it sits far below the
  ~50 events per week planning heuristic of §6, so consolidate winners (§6 B) once a format is proven and
  treat duplicating units as a test expense, not a growth default.
- **Golden unit (`1-1-1`)**: `1 Campaign` (`OUTCOME_SALES`,
  `smart_promotion_type: "GUIDED_CREATION"`, `is_pca_unified: true`,
  `promoted_object: {"product_catalog_id": "<catalog_id>", "smart_pse_enabled": false}`,
  CBO `daily_budget` sized dynamically per §7.5, `LOWEST_COST_WITHOUT_CAP`) →
  `1 Ad Set` (`OFFSITE_CONVERSIONS`, `IMPRESSIONS`, `ad_set_goal: {"type": 0}`,
  `promoted_object.omnichannel_object` binding **Website and app** — Shopee ID
  App `957549474255294` + Shopee ID Website's Pixel `466924370133774` +
  `custom_event_type: "PURCHASE"`, attribution `7d_click` + `1d_view` +
  `1d_engaged_video_view`) → `1 Ad` (never mix different creative formats inside
  the same ad set).
- **Mandatory Naming Convention (`dotads:` Prefix + Format Tag)**:
  - **Campaign name**: always prefix with `dotads: ` (e.g., `dotads: <Brand> || CPAS 1-1-1 || <Product Set> || <Angle>`).
  - **Ad name**: always prefix with `dotads: Carousel | ...` for `CAROUSEL_DPA`, `dotads: Collection | ...` for `COLLECTION_VIDEO` / `COLLECTION_IMAGE`, or `dotads: Single | ...` for `SINGLE_IMAGE_DPA`.
- **Never mix `COLLECTION_VIDEO` (`collection_video`) with `CAROUSEL_DPA` in the
  same ad set**:
  - In the audit's mixed ad sets, `COLLECTION_VIDEO` took about 78% of impressions
    (higher video CTR) and starved `CAROUSEL_DPA` of delivery. Isolate each
    format in its own `1-1-1` campaign.
- **Observed format performance by `catalog_segment_actions:omni_purchase` (Account A unless stated; Meta claims, not winners):**
  - **Catalog Carousel (`CAROUSEL_DPA` / `CAROUSEL_MIXED`)**:
    - Direct-to-Shopee-PDP per card (no Instant Experience intermediary screen).
    - In Retargeting (`RMK`), `CAROUSEL` had the highest volume and highest blended
      Meta-claimed ROAS, but its `7d_click` ROAS (about 3x) was a small fraction of the
      blended one: judge it on `7d_click`.
  - **Dynamic Single Image (`SINGLE_IMAGE_DPA`, `show_multiple_images: false`)**:
    - In Retargeting (`RMK`), had the lowest `7d_click` CPA of the three formats
      (about Rp 17K, Meta-claimed `7d_click` ROAS about 3.5x).
  - **Collection Video (`COLLECTION_VIDEO` — Hero Demonstration Video + Catalog
    Grid)**:
    - When run in its **own isolated `1-1-1` campaign** on `FB Feed + FB Reels`
      with a strong KOL/founder product-demo video, `COLLECTION_VIDEO` is highly
      effective for **Cold Prospecting (`NV`)** in Account A (`7d_click` CPA about
      Rp 12K, `CVR_7d_click` about 5%, Meta-claimed `7d_click` ROAS about 5x), but
      only marginal in Account B (`7d_click` ROAS about 1.3x). Mixed ad sets that also used
      `"automatic"` applink treatment showed about 86% drop-off between click and
      content view: confounded (cover video, applink treatment and the Instant
      Experience screen changed together), so it is not a clean cause.
  - **Collection Static Image (`COLLECTION_IMAGE`)**:
    - Underperformed on both accounts (`7d_click` CPA about Rp 31K to Rp 40K in
      Account A, about Rp 90K in Account B), plausibly because a static cover adds
      an Instant Experience click step without the persuasion lift of video [inference].
      Prefer `CAROUSEL_DPA` or `SINGLE_IMAGE_DPA` over static `COLLECTION_IMAGE`.

### 7.4 Omnichannel Ad Set (`Website and app`), Creative deep-link, & Meta Graph API Traps

- **Omnichannel Ad Set (`Conversion location: Website and app`)**:
  - In Ads Manager UI, an official Shopee CPAS ad set selects:
    - **Conversion location**: `Website and app` (`ad_set_goal: {"type": 0}`)
    - **Performance goal**: `Maximize number of conversions` (`OFFSITE_CONVERSIONS`)
    - **Dataset / Pixel**: `Shopee ID Website's Pixel` (`466924370133774`)
    - **App**: `Shopee ID` (`957549474255294`, Google Play `com.shopee.id` + Apple App Store `959841443`)
    - **Conversion event**: `Purchase` (`custom_event_type: "PURCHASE"`)
    - **Attribution setting**: `7d_click` + `1d_view` + `1d_engaged_video_view` (`[{"event_type": "CLICK_THROUGH", "window_days": 7}, {"event_type": "VIEW_THROUGH", "window_days": 1}, {"event_type": "ENGAGED_VIDEO_VIEW", "window_days": 1}]`)
  - In Graph API (`promoted_object` on the Ad Set), this is represented by `omnichannel_object`:
    ```json
    {
      "custom_event_type": "PURCHASE",
      "product_set_id": "<PRODUCT_SET_ID>",
      "smart_pse_enabled": false,
      "omnichannel_object": {
        "app": [
          {
            "application_id": "957549474255294",
            "custom_event_type": "PURCHASE",
            "object_store_urls": [
              "http://play.google.com/store/apps/details?id=com.shopee.id",
              "http://itunes.apple.com/app/id959841443"
            ]
          }
        ],
        "pixel": [
          {
            "custom_event_type": "PURCHASE",
            "pixel_id": "466924370133774"
          }
        ]
      }
    }
    ```
- **6 Fatal Meta Graph API Traps When Deploying CPAS (Never Repeat)**:
  1. **Trap 1 — Immutable `is_pca_unified: false` at Campaign Creation (`Error 100 / Subcode 3858845`)**:
     - If a campaign is created via `POST /act_<id>/campaigns` **without** `is_pca_unified: true` and `promoted_object: {"product_catalog_id": "<catalog_id>", "smart_pse_enabled": false}` in the initial creation request, Meta permanently sets `is_pca_unified: false` on the Campaign.
     - Attempting to update `is_pca_unified: true` afterward fails with `Error 100 / Subcode 3858845`: `"is_pca_unified can't be changed because campaign was already published. To use a different setup, create a new campaign."`
     - Even if the Ad Set has `omnichannel_object` in the API, Ads Manager UI **hides** the `Conversion location: Website and app` (`Shopee ID Website's Pixel` + `Shopee ID` App) panel whenever `Campaign.is_pca_unified` is `false`! Always create the Campaign with `is_pca_unified: true` and `promoted_object` from step 1 (`dotads-meta deploy` now enforces this automatically via the Python SDK).
  2. **Trap 2 — Missing `ad_set_goal: {"type": 0}` on the Ad Set**:
     - Official PCA Unified (`is_pca_unified: true`) CPAS ad sets require `ad_set_goal: {"type": 0}` on the Ad Set so Ads Manager renders the unified Omnichannel (`Website and app`) conversion location selector cleanly (`dotads-meta deploy` injects `ad_set_goal: {"type": 0}` automatically when `omnichannel_object` is present).
  3. **Trap 3 — Creating `omnichannel_object` Ad Set Before Campaign `promoted_object` (`Error 100`)**:
     - Creating an Ad Set with `promoted_object.omnichannel_object` under a Campaign that lacks `promoted_object.product_catalog_id` fails at Ad creation with `Invalid parameter (100): "You have to associate your advertiser account with this app (957549474255294) first for tracking"`. Binding `promoted_object.product_catalog_id` at Campaign creation time resolves this.
  4. **Trap 4 — Omitting Top-Level `product_set_id` on `template_data` Creative (`Error 100`)**:
     - Calling `POST /act_<id>/adcreatives` with `object_story_spec.template_data` without top-level `product_set_id` on the creative fails with `Error 100: "Attempted to create a dynamic creative with no product set ID"`. Always pass `product_set_id` at the top level of the creative (`dotads-meta validate` enforces this).
  5. **Trap 5 — Setting `targeting.age_max < 65` with Advantage+ Audience (`advantage_audience: 1`)**:
     - Meta rejects `targeting.age_max < 65` when `targeting_automation.advantage_audience = 1` (`"Invalid hard maximum age... You can add a lower maximum age as a suggestion instead"`). Always set hard `"age_max": 65` and pass the demographic bound via `"age_range": [25, 54]` with `"individual_setting": {"age": 1, "gender": 1}` (`dotads-meta validate` enforces this).
  6. **Trap 6 — Upstream `meta` CLI Dropping `template_url_spec` & Defaulting to `da_collection` (`FORMAT_AUTOMATION`)**:
     - **Why `da_collection` Appears Automatically**:
       1. The upstream `meta` CLI binary (`meta ads creative create`) lacks `--template-url-spec` and `--format-transformation-spec`, dropping `template_url_spec` (`null`) and leaving `format_transformation_spec` at `[{"data_source": [], "format": "da_collection"}]`.
       2. Even when calling `POST /act_<id>/adcreatives` via the SDK with `format_transformation_spec`, **omitting `asset_feed_spec`** causes Meta Graph API v25.0/v26.0 to automatically append `{"data_source": [], "format": "da_collection"}` into `format_transformation_spec`, which turns on the **Collection** checkbox under Carousel in Ads Manager UI.
       3. On `facebook_reels` and mobile Feed, an auto-generated `da_collection` (`COLLECTION` without a dedicated 9:16 video cover + Instant Experience Canvas) renders a static catalog grid that intercepts card taps with an extra in-Facebook Instant Experience drawer instead of jumping 1-click into the Shopee App PDP (observed in the audited Shopee CPAS account: `facebook_reels` had `0` `onsite_app_add_to_cart` from `9` link clicks, whereas `facebook / feed` Carousel had `30` `onsite_app_view_content` and `6` `onsite_app_add_to_cart`).
     - **How to Eliminate `da_collection` 100% via Graph API (`PureCarousel` SDK Contract)**:
       Pass **both** `asset_feed_spec` (`ad_formats: ["CAROUSEL"]`) and lowercase `format_transformation_spec` (`carousel` + `catalog_single_media`) together on `AdAccount.create_ad_creative` (`dotads-meta deploy` now injects this automatically):
       ```json
       {
         "template_url_spec": { "config": { "app_id": "957549474255294" } },
         "contextual_multi_ads": { "enroll_status": "OPT_IN" },
         "asset_feed_spec": {
           "ad_formats": ["CAROUSEL"],
           "optimization_type": "FORMAT_AUTOMATION"
         },
         "format_transformation_spec": [
           { "data_source": ["catalog"], "format": "carousel" },
           { "data_source": ["catalog"], "format": "catalog_single_media" }
         ]
       }
       ```
       Verified readback from Graph API v25.0: `format_transformation_spec` returns strictly `[{"data_source": ["catalog"], "format": "carousel"}, {"data_source": ["catalog"], "format": "catalog_single_media"}]` with **zero `da_collection`**.
     - **Carousel vs Collection Executive Decision Matrix (DO & DON'T)**:
       | Dimension | **DO (Pure Carousel — Default CPAS `1-1-1`)** | **DO (Dedicated Collection Video — Isolated Test)** | **DON'T (Hybrid Auto-Collection Trap)** |
       | :--- | :--- | :--- | :--- |
       | **Ad Naming** | `dotads: Carousel \| <Product/Angle>` | `dotads: Collection \| <Product/Angle>` | Mixing Carousel + auto `da_collection` in one ad |
       | **Primary Format** | `object_story_spec.template_data` (`carousel_images_multi_items`) | Dedicated 9:16 Hero Video (`video_data`) + Instant Experience Canvas (`<CANVAS_ID>`) + 4+ SKU Product Set | Catalog Carousel with `da_collection` auto-injected and no Hero Video |
       | **API Spec** | `asset_feed_spec.ad_formats: ["CAROUSEL"]` + `format_transformation_spec: ["carousel", "catalog_single_media"]` + `degrees_of_freedom_spec` all `OPT_OUT` | Explicit Instant Experience / Collection template | Creating CPAS creative via raw `meta` CLI binary (drops `template_url_spec` & forces `da_collection`) |
       | **User Journey** | **1-Click Direct-to-Shopee-PDP** (`InApp_VC`) | Tap Video → Instant Experience Grid → Tap SKU → Shopee App | 2-Step friction on Reels/Feed (static grid intercepts tap before Shopee App) |
       | **Remediation** | If a live Ad has a creative defect, **hot-swap `creative_id` in-place** via `dotads-meta deploy <manifest.json> --hot-swap-creative --apply` (`Ad(ad_id).api_update(params={"creative": {"creative_id": new_cr_id}})`) | Isolate in its own `1-1-1` campaign so it never cannibalizes Carousel CTR | **Never delete/recreate Campaign or Ad Set** just to fix a creative (resets learning phase) |
- `applink_treatment`: `"deeplink_with_web_fallback"` (never `"automatic"`,
  which leaked `65%–72%` of Facebook Feed clicks to the mobile web browser).
- `template_url_spec` (for Shopee Indonesia; substitute the corresponding
  marketplace app IDs when running in another country/retailer):
  ```json
  {
    "android": { "app_name": "Shopee ID", "package": "com.shopee.id" },
    "config": { "app_id": "957549474255294" },
    "ios": { "app_name": "Shopee ID", "app_store_id": "959841449" }
  }
  ```
- `url_tags`: `"utm_source=facebook-ca&utm_medium=seller"`
- `object_story_spec.template_data`:
  - `format_option`: `"carousel_images_multi_items"`
  - `name`: `"{{product.name}}"`
  - `description`: `"{{product.current_price strip_zeros}}"` (renders discounted
    Shopee price and strips `.00`, outperforming raw `"{{product.price}}"`).
  - `call_to_action`: `{"type": "SHOP_NOW"}`
  - `link`: `"http://shopee.co.id/"`
  - `message`: clean plain-Latin copy (`2–3` lines adapted to the product niche:
    Line 1 category problem/desire hook; Line 2 core benefit + category trust
    signal such as BPOM/Halal/Warranty/Material/Official Store; Line 3 Shopee
    voucher/bundle/free-shipping/COD offer). Never use Unicode mathematical
    alphanumeric fonts (e.g. `𝙄𝙣𝙞`), which degrade Meta NLP text parsing and
    accessibility.

### 7.5 Dynamic adaptation across niches, catalogs, and AOV/margin tiers

[proposal] Never hardcode a single brand's SKU count, demographic, or IDR threshold when
the new product's unit economics differ. The splits and thresholds below are starting
points in the same sense as §6 ("fixed budget splits are illustrative only"), not
measured optima. Adapt these four levers dynamically:

1. **Dynamic 3-Pillar Product Set Matrix (for any catalog size & vertical)**:
   - **Pillar A — Hero / Best-Seller Set (`~50%` budget, illustrative)**: `2–5` established top
     SKUs with strong marketplace social proof (a high rating and established
     review volume; `4.8+` is an example) so Meta cannot waste catalog impressions on cold SKUs.
   - **Pillar B — Full / Category Discovery Set (`~30%` budget)**: `≥ 5` active
     in-stock SKUs (or category-specific product sets for multi-category stores)
     for algorithmic cross-selling.
   - **Pillar C — Bundle / Multi-Pack Set (`~20%` budget)**: `2–4` bundle,
     starter-kit, or twin-pack SKUs designed to lift basket `AOV` relative to
     per-order marketplace fees and CPA.
2. **Dynamic `[PROS]` vs `[RMK]` Campaign Split (adapted to niche buying cycle)**:
   - **`[PROS]` (Prospecting)**: Broad Mobile Indonesia
     (`targeting_automation: {"advantage_audience": 1}`), with `age_min`,
     `age_max`, and `genders` matched to the product's real buyer demographic
     (e.g. `18–65+` all genders for general FMCG/household; category-appropriate
     age/gender bounds for specialized fashion, mom & baby, automotive, or B2B
     supplies).
   - **`[RMK]` (Remarketing)**: Custom Audience View Content / Add to Cart
     excluding Purchase, with lookback window scaled to the niche's consideration
     cycle (`14d` for fast-moving impulse goods; `30d` for higher-ticket or
     considered purchases).
3. **Dynamic `1-1-1` CBO Budget & Horizontal Scaling (scaled by `Target_CPA` / `AOV`)**:
   - **Initial `1-1-1` CBO Daily Budget**:
     `max(Rp 25,000, 1.5x to 2.5x Target_CPA)`
     - Low/mid-ticket goods (`AOV ≤ Rp 150,000`, `Target_CPA ≤ Rp 15,000`):
       **Rp 25,000–35,000/day** per `1-1-1` campaign.
     - Higher-ticket goods (`AOV > Rp 150,000`): scale initial CBO budget
       proportionally to `1.5x–2.5x Target_CPA` (while keeping any `LOWEST_COST_WITHOUT_CAP`
       campaign below the `Rp 300,000–400,000/day` pacing-rush ceiling).
   - **Horizontal scaling**: scale spend by duplicating winning `1-1-1` CBO
     campaign units rather than inflating a single Lowest Cost CBO 3x–10x
     overnight.
4. **Dynamic Stop-Loss / Kill Gates for Shopee CPAS (scaled by `Max_CPA` headroom)**:
   These gates apply to Shopee CPAS campaigns only; the flat Rp 50.000 per content rule in
   `preferences.md` is for non-CPAS lead/COD campaigns. Count events from
   `catalog_segment_actions` (`7d_click` + `1d_view` total), and read `7d_click` beside it.
   A gate is a decision threshold: it makes the agent recommend a pause; applying the pause
   is a live mutation under the owner-approval rule of `SKILL.md` §1.
   - **Early ATC Kill Gate**: recommend a pause at
     `Spend >= max(Rp 45,000, 1.5x Max_CPA)`
     with `0` `app_custom_event.fb_mobile_add_to_cart`.
   - **Hard Purchase Kill Gate**: recommend a pause at
     `Spend >= max(Rp 75,000, 2.5x Max_CPA)`
     with `0` `app_custom_event.fb_mobile_purchase`.
   - **Deep-Link Health Gate**: inspect `applink_treatment` and
     `template_url_spec` immediately if `InApp_VC / link_click < 25%` after
     `≥ 50` link clicks.

### 7.6 Second-wave Shopee CPAS evidence & Hybrid Manual `1-1-2` Architecture (`[observation, 2026-11-15]`)

**Evidence label: `[observation, 2026-11-15]` second-wave cross-account read on two
Indonesia Shopee CPAS accounts plus controlled `validate_only` API probes on Graph
API v23.0–v26.0. Figures below remain Meta-claimed `catalog_segment_*` ratios (not
Shopee settlement); directional comparisons are observational, not randomized A/B
proofs.**

1. **Seller–Catalog Alignment Gate (`[verified API constraint]`)**:
   - In Collaborative Ads, a direct Shopee product URL
     (`https://shopee.co.id/product/<shop_id>/<item_id>`) is validated against the
     Shopee seller bound to `adset.promoted_object.product_set_id`. If the ad set
     points to another seller's collaborative catalog, Meta rejects the ad with
     `Error 100: "Only use URLs that directly link to Shopee Business Account's website or app"`
     (whereas bare `https://shopee.co.id/` passes because it has no shop ID).
   - Shared collaborative catalogs owned by `Shopee Business Account` do **not**
     appear in `GET /act_<id>/product_catalogs`; query the catalog ID directly or
     inspect `promoted_object` on live CPAS campaigns/ad sets.

2. **Omnichannel Conversion Location Is Mandatory (`Website and app`; App-Only Rejected)**:
   - Probed via `execution_options: ["validate_only"]`: removing the Shopee website
     pixel from `promoted_object.omnichannel_object` (leaving `app` only) is
     rejected with `Error 100 / Subcode 1885010 ("Conversion event is missing")`;
     switching to a plain mobile-app `promoted_object` is rejected with
     `Subcode 1487678 ("Mobile Targeting Mismatch")`.
   - Across both accounts, `100%` of recorded `catalog_segment_actions:omni_purchase`
     rows equal `onsite_app_purchase` and `app_custom_event.fb_mobile_purchase`
     (`0` website-pixel purchases; ~`83%–93%` Android smartphone, ~`7%–16%` iPhone).
     Keeping `Website and app` satisfies the omnichannel schema while optimizing
     purely on in-app Shopee purchases.
   - Optimize for **`PURCHASE` conversion count** (`OFFSITE_CONVERSIONS` +
     `custom_event_type: "PURCHASE"`, `7d_click` + `1d_view`). Avoid `ADD_TO_CART`
     optimization on cold CPAS traffic (high low-intent CTR, near-zero purchase
     follow-through).

3. **Placement & Destination Update (Qualifies §7.2)**:
   - On the mature reference account (excluding 11.11 mega-sale days, judged strictly
     on `7d_click` `catalog_segment_value / spend`), **Cold ad sets with Advantage+
     placements** achieved ~`2x` the `7d_click` ROAS and ~`55%` lower `7d_click` CPA
     compared with Cold manual-placement ad sets (confounded by creative/date, so
     treat as `[observation]`, not causal law). In **Catalog Retargeting (`RMK`)**,
     Advantage+ and manual placements performed identically (~`3.0x` `7d_click` ROAS),
     and every major Facebook/Instagram placement cleared `~2x–3.9x` `7d_click` ROAS.
   - Note on Instagram reporting: Instagram placements carried `4x–10x` `1d_view`
     purchases per `7d_click` purchase (vs `1x–2.5x` on Facebook Feed/Reels), making
     blended ROAS overstate Instagram's click-driven contribution.
   - Note on Meta **"limited spend on excluded placements"**: on Sales campaigns,
     manual placement exclusions can still receive ~`5%` of budget unless strict
     exclusion is enforced.
   - **Direct Shopee product deep link vs Instant Experience (`canvas_doc`)**:
     single-video/image ads linking directly to a Shopee product URL with
     `omnichannel_link_spec` (web + Android `com.shopee.id` + iOS `959841443` all
     pointing to the same product URL) and `applink_treatment: "deeplink_with_web_fallback"`
     logged ~`90%–92%` app-visit share vs ~`66%–67%` (Account A) and ~`46%`
     (Account B) on Instant Experience canvas ads. Changing `applink_treatment`
     between `deeplink_with_web_fallback` and `automatic` did not change
     `click → 7d_click purchase` rate (~`3.55%` vs `3.54%`); keep
     `deeplink_with_web_fallback` so the ~`8%–10%` of users without the app land on
     Shopee mobile web rather than an app-store install wall.

4. **Hybrid Manual `1-1-2` Direct-Link Blueprint & Safe Duplication Workflow (`[proposal]`)**:
   - Alongside `1-1-1` `CAROUSEL_DPA` (§7.3), a proven manual persuasion unit is
     **`1 Campaign (CBO) → 1 Ad Set → 2 Single-Video Ads`** promoting the same hero
     SKU with two distinct creator hooks, direct Shopee product deep links,
     `SHOP_NOW`, Advantage+ placements, hard demographic bounds via
     `targeting_automation: {"advantage_audience": 0}` (omitting `age_range`, which
     errors with `Subcode 1487079` when `advantage_audience = 0`), and
     `contextual_multi_ads: {"enroll_status": "OPT_OUT"}` when brand isolation is
     desired.
   - **Additional Graph API v23.0–v26.0 Traps (`#7–#11`, `[verified API constraint]`)**:
     - **Trap 7 — Plain API Ad Set Creation Drops Hidden UI Defaults**: creating an
       ad set from scratch omits UI-populated fields such as
       `regional_regulated_categories: ["VOLUNTARY_VERIFICATION"]` and sets
       `targeting_optimization_types` lookalike expansion to `1` instead of `0`.
       **Fix**: duplicate a verified UI-created reference campaign (`POST /<camp_id>/copies`,
       `deep_copy=false`) and ad set (`POST /<adset_id>/copies`, passing `campaign_id`
       and `start_time` inside the copy request because `start_time` cannot be edited
       after copying an already-started ad set — `Subcode 1487057`; copying >3 objects
       at once fails with `Subcode 1885194`).
     - **Trap 8 — Cross-Channel Creative Requires Both `applink_treatment` & `omnichannel_link_spec`**:
       attaching a manual single-video/image creative to an omnichannel ad set fails
       with `Subcode 2446455` if `applink_treatment` is missing and `Subcode 2446461`
       if `omnichannel_link_spec` is missing.
     - **Trap 9 — Deprecated `standard_enhancements` & Redundant Video Thumbnail**:
       reading an existing creative still returns `standard_enhancements` inside
       `degrees_of_freedom_spec.creative_features_spec`, but passing it on create
       fails with `Subcode 3858504` (strip that key and keep individual feature flags).
       In `video_data`, send `image_hash` **or** `image_url`, never both (`Subcode 1443051`).
     - **Trap 10 — Reusing Historical Winning Catalog Posts for Social Proof**:
       referencing a catalog-collection post via `object_story_id` fails with
       `Subcode 1990065 ("Cannot use product set ID without template spec")`, and
       copying legacy ads via `/copies` fails with `Subcode 2490596`. **Fix**: create
       a new ad pointing directly to `creative: {"creative_id": "<original_creative_id>"}`
       — preserves `effective_object_story_id` (likes/comments), pinned SKUs, and
       Instant Experience canvas, with the trade-off that legacy creative flags
       (e.g. `contextual_multi_ads`) remain immutable.
     - **Trap 11 — Graph API v26.0 Batch Query Removal**: `?ids=a,b,c` is deprecated
       and rejected on v26.0+; query per object or via parent edges (`/<camp_id>/ads`).

5. **Sizing & Tiering Catalog Retargeting (`RMK`) + Cold Exclusion (`[proposal]`)**:
   - Never size `RMK` budgets from `GET /act_<id>/reachestimate` when
     `"estimate_ready": false` (observed ~`10x` overstatement vs mature custom
     audiences). Read the account's `CLAIM` subtype `"Interacted with Product Set"`
     custom audiences (`7d`, `14d`, `30d`) for true warm-pool scale.
   - Cap total `RMK` daily spend so daily impressions stay near `~1x/person/day`
     (`RMK_budget ≈ warm_pool / 1000 × CPM`). Split `RMK` into **non-overlapping
     recency tiers** (`0–7d`, `7–14d`, `14–30d`) on `ViewContent` + `AddToCart`
     (excluding `30d` `Purchase`, all genders `18–65` when historical buyers span
     both genders) so `RMK` campaigns do not bid against each other. **API caveat
     (`[verified API constraint]`)**: Meta silently resets `min_retention_seconds`
     inside `product_audience_specs.inclusions` back to `"0"` on save; enforce the
     inner exclusion via `excluded_custom_audiences` using the account's `7d` and
     `14d` `"Interacted with Product Set"` `CLAIM` custom audiences (i.e., `7–14d` =
     `14d` inclusion + exclude `7d` custom audience; `14–30d` = `30d` inclusion +
     exclude `14d` custom audience).
   - On **Cold (`PROS`)** ad sets, exclude the `30d` warm catalog custom audience
     (`excluded_custom_audiences`) so cold spend is forced into net-new discovery.

### 7.7 Owner-built reference formats, Customer lifecycle, and build lessons (`[observed, 2026-12-12]`, Numa CPAS 2)

Source: owner-built Ads Manager reference `ONG - contoh` (1 campaign, 1 ad set, 3 ads) read field by field;
account notes in `~/Documents/dotads-meta-report/numa-x-reven--bm_987516418283797/Numa CPAS 2 (act_1439612174407144)/CONFIG-CONTOH_20261212.md`.

- **Fields Ads Manager writes on every CPAS catalog creative** (copy them on API builds):
  `template_url_spec {config: {app_id: <retailer app>}}`, top-level `product_set_id`,
  `applink_treatment: "deeplink_with_web_fallback"`, `contextual_multi_ads: OPT_IN`,
  `product_browsing: OPT_OUT`, `media_type_automation: OPT_IN`, and
  `url_tags: "utm_source=facebook-ca&utm_medium=seller&utm_campaign=s<shop_id>_SS_ID_FBCA_"`
  (the shop-scoped `utm_campaign` is new versus older creatives that carry only
  `utm_source`/`utm_medium`; whether Shopee uses it for seller attribution is `[unverified]`).
- **Three catalog-dynamic formats as Ads Manager builds them:**
  1. Carousel: `object_type SHARE`, `template_data {format_option: "carousel_images_multi_items", link: "http://shopee.co.id/shop/<shop_id>", multi_share_end_card: false, call_to_action SHOP_NOW}`.
  2. **Single dynamic** (one product image per impression, chosen by Meta): the same `template_data` with
     `show_multiple_images: false` and `force_single_link: true` (no `format_option`).
  3. **Collection with video cover**: `object_type VIDEO`, `video_data {video_id, title, message, image_hash|image_url,
     retailer_item_ids: ["0","0","0","0"]` (`"0"` = Meta picks the tile products dynamically),
     `call_to_action {type: "SEE_DETAILS", value.link: "https://fb.com/canvas_doc/<canvas_id>"}`,
     `post_click_configuration {post_click_item_headline: "{{product.name}}", post_click_item_description: "{{product.current_price strip_zeros}}"}}`.
     Image-cover collections use `link_data` with the same keys (`object_type SHARE`).
- **Building a collection canvas by API** `[verified API constraint]`: `POST /<page_id>/canvas_elements` and
  `/<page_id>/canvases` need a **page** access token (`#210` with a system-user token); derive it in-process via
  `GET /<page_id>?fields=access_token` (never print it). Elements cannot be shared between canvases
  (`Subcode 2131015`): create video, `canvas_product_set` (`show_in_feed: true`), `canvas_button` and
  `canvas_footer` per canvas, then publish (`is_published: true`). A canvas `GET` with the system-user token
  fails `#3`; read it with the page token.
- **Verified API build of the contoh collection-video spec** (2026-12-12): `create_ad_creative` with `object_type VIDEO`,
  `video_data` (`video_id`, `title`, `message`, `image_url` only, `retailer_item_ids` pinned SKUs or `"0"`×4,
  `call_to_action SEE_DETAILS` → `canvas_doc`, `post_click_configuration`), top-level `product_set_id`,
  `template_url_spec`, `applink_treatment: deeplink_with_web_fallback` (app, else the retailer web PDP), the
  Ads Manager `url_tags` and `contextual_multi_ads OPT_IN` succeeded; hot-swapping `creative_id` on a
  scheduled ad keeps the ad and sends it back to review (`IN_PROCESS`).
- **Audit trap — API-built creatives default to `applink_treatment` null and no `url_tags`.** An audit on
  2026-12-12 found exactly that on three API-built collection-video creatives, and `automatic` on reused
  2026 Jul–Nov collection creatives. Always read back `applink_treatment` and `url_tags` after a build.
- **Ad experiences on a single video deep-link creative (owner-built in Ads Manager, read 2026-12-13)**: enabling
  Ad sources "Website highlights" + Format display options (single, carousel, collection) wrote
  `creative_features_spec.site_extensions: OPT_IN` and `format_transformation_spec: [{data_source: [site_links], format: carousel},
  {data_source: [], format: photo_collage}, {data_source: [site_links], format: sa_collection}, {data_source: [site_links], format: video_slideshow}]`;
  deep link, `omnichannel_link_spec` and `url_tags` stayed unchanged. The UI's "Reveal details over time" still read
  `reveal_details_over_time: OPT_OUT` and no spotlight key is exposed on v26 — verify interactive toggles in the UI.
  Site-link formats may route taps to retailer web pages: compare app content views per click and click purchases
  against a twin ad without the experiences before rolling it out.
- **Classify video collections by link, not by `object_type`**: a `video_data` creative whose
  `call_to_action.value.link` is `https://fb.com/canvas_doc/<id>` (plus `retailer_item_ids`, `product_set_id`) is a
  **collection with video cover**, not a single video. One account's format study mislabelled 280 such creatives
  as single video; corrected lifetime there: collection video cover ROAS 3.26 on 52.4M (best era 4.61), single
  video deep link 2.42 (click 1.51), carousel DPA 0.73, single dynamic image 0 purchases on 1.06M `[observed]`.
- **Format by audience temperature** `[observed, one account, 7d 2026-12-07..13]`: single video deep link to the PDP
  brought 79% of purchases (82 of 90 click purchases) on cold audiences; collection (image or video cover) only
  returned on warm shop/RMK pools and mostly by `1d_view`, and was near zero on cold (0 on 117k, 0.35 ROAS on 228k).
  A lifetime format table can mislead when the winning era ran collections on warm pools: split by audience.
- **Social proof beats a rebuild** `[observed, one account]`: the same creator video as its original
  creative (`creative_id` reuse, keeps likes/comments) ran ROAS ~3.9 on a category-buyer audience,
  while a rebuilt creative with the same video and copy ran 0.73 on broad women 25–65 (different
  audiences, so confounded, but repeated across three videos). Reuse `creative_id`; rebuild only when
  a field must change, and then build on the existing post if the format allows (Trap 10).
- **Advantage+ audience suggestions by API**: with `targeting_automation.advantage_audience: 1`, `age_range`,
  `genders` and included `custom_audiences` act as suggestions (hard: geo, `age_min`, exclusions, `age_max` 65).
  Meta strips `individual_setting {age, gender}` on update when `genders` / `age_range` are present, so do not
  treat its absence in a read-back as a failure. Copying an owner-built ad set (`/copies`) and then updating
  only `targeting` keeps the hidden UI defaults (`VOLUNTARY_VERIFICATION`, `targeting_optimization_types`).
- **Breakdowns under-report CPAS value** `[observed]`: placement, age/gender and hourly breakdowns returned
  `catalog_segment_value` at roughly a quarter of the unbroken total (account ROAS 0.70 vs ~2.9), and region
  returned no purchases. Use breakdowns only for relative comparison inside one pull.
- **Marketplace sales as a creative pre-screen** `[observed, one account]`: creators whose TikTok Shop videos
  sold most for the brand (Kalodata shop-video ranking) were also the Meta CPAS winners (top two by TikTok
  sales = top two by Meta click ROAS).
- **Attribution is immutable after ad set creation** (`Subcode 1504040`): create the ad set with the
  final `attribution_spec`; a `/copies` ad set keeps the source attribution.
- **Rate limit on development-tier apps** (`ads_api_access_tier: development_access`): reading every
  field (`metadata=1` plus split retries) or many reads in a row trips `code 17 / subcode 2446079`;
  list edges (`/<campaign>/adsets`) can stay blocked ~20 min while node reads work (observed blocks 2–20 min). Use explicit field
  lists, read `x-business-use-case-usage.estimated_time_to_regain_access` (minutes) before retrying, and wait
  ~10 min when unknown. The lasting fix is Ads API Standard Access for the app.
- **Customer lifecycle strategy (ad set) and value rules** `[Meta, read 2026-12-12]`: the ad set setting is readable and writable as `ad_set_goal` (`{"type": 0}` = Get conversions from all audiences; `type: 2` + `existing_customers_exclusions` = Acquire new customers). ad set option
  "Get conversions from all audiences" (default) vs "Acquire new customers" (excludes the account's
  existing customers), plus customer-lifecycle **value rules** (bid +/− per new / existing / engaged).
  Prerequisites: the ad account's audience definitions (`existing_customers` on `act_<id>`, UI
  Advertising settings) and, for value rules, `audience_labels` on custom audiences and a value rule set
  (`/act_<id>/value_rule_set`, attach with `value_rule_set_id` + `value_rules_applied`). Value rules support
  `LOWEST_COST_WITHOUT_CAP` / `COST_CAP` only; Sales with website + in-store conversion locations is
  excluded; CPAS (app + website) support is `[unverified]`. Observed on the audited account: definitions,
  `account_controls`, labels and rule sets were all empty, so lifecycle options could not act and
  delivery can drift to cheap repeat buyers. For Shopee, existing customers are the shared AdOps
  audiences (`ShopBuyersAllTime`, `CartBuyers90D`), which are static snapshots: refresh them with Shopee
  AdOps, and judge lifecycle changes with Breakdown → Audience segments. Do not apply "Acquire new
  customers" to warm/RMK ad sets.

## 8. Learning rules for CPAS

[proposal]

- Lifecycle stays observation → hypothesis → experiment → outcome, starting
  `UNASSESSED` / `NOT_ESTABLISHED`. Learning never authorizes spend.
- An admissible CPAS entry carries, besides account/BM/currency/timezone:
  retailer, market, shop, catalog segment, product set (or explicit null),
  merchant vs affiliate model, metric/action and value definition,
  attribution and report-time basis, grain/date/cohort/as-of, coverage and
  maturity, mapping/economics/reconciliation revision.
- Record Shopee-side events (price, voucher, stock-out, fee/program change,
  sale slot, shipping promise) and measurement rollouts as dated events.
- Required evidence grows with the claim: CPAS identity needs catalog
  evidence; revenue comparison needs compatible definitions; contribution
  needs costs, fee coverage, full spend and mature settlement; exact channel
  claims need real keys; causal claims need a controlled design.
- Do not memorize agency ROAS anecdotes, "half overlap", fixed refresh
  cadences, ramp percentages, premium entitlements or unofficial dates as
  general facts. Fee rows and waivers carry effective dates and expire.
- Restatements and overlapping windows are revisions, not replications.

## 9. dotads-meta plan

[proposal] Evidence quality before automation breadth:

1. **Phase 1 — read safely.** *Partly implemented (TASK-194):* opt-in
   `--metric-profile cpas_v1` adds the five segment arrays; legacy requests and
   hashes are unchanged; reports show CPAS status, unverified catalog lineage
   and segment values separately. Still open: catalog-observation file with
   `is_catalog_segment`, and the product query. Opt-in `metric_profile` (`legacy` default,
   byte-identical hashes; `cpas_v1` adds the five segment arrays). Product
   query is a separate, capability-tested option. Classification is a
   separate immutable catalog-observation file, not a new v1 resource.
   Separate CPAS report section; no profit, winner or lift claims. Existing
   snapshots, reports and history semantics unchanged. Code anchors (audit
   time): provider `bin/_dotads-meta-provider.py` field/plan/validation
   regions; workspace hashing and preparation in `bin/_dotads-workspace.mjs`;
   plan/collect identity in `bin/dotads-meta`.
2. **Phase 2 — offline settlement import.** Explicit plan/import/reconcile for
   operator-supplied Seller Centre exports (orders, income, adjustments) with a
   manifest (file hash, sheet/header, column map, IDR decimal policy, signed
   amounts), dry-run, immutable restricted raw store, and a separate
   `shopee_merchant_v1` economics config with dated fee lines. PII (buyer
   names, phones, addresses) dropped at import. Shopee Open Platform APIs
   deferred until access is confirmed.
3. **Phase 3 — learning v2.** Entry-level CPAS context and typed evidence
   references; v1 memory and bundles unchanged; strict context matching;
   immature outcomes qualified.

Highest-value missing evidence: an authorized **redacted** current Indonesian
export fixture set plus an explicit shop/catalog/product map, then a minimal
authorized Meta read on a known CPAS and a known ordinary catalog.

## Sources

Evidence, quotes and dates for every line above are in the private research
report `Shopee CPAS Meta ads system.md` and its notes. Key public sources:
[Meta Collaborative Ads](https://developers.facebook.com/docs/marketing-api/collaborative-ads/) ·
[Premium Options](https://developers.facebook.com/docs/marketing-api/collaborative-ads/partner-premium-options/) ·
[Pixel for Collaborative Ads](https://developers.facebook.com/docs/meta-pixel/implementation/pixel-for-collaborative-ads/) ·
[Best practices](https://www.facebook.com/business/help/421342551932381) ·
[Insights reference](https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-account/insights) ·
[SDK 26.0.2 AdsInsights](https://raw.githubusercontent.com/facebook/facebook-python-business-sdk/26.0.2/facebook_business/adobjects/adsinsights.py) ·
[Insights metric changes](https://developers.facebook.com/blog/post/2025/10/16/ads-insights-api-metric-availability-updates/) ·
[v27 release](https://developers.facebook.com/blog/post/2026/11/04/introducing-graph-api-v27-and-marketing-api-v27/) ·
[Shopee ID admin fees](https://seller.shopee.co.id/edu/article/3489) ·
[Shopee ID XTRA](https://seller.shopee.co.id/edu/article/3479) ·
[Shopee ID Iklan Affiliate Meta](https://seller.shopee.co.id/edu/article/27976) ·
[Shopee PH ads metrics](https://ads.shopee.ph/learn/faq/58/29) ·
[Shopee Marketing Solutions guides](https://ms.shopee.com/onboarding-guides/) ·
[DJP PPh 22](https://www.pajak.go.id/id/siaran-pers/pemungutan-pph-pasal-22-melalui-marketplace-mulai-dilaksanakan-1-oktober-2026) ·
[DataGlass attribution](https://learn.dataglasslabs.com/id/docs/features/shops/attribution-and-dedup) ·
[Shopilitik XTRA](https://shopilitik.com/biaya-admin-shopee/gratis-ongkir-xtra)
