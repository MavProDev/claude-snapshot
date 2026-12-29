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
