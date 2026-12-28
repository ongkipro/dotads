# PRD: Global advertising learning

## Overview
Give an operator one read-only pre-decision brief that distinguishes account observations, comparable experiments, platform changes, reviewed advice and untested public claims. See [research](RESEARCH.md), [design](PLAN.md) and [delivery queue](TASKS.md).

## Users and current workaround
An operator or assistant currently opens history, queries experiments and checks external references separately. First use: select the market and funnel, prepare a de-identified context packet, run local recall, inspect gaps and counterevidence, then design a test. No account is needed to start.

## Product, audience, and market context
No default country. Geography, currency, platform, funnel, objective, event and attribution matter independently. Paid social, organic social, owned catalog, merchant CPAS, affiliate CPAS, search, shopping, creator, video, leads, messaging and apps are distinct contexts. Only registered platforms support registry recall; that never implies execution support.

## Goals and success measure
Zero cross-context matches, invented conversions or automatic writes in the acceptance fixtures. A no-match must explain coverage without silently borrowing ID results. Keep partial evidence visible. Measure recommendation quality later against outcomes, not retrieved-note count.

## Non-goals
No model training, production mutation, real account fetch, crawler, third-party MCP, private repository sync, dependency change, installed scheduler or public knowledge promotion. No automatic authority for advice or external text.

## Core features
Offline preflight, comparison diagnostics, research intake, optional notebook advice and private outcome tracking. Existing snapshot and experiment owners remain authoritative.

## Requirements
- **REQ-01 Must.** When comparing creative windows or attribution shares, the analyst shall separate missing from zero and prevent unsupported conclusions. Given missing EV, incomparable windows, low sample or unknown concepts, when analyzed, then no misleading complete share, fatigue or concentration verdict is issued. Given comparable windows with zero results and spend, then report that fact without finite CPA.
- **REQ-02 Must.** When an operator supplies external observations, the system shall validate and group them by original source and claim without using them as measured outcomes. Given repeated citations or conflicting positions, when grouped, then count the origin once and preserve disagreement. Given invalid data, then fail without echoing source text.
- **REQ-03 Must.** When recalling evidence, the CLI shall match the exact market and commercial context, separate stale and untyped references, include reviewed platform-change context and retain negative results. Given an ID-only corpus, when requesting TH, then no ID experiment appears. Given an unsupported platform, then fail explicitly.
- **REQ-04 Must.** When a selected dotmemory lookup is supplied, the CLI shall validate topic and ambiguity without directly reading notebooks. Given a mismatched topic, then reject. Given conflicting meanings, then withhold advice and request review. Without a lookup, then report not supplied.
- **REQ-05 Must.** When explicitly pointed at one saved account, the CLI shall use the existing evidence validator and show observation coverage and unresolved experiments separately. Given a different BM/account or currency, then fail before emitting data. Given an outcome linked to an experiment, then it no longer appears pending. No spend authority follows.
- **REQ-06 Should, later.** When a source or scheduled account scope has separate approval, refresh only the approved deltas, record failures and evaluate due decisions after conversion lag. No new job or provider in this release.

- **REQ-07 Must.** A foreground monitor shall recompute local evidence on a bounded cadence or one external tick. Emit a stable scoped cursor and a minimal AI review queue. Replays with the same cursor emit only a heartbeat. An invalid scope or unreadable input stops the run; missing, stale, failed and empty history must not masquerade as current observed delivery. Unscheduled experiments need explicit end dates, and the account-local end date plus full lag days must pass before requesting outcome evidence. Do not authorize ad actions, transmit private notes or fabricate outcomes.

- **REQ-08 Must.** Learning and era checks must use exactly one delivery platform. Matching commercial fields do not permit transfer. Require platform-bound experiment IDs and registered eras, notebook topics and citations. Refuse ambiguous queries and non-Meta account or diagnostic reuse. Global inventory and standalone blended accounting are not recommendation inputs.

- **REQ-09 Must.** Reject ambiguous evidence JSON, invalid calendar dates, foreign primary publishers and invalid downgrade filters. Vendor claims, E0 cards and unverifiable notebook lineage must not silently become decision evidence. A corrected native source must change the monitor cursor; object key order alone must not.

## Stack & constraints
Node 22+ and Python stdlib. Offline, explicit inputs only. Keep raw evidence and private output outside Git. Never send findings to a model, platform or notebook automatically. Approved lessons use the existing reviewed notebook flow.

## Open questions
Which markets have outcome evidence beyond the current corpus? Which feeds have commercial rights? Which accounts, observation cadence, lag and budget owner are authorized? These block live automation only.

## Milestones
1. Research and acceptance contracts. 2. Parallel offline changes. 3. Integrated negative tests. 4. Separately authorized live pilot if warranted.
