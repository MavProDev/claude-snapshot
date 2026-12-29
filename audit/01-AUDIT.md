# 01 — Audit: Snapshot 1.x

Audited commit: `9619da0` (`master`, 2026-04-29). ClaudeSuite surface: `5f33cc6`. Every tracked file was read in full
(9 files, 713 lines). "Reproduced" means the current code was run in a scratch HOME on 2026-12-29 (Node 22, Linux).
Six are in `evidence/repro-v1.sh`; the others were run by hand and most were repeated by a
reviewer (`reviews/plan-facts.md`). C1, H5, M1 and M7 need an outside fact; their sources are in `02-RESEARCH.md`.

## 1. Verdict

- The idea is good and the output is readable, but the automatic half does not run when a session ends normally.
- Manual `/snapshot` can replace a good breadcrumb with an empty one.
- The installer can delete another tool's hook and loosen the permissions of `settings.json`.
- Both existing tests pass and catch none of this: they never use the installer, manual mode or a second session.
- **Bottom line: rebuild the hook and installer (387 lines), keep the file format, keep the name and paths.**

## 2. Mechanics, as written

| Step | What happens | Where |
|---|---|---|
| Install | The CLI downloads 3 files, then runs `install-hook.js` | ClaudeSuite `cli/index.js:20-24`, `:42-44`, `:140-154` |
| Wire | Adds SessionEnd (`other`) and PreCompact (`auto`) entries to `~/.claude/settings.json` | `install-hook.js:96-97` |
| Fire | Reads the event from stdin, then the whole transcript | `hook.js:18-26`, `:50-61` |
| Choose text | Latest recap record, else first 5 lines of the last assistant text, else a placeholder | `hook.js:142-153` |
| Enrich | TodoWrite items, last 10 file paths, git branch, status and 5 commits | `hook.js:86-135` |
| Write | `~/.claude/snapshots/<cwd>/<time>.md` and `latest.md`; past 10, older ones move to `archive/` | `hook.js:215-236` |
| Manual | `/snapshot` runs `hook.js --manual`, which skips stdin | `SKILL.md:57-59`, `hook.js:19` |
| Recover | The CLI reads frontmatter, the line after `## Where you were`, and the `bash` block | ClaudeSuite `cli/index.js:217-302` |

## 3. Component scorecard

| Component | Lines | Decision | Why |
|---|---|---|---|
| Frontmatter and section layout | `hook.js:158-212` | Keep | the published CLI parses it |
| Folder naming | `hook.js:28-36` | Keep, bound the length | changing it would orphan existing snapshots |
| Git reading | `hook.js:38-48`, `:118-135` | Fix | no time limit, wrong counts |
| Transcript reading | `hook.js:50-116` | Rewrite | undocumented format is the main source; one odd line loses everything |
| Write and rotate | `hook.js:215-236` | Rewrite | not atomic, same-second overwrite, endless archive |
| Manual mode | `hook.js:238-271`, `SKILL.md:34-74` | Rewrite | writes an empty breadcrumb |
| Installer | `install-hook.js` | Rewrite | C2, H3, H8 |
| SKILL.md | 112 lines, 4,064 bytes, about 1,000 tokens | Simplify | mostly describes the hook |
| Tests | 2 files | Rewrite | cover the happy path only |

## 4. Findings

### Critical

| ID | Where | What is wrong | Status |
|---|---|---|---|
| C1 | `install-hook.js:96` | SessionEnd is wired for the reason `other` only. Leaving at the prompt, `/clear`, `/resume` and logout have their own reasons, so none of them saves anything. README line 22 and `SKILL.md:24-25` promise `/clear` | matcher confirmed by reading; reasons sourced (R1) |
| C2 | `install-hook.js:69-72`, `:58-59` | Uninstall and reinstall act on the whole hook group. Another tool's hook in the same group is deleted | reproduced |
| C3 | `hook.js:19`, `:245`, `:264` | Manual mode has no transcript, so it writes "(empty session...)" and `claude --resume <unknown>` over a good `latest.md` | reproduced |

### High

| ID | Where | What is wrong | Status |
|---|---|---|---|
| H1 | `hook.js:76`, `:91`, `:108`, `:79`, `:93` | A `null` line, or a `null` block inside a message, throws. The hook exits 0 and saves nothing, silently | reproduced, both forms |
| H2 | `hook.js:144-153`, `:264` | Opening and closing a session without a prompt replaces the last good breadcrumb | reproduced |
| H3 | `install-hook.js:33-37` | Saving replaces a symlinked `settings.json` with a regular file, and a 600 file becomes 644. That file can hold keys in `env` | reproduced |
| H4 | `hook.js:142-153`, `:216`, `:233-234` | Text from the conversation is copied unredacted into files other users can read (755 folders, 644 files), and `archive/` keeps them for good | reproduced with a fake key |
| H5 | `hook.js:50-116` | Every useful field comes from a transcript format that its owner calls internal | sourced (R2) |
| H6 | `hook.js:178` | The resume line puts the folder in double quotes, so a folder name containing `$(...)` runs when pasted | reproduced the line; not executed |

| H7 | `hook.js:63-71`, `:142-148` | Any recap in the transcript beats the newest reply, however old, so the text can be hours stale | reproduced (review F-3) |
| H8 | `install-hook.js:55-62`, `:71` | The installer finds its entries by a private `_source` key. Claude Code drops that key when it rewrites the file (seen after `claude plugin marketplace add`). Uninstall then reports success and leaves both hooks; reinstalling duplicates them. Was M10 | reproduced (review D-1) |
| H9 | `hook.js:28-36` | Different projects can share one folder: `a/b` and `a-b`, or two non-Latin names of equal length. The second overwrites the first | reproduced (review F-9) |

### Medium

| ID | Where | What is wrong | Status |
|---|---|---|---|
| M1 | `hook.js:105-116` | "Active TODOs" reads TodoWrite only, which current default sessions no longer have | sourced (R3) |
| M2 | `hook.js:40` | No time limit on git. A slow repository can use up the hook's time | by reading |
| M3 | `hook.js:55` | Reads the whole transcript: 300 MB took 1.3 s here, and past about 512 MB nothing is saved | reproduced (review F-19) |
| M4 | `hook.js:230-234` | One-second file names: three sessions ending together left one file. Writes are not atomic | reproduced |
| M5 | `hook.js:216` | A long folder path makes an over-long folder name, so nothing is saved | reproduced |
| M6 | `hook.js:14-15`, `install-hook.js:9-11` | Ignores `CLAUDE_CONFIG_DIR` | reproduced (no reference) |
| M7 | `hook.js:243`, `SKILL.md:42` | Reads `CLAUDE_SESSION_ID` from the environment. The real variable is `CLAUDE_CODE_SESSION_ID` | reproduced; sourced (R4) |
| M8 | `hook.js:149-153` | The two placeholder texts are swapped in effect: a missing transcript is called an "empty session" | reproduced |
| M9 | `hook.js:242` | Uses the folder of the moment, so a `cd` during the session files the breadcrumb under another project | by reading |
| M10 | | Moved to H8 | |
| M11 | `hook.js:178` | `&&` fails in Windows PowerShell 5.1 | known issue, program notes |
| M12 | site `curlCommand` | No `-f`: a failed download is saved as the skill. Also chains `&&` | by reading |
| M13 | `hook.js:148`, `:174` | Reply text is written as raw Markdown. A cut code fence swallows the headings after it, and a `cd ... claude --resume` block in a reply is what `claudesuite resume` prints | reproduced (review F-10) |

### Low

| ID | Where | What is wrong |
|---|---|---|
| L1 | `hook.js:42-44`, `:127` | Trimming the output removes the first line's leading space; staged deletions and renames are not counted ("1 untracked" for 3 changes) (reproduced) |
| L2 | `test/negative.js` | Writes into the real home folder |
| L3 | `SKILL.md:12-13` | Trigger phrases such as "where was I" start a save, not a look-up |
| L4 | repo | No CI, version, changelog or tags |
| L5 | `install-hook.js:19` | A `settings.json` with a byte-order mark is refused (safe, but unhelpful) (reproduced) |
| L6 | `install-hook.js:40-41`; `hook.js:79` | An empty `"hooks": []` is reported as installed but saves nothing; uninstalling with no settings file creates one; the first text block of a message is used, not the last (reproduced, review F-20) |

## 5. Claims inventory

| Claim | Where | Tag |
|---|---|---|
| Fires on terminal closed, process killed, `/clear`, session timeout | README:22, SKILL:24-25 | false for `/clear` (C1); a killed process can't run a hook; the rest needs a source |
| Fires on `/compact` | SKILL:25 | false: PreCompact is wired for `auto` only |
| Every session writes an `away_summary` when it dies | site tagline | false (R5) |
| Parses the last 200 records | site step 3 | false since `3896f06` |
| Runs on any Claude Code install | site feature | false: needs Node, which the native install does not bring (R6) |
| Uninstall removes only this skill's entries | README:82 | false (C2) |
| Preserves existing hooks | README:16, site | false in a shared group (C2) |
| Manual `/snapshot` writes the same file, the same code path | README:24, site | false (C3) |
| Idempotent | README:82 | true only while `_source` survives (H8) |
| Zero npm dependencies; array arguments, no shell | README:79-80 | verified by code |
| Never blocks session end | README:81, site | exit code yes; time is unbounded (M2, M3) |
| Keeps the last 10, archives older | site | verified by code |
| No human opens the transcripts | README:75, site | opinion: delete |
| Pick up exactly where you left off | README, site | needs measuring |
| They cost nothing | site pairing text | delete |

## 6. What is good (keep)

- One readable Markdown file per project, in a known place, that outlives the transcript.
- Standard library only, and git without a shell.
- Refusing to touch a `settings.json` it can't parse.
- The CLI's one-table view across projects.

## 7. Feasibility

| Behaviour to prove | Where |
|---|---|
| Hook, installer, upgrade, uninstall, secrets, speed | this container; GitHub Actions `ubuntu-latest`, `macos-latest`, `windows-latest` |
| Claude Code loads the hooks | this container, `claude plugin list` (no model call) |
| Real sessions fire them | a separate cloud session started on a test branch (needs approval) |
| Desktop app, VS Code | the owner by hand, or marked unverified |
| Tag, release merge, site merge | the owner |

## 8. Research agenda

R0 overlap with built-in features and surfaces (all) · R1 session events and reasons (C1) · R2 transcript stability and
documented alternatives (H1, H5) · R3 to-do tools (M1) · R4 variables (M6, M7) · R5 recaps · R6 Node (claims) ·
R7 install routes without editing settings (C2, H3, M10) · R8 retention and privacy (H4) · R9 resume from any folder (H6, M11)
