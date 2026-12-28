# Official Meta sources for ads automation: what exists, what is not a skill, how we use it

Reviewed 2026-11-18; refreshed **2026-12-28**. This file records provenance, so nobody mistakes a third-party package for an official Meta skill.

Labels: **[Meta]** an official page or repository was read. **[third-party]** not published by Meta. **[inference]** our analysis. **[unverified]** not read or not reproduced.

## 1. Finding: we found no official Meta "skill" pack for ads

[Meta] The official agent-facing surfaces are documentation and servers, not `SKILL.md` packs:

| Surface | What it is | Where |
|---|---|---|
| Ads CLI | The `meta` command; `meta-ads` 1.3.1 on PyPI; Homebrew `facebook/fb` | `developers.facebook.com/documentation/ads-commerce/ads-ai-connectors/ads-cli/` |
| Ads MCP server | Hosted at `https://mcp.facebook.com/ads`; 106 tools listed for our token | `.../ads-mcp-server/` |
| Doc index for machines | `llms.txt`. No line in it contains the word "skill"; its Ads AI connector entries are the CLI pages and the MCP pages | `developers.facebook.com/documentation/ads-commerce/llms.txt` |
| Catalogue of API Solutions | Markdown build blueprints "for use with AI coding assistants" | `github.com/facebookincubator/catalogue-of-api-solutions` |

How strong this finding is:

- The documentation evidence is solid. The docs we read name the CLI and the MCP server as the connectors.
- The GitHub evidence is weak. The `facebook` organisation listing returned a single repository, so that scan is unreliable. For `facebookincubator` we read only the 100 most recently updated repositories, and one of them is ads-related (the catalogue). We therefore say we **found none**, not that Meta publishes none.

[third-party] Many repositories and directories describe themselves as "Meta Ads skills" or "Meta Ads MCP". We audited the GitHub landscape on **2026-12-28** and split third-party repositories into two groups:

- **Rejected (hosted third-party MCP / data-exfiltration risk or unaudited):** `Ryze-AI-Adgent/marketing-engineering-skills`, `Ryze-AI-Adgent/meta-ads-skills`, `irinabuht12-oss/google-ads-meta-ads-mcp`, `pipeboard-co/meta-ads-mcp`, `Dataslayer-AI/Marketing-skills`, `kelpi-ai/meta-ads-skills`, `bartlomiejborzucki/meta-ads-agent`, AdsAgent, AdAdvisor, Windsor. Several route client ad accounts/tokens through non-Meta hosted remote MCP servers; none is installed or imported.
- **Audited and selectively cherry-picked (MIT, local-only, no rival skill added):**
  - `AgriciDaniel/claude-ads` (commit `c2b4bd3`, `2026-12-13`, MIT): 3-dimension cold-start evidence contract (`account_cold_start` / `pixel_cold_start` / `conversion_cold_start`), adversarial vendor-incentive framing for Opportunity Score / auto-apply prompts, and inspiration for deterministic offline `fatigue` and `view-share` diagnostics in `dotads-meta analyst` (re-implemented currency-neutrally with explicit `--min-spend`).
  - `mathiaschu/meta-ads-analyzer` (commit `66b4bfe`, `2026-12-24`, MIT): Breakdown Effect & correct evaluation level (CBO vs ABO/multi-ad), Ad Relevance Diagnostics matrix, and click disambiguation (`Clicks (all)` vs `Link Clicks` vs `Outbound Clicks`).
  - `YSY-99/meta-ads-api-field-guide` (commit `077a52b`, `2026-04-14`, MIT): operational Marketing API pitfalls, rate-limit headers (`X-Business-Use-Case-Usage`, `x-fb-ads-insights-throttle`, `x-Fb-Ads-Insights-Reach-Header`), and high-impact error subcodes — filtered to keep only verified API behaviors (unverified fixed heuristics such as fixed 20% budget resets were omitted).

## 2. The one official AI-assistant asset: Catalogue of API Solutions

[Meta] `facebookincubator/catalogue-of-api-solutions` (**v2.1.0**, commit `5fe1c5a`, `2026-12-15`; v2.0 rebuilt every module on `2026-11-17`). Holds ~28 Markdown build blueprints under `solutions/` (Quality Assurance, Signals Health, Signals Opportunity, Catalogue Health/Batch, Value Rules Engine, Opportunity Score, Creators/Partnership Ads, Creative Fatigue Notifier, Reels Performant Creative, Experiment Analysis, Robyn MMM, Leads Retrieval, Insights Data Warehouse) plus `CONVENTIONS.md` and `AGENTS.md`.

**Licence update (`2026-12-08`, commit `cb3767f`): replaced CC BY-NC with CC BY 4.0 (Creative Commons Attribution 4.0 International, `solutions/LICENSE`).** Commercial reuse and adaptation are now permitted with attribution. Note: `AGENTS.md` asks tools *built from the catalogue* to append a `coas/<major>` `User-Agent` tag on Graph API requests; our standalone `dotads-meta` CLI/provider only summarizes documented Meta API conventions and does not copy catalogue code.

What is useful to us (and now reflected in `api-and-evidence.md` / `bin/_dotads-meta-provider.py`):

- **Entity model.** Business → ad account → campaign → ad set → ad → creative. Owned and client assets come from separate edges (`owned_ad_accounts` and `client_ad_accounts`; the same pairing exists for catalogs). Our mismatch between the BM profile label and the account's owning business (cpas playbook §3) is an instance of this.
- **Status.** Read `effective_status`, not `status`. Create objects `PAUSED` by default. Both match our existing gates.
- **Minor currency units.** Budgets and spend use the currency's minor unit (offset-1 vs /100 per ISO currency). Always verify account currency offset in Meta.
- **Access.** Under Standard Access some permissions return only test or sample data, and real assets need Advanced Access through App Review. This matters only if we run the MCP server through our own app for assets we do not own.
- **Rate limits & catalogue throttling.** Business Use Case limits apply (`X-Business-Use-Case-Usage`). Back off near the limit and stop on throttling codes (including catalogue `80014`, now included in `_dotads-meta-provider.py` `RATE_LIMIT_CODES`).
- **Async Insights completion gate.** `async_percent_completion == 100` does not guarantee success; gate on BOTH `async_status == "Job Completed"` AND `async_percent_completion == 100`. From v25.0, failed report runs return `error_code`/`error_message` by default.
- **Signals / Dataset Quality timing.** `dataset_quality?dataset_id=<ID>&fields=web,offline` returns snapshots as of yesterday `00:00 UTC`; `<PIXEL_ID>/stats` retains ~7 days and requires separate `WEB_ONLY` and `SERVER_ONLY` requests.
- **Ads Manager deep links.** Unofficial URL pattern documented in `CONVENTIONS.md` (`adsmanager.facebook.com/adsmanager/manage/ads?act=<BARE_ID>&selected_campaign_ids=...&selected_adset_ids=...&selected_ad_ids=...`); verify links open the intended object.
- **Pixel and dataset.** The two names are interchangeable in APIs and fields.
- **Quality Assurance & Creative Fatigue blueprints.** QA highlights keeping configured vs effective status separate and warns that trigger-based Ad Rules Engine rules (`adrules_library`) are **API-only, not visible or editable in Ads Manager** (reason not to rely on them for spend protection without owner approval). Creative Fatigue combines proactive `act_<ID>/recommendations` (`CREATIVE_FATIGUE`) with reactive `creative_fatigue` webhooks.

What it still does not cover (rechecked at `5fe1c5a`, `2026-12-15`): v2.1.0 still contains no Collaborative Ads, Shopee CPAS, `catalog_segment_*`, `is_pca_unified`, or `omnichannel_object` guidance. **The catalogue gives no guidance on the CPAS configuration problem.**

## 3. Gap against our skills

| Official material | Our owner |
|---|---|
| CLI usage and flags | `setup-and-commands.md`; checked against the docs on 2026-11-18 (`cpas-shopee-id-ui-playbook.md` §6) |
| MCP server tools | `cpas-shopee-id-ui-playbook.md` §6b and `bin/dotads-meta-mcp` |
| Entity model, status, minor units, paging | `SKILL.md` §1 and `api-and-evidence.md` |
| Signals and dataset health | `meta-ads-signal-engine` |
| Competitor creative research | `meta-ads-scout` |
| Collaborative Ads and Shopee | `cpas-collaborative-ads.md`, `cpas-shopee-id-ui-playbook.md` |

No gap needs an official skill. The open questions need measurement, not borrowing: whether `ads_duplicate_entity` preserves CPAS fields, and how to read app purchases for a pixel-only ad set.

## 4. Before adding any outside Meta ads skill

1. Confirm that Meta published it: an official `developers.facebook.com` page, or a Meta-owned GitHub organisation. A directory listing, a marketplace badge, or "official MCP" wording in a third-party README is not proof.
2. Read the licence first. Do not copy text under a non-commercial or share-alike licence into the dotfiles without the owner's decision.
3. Read the whole package. Reject it if it sends account data to a non-Meta host, asks for a token outside `secrets-env`, or has a write path with no approval gate.
4. Map it to an existing owner skill and extend that skill. Do not add a rival skill.
5. Pin the commit and date, and keep the attribution line.

## 5. Sources

- [Meta] `developers.facebook.com/documentation/ads-commerce/llms.txt` (rechecked `2026-12-28`); the Ads CLI and Ads MCP pages (see the cpas playbook §6 and §6b); `github.com/facebookincubator/catalogue-of-api-solutions` at commit `5fe1c5a` (`2026-12-15`, v2.1.0, CC BY 4.0 `cb3767f`: `CHANGELOG.md`, `CONVENTIONS.md`, `solutions/foundational/quality-assurance.md`, `solutions/creative/creative-fatigue-notifier.md`, `solutions/signals/signals-health-dashboard.md`, `solutions/LICENSE`).
- [third-party, MIT, audited `2026-12-28`] `AgriciDaniel/claude-ads` (`c2b4bd3`, `2026-12-13`), `mathiaschu/meta-ads-analyzer` (`66b4bfe`, `2026-12-24`), `YSY-99/meta-ads-api-field-guide` (`077a52b`, `2026-04-14`).
- [Meta Business Help] "Manage ads from an AI agent with Meta ads AI connectors" (`facebook.com/business/help/1456422242197840`). Read only as a search excerpt, not in full.
