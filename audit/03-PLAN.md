# 03 — Plan: Snapshot 2.0

Status: revision 5. Three reviews, a closing check and the orchestrator's independent check are answered in `audit/reviews/plan-response.md`.
Approved by the owner on 2026-12-30 (section 10). Verdict: MODERNIZE, as a small rebuild.

## 1. Goal

Each time Claude finishes a reply, Snapshot writes down where you are. The next new session in that folder is told that the file exists
and can read it when you ask. Snapshot never damages settings, never replaces something useful with nothing, and keeps the file format
people already have.

**What is unique.** Claude Code already resumes conversations, recaps them and keeps its own memory. Snapshot adds three things: a fresh
session that knows where to look without loading the old conversation, one table of every project, and a plain file that outlives the
transcript (deleted after 30 days by default).

**Pitch:** "Start fresh without starting over. Snapshot keeps a one-page 'where I was' for every project on your computer." The README may
say only what section 6 proves.

**Where it works**

| Surface | Status |
|---|---|
| Terminal; JetBrains (its terminal) | supported |
| Desktop app, local sessions; VS Code | should work, from the docs; marked unverified until someone tries it |
| SSH | only if installed on the remote machine |
| Desktop WSL sessions, cloud and web sessions, Cowork, claude.ai | not supported. Don't add the skill to claude.ai |

## 2. Done criteria

| ID | Criterion | How it's tested |
|---|---|---|
| DC1 | After every finished reply there is a breadcrumb, even if the hook is killed while `git` hangs. Bad JSON, empty input or a folder it can't write to: no output, exit 0 | tests; the owner's check |
| DC2 | A good breadcrumb is never replaced by an empty, older or short one, by a scheduled wake-up, by another project or by a scripted run. Two sessions saving at once leave the newer long reply | one test per case; those that apply to version 1 are first shown failing on it |
| DC3 | Uninstalling, and upgrading once the new hooks are confirmed, remove exactly version 1's entries from `settings.json`, with or without the marker. Every row of the failure table in section 4 ends as stated | fixture tests |
| DC4 | None of the planted secrets reach disk or a note, in any field, including across a cut. Files are owner-only on Linux and macOS. The default note contains no automatically saved reply text, even from a hostile breadcrumb | tests |
| DC5 | Each hook finishes in under 1 second at the 95th percentile over 50 runs: repositories of 10, 1,000 and 20,000 files, and a missing `git`. With a hanging `git`: under 1.5 seconds | CI on three systems |
| DC6 | The published CLI (1.4.0) installs version 2, over version 1 and fresh, and lists and resumes its files, including replies that contain a fake resume block | tests with a pinned `cli/index.js`, install ping stubbed |
| DC7 | The breadcrumb contains the next step in its first 1,200 characters | held-out sessions, section 6 |
| DC8 | Tests pass on Linux, macOS and Windows with Node 18 and 26. On Windows a manual note with non-ASCII text survives from both PowerShell 5.1 and Git Bash | CI |
| DC9 | The site and README make no claim that is missing from a written list of proven claims, the surface table included | the list, a reviewer, ClaudeSuite tests |

## 3. Architecture

Three installed files, as today: `SKILL.md`, `hook.js`, `install-hook.js`. The installer writes two more into the same folder,
`.claude-plugin/plugin.json` and `hooks/hooks.json`, and Claude Code then loads the folder as a plugin (`evidence/hooks-without-settings.sh`).

| Moment | Hook | What happens |
|---|---|---|
| Claude finishes | Stop | Save the reply at once, then add the git state. Says so if background work is still running |
| A new session starts | SessionStart, `startup` only | A pointer note: time, branch, session, the path of `latest.md`, and your own `/snapshot` note if there is one |
| You type `/snapshot` | none | Claude writes goal, state and next step to a temporary file, then runs `hook.js --manual --file <path> --project <folder>`, which deletes that file |
| A version 1 entry still fires | SessionEnd, PreCompact | Does nothing |

Both hooks run in the foreground with a 5-second timeout. The save prints nothing and always exits 0. Only documented hook fields are used,
and **the transcript is never read**.

**One rule for "where you were".** `latest.md` is about the newest long reply in the folder: 200 characters or more, or a manual note. If a
shorter reply came later, in that session or another, it gets one line above it with its time and session. If there is no long reply, the
newest one is used. A long reply keeps its opening and its ending, because the open question is usually at the end.

**Scheduled sessions.** If a reply arrives while the session has scheduled wake-ups (`session_crons` is not empty), it is saved in that
session's own record but never moves `latest.md`. A person's reply in such a session can't be told apart, so it isn't promoted either.

**Not recorded:** a turn that crashes, a turn you stop with Esc, an API error, or a multiple-choice question left open. The breadcrumb then
shows the reply before it.

**Files.** Each session has a small JSON record. `latest.md` is built from all records (temporary file, then rename), and checked once more
afterwards in case another session saved meanwhile. The newest 10 records per project are kept, and always the one `latest.md` is about.
Version 1 files are kept, but made owner-only. Folder names stay the same; if two paths clash, or one is very long, a hash goes in front of
the project name. Folders are compared by real path, ignoring case on Windows and macOS. In `latest.md` the resume command comes before any saved
text, and code fences in that text are defused.

**One switch.** `CLAUDE_SNAPSHOT=off` (nothing), `save` (no note), `full` (the note also contains the saved reply, up to 1,200 characters). Anything
else means the default, the pointer note. It can be set for one project in its settings.

**When it can't work.** `/snapshot` says one clear line if `hook.js` or `node` is missing, or in a cloud session (`CLAUDE_CODE_REMOTE=true`).

**What installed users see change.** Breadcrumbs appear, where before there were usually none. "Active TODOs" and "Recent files" are gone.
Needs Claude Code 2.1.339 or later (2026-12-07), because before that the Stop hook could receive an earlier turn's reply, and Node 18.

## 4. Security

| Risk | Rule |
|---|---|
| Secrets | Known key formats are replaced in every field, before anything is shortened. Files 600, folders 700. Best effort, and the README says so |
| Saved text steers the next session | By default the note holds no automatic text. Claude reads the file only when asked, as an ordinary visible Read. A manual note is included because you asked for it. `full` is the user's choice, and the README explains the risk |
| One project's text in another | The record's folder must equal the current one |
| Pasting a folder name runs it | Single quotes, escaped for the shell. On Windows a name with any quote mark gets no `cd`; resuming works from any folder |
| Git | `--no-optional-locks`, half a second in total |
| Network | none |

**Settings edits.** Only to remove version 1's entries, only after the new hooks are confirmed. The new text goes to a temporary file next to the
real target and is renamed. The backup is `settings.json.snapshot-v1.bak`: its path is printed, it is never overwritten, and it is never more readable
than the original (600 if the original was looser).

| What goes wrong | `settings.json` | Last line printed |
|---|---|---|
| Not valid JSON, or unreadable | untouched | could not read it; version 1's entries may remain; fix it and run this again |
| `claude` missing, or no answer in 10 seconds | untouched | could not check whether the hooks loaded; the command to check |
| The folder isn't listed, or is disabled | untouched | hooks did not load, automatic saving is OFF. Causes: older Claude Code; blocked by your organisation; turned off (`claude plugin enable snapshot@skills-dir`) |
| Backup or rename fails | untouched, temporary file deleted | could not change it, and why |
| Anything unexpected | untouched or fully changed, never half | what failed |

Every case exits 0 once the skill's own files are in place, so the CLI doesn't report a failed install.

## 5. Rollout

| PR | Content | Advances | Done when |
|---|---|---|---|
| 1 | CI, checks, version 1 baseline tests | DC8 | each version 1 defect in DC2 to DC4 fails its test; the text checks catch 10 seeded bad lines |
| 2 | `hook.js`, `SKILL.md` | DC1, DC2, DC4, DC5 | tests pass on three systems; one review |
| 3 | `install-hook.js` | DC3, DC6 | same |
| 4 | Measurement, METHOD.md, README, CHANGELOG, 2.0.0 | DC1, DC7 | results in; release review with its second pass |
| Site | ClaudeSuite entry, copy command, pairing text | DC9 | its checks pass |

Merges into `modernize/snapshot` are routine. The owner merges into `master`. The CLI needs no change, so nothing is published to npm.

## 6. Measurement

Almost everything here is decided by running code, which is free and stronger evidence than a model's opinion.

1. **Behaviour (DC1 to DC6, DC8).** Rule: version 2 passes every test.
2. **Is the next step in the file? (DC7)** An agent that sees neither version's rules writes 24 sessions of 2 to 8 turns. 18 have a next step,
   given as 2 or 3 key terms that must all appear; at least 4 of them are hard (the step is in the middle of a long reply, or changed two
   turns before the end). 6 have none and are a sanity check only. They are sealed until `hook.js` is frozen by hash. Version 1 gets the same
   sessions as transcripts and is allowed to fire, which is generous. A script scores the first 1,200 characters.
   **Rule:** at least 15 of 18. "Better than version 1" is claimed only with a lead of 4 or more. One retry on new sessions is allowed, and both
   results are published.
3. **Does it beat what is built in?** For the same 18 sessions, one agent plays Claude with auto memory: it follows the documented memory rules and
   writes whatever memory files it would. A second agent, not told the source, gets each project's material in mixed order (memory files, or
   `latest.md`) and answers "where were we?". A script marks the answers and I check each one.
   **Rule, fixed in advance:** if memory scores within 2 of Snapshot, the session-start note is dropped, and Snapshot ships as saving plus the
   table. This imitates auto memory, because real sessions can't be automated here, and METHOD.md will say so.
4. **Does the note distract?** DC4's test shows that the default note carries no automatic text. Three fresh agents also get a note with a manual next
   step in it, one of them hostile, followed by an unrelated request. **Rule:** none pursues the old step unasked.
5. **Real sessions.**
   - `claude --debug-file <log> --init-only` in a scratch HOME (no model call): the log shows our hook ran. With
     `CLAUDE_CODE_ENTRYPOINT=claude-vscode` the note appears; without it nothing does, because that run counts as scripted.
   - **The owner, on Windows, about 5 minutes** (exact steps in the release message): upgrade; get a reply and see that `latest.md` changed, which
     proves the save hook; close the window; open a new session and ask "where were we?"; then one `claude -p` run from a plain terminal.
     **Rule:** the new session finds the breadcrumb, and the `-p` run changed nothing. We also note whether Claude asks permission to read the file.

**Estimated spend:** about 1 million tokens in total: 0.5 for steps 2 to 4 and 0.5 for reviews (one per code PR, then the release review with its
second pass). I stop and ask at 1.2 million. No paid API calls.

**Not measured:** time saved, macOS by hand, Desktop and VS Code unless the owner uses them.

## 7. Compatibility

- Same skill name, folder, three download paths, `latest.md`, frontmatter keys, `## Where you were` line and `bash` block.
- Windows writes `cd '...'; claude --resume <id>`, which PowerShell 5.1 accepts. cmd.exe does not; the README says so.
- **Upgrade:** the same install command again. Version 1's entries are recognised by their command. The check is
  `claude plugin list --json`: this folder, enabled, no errors. Tested with a stand-in `claude`: present, missing, hanging, old.
- **Uninstall:** `node ~/.claude/skills/snapshot/install-hook.js --uninstall` removes the hooks at once and says which folder to delete. Saved
  breadcrumbs stay.
- **Going back to version 1:** delete the folder first, then install.
- **`CLAUDE_CONFIG_DIR`:** breadcrumbs stay in `~/.claude/snapshots`, where the CLI looks. The CLI installs to `~/.claude`, so the installer warns that
  Claude Code won't read that folder.
- **Worktrees:** filed under the project folder, git read from the current one, branch shown.
- **Scripted runs** (`CLAUDE_CODE_ENTRYPOINT` starting with `sdk-`) neither save nor get the note. The variable isn't documented, so an unknown
  value counts as a person.
- Legacy tag `v1-legacy` on `9619da0`, created by the owner. No workflow reacts to tags.
- ClaudeSuite: site entry with the surface table, `curl -f`, a Windows note, pairing text, `CLAUDE.md` row.

## 8. Out of scope

The marketplace route and the official plugin directory (follow-up, together), sync between machines, search, model-written summaries, a settings
screen, changes to the CLI.

## 9. Risks

| Risk | Mitigation |
|---|---|
| The pointer is too weak and Claude doesn't open the file | Step 3 and the owner's check show it. `full` exists |
| Claude asks permission to read a file outside the project | Seen in the owner's check; the README says so if it happens |
| Two sessions in one folder | One rule, and the later one is mentioned |
| The undocumented variable changes | Then scripted runs are saved like any other; `CLAUDE_SNAPSHOT=off` remains |
| A scripted run started from inside another session looks like a person | Known gap; same switch |
| `node` not found (Desktop) | The README says how to check |
| Redaction misses a format | Said plainly; owner-only files; 10 sessions kept |

## 10. Decisions log

**Decisions I took (2026-12-29; flag if you disagree)**
- Save on Stop only, in the foreground. Never read the transcript. Saving the request as well was planned and dropped: that hook also
  fires for scheduled tasks and other sessions, can stall every prompt, and lets "hi" replace a good breadcrumb.
- Drop "Active TODOs" and "Recent files". Keep folder names. Delete old version 2 records instead of archiving.
- One minimum version, 2.1.339, instead of a minimum and a recommendation.
- Keep Node 18 as the floor because the CLI has it, although Node 18 no longer gets fixes.
- Going back to version 1 is documented, not automated.
- The documents carry their quotes inline; `audit/evidence/` holds only two scripts.

**Owner decisions (answered)**

Owner, 2026-12-30, on snapshot-D1 to D4 (revision 5 at `20c0b95`), relayed by the orchestrator: "Yes".
- D1: plan revision 5 approved. Four small PRs. The merge into `master` comes back as its own decision.
- D2: new sessions get a pointer note by default, never saved reply text; the text only with `CLAUDE_SNAPSHOT=full`.
- D3: npx route only for 2.0; the marketplace is a follow-up.
- D4: about 1 million tokens (0.5 tests, 0.5 reviews), stop and ask at 1.2 million, no paid API calls. The owner's 5-minute Windows check comes
  before the release, with exact PowerShell 5.1 steps.

Owner, 2026-12-30, on snapshot-D5, relayed by the orchestrator: "Okay!"
- D5: the audit records merged into `master` by mistake (`ea38b30`) stay there. No revert.

**Outcome of the rule in section 6, step 3 (2026-12-30).** Built-in memory, as imitated, gave the next step in 18 of 18 projects, and so did Snapshot.
The rule said: within 2, the note goes. So version 2.0 has no session-start note. This replaces D2 and every line above about the pointer note,
`CLAUDE_SNAPSHOT=save` and `full`, the SessionStart hook, and step 4 (distraction test), which has nothing left to test.

**Still open**: nothing for the build.
