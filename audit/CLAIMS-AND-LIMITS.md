# Claims and limits

## A. Access (2026-12-29)
Worked: code.claude.com, raw.githubusercontent.com, registry.npmjs.org, nodejs.org, learn.microsoft.com, claudesuite.xyz.
Blocked: github.com issue pages (403). No approval is needed; nothing in the plan depends on them.

## B. Claims to verify
B1 to B4: see `02-RESEARCH.md` section 2.

## C. Owner decisions
See `03-PLAN.md` section 10.

## E. Still unverified (2026-12-30)
- The save hook in a real session on Windows, and in the Desktop app and VS Code. The owner's check covers Windows. CI on Windows runs the scripts only.
- That `claude -p` runs can always be told apart: the variable isn't documented.
- How real auto memory compares: it was imitated.

## F. What the README and the site may say, and the proof
| Claim | Proof |
|---|---|
| Next step near the top in 15 of 18 invented sessions, version 1 in 8 (at most 11 with session recaps); the misses are steps in the middle of very long replies | `eval/results/2.0.0-2026-12-30/METHOD.md` |
| An imitation of auto memory tied, 18 of 18 each | same |
| Saves after every finished reply, without a model | `hook.js` `onStop`, tests DC1 |
| Short replies, scheduled wake-ups, other projects and scripted runs don't replace a good page | tests DC2, R-21 |
| Upgrading and uninstalling remove version 1's own entries only; links and permissions of settings stay | tests DC3, I-1 to I-18 |
| Known key formats are hidden, files are owner-only on Linux and macOS | tests DC4, R-1 |
| Works with CLI 1.4.0: install, `snapshots`, `resume` | tests DC6 |
| Usually under 0.3 seconds per save | `test/speed.js` in CI |
| Terminal and JetBrains supported; Desktop and VS Code unverified; not cloud, Cowork, claude.ai, WSL in Desktop | `02-RESEARCH.md` section 1 |
