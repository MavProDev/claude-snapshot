# 00 — Handoff: Snapshot modernization (tool 3 of 7)

Resumable record. A fresh session starts at "How to resume".

## Phase table

| Phase | Status + date | Output |
|---|---|---|
| 1 Audit | done 2026-12-29 | `audit/01-AUDIT.md`, `audit/evidence/repro-v1.sh` |
| 2 Research | done 2026-12-29 | `audit/02-RESEARCH.md` |
| 3 Plan | revision 5 approved by the owner 2026-12-30 | `audit/03-PLAN.md`, `audit/reviews/plan-*.md` |
| 4 Build | done 2026-12-30, except merging PR #4 | PRs #2, #3, #4 |
| 5 Prove and release | measured 2026-12-30; METHOD.md, README, CHANGELOG, release review still to do | branch `modernize/snapshot-pr4-measure` (no PR yet) |
| 6 ClaudeSuite | not started | |
| 7 Finish | not started | |

## Open PRs

| Branch | Base | PR | CI | Review | Next step |
|---|---|---|---|---|---|
| `modernize/snapshot-pr1-checks` | `modernize/snapshot` | #2 (draft) | - | tests only | contained in #4; closes itself when #4 merges |
| `modernize/snapshot-pr2-hook` | `modernize/snapshot` | #3 (draft) | green at `13a2fd6` | `audit/reviews/pr2-hook.md`, 23 findings, all answered | contained in #4; the same |
| `modernize/snapshot-pr3-installer` | `modernize/snapshot` | #4 (draft) | at `5e42410`: Linux and Windows green, waiting for macOS. The version before, with the same code, was green on all three | `audit/reviews/pr3-installer.md`, 22 findings, all answered | when macOS passes: read back base and head, mark ready, then merge as its own command |
| `modernize/snapshot-pr4-measure` | to be `modernize/snapshot` | none yet | - | release review | see "What is left" |
| `modernize/snapshot-audit` | `master` | #1 (merged by mistake, see below) | none yet | three reviews, a closing check and the orchestrator's check done | done; the branch can be deleted |

## Incident: PR #1 merged into `master` without approval (2026-12-30)

The session meant to merge the audit records into a new integration branch. Pushing that branch was refused (GH007, email privacy), so
retargeting the PR failed too. The commands ran in one chain that didn't stop, and the merge went to the PR's old base, `master`, as `ea38b30`.
- Effect: 11 files under `audit/` were added. `SKILL.md`, `hook.js`, `install-hook.js` and `README.md` are unchanged, checked in git; the three
  installed ones also as downloaded.
- Cause: dependent steps in one command that didn't stop at the first error. `set -e` has no effect in this session's shell tool.
- Decision (snapshot-D5, 2026-12-30): the records stay on `master`. PR #1 has nothing left to merge.
- Rule from now on: a merge is its own command, run only after reading back the PR's base branch and head.
- Version 1's last commit is still `9619da0`; the `v1-legacy` tag belongs there.

## Key facts

| Fact | Source |
|---|---|
| Live branch `master` at `9619da0`; it was the only branch; no issues, PRs, tags, releases or CI runs | git and the GitHub API, 2026-12-29 |
| ClaudeSuite `master` at `5f33cc6`; published CLI 1.4.0 (2026-12-23) | git, npm registry, 2026-12-29 |
| The CLI downloads `SKILL.md`, `hook.js`, `install-hook.js`, then runs the last one | ClaudeSuite `cli/index.js` |
| A folder in `~/.claude/skills/` with a manifest loads as a plugin with its hooks | docs, and `claude plugin list` in a scratch HOME with Claude Code 2.1.358 |
| Session depth 3 of 8 | session info |
| `claude --init-only` runs SessionStart hooks without a model call, and they see `CLAUDE_CODE_ENTRYPOINT=sdk-cli` unless it is preset to another surface | reviews F-16, P-4 |
| Claude Code drops unknown keys such as `_source` when it rewrites `settings.json` | review D-1 |
| `set -e` has no effect in this session's shell tool. Join dependent steps with `&&`; a merge is always its own command, after reading back the PR's base and head | 2026-12-30 |
| A branch whose newest commit is version 1's can't be pushed (GH007, email privacy). Branches ending in a noreply commit can | 2026-12-30 |
| GitHub often has no free macOS machine, so CI uses one job per system with both Node versions | 2026-12-30 |
| On Windows, `spawnSync` with piped output stops a program that prints more than 1 MB; `git add` of 20,000 files does. The real `git.exe` then stays behind, because `git` on the PATH is a small starter program | speed test, 2026-12-30 |
| The installer with the real Claude Code 2.1.358: `sh audit/evidence/real-claude.sh` (PR #4) | 2026-12-30 |
| A review agent costs about 200,000 to 250,000 tokens | three runs, 2026-12-29 |
| The program prompt arrived in user events `c7d57591-2d52-41fe-8d26-f4aa1a14e2ce` (part 1) and `5675643a-69a0-4d19-9346-3cfcb48d71e9` (part 2) of the first Snapshot session | session events |

## Owner decisions

2026-12-30, relayed: "Yes" to snapshot-D1 to D4. Exact scope in `03-PLAN.md` section 10.

## Environment and network

Node 18 or later and git are enough. `node --test test/*.test.js`, `node test/check.js`, `node test/speed.js`; they make their own
throwaway home folders. Commits: author MavProDev with the GitHub noreply address, no AI trailers.
All needed hosts are reachable; github.com issue pages are not.

## Owner actions

- Remove the "Generated by" footer from PR descriptions: GitHub access here adds it by itself. Open the PR on github.com, Edit, delete
  the last lines.

## Results so far

| Test | Result | Where (branch `modernize/snapshot-pr4-measure`) |
|---|---|---|
| Next step in the first 1,200 characters, 18 sealed sessions | version 2: 15, version 1: 8. Pass mark 15. The 3 misses have the step in the middle of a very long reply; in all 18 it is somewhere on the page | `eval/README.md` (method, committed first), `eval/heldout/`, `node eval/run.js` |
| "Where were we?" against imitated built-in memory | 18 of 18 each, checked by hand. So the note to new sessions was removed, as the rule required | `eval/heldout/memory-comparison/` |
| Again after the removal | same result for every session; pages differ only in times and heading marks | commit `9fcff9a` |
| Speed, 95th percentile of 50 saves | Linux 0.09 s, macOS 0.16 s, Windows 0.19 s at worst | CI logs of PR #3 (`13a2fd6`; macOS from `48cab32`) |
| Broken on purpose | hook 21 of 21 and installer 19 of 19 breaks noticed, after adding tests for the ones first missed | `eval/tools/` |

Order of events for METHOD.md: method `3d4fa2d`, freeze `a9ae0ec`, sessions `0bb6369`, scores `a426854`, removal and second freeze `9fcff9a`.
Subagent tokens since approval: 0.32 million for reviews, 0.34 million for tests, of about 1 million (stop and ask at 1.2).

## What is left

1. Merge PR #4 (see the table).
2. On `modernize/snapshot-pr4-measure`: merge the integration branch in. Write `eval/results/2.0.0-2026-12-30/METHOD.md` (say that memory was imitated and may
   have done better than the real feature, that 15 is exactly the pass mark, and that the key terms were written by the sessions' author). Rewrite `README.md`
   (it is still version 1's) and add `CHANGELOG.md`. The minimum versions need a `check-ok:` reason. Correct `eval/README.md` test 3 (dropped) and
   `audit/CLAIMS-AND-LIMITS.md`. `SKILL.md`, `hook.js` and `install-hook.js` must not change: `test/frozen.test.js` guards them.
3. Open the PR, release review with its second pass, fix, merge into `modernize/snapshot`. A change to an installed file means scoring again.
4. ClaudeSuite PR from its `master`: `src/data/skills.ts` (whole entry, `curl -f`, no `&&`, `curlNote` for Windows, the two pairing texts that describe
   Snapshot), `cli/README.md`, tests, the `CLAUDE.md` row, the privacy page if needed. The CLI code needs no change. Surface table: plan section 1.
5. Release PR `modernize/snapshot` into `master`, handoff branch, then one Decisions message: legacy tag `v1-legacy` on `9619da0`, the release merge, the
   ClaudeSuite merge, and the owner's Windows steps (PowerShell 5.1, no `&&`): upgrade; get a reply and see `latest.md` change (first sight of the Stop
   hook in a real session); close the window; open a new session and ask "where was I?"; then one `claude -p` run from a plain terminal, which must
   change nothing. The release candidate must be installed from local files, because `master` still has version 1.

**What the README and the site may say** (orchestrator, 2026-12-30; replaces the pitch in plan section 1)
- Lead with: it saves by itself, which version 1 almost never did; `/snapshot` answers "where was I?"; one table of every project; version 1's defects
  are fixed (overwriting a good page, uninstall deleting other tools' hooks, loosened settings permissions).
- 15 of 18 against 8 of 18 may be claimed against version 1. Name the misses: steps buried in the middle of a very long reply.
- About built-in memory, only: an imitation of auto memory tied with it on our 18 sessions. Say plainly that Claude Code's own memory may already
  answer "where were we?" for many people.
- Nothing may still promise that a new session knows where you stopped. Check README, the `SKILL.md` description and every site text.

Known limits for the README: a turn that crashes or is stopped with Esc isn't recorded; redaction is best effort; not for cloud sessions, Cowork,
claude.ai or Desktop WSL; Desktop and VS Code unverified; scripted runs started inside another session look like a person.

## Program ledger

Written at the end.

## How to resume

> You are the Snapshot session (3 of 7), continuing. Recover the program prompt with `get_event` from the first Snapshot session
> (`session_01JVdCbVeLv7Pyb6HYap4Kj9`): events `c7d57591-2d52-41fe-8d26-f4aa1a14e2ce` (part 1) and `5675643a-69a0-4d19-9346-3cfcb48d71e9` (part 2).
> Then `git fetch origin` and `git checkout modernize/snapshot`. Read `audit/00-HANDOFF.md`, then `audit/03-PLAN.md` sections 2, 7 and 10. Read the reviews
> only if you need them. Set git's name and noreply address before the first commit. Next step: "What is left", item 1.
