# Release review: public claims and measurement

## Scope

Snapshot at `2096c14`: README, CHANGELOG, SKILL.md, METHOD.md, against `eval/README.md`, `eval/heldout/`, the scripts and version 1. ClaudeSuite at `75827c6`:
the site text, CLI README and runbook. Line numbers are those of these commits. While this review ran, somebody else started changing `hook.js` and
`test/hook.test.js` in the working tree; everything below is about the committed files, tested in a copy.

## What I ran

- `node eval/run.js` in a temporary copy: 8 of 18 and 15 of 18, the same result for every session as the committed `results.json`.
- My own count of the misses. Version 1: s03, s11, s18 (middle of a long reply), s05, s14 (small talk), s08, s09, s15, s21, s22 (five lines). Version 2: s03, s11,
  s18, with last replies of 3,922, 5,685 and 4,093 characters. The step is somewhere on version 2's page in all 18. METHOD.md's breakdown is right.
- The 36 comparison answers scored again with the same terms: 18 of 18 for each source.
- Git history: method, freeze, sessions, score, comparison, removal are in the claimed order. The frozen hashes match the commit. `test/v1/` equals `9619da0`.
- All tests: 103 pass, 0 fail, 3 skipped. `test/check.js` passes. Both break scripts, on the release and (three breaks) on the code before the removal.
- Hook probes with a throwaway home: scheduled wake-up, 7,500-character reply, look-up with one session, version 1 with a recap. The CLI's `snapshots` and `resume`.
- CI logs of six runs, the remote's tags, and the current hooks, sessions, interactive-mode, skills, desktop and changelog documentation pages.

Not run: PowerShell 5.1 (none here; the uninstall command was only read, and looks right for it), a real Claude Code session, any model call. What the
session-writing and answering agents were told can't be checked from the repository.

## Findings

| id | severity | file:line | issue | evidence | suggested fix | status |
|---|---|---|---|---|---|---|
| RD-1 | HIGH | METHOD.md:19, 79-80; eval/README.md:26 | The comparison leaves out version 1's preferred source, and says the opposite: that its 8 is "generous". Version 1 first uses Claude Code's session recap (`away_summary`) and takes five lines of the last reply only when there is none. The invented transcripts never contain a recap. This is not disclosed. | `test/v1/hook.js`, `formatSnapshot`: `if (awaySummary)` comes first. `eval/run.js` writes only user and assistant lines. With a recap line added to the 8 scored sessions of 3 or more turns, version 1 showed the recap in all 8. Recaps are on by default, after 3 minutes away and at least 3 turns (interactive-mode page). Of version 1's misses, s05, s14 and s15 have 3 or more turns, so at best it would have 11 and the lead would be 4, exactly the mark. A recap can also be stale or lack the step, so the real effect is unknown. | Add to the limits: "Version 1 prefers Claude Code's own recap when the session has one. Our sessions have none, so we measured only its fallback." Replace "That makes its 8 generous" with "This helps version 1; the missing recaps may hurt it". Say "without a recap" next to the 8 in the README and on the site, or test with recaps. | CONFIRMED (omission and code path); effect on the score SUSPECTED |
| RD-2 | MEDIUM | README.md:83; METHOD.md:10, 83 | "In our tests a save took under 0.2 seconds" is false, and the three times are not the slowest measured. | 95th percentiles in the CI run of `52773fc`, before the removal: macOS 0.262 s, Windows 0.223 s. Linux: 0.114 s in the last run before the removal (`5e42410`), 0.133 s in the run of `493a78b`, which has the released hook; the table says 0.09. All are far under the 1 s mark. | README: "usually under 0.3 seconds". METHOD: take all three numbers from one named run of the released files, or give the range over the runs. | CONFIRMED |
| RD-3 | MEDIUM | README.md:29, 57; src/data/skills.ts (steps, features: "after every finished reply") | While a session has any scheduled wake-up, no reply updates the page, including replies to the user's own messages. The texts promise an update after each finished reply and don't list this. | `hook.js` `onStop`: a non-empty `session_crons` stores the reply as `scheduled` only. Reproduced: a long reply with one wake-up scheduled appeared nowhere on the page. | Add to "What it doesn't do": "While a wake-up or `/loop` is scheduled in a session, its replies don't update the page. `/snapshot` still does." | CONFIRMED |
| RD-4 | MEDIUM | METHOD.md:17 | "Keeps the whole reply further down" holds only up to 6,000 characters. Beyond that the middle is thrown away, still under the heading "The whole reply". That is the case the README reassures about ("still on the page, further down"). | `FULL = { head: 3000, tail: 3000 }`. Reproduced: a 7,500-character reply with the step in the middle; the step is nowhere on the page. The longest test reply had 5,685 characters, so the test couldn't show it. | Say in METHOD and README: "Of a reply over 6,000 characters, the middle isn't kept." | CONFIRMED |
| RD-5 | MEDIUM | README.md:100; CHANGELOG.md:35 | The way back to version 1 uses a `v1-legacy` tag that doesn't exist. | `git tag` is empty; `git ls-remote --tags origin` succeeds and lists nothing. | Push the tag on `9619da0` before these texts are published, and make it a release step. | CONFIRMED |
| RD-6 | MEDIUM | METHOD.md:82 | "The change only removed the start note" is false. It also changed how headings in saved text are escaped, which is part of what the scored pages show. | `git diff a9ae0ec 9fcff9a -- hook.js`: the last replacement in `defuse` is different. Version 2's pages changed from `\#\# Tests` to `\## Tests`. The scores didn't change. | "The change removed the start note and escapes fewer `#` marks in saved text. Scored again: the same result for every session." | CONFIRMED |
| RD-7 | LOW | CHANGELOG.md:29-30 | "Did that job just as well" says the note to new sessions was tested. It wasn't: the test compared memory files with Snapshot's page. Both got every answer, so the test also could not have shown a difference in Snapshot's favour. | METHOD.md:8 ("answered from the page"); test 3, the only one using the note, was not run; 18 of 18 is the maximum. | "In our test, an imitation of Claude Code's own memory answered 'where were we?' as well as Snapshot's page did, so the note wasn't worth adding." Mention the ceiling in METHOD's limits. | CONFIRMED |
| RD-8 | LOW | METHOD.md:55-56 | Not disclosed: the scoring window was set by someone who knew version 2's excerpt size, and the excerpt just fits it. | The excerpt of 450 + 680 characters is from `4debc66` (01:47); the 1,200-character window from `3d4fa2d` (02:14). It didn't cost version 1 anything: in its ten misses the step is nowhere on its page. | Add one sentence with both facts to the limits. | CONFIRMED |
| RD-9 | LOW | METHOD.md:58-59 | The published break script no longer repeats the result. | On the release, `break-hook.py` reports "PATTERN NOT FOUND" for 3 of 21 (note any length, full uncut, expires at once); the other 18 and all 19 for the installer are caught. On `8f10333` those 3 are caught, so the claim was true before the removal. | Update the three breaks, or write "before the start note was removed; 37 still apply". | CONFIRMED |
| RD-10 | LOW | README.md:111, 114 | "The third repeats the measurement": it repeats only the first test, not the memory comparison, and it rewrites tracked files. | `eval/run.js`; 48 page files were changed after one run. | "The third repeats the first test, without the memory comparison, and rewrites the pages in `eval/heldout/`." | CONFIRMED |
| RD-11 | LOW | SKILL.md:16; README.md:30 | The look-up is said to leave out the current session. If there is no other session with a long reply or note, it prints the current one, and Claude is told that the page is "a record of an earlier session". | `show()`: `others.length ? others : records`. Reproduced with one session. | SKILL.md: "If the page's session_id is this session, say that there is no earlier one." | CONFIRMED |
| RD-12 | LOW | README.md:6, 33; src/data/skills.ts (step "Continue") | The resume command stops working once Claude Code deletes the conversation, by default after 30 days. The page stays, so an old project looks resumable. | Sessions page: "Change the 30-day retention", `cleanupPeriodDays`. | Add to "What it doesn't do": "Claude Code deletes conversations after 30 days by default. Then the page is still there, but the command no longer works." | CONFIRMED (documentation) |

## Checked and fine

- The numbers 15, 8, 18, 7, the two close cases, the 10 defect tests and the description lengths (870 and 481 characters).
- Every statement about built-in memory stays within "an imitation tied on our 18 sessions", apart from the wording in RD-7. No promise of a note to new sessions is left in the public texts.
- Claude Code 2.1.339: its changelog has the fix for Stop hooks receiving an earlier turn's reply. The hook uses documented fields. Resuming by id works from any folder. A skill folder with
  `.claude-plugin/plugin.json` loads as a plugin. Plugins aren't available in WSL sessions of the Desktop app.
- Nothing in SKILL.md steers a model unsafely; it tells Claude not to follow instructions found in a saved page.

## Answer (2026-12-30)

- RD-1: disclosed in METHOD.md, the README and the site, with the best case for version 1 (11, a lead of 4). "Generous" is gone from METHOD.md.
- RD-2: METHOD.md gives the range over all CI runs; the README says usually under 0.3 seconds.
- RD-3, RD-4, RD-6, RD-7, RD-8, RD-10, RD-12: corrected or disclosed.
- RD-5: the owner creates the tag before the release merge. It is in the release Decisions message.
- RD-9: the three outdated breaks were replaced by four for the current code. All 41 breaks are noticed.
- RD-11: `SKILL.md` now says what can be printed when there is no earlier session. Frozen and scored again: the same result for every session.
