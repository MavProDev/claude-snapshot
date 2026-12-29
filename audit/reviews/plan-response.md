# Answers to the plan reviews (2026-12-29)

Every finding was checked against the quoted source or the reproduction. None was rejected as false. "Plan" means revision 2.

| Finding | Answer |
|---|---|
| D-1, D-7, F-13 | Accepted. Matched by command; removed only once the plugin is seen loaded. Audit H8 |
| D-2 | Accepted as documentation only: "delete the folder first". Extra code for a rare case isn't worth it. If we ever roll back, the rollback release must clear the generated files |
| D-3, F-2, F-15 | Accepted. Pick one route; both the installer and the plugin warn |
| D-4, D-25, F-5 | Accepted by removing the cause: saves run in the foreground |
| D-5, D-20 | Accepted. Substantial-reply rule, manual note plus later replies, multi-turn cases, fixed length when scoring |
| D-6, F-9 | Accepted. Folder check, hash on a clash. Audit H9 |
| D-8, F-4 | Accepted. `sdk-` runs are skipped; one real `-p` run is in the owner's check |
| D-9, F-1 | Accepted. The claim is gone; the request is saved first. StopFailure is ignored |
| D-10 | Accepted. `${CLAUDE_SKILL_DIR}` in `SKILL.md` |
| D-11 | Accepted in part. Backup, re-read, rename at the real target. Not a text edit: Claude Code rewrites this file itself, so equal values and indentation are enough. DC3 reworded |
| D-12, F-10 | Accepted. Resume command first, fences defused. Audit M13 |
| D-13 | Accepted. Hash goes in front |
| D-14 | Accepted. Notes come only from version 2 records; the old tree is made owner-only |
| D-15 | Accepted. Redact first, every field |
| D-16 | Accepted in part. Factual wording. A repeated note is limited by the short-reply rule and the length; not separately detected |
| D-17 | Accepted. The note mentions other recent sessions |
| D-18, F-8 | Accepted. Decided in section 7 |
| D-19 | Accepted. One switch |
| D-21 | Accepted. Pass rules, hidden marking, the owner's local check is the main evidence. One reader per version |
| D-22 | Accepted. One second for git in total; repository size is what varies |
| D-23 | Accepted. No `cd` when the name has a quote mark on Windows |
| D-24 | Accepted. `--uninstall` removes the generated files |
| D-26 | Accepted. Manual notes stay 90 days |
| D-27, F-7 | Accepted. Section 7, worktrees |
| D-28 | Accepted. Installer split from the hook; a claim list for DC9; the seeded-line test stays, because the program standard asks for it |
| F-3, F-17, F-19 to F-23 | Accepted. Audit and research corrected |
| F-6, F-11, F-12, F-14, F-16, F-18 | Accepted. Research and plan corrected |

## Second pass (`plan-pass2.md`), answered in revision 3

| Finding | Answer |
|---|---|
| P-1, P-2, P-9, P-11 | Accepted. The UserPromptSubmit hook is dropped, which was the cause. P-1 also applied to replies: a session needs one long reply to take over `latest.md`. Silence and exit 0 are now in DC1 |
| P-3 | Accepted. Half a second for `git`; separate limit when it hangs |
| P-4 | Accepted. The check runs both ways |
| P-5 | Accepted, with the reviewer's rule: newest first, 200 characters |
| P-6, P-7 | Accepted. `--json`, stand-in tests, plain last line |
| P-8 | Accepted. Folder as an argument, quoted text |
| P-10 | Accepted. Pending work is named; open questions are a stated limit, with no extra hook |
| P-12 | Accepted. Reply first, then `git`; the claim is gone |
| P-13 | Accepted. Real paths; the clash case is described correctly |
| P-14 | Accepted. Key terms, one retry, both results published |
| P-15 | Accepted as a known gap |
| P-16 | Accepted. All three cut; the reader test is for version 2 only |

This replaces the answers to D-5, D-9/F-1, D-17 and D-26 above.

## Closing check, answered in revision 4

P-17 to P-21: all accepted, with the reviewer's own fixes. P-17 (a later short session left no trace) was the one HIGH. These last edits were
not reviewed again; each becomes a DC2 or DC3 test in PR 2 or PR 3. "Can hardly fail" for the six empty sessions: kept as a sanity check only.

## The orchestrator's independent check, answered in revision 5

Its numbers are its own, not those of the first review above. I re-read the docs behind each new platform fact.

| Item | Answer |
|---|---|
| D-2 pointer note | Accepted. `full` is opt-in. Hostile-breadcrumb test in DC4. Side effect noted: reading a file outside the project may ask for permission |
| D-1, D-3 pitch and baseline | Pitch accepted. The dialog that can look up the previous conversation is offered on some plans, for some conversations. Baseline **changed**: auto memory is imitated by an agent, because real sessions can't be automated here. The drop rule is accepted as given |
| D-1, D-3 unrelated prompts | **Changed**: 3 live runs, not 6 to 8. The default note carries no reply text, which a test proves for free; only a manual note can distract. Each live run costs about 90,000 tokens. Hard cases: 4 |
| D-10, F1 surfaces | Accepted |
| D-7, F2 one route | Accepted. The generated plugin files then exist only in the installer |
| D-9, F5 no cloud session, spend | Accepted. The total is about 1 million, with a stop at 1.2 |
| D-5 note through a file | Accepted |
| D-4 failure table, backup | Accepted |
| F3 three causes | Accepted |
| D-6 scheduled wake-ups | Accepted. The rule and its cost are stated |
| D-8 one rule | Accepted. It replaces the takeover, 14-day and 400-character rules |
| F4 version | Accepted as the floor |
| F6 Esc | Accepted |
| D-11 name | Accepted |
| D-12 two saves at once | Accepted as a test and a second look after writing; no lock. The hanging `git` stand-in on Windows is a real program, not a shell trick |

Nothing was declined outright.
