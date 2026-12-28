# DotAds CODEMAP.md — workspace navigation

For client data use **AdsMap** (`dotads map`). This file is a signpost, not
a client index. Start with [Meta AdsMap](meta/CODEMAP.md). Do not run
`codemap --find` here: that tool locates source code in the Git checkout.

For example, to find an account, check `dotads-meta workspace status` and
run `dotads map --bm 123` with the requested BM ID. If the business is unknown,
start with `dotads map` and ask which business to use.

| Need | Start here |
| --- | --- |
| Start a session | [README.md](README.md) and [agent boundaries](AGENTS.md) |
| Find a Meta business or ad account | [Meta AdsMap](meta/CODEMAP.md) → `dotads map` |
| Find campaigns, creatives, pixels or product sets | Resolve one BM/account pair, then use the [object guide](meta/CODEMAP.md) |
| Check performance or compare periods | [Meta workflow](meta/README.md) → `dotads intelligence --help` |
| Resolve an empty or conflicting workspace | `dotads-meta workspace status`; stop on a mismatch |

**Layout:** `meta/<official BM name> (<BM_ID>)/<account name> (act_<ID>)/`.
Names are display labels. Never construct a path from a label. Resolve the
directory with AdsMap, including after a rename. Do not search other clients.
Use the companion checkout for code changes, not this data directory.
