# Review: install-hook.js and its tests

**Scope:** `modernize/snapshot-pr3-installer@650a3bf`: `install-hook.js`, `test/install.test.js`, `test/cli/fake-network.js`, `test/helpers.js`. Measured against DC3, DC6 and sections 4 and 7 of `audit/03-PLAN.md`. `hook.js` was not reviewed.

**Method:** Everything ran on copies with throwaway HOME folders, on Linux with Node 22.24 and Claude Code 2.1.358.
- Install, disable, uninstall and reinstall ran against the real `claude plugin list/details/enable/disable/validate`. No session was started. Odd settings and failures used a stand-in `claude`.
- Faults were injected by preloading a script: SIGKILL at each of 12 write steps, a full disk, and a write by another program just before the rename. Two installers were started together 30 times.
- 28 code breaks were tried one at a time. Those runs, and the read-only tests, dropped root's permission override, so the test that is normally skipped as root did run.
- **Not run on Windows.** Windows command strings were only checked against the pattern.

Baseline: 14 tests pass and 1 is skipped as root; that one passes too without the override.

| id | severity | file:line | issue | evidence | suggested fix | status |
|---|---|---|---|---|---|---|
| I-1 | HIGH | install-hook.js:80-81 | **Look-alikes are deleted from settings, so DC3's "exactly version 1's entries" fails.** Without quotes, `[^"]*` runs across spaces, `&&` and `;`, so a hand-edited compound command is removed together with the user's own part. Any other `.../skills/snapshot/hook.js`, such as a project's or another tool's, is removed too. Needs an unusual entry, and a first-time backup does hold it. | Removed: `node ~/my-logger.js && node ~/.claude/skills/snapshot/hook.js`; `node wrap.js /h/.claude/skills/snapshot/hook.js`; `node "/work/team/skills/snapshot/hook.js"`; `node "$CLAUDE_PROJECT_DIR/.claude/skills/snapshot/hook.js"`. The settings became `{}` and the output said only "Removed version 1's hooks". | Accept one path argument only: quoted without `"`, or unquoted without spaces or `;&\|<>`. Require `.claude/skills/snapshot/hook.js` below the home folder (also `~`, `$HOME`, `%USERPROFILE%`, `/c/...`), not `$CLAUDE_PROJECT_DIR`. Add these strings as must-stay tests. | CONFIRMED |
| I-2 | MEDIUM | install-hook.js:103-108 | **A backup cut short is kept for good and reported as the backup.** If the disk fills or the process dies while the backup is written, the partial file stays. The next run sees EEXIST, treats it as "the older, better one", changes the settings and prints its path. | Full disk after 10 bytes: the rerun printed `Removed ... Backup: ...` and the backup held `{"hooks":{`. SIGKILL at the same step: a 5-byte backup after the rerun. | Write the backup to a temporary name, then move it into place without overwriting (`linkSync`, then unlink). Delete the temporary file on error. | CONFIRMED |
| I-3 | MEDIUM | install-hook.js:105-108, 148 | **"Backup:" can point to a file that isn't a backup of what was just changed.** After going back to version 1 and upgrading again, or after a run that stopped with "it changed while this ran", the old backup stays and the current settings are not saved anywhere. Restoring it loses later edits. | With an existing `.bak` containing `OLD`, the output is `Removed ... Backup: <that file>`. The test at "an existing backup is never overwritten" fixes this behaviour but not the message. | If a backup exists and differs, write `.snapshot-v1.2.bak` and so on, and print that name. At the least, say that the backup is from an earlier run. | CONFIRMED |
| I-4 | MEDIUM | install-hook.js:116, 105, 132 | **Bytes that aren't valid UTF-8 are destroyed in both the settings and the backup.** The file is decoded with replacement characters, and the backup is written from the decoded text. | `caf\xe9` (Latin-1) became `caf\xef\xbf\xbd` in `settings.json` and in the `.bak`. | Read a Buffer. If it isn't valid UTF-8 (`new TextDecoder("utf-8", { fatal: true })`), report "unreadable" and leave the file. Write the backup from the Buffer. | CONFIRMED |
| I-5 | MEDIUM | install-hook.js:183-190 | **Uninstalling from a clone or second copy says the hooks are off while they are still on.** Only the plugin files next to the script are removed, but the message speaks for Snapshot as a whole. | `node clone/install-hook.js --uninstall` printed "Snapshot's hooks are off for new sessions"; the real `claude plugin list` then showed `snapshot@skills-dir ... loaded` from `~/.claude/skills/snapshot`. | After removing the files, check whether another folder is still listed. If so, name it and give its uninstall command. Otherwise say "removed from this folder". | CONFIRMED |
| I-6 | MEDIUM | install-hook.js:155-176 | **Installing from a clone reports "automatic saving is OFF" when it is on, and gives three wrong causes.** The real cause, a different folder, is never mentioned. It also leaves `.claude-plugin/` and `hooks/` in the clone. | Run from `clone/` while the installed copy was loaded: "did not load ... automatic saving is OFF", then too old / switched off / organisation. | Return the listed `installPath` as its own answer: "Claude Code loads Snapshot from X, not from this folder". If the folder isn't under a skills folder, say so before writing files. | CONFIRMED |
| I-7 | MEDIUM | install-hook.js:159-164 | **With `CLAUDE_CONFIG_DIR` set and a linked folder, a working install is reported as OFF and the upgrade stops.** Node resolves links in `__dirname`, but `own` is compared as plain text. The advice then is to copy the folder onto itself. On Windows a difference in letter case should do the same (not run). | `~/.claude` linked to a dotfiles folder with `CLAUDE_CONFIG_DIR=$HOME/.claude`: "won't see this folder. Automatic saving is OFF", while the real `claude plugin list` showed it loaded. Same with `skills/snapshot` linked to a clone. | Use `!isThisFolder(own)`. Add a test with a link. | CONFIRMED |
| I-8 | MEDIUM | install-hook.js:166-168 | **"Snapshot is on" is printed when hooks can't run or saving is switched off.** `claude plugin list` still reports the plugin as enabled when `disableAllHooks` is true (documented in hooks.md:796). The same is expected with managed `allowManagedHooksOnly`, which blocks plugin hooks (hooks.md:301; not run). `CLAUDE_SNAPSHOT=off` isn't considered either. | Real `claude`, settings `{"disableAllHooks":true}`: "Snapshot is on. New Claude Code sessions save where you are after every reply." Same with `{"env":{"CLAUDE_SNAPSHOT":"off"}}`. | The settings are already parsed: if `disableAllHooks` is true or `CLAUDE_SNAPSHOT` is `off` (settings or environment), say saving is off and why. Word the rest as "Claude Code loads Snapshot's hooks", and list the managed setting as a possible cause. | CONFIRMED |
| I-9 | MEDIUM | install-hook.js:56-70, 166 | **The minimum version, 2.1.339, is never checked.** The plan needs it because older versions can hand the Stop hook an earlier turn's reply. An older version that lists skills-folder plugins gets "Snapshot is on" and loses version 1's entries. | Neither `install-hook.js` nor `hook.js` contains a version check. An older Claude Code was not run. | Run `claude --version` as well. Below 2.1.339, say saving may record the wrong reply, tell the user to run `claude update`, and leave settings alone. | SUSPECTED |
| I-10 | MEDIUM | install-hook.js:34-43, 105 | **Under `sudo` with the user's HOME, the user can lose access to their own settings.** The renamed file belongs to root. If it was 600, Claude Code can no longer read it. The backup and plugin folders belong to root too. | Settings 600 owned by uid 65534, installer run as root: `settings.json` became `root 0600`, and reading it as 65534 gave "Permission denied". | When uid is 0, `chown` the new files to the original's owner. Or refuse to run when the settings belong to someone else. | CONFIRMED |
| I-11 | MEDIUM | test/install.test.js | **The main safety rules have no test that fails when they are broken.** Writing in place instead of renaming, dropping the "it changed" check, ignoring a failed backup, and a wrong script path in `hooks.json` all pass. The last one would ship an install that never saves. | Breaks M2, M3, M18 and M20 below survived. | Preload a small script that fails or edits at a chosen `fs` call, then check settings, backup and leftovers. Compare `hooks.json` in full, and run its command with `${CLAUDE_PLUGIN_ROOT}` filled in. | CONFIRMED |
| I-12 | LOW | install-hook.js:80-81 | Some hand-edited version 1 entries are missed, and nothing is said. They do nothing while version 2's `hook.js` exists, but fail at every session end once the folder is deleted as the uninstaller advises. | Not matched: `node '/h/.../hook.js'`, `/usr/bin/node "..."`, `"C:\Program Files\nodejs\node.exe" "..."`, and `... 2>/dev/null`. The `_source` marker is ignored. | Accept a full path to node and single quotes. If another command still mentions the file, print where it is and leave it. | CONFIRMED |
| I-13 | LOW | install-hook.js:130 | Rewriting the whole file changes unrelated values and layout. | `12345678901234567890` became `12345678901234567000`, `1e999` became `null`, the first of two duplicate keys was dropped, number-like keys moved, and one-line arrays were spread out. Mixed line endings all became CRLF. | Before writing, check that the numbers survive the round trip; if not, stop with "remove these entries by hand" and list them. Or cut out only the matched text. | CONFIRMED |
| I-14 | LOW | install-hook.js:85, 97 | If `hooks` or an event list has an unexpected shape, `delete` leaves a hole that is written as `null`. | `"hooks": [[v1],[mine]]` became `"hooks": [null,[...]]`. | Skip when `Array.isArray(settings.hooks)`. | CONFIRMED |
| I-15 | LOW | install-hook.js:131-132 | An edit made between the last check and the rename is lost, and the run reports success. The window is very short. | Another write injected just before the rename: `{"userEdit":true}` was replaced and "Removed" printed. 30 double runs left good settings every time. | Write the temporary file first, then compare, then rename at once. | CONFIRMED |
| I-16 | LOW | install-hook.js:35-42 | A killed run leaves `settings.json.<pid>.tmp`, a copy of the settings, and no later run removes it. | SIGKILL at steps 10 to 12: still there after a successful rerun. Settings were always whole, old or new. | Use a fixed temporary name opened with `wx`, and remove an old one at the start. | CONFIRMED |
| I-17 | LOW | install-hook.js:126-132 | A settings file the user made read-only is changed anyway, because the rename needs only folder rights. | Mode 444, no root override: "Removed version 1's hooks". | If `fs.accessSync(target, W_OK)` fails, report "could not change". | CONFIRMED |
| I-18 | LOW | install-hook.js:184-186 | If one plugin file can't be deleted, uninstall stops before cleaning the settings and exits 1. | `hooks/` at 555: `plugin.json` deleted, `hooks.json` and version 1's entries left. | Catch each deletion, clean the settings anyway, then list what is left. | CONFIRMED |
| I-19 | LOW | install-hook.js:67-69, 171-176 | Claude Code's own error is thrown away and three guesses are printed. A same-named installed plugin, a documented cause (loading.md:442), isn't among them. | Stand-in with `errors: ["name is already taken by an installed plugin"]`: that text is not shown. | Print `entry.errors`. Show "switched off" only when `enabled` is false. | CONFIRMED |
| I-20 | LOW | install-hook.js:63, 177-179 | A Claude Code too old for `--json` gets "could not be asked", with no hint to update. | Stand-in that prints "unknown option --json" and exits 1. | Add "If that command fails, run: claude update". Add this case to the tests; the plan lists "old". | CONFIRMED |
| I-21 | LOW | install-hook.js:111, 124, 144-147, 167, 186 | The look-only mode is dead code: `change` is always true and `"found"` is never used. | Both callers pass `true`. | Remove it, or use it to say that version 1's entries are still there when the hooks didn't load. | CONFIRMED |
| I-22 | LOW | test/install.test.js | Smaller test gaps. | Survivors M1, M7 to M12, M14 to M16, M19, M21, M22 and M24 to M26 below. | Table test for `isVersion1` (Windows paths, `node.exe`, letter case, `args`, look-alikes); odd shapes (`null` group, non-array event); one run with version 1 entries in both settings files; a stand-in that prints a good list but exits 1; `hook.js` missing gives exit 1; a rename that fails; no "did not load" text after the CLAUDE_CONFIG_DIR message. | CONFIRMED |

## Code breaks (28 tried, 8 caught, 20 not noticed)

| Break | Noticed |
|---|---|
| M1 temporary file not cleaned up | no |
| M2 settings written in place, no rename | no |
| M3 "it changed while this ran" check removed | no |
| M4 `enabled` not checked | yes |
| M5 `errors` ignored | yes |
| M6 folder not compared | yes |
| M7 exit code of `claude` ignored | no |
| M8 entries with `args` also treated as version 1 | no |
| M9 pattern accepts anything after `skills/snapshot/` | no |
| M10 pattern is case-sensitive | no |
| M11 pattern without backslashes | no on Linux; the Windows CI run should notice |
| M12 `node.exe` not matched | no |
| M13 the user's own empty groups dropped | yes |
| M14 only `~/.claude/settings.json` cleaned | no |
| M15 only the `CLAUDE_CONFIG_DIR` settings cleaned | no |
| M16 missing `hook.js` not reported | no |
| M17 backup readable by everyone | yes |
| M18 failed backup ignored | no |
| M19 failure exits 0 | no |
| M20 wrong script name in `hooks.json` | no |
| M21 hook timeout 500 instead of 5 | no |
| M22 `claude` not started from the home folder | no |
| M23 uninstall skips the settings | yes |
| M24 CLAUDE_CONFIG_DIR message printed, but the run goes on | no |
| M25 `null` group guard removed | no |
| M26 non-array event guard removed | no |
| M27 settings link not followed | yes |
| M28 problems not printed after "Snapshot is on" | yes |

## Answers (2026-12-30)

All 22 findings were accepted, and each has a test named by its number, except where noted.

| Finding | What changed |
|---|---|
| I-1, I-12 | An entry must be node plus exactly one path: `hook.js` in this user's own skills folder. Any other hook that mentions the file stays, and the user is told |
| I-2, I-3, I-4 | Backups are written under a temporary name first, from the original bytes, and get a new number instead of reusing an older backup. Text that isn't valid UTF-8 is left alone |
| I-5, I-6, I-7 | It checks first where it is. A copy that isn't installed changes nothing. Links count as the same folder |
| I-8, I-9 | "On" is printed only if nothing switches saving off, and only for Claude Code 2.1.339 or later |
| I-10 | It refuses to run as root in another user's home folder |
| I-11, I-22 | Failures are injected at single steps. 19 of the reviewer's breaks were tried again on the new code: 16 were noticed, and tests were added for the other 3 |
| I-13 | A file with very large numbers or repeated keys is left alone. Changes of layout only are accepted, because Claude Code rewrites this file too |
| I-14 to I-18, I-20 | As suggested |
| I-19 | Claude Code's own reason is shown. Guesses are printed only when it gives none |
| I-21 | Removed |

Also found by CI on Windows: when `claude` doesn't answer, everything it started is stopped too.
