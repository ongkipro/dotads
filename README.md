# dotads

Multi-platform performance advertising CLI family, primary-sourced platform algorithm ledger, and collective anti-bias empirical learning repository in the `dot*` ecosystem.

## Source navigation

Start with [CODEMAP.md](CODEMAP.md) or `codemap --find "CPAS"` from this
checkout. Follow the owner to its callers and offline tests. When paths
change, review `codemap --changed HEAD`, update links and run `codemap`
then `codemap --check`. The optional tool lives in dotfiles, not npm.

## Companion Integration (`~/dotfiles`)

`dotads` exposes a standard [`dot-module.json`](dot-module.json) contract consumed automatically by `dotfiles` (`bin/dot-eco`, `bin/dotsync`, `skills/agents-bin/skill-update`):
- **Commands linked to `~/.local/bin`:** `dotads`, `dotads-meta`, `dotads-meta-mcp`, `dotads-google`, `dotads-reconcile`, `dotads-doctor`.
- **Skills exposed across all 6 AI runtimes via Unified Skill Farm:** `skills/dotads`, `skills/meta-ads-cli`, `skills/meta-ads-scout`.
- **Offline post-pull hook:** `bin/dotads-reconcile` prepares `~/Documents/dotads-meta-report` (`0700`), reconciles BM workspaces offline (`dotads-meta setup --workspace-only`), and lints `knowledge/` without network calls or package installs.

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
- Optional Meta account view: `node bin/dotads learn recall --root "$BM_DIR" --bm-id "$BM_ID" --account "$ACCOUNT" < context.json`. Only select an approved, already registered local workspace. No account API calls. The account-wide view shows saved observation coverage and pending experiments, not account performance for the requested market. A linked outcome closes tracking even if inconclusive. For full evidence use the account's scoped learning tools separately.

## Automatic local monitoring

Use the same private packet as [offline recall](#offline-recall). A controller can check once, or keep a bounded foreground session open. Nothing is installed or scheduled by this command.

```sh
# No account access. One JSON line, usable by an AI client or a local runner.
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
- Local private workspaces live outside Git under `~/Documents/dotads-meta-report/` (`0700`).
- Tokens are injected per child process via `secrets-env`; never passed on argv or stored in repo files.
