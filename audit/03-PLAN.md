# 03 — Plan: Snapshot 2.0

Status: revision 1, waiting for review and the owner's approval. Verdict: MODERNIZE, as a small rebuild.

## 1. Goal

Snapshot saves where you were after every reply, so a crash or a closed window costs nothing, and the next new session in that
folder starts out knowing it. It never damages settings, never overwrites something useful with nothing, and keeps the file
format people already have.

**Pitch:** "Close the window. Your next Claude Code session already knows where you stopped." The README may say only what
section 6 proves.

## 2. Done criteria

| ID | Criterion | How it's tested |
|---|---|---|
| DC1 | A breadcrumb exists after the last reply even if the session is killed | hook tests; a real session (section 6) |
| DC2 | A good breadcrumb is never replaced by an empty one: empty session, bad input, manual save, two sessions at once | tests, each shown to fail on version 1 where it applies |
| DC3 | Installing, upgrading from version 1 and uninstalling change nothing in `settings.json` except version 1's own entries. Neighbouring hooks, links, permissions and byte-order marks survive | tests that compare the files |
| DC4 | None of the planted secrets reach disk or a new session. Files are owner-only on Linux and macOS | tests over a list of secret formats |
| DC5 | Saving takes under 1 second at the 95th percentile with 1, 30 and 300 MB transcripts | CI on Linux, macOS and Windows |
| DC6 | The published CLI (1.4.0) lists and resumes version 2 files, and still installs correctly | tests against a pinned copy of `cli/index.js`, with the install ping stubbed |
| DC7 | The next step is in the breadcrumb more often than in version 1, and a real new session uses it | held-out transcripts scored by code; a real session |
| DC8 | Tests pass on Linux, macOS and Windows with Node 18 and 26 | CI matrix |
| DC9 | The site copy matches the tool | ClaudeSuite tests and a reviewer |

## 3. Architecture

```
SKILL.md                     /snapshot (installed)
hook.js                      save, manual save, session-start note (installed)
install-hook.js              turns the folder into a plugin; removes version 1's settings entries; --uninstall (installed)
.claude-plugin/plugin.json   manifest, for the plugin route
.claude-plugin/marketplace.json
hooks/hooks.json             the two hooks, for the plugin route
test/  README.md  CHANGELOG.md  LICENSE  .github/workflows/
```

The published CLI downloads only the first three files, so `install-hook.js` writes the manifest and `hooks.json` itself. A test
checks that what it writes equals the files in the repository.

| Moment | Hook | What happens |
|---|---|---|
| Claude finishes a reply | Stop, in the background | Save this session's breadcrumb from the documented `last_assistant_message`, plus git state |
| A new session starts | SessionStart, `startup` only | Print a short note: when, which branch, where you were, the file's path |
| You type `/snapshot` | none | Claude writes the goal, state and next step in a few lines and passes them to `hook.js --manual` on stdin |
| A version 1 entry still fires | SessionEnd, PreCompact | Accepted. Writes only if this session has no breadcrumb yet |

**Choosing the text.** Manual note if there is one from this session, then the last reply. Long replies keep their opening and
their ending, because the open question or next step is usually at the end. The last 256 KB of the transcript may add your last
request and the files touched. If that part can't be read, those lines are left out and nothing else changes.

**Files.** `latest.md` plus one file per session, written to a temporary file and renamed. The newest 10 sessions per project are kept;
older version 2 files are deleted. Version 1 files are left alone. Folder names stay as they are, with a hash for very long paths.

**What installed users see change.** Breadcrumbs appear where before there were usually none. New sessions start with a short note.
"Active TODOs" is gone. `settings.json` loses version 1's entries. Needs Claude Code 2.1.157 or later and Node 18 or later.

## 4. Security

| Risk | Rule |
|---|---|
| Secrets in a reply | Known key formats are replaced before writing; files 600, folders 700. Best effort, and the README says so |
| Text in a breadcrumb steers the next session | The note is short, quoted, labelled as a record of an earlier session, and stripped of control characters. It is Claude's own earlier output, which may repeat text from a file it read |
| A folder name that runs when pasted | Single-quoted per shell |
| Settings damage | No settings are written except to remove version 1's entries, in place, keeping mode and links. Unreadable file: change nothing and say so |
| Slow or hanging git | 2-second limit per command |
| Network | none |

## 5. Rollout

| PR | Content | Advances | Done when |
|---|---|---|---|
| 1 | CI matrix, checks, test harness, version 1 baseline | DC8 | version 1's known defects fail as expected; the checks catch 10 seeded bad lines |
| 2 | `hook.js`, `install-hook.js`, `SKILL.md`, plugin files | DC1 to DC6 | tests pass on three systems; reviewed |
| 3 | Measurement, METHOD.md, README, CHANGELOG, 2.0.0 | DC1, DC7 | results in; release review with its second pass |
| Site | ClaudeSuite entry, copy command, pairing text | DC9 | its checks pass |

Merges into `modernize/snapshot` are routine. The owner merges into `master`. The CLI needs no change, so nothing is published to npm.

## 6. Measurement

Almost everything here can be decided by running code, which costs nothing and is stronger evidence than a model's opinion.

1. **Behaviour (DC1 to DC6).** Tests on both versions, same inputs. Release rule: version 2 passes all of them.
2. **Is the next step in the file? (DC7)** 24 synthetic transcripts: short, long and messy endings, questions waiting for an answer,
   interrupted work, plus cases with nothing to save. A separate agent writes them, with the expected next step for each, without
   seeing either version's rules. Both versions run on the same files. A script checks for the expected words. Rule: version 2 has
   the next step in at least 20 of 24, and in more than version 1. Sealed until `hook.js` is frozen by hash.
3. **Can a reader use it? (DC7)** Two fresh agents per version, blind, each read 12 breadcrumbs and state the next step. I
   check every answer against the key. This guards against a word match that no reader could use.
4. **A real session (DC1, DC7).** One child cloud session on a throwaway branch whose `.claude/skills/snapshot` holds the plugin.
   It does a small task and ends; a second one starts there. We look for the breadcrumb and for the note in its first reply.
   In a cloud session the folder is lost at the end, so the second start is simulated by committing the breadcrumb folder and
   pointing `CLAUDE_CONFIG_DIR` at it. If that doesn't work, the owner does the check by hand (about 3 minutes).

**Estimated spend:** about 0.4 million tokens for step 3, 0.2 million for step 2's author, 0.3 million for step 4, and about 1
million for reviews. No paid API calls.

**Not measured:** how much time it saves anyone, Desktop and VS Code (documented, marked unverified), claude.ai chat (no hooks there).

## 7. Compatibility

- Same skill name, folder, three download paths, frontmatter keys, `## Where you were` line and `bash` block.
- Windows writes `cd '...'; claude --resume <id>`, which PowerShell 5.1 accepts. cmd.exe does not; the README says so.
- Upgrade: run the same install command again. Uninstall: `node ~/.claude/skills/snapshot/install-hook.js --uninstall`, then delete the
  folder. Both leave your saved breadcrumbs.
- Plugin route: `/plugin marketplace add MavProDev/claude-snapshot`, then `/plugin install snapshot@snapshot`. If both are
  installed, Claude Code runs only the marketplace copy.
- Works in: terminal, Desktop local sessions, VS Code, JetBrains. Not useful in cloud sessions, whose files vanish.
- Legacy tag `v1-legacy` on `9619da0`, created by the owner. No workflow reacts to tags.
- ClaudeSuite: site entry, `curl -f` and a Windows note, pairing text. `CLAUDE.md` row.

## 8. Out of scope

Sync between machines, a search tool, model-written summaries on every turn, a setting screen, changes to the CLI, submitting to the
official plugin directory (follow-up).

## 9. Risks

| Risk | Mitigation |
|---|---|
| The note annoys people or goes stale | At most 1,200 characters, only if under 14 days old, `SNAPSHOT_NOTE=off` turns it off |
| Scripted `claude -p` runs overwrite breadcrumbs or receive the note | Look for a reliable signal in PR 2. If there is none, document `SNAPSHOT_NOTE=off` |
| Older Claude Code ignores the plugin folder | The installer prints the minimum version and how to check |
| An administrator blocks skill-folder plugins | `/snapshot` still works; the README points to the plugin route |
| Redaction misses a format | Said plainly; owner-only files; only 10 sessions kept |

## 10. Decisions log

**Decisions I took (2026-12-29; flag if you disagree)**
- Save on Stop instead of SessionEnd and PreCompact.
- The transcript is optional detail, never the main source.
- Drop "Active TODOs". Keep folder names. Delete old version 2 files instead of archiving.
- Keep Node 18 as the floor because the CLI has it, although Node 18 no longer gets fixes.
- The three documents carry their quotes inline, so there are no separate evidence files except the script `audit/evidence/repro-v1.sh`.

**Owner decisions (answered)**: none yet.

**Still open**
- D1: approve this plan.
- D2: the session-start note is on by default.
- D3: two install routes, npx and plugin, with no settings editing.
- D4: the measurement spend and one or two child cloud sessions.
