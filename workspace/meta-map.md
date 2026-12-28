# Meta CODEMAP.md — using AdsMap

**AdsMap** is the local lookup command (`dotads map`). This page explains how
to use it. AdsMap reads the BM and account registries on this device. Do not
use the repository tool `codemap --find` here, scan client folders or maintain
a second list of IDs in Markdown.

## Resolve one scope

```sh
dotads-meta workspace status
dotads map
dotads map --bm 123
dotads map --bm 123 --account act_456 --json
```

The IDs are synthetic. Skip wider listings when you know the pair. Confirm
the returned BM, account and directory. Stop on missing or ambiguous records.
An empty list means nothing is registered here, not that Meta has no accounts.

## Follow the evidence

Append these flags to `dotads map --bm 123 --account act_456`:

| Question | Flags |
| --- | --- |
| Which periods were saved? | `--snapshots` |
| What does a capture cover? | `--objects --snapshot ID` |
| Which ads mention a term? | `--type ad --find "summer" --snapshot ID` |
| Which campaign is this? | `--type campaign --id 789 --snapshot ID` |
| Which objects reference a creative? | `--related creative:321 --snapshot ID` |

Use `dotads map --help` for types and paging. Object IDs are not account IDs.
A referenced catalog or product set is not an inventory of sold SKUs.

For trends use `dotads intelligence --bm 123 --account act_456 --plan`.
Pin matched snapshots with `--snapshot ID --compare PRIOR_ID`. Check flags
before interpreting ratios. Use the earlier snapshot itself when inspecting
prior-only ads. Missing bid strategy prevents candidate screening; the default
legacy collector does not request it. A new collection with
`--metric-profile cpas_v1` requires approval. Never add segment and standard
purchases. A test candidate is not permission to scale.

See [operator instructions](README.md) and [agent boundaries](AGENTS.md).
