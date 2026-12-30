# Release review: second pass

**Scope:** `modernize/snapshot-pr4-measure` at `5322dc9`. The changes to `hook.js`, `SKILL.md` and the tests since `2096c14`; `README.md`, `CHANGELOG.md`, `METHOD.md`;
the Snapshot entry in `src/data/skills.ts` on ClaudeSuite's `modernize/snapshot-2-site`. The answers in `release-code.md` and `release-claims.md` were compared with these.

**What was run** (Linux, throwaway home folders, no model calls)
- `node --test test/*.test.js`: 110 tests, 107 passed, 0 failed, 3 skipped. The sha256 values of the three files match METHOD.md.
- Look-up and `--manual` from: a session in two folders, folders below a page with and without `.git` between, a folder with only scheduled replies, a session with only its own page,
  automatic saving off with the shell in a subfolder. Version 1 pages were tested only through the suite's RC-2/RC-3 test.
- `hideSecrets`, before and after the change, on about 60 secrets and ordinary lines.
- 76 hostile texts of 40,000 characters (19 patterns, 4 forms): the slowest took under 5 ms.
- **Not run:** Windows, macOS, a live session, the installer, the 41 deliberate breaks, `eval/run.js`.

| id | severity | file:line | issue | evidence | suggested fix | status |
|---|---|---|---|---|---|---|
| RP-1 | MEDIUM | hook.js:383-389 | **A `/snapshot` note can land in a subfolder's page, where the project's next "where was I?" doesn't find it.** This comes from the RC-1 fix: a session with no saved reply now uses the shell's folder as it is. It matters when the shell has moved to a subfolder and nothing was saved yet: always with `CLAUDE_SNAPSHOT=off`, otherwise only in the first turn. README and SKILL.md say `/snapshot` still works when saving is off. | `off/` has a page. A session without a record runs `--manual` in `off/sub`: "Snapshot saved: ...-off-sub/latest.md". A new session's `--show` in `off/` prints the old page, without a word about the note. Before the fix it went to `off/`. | Have SKILL.md tell Claude to run the save from the folder where the session started, or at least let `--manual` print the project name and say when a folder above has a page. | CONFIRMED (script; not in a live session) |
| RP-2 | LOW | hook.js:39 | **A quoted password that starts with a space is no longer hidden.** New since `2096c14`. | `PASSWORD=" abcd1234"`: before `PASSWORD="[hidden]"`, now unchanged. | Allow a leading space when the same quote mark closes the value on that line. | CONFIRMED |
| RP-3 | LOW | hook.js:40, 63 | **Ordinary settings after a comma or semicolon are now hidden too.** The value runs to the next space, so the checks for harmless values and `max_tokens` no longer match. New since `2096c14`. | `max_tokens=4096,temperature=0.2` becomes `max_tokens=[hidden]`; `connect(password=None,user=1)` becomes `connect(password=[hidden]`. Both were kept before. | Also test the part before the first `,` or `;`: if that is harmless or a plain token count, keep the text. | CONFIRMED |
| RP-4 | LOW | hook.js:35, 38-40 | **RC-4's answer holds for its own examples, but near variants still reach the page in part or whole.** These did so before as well, and the README says that hiding is best effort. | `"password": "abcd\"efgh1234"` leaves `efgh1234`; `password: ab,cdef1234` and `PASSWORD = ab,cdef1234` are unchanged; `https://u:p@ss/1234@host` leaves `ss/1234`. | Let a quoted value contain a backslash followed by its quote mark. The rest can stay as a known limit. | CONFIRMED |
| RP-5 | LOW | hook.js:391-397 | **A folder above that has only scheduled replies hides a page further up.** The code stops at the first folder with an owner, although its comment says "that has a page". | Page in `w/`, only a scheduled reply in `w/x/y/`: `--show` in `w/x/y/z` prints "No snapshot for this folder yet." From `w/x/y` itself the page of `w/` is shown. | Continue upwards while `pageOf` gives nothing. | CONFIRMED |

**Earlier answers:** RC-1 (notes don't go to a folder above), RC-2 and RC-3 hold. RC-4 holds in part, see RP-4. RP-1 is a side effect of the RC-1 fix.

**Texts:** no new false or contradictory statement found in the four texts, apart from what RP-1 says about "`/snapshot` still works". The `v1-legacy` tag that README and CHANGELOG
name still doesn't exist locally; that is RD-5, already planned as a step before the release. Nothing in `SKILL.md` steers a model unsafely.

## Answer (2026-12-30)

- RP-1: the script can't know where the session started if nothing was saved yet, so it no longer decides silently. It names the folder it saved for and any
  folder above with a page. `SKILL.md` says to run it from the folder where the session started.
- RP-2, RP-3, RP-5: fixed, each with a test that failed before.
- RP-4: recorded as a known limit. The forms are rare, they leaked before as well, and the README says that hiding is best effort.
- No third pass: this one found nothing of high severity.
