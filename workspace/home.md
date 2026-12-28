# DotAds — private workspace

Start in the data folder, not the software repository:

```sh
cd ~/dotads/meta
dotads-meta workspace status
dotads map
```

From home, `cd meta` is a shortcut when `~/meta` points here. Verify with
`pwd -P`. Start `pi` or `claude` here and ask for one business or account.
Example: “List the accounts registered under this BM. Do not sync anything.”

- [CODEMAP.md](CODEMAP.md) routes tasks; it is not a list of clients.
- [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md) describe account isolation.
- [Meta workflow](meta/README.md) covers discovery, reporting and recovery.

Only code and blank guide templates travel through the companion repository.
Private registrations, credentials, snapshots, media and local notes stay on
this device. Do not initialize Git in this tree.
