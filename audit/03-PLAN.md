# 03 — Plan: Snapshot 2.0

Status: revision 2, after two reviews (`audit/reviews/plan-design.md`, `plan-facts.md`; answers in `plan-response.md`). Waiting for
the owner's approval. Verdict: MODERNIZE, as a small rebuild.

## 1. Goal

Snapshot writes down your request when you send it and Claude's answer when it finishes, so a closed window or a crash doesn't lose
your place. The next new session in that folder starts out knowing it. It never damages settings, never replaces something useful
with nothing, and keeps the file format people already have.

**Pitch:** "Close the window. Your next Claude Code session already knows where you stopped." The README may say only what
section 6 proves.

## 2. Done criteria

| ID | Criterion | How it's tested |
|---|---|---|
| DC1 | After every finished reply there is a breadcrumb, and after an unfinished one it shows the request, even if the process is killed | tests; real sessions (section 6) |
| DC2 | A good breadcrumb is never replaced by an empty, older, trivial or error one, or by another project's or a scripted run's | one test per case; those that apply to version 1 are first shown failing on it |
| DC3 | Upgrading and uninstalling remove exactly version 1's entries from `settings.json`, with or without the marker. Every other setting has the same value. Neighbouring hooks, links, permissions and indentation survive, and a backup is kept | fixture tests |
| DC4 | None of the planted secrets reach disk or the note, in any field, including across a cut. Files are owner-only on Linux and macOS | tests |
| DC5 | Each hook finishes in under 1 second at the 95th percentile over 50 runs: small and large repositories (10, 1,000 and 20,000 files), and with a hanging or missing `git` | CI on three systems |
| DC6 | The published CLI (1.4.0) installs version 2, over version 1 and fresh, and lists and resumes its files, including replies that contain a fake resume block | tests with a pinned `cli/index.js`, install ping stubbed |
| DC7 | The note contains the next step more often than version 1's text, within the same length | held-out sessions, section 6 |
| DC8 | Tests pass on Linux, macOS and Windows with Node 18 and 26 | CI |
| DC9 | The site makes no claim that is missing from a written list of proven claims | the list, a reviewer, ClaudeSuite tests |

## 3. Architecture

```
SKILL.md                     /snapshot (installed)
hook.js                      all three hooks and the manual save (installed)
install-hook.js              turns the folder into a plugin, removes version 1's entries, --uninstall (installed)
.claude-plugin/plugin.json, .claude-plugin/marketplace.json, hooks/hooks.json     the plugin route
test/  README.md  CHANGELOG.md  LICENSE  .github/workflows/
```

The published CLI downloads only the first three files, so `install-hook.js` writes the manifest and `hooks.json`. A test checks that
they equal the ones in the repository.

| Moment | Hook | What happens |
|---|---|---|
| You send a message | UserPromptSubmit | Save the request, marked unfinished |
| Claude finishes | Stop | Save the reply and the git state, marked finished |
| A new session starts | SessionStart, `startup` only | Give Claude a short note: when, branch, request, where you were, finished or not, the file's path |
| You type `/snapshot` | none | Claude writes goal, state and next step in a few lines and passes them to `hook.js --manual` on stdin |
| A version 1 entry still fires | SessionEnd, PreCompact | Does nothing |

All three run in the foreground with a short timeout: saves can't finish out of order or be killed with the window, and Claude isn't
held up noticeably (DC5). Only documented hook fields are used. **The transcript is never read.**

**What "where you were" says**
- The last substantial reply. A very short one ("You're welcome!") is shown below it, not instead of it.
- A long reply keeps its opening and its ending, because the open question is usually at the end.
- A manual note stays on top, with its time, and later replies are still shown under it.

**Files.** Each session has a small JSON record; `latest.md` is written from it (temporary file, then rename). The newest 10 sessions per
project are kept, and manual notes for 90 days. Version 1 files are kept, but made owner-only. Folder names stay the same. If a
folder already belongs to another path, or the path is very long, a hash goes in front of the project name, so `claudesuite resume
<project>` still finds it. In `latest.md` the resume command comes before any saved text, and code fences in that text are defused.

**One switch.** `SNAPSHOT=off` (nothing), `SNAPSHOT=save` (no note), default is both. It can be set for one project in its settings.

**What installed users see change.** Breadcrumbs appear, where before there were usually none. New sessions start with a short note.
"Active TODOs" and "Recent files" are gone (git status covers the second). Needs Claude Code 2.1.157 (2.1.339 recommended) and Node 18.

## 4. Security

| Risk | Rule |
|---|---|
| Secrets | Known key formats are replaced in every field, before anything is shortened. Files 600, folders 700. Best effort, and the README says so |
| Saved text steers the next session | The note is short, factual, labelled as a record of an earlier session, contains no instructions of ours, and never shows a version 1 file. It is the same user's own session, but Claude may have repeated text from a file it read |
| One project's text in another | The record's folder must equal the current one |
| Pasting a folder name runs it | Single quotes, escaped for the shell. On Windows a name with any kind of quote mark gets no `cd`; resuming works from any folder |
| Settings damage | Written only when version 1's entries are there: backup, re-read, change, temporary file next to the real target, same mode, rename. Unreadable: change nothing and say so |
| Git | `--no-optional-locks`, one second in total |
| Network | none |

## 5. Rollout

| PR | Content | Advances | Done when |
|---|---|---|---|
| 1 | CI, checks, version 1 baseline tests | DC8 | each version 1 defect in DC2 to DC4 fails its test; the text checks catch 10 seeded bad lines |
| 2 | `hook.js`, `SKILL.md` | DC1, DC2, DC4, DC5 | tests pass on three systems; reviewed |
| 3 | `install-hook.js`, plugin files | DC3, DC6 | same |
| 4 | Measurement, METHOD.md, README, CHANGELOG, 2.0.0 | DC1, DC7 | results in; release review with its second pass |
| Site | ClaudeSuite entry, copy command, pairing text | DC9 | its checks pass |

Merges into `modernize/snapshot` are routine. The owner merges into `master`. The CLI needs no change, so nothing is published to npm.

## 6. Measurement

Almost everything here is decided by running code. That is free, and stronger evidence than a model's opinion.

1. **Behaviour (DC1 to DC6).** Rule: version 2 passes every test.
2. **Is the next step in the note? (DC7)** An agent that sees neither version's rules writes 24 sessions of 2 to 8 turns, with the
   expected next step for each: 18 with one (short, long, messy, a question waiting, an unfinished turn, thanks at the end) and 6 where
   nothing useful was said. They are sealed until `hook.js` is frozen by hash. Version 1 gets the same sessions as transcripts and is
   allowed to fire, which is generous. A script scores the first 1,200 characters of each result, so saving everything doesn't help.
   **Rule:** version 2 has the next step in at least 15 of 18 and in at least 4 more than version 1, and shows no invented
   next step in the other 6. If it fails, I fix the cause and test on new sessions, or the README drops the claim.
3. **Can a reader use it?** One fresh reader per version, not told which, states the next step for all 18. A script and then I, with
   the version hidden, mark the answers. **Rule:** version 2's reader gets at least 14. This guards against a word match nobody
   could use.
4. **Real sessions.**
   - `claude --init-only` in a scratch HOME shows the start note firing. No model call.
   - One child cloud session on a throwaway branch with the plugin in `.claude/skills` does a small task, then reads its own
     breadcrumb. **Rule:** request and reply are there.
   - **The owner, on Windows, about 5 minutes** (steps in the release message): upgrade, say something, close the window, open a new
     session, ask "where were we?"; then one `claude -p` run. **Rule:** the new session knows, and the `-p` run changed nothing.

**Estimated spend:** about 0.2 million tokens each for steps 2, 3 and 4, and about 1.2 million for reviews. No paid API calls.

**Not measured:** time saved, macOS by hand, Desktop and VS Code unless the owner tries them (marked unverified). WSL sessions in Desktop
can't load plugins.

## 7. Compatibility

- Same skill name, folder, three download paths, `latest.md`, frontmatter keys, `## Where you were` line and `bash` block.
- Windows writes `cd '...'; claude --resume <id>`, which PowerShell 5.1 accepts. cmd.exe does not; the README says so.
- **Upgrade:** the same install command again. Version 1's entries are recognised by their command and removed only after
  `claude plugin list` shows the new hooks loaded. If that can't be confirmed they stay, harmless, and the installer says how to finish.
- **Uninstall:** `node ~/.claude/skills/snapshot/install-hook.js --uninstall` removes the hooks at once and says which folder to delete.
  Saved breadcrumbs stay.
- **Going back to version 1:** delete the folder first, then install.
- **Plugin route:** `/plugin marketplace add MavProDev/claude-snapshot`, `/plugin install snapshot@snapshot`; the command is then
  `/snapshot:snapshot`. Pick one route. The installer warns about a marketplace copy, even a disabled one, because it blocks this one.
  Version 1 users upgrade with npx first; the plugin's start note says so if it sees the old entries.
- **`CLAUDE_CONFIG_DIR`:** breadcrumbs stay in `~/.claude/snapshots`, where the CLI looks. The npx route installs to `~/.claude`, so the
  installer warns and points to the plugin route.
- **Worktrees:** filed under the project folder, git read from the current one, branch shown.
- **Scripted runs** (`CLAUDE_CODE_ENTRYPOINT` starting with `sdk-`) neither save nor get the note. The variable isn't documented, so an
  unknown value counts as a person.
- Legacy tag `v1-legacy` on `9619da0`, created by the owner. No workflow reacts to tags.
- ClaudeSuite: site entry, `curl -f`, a Windows note, pairing text, `CLAUDE.md` row.

## 8. Out of scope

Sync between machines, search, model-written summaries, a settings screen, changes to the CLI, the official plugin directory (follow-up).

## 9. Risks

| Risk | Mitigation |
|---|---|
| The note annoys people or goes stale | At most 1,200 characters, only if under 14 days old, one switch |
| Two sessions in one folder | The note is about the one that spoke last, and says how many others are recent |
| The undocumented variable changes | Then scripted runs are saved like any other; `SNAPSHOT=off` remains |
| `node` not found (Desktop) | The README says how to check; the owner's test covers it if they use Desktop |
| Redaction misses a format | Said plainly; owner-only files; 10 sessions kept |

## 10. Decisions log

**Decisions I took (2026-12-29; flag if you disagree)**
- Save on UserPromptSubmit and Stop, in the foreground. Never read the transcript.
- Drop "Active TODOs" and "Recent files". Keep folder names. Delete old version 2 records instead of archiving.
- Keep Node 18 as the floor because the CLI has it, although Node 18 no longer gets fixes.
- Going back to version 1 is documented, not automated.
- The documents carry their quotes inline, so there are no separate evidence files except `audit/evidence/repro-v1.sh`.

**Owner decisions (answered)**: none yet.

**Still open**
- D1: approve this plan.
- D2: the note for new sessions is on by default.
- D3: two install routes, npx and plugin, without adding anything to settings.
- D4: the measurement, with one child cloud session and the owner's 5-minute Windows check.
