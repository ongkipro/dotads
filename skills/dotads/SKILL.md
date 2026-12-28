---
name: dotads
description: >-
  Route multi-platform ads ops, algorithm changelogs, and anti-bias learning via dotads (dotads-meta, future google/tiktok). Not web tracking (*-ads-signal-engine). Triggers: dotads, algo ads, benchmark ads, learning ads.
---

# dotads — Multi-Platform Ads Ecosystem

Standalone companion repository (`ongkipro/dotads`) synced alongside `~/dotfiles` via `dot-eco`.

## Routing

For source changes open the development checkout's `CODEMAP.md` first.
Compare its revision with the installed command before reproducing a bug.
`changelog check` and `learn lint` are offline; `changelog watch` is not.
Do not infer campaign execution support from registry coverage.

| Task | Owner |
|---|---|
| Offline MER, two-arm conversion test, grouped ROAS, D90 payback, creative fatigue or 1d-view share | `dotads-meta analyst` with normalized aggregate inputs; see README. Not `analyze --pull`. |
| Offline Google manifest, validate-only creation order or diagnostic GAQL preparation | `dotads-google validate|plan|diagnose`; synthetic input only. Never live API/MCP proof. |
| Meta Ads campaign ops, manifests, CPAS, insights, BM workspaces | `meta-ads-cli` (`dotads-meta`, `dotads-meta-mcp`) |
| Meta Ad Library competitor research | `meta-ads-scout` |
| Platform algorithm & measurement shifts (Meta, Google, TikTok) | `dotads changelog list [--platform P]`; `dotads changelog watch` reports API versions, Meta out-of-cycle dates and ads Engineering at Meta posts newer than the registry |
| Stratified empirical experiment lookup / anti-bias contribution | `dotads learn query` · `dotads learn contribute <file> --dry-run` |
| Web/storefront Pixel, CAPI, GTM, Consent Mode v2, Events API code | `meta-ads-signal-engine`, `google-ads-signal-engine`, `tiktok-ads-signal-engine` (in `dotfiles`) |

## Anti-Bias Rules (Mandatory)

1. **Check era freshness first.** Run `dotads changelog list --platform <p>` before comparing historical periods or applying older playbooks. Never mix pre-shift `platform_attributed` data with post-shift windows without noting `WATCH_ERA_SHIFT` / `STALE_RETEST_REQUIRED`.
2. **Stratify by context.** Always filter `dotads learn query` by `--platform`, `--market`, `--funnel`, and `--objective`; never apply a CPAS finding to a COD landing page or vice versa.
3. **Preserve failures & confounders.** Record `REFUTED` and `INCONCLUSIVE` outcomes alongside `SUPPORTED` ones. Treat `SURVIVORSHIP_WARNING` as a signal to distrust win-rate extrapolation.
4. **Never leak client data.** Raw BM/account snapshots stay local (`~/Documents/dotads-meta-report/`, mode `0700`). Only de-identified, banded, secret-scanned JSON packets (`dotads learn contribute --dry-run`) may enter `knowledge/experiments/`.
5. **Live mutations remain gated.** Dry-run first, explicit user approval per live mutation, `PAUSED` by default.
