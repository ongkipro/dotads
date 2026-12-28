# Meta — operator guide

Start Pi or Claude in `~/dotads/meta`. Read [CODEMAP.md](CODEMAP.md) for
commands and [AGENTS.md](AGENTS.md) for client isolation. Ask for one task:
“Find the saved ads related to this creative in this account. Show the
snapshot date and any coverage gaps. Stay offline.”

1. Check the active physical root and resolve the exact BM and account.
2. Use the local index before opening files. Verify the requested IDs and time
   range. Label the last complete fallback if the latest attempt failed.
3. For performance questions separate account currency, attribution window,
   conversion maturity and business targets. Report uncertainty, not a winner
   when evidence is missing. Do not infer settled profit from platform ROAS.
4. For a missing account or missing snapshot, explain what is unavailable.
   Never trigger a sync, choose a different token or inspect siblings by default.

## Another device

Run `dotads-meta workspace status` after syncing the code. A legacy root stays
active until a separately approved migration. Preview with
`dotads-meta workspace migrate`. Stop writers and verify backups before any
copy. After a verified switch, run `dotads-meta workspace install` for missing
guides. Never merge or delete the old tree automatically.
