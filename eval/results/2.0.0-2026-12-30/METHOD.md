# How Snapshot 2.0 was measured, and what came out

## Result

| Test | Version 2 | Compared with | Pass mark, set in advance |
|---|---|---|---|
| Is the next step near the top of the page? 18 invented sessions | **15 of 18** | version 1: 8 of 18, without session recaps (see below) | at least 15; "better than version 1" needs a lead of 4 |
| "Where were we, and what is next?" answered from the page | 18 of 18 | an imitation of Claude Code's auto memory: 18 of 18 | a lead of more than 2, or the note to new sessions goes |
| Behaviour: saving, upgrading, uninstalling, secrets, damaged input | all tests pass | version 1's defects are shown by 10 tests | every test |
| Time one save takes, 95th percentile of 50, in CI | Linux 0.06 to 0.13 s, macOS 0.12 to 0.26 s, Windows 0.19 to 0.22 s | not measured for version 1 | under 1 s |

## Reading it

- Version 2 puts the next step near the top more often than version 1: 15 against 8. In 7 sessions only version 2 had it, and in none only version 1.
- **Version 1 could have done better with recaps.** Claude Code can write a one-line recap after you have been away for a few minutes, in sessions of three turns or
  more. Version 1 used that recap when there was one. Our sessions have none. Three of its misses are long enough to have had one, so with good
  recaps it could have reached 11, and the lead would be 4, exactly the mark. We didn't test that.
- 15 is exactly the pass mark. One more miss would have failed.
- **All three misses have the same cause.** Claude's reply was very long (3,900 to 5,700 characters) and the step was in the middle of it. Version 2 shows the
  first 450 and the last 680 characters at the top and keeps the reply further down, whole up to 6,000 characters. Beyond that the middle is dropped. The longest here had 5,685, so in all 18 sessions the step is on the page, but in
  these three you have to scroll.
- Version 1 missed the same three. It missed two more because the last reply was small talk ("Enjoy your lunch!"), and five because it keeps only the first
  five lines of a reply.
- Part of the gain is simply that version 2 shows more text than those five lines.
- **Snapshot did not beat the imitation of auto memory.** They tied. The rule written before the test said that in that case the note to new
  sessions goes, so it was removed before the release. If you only want Claude to know where you were, its own memory may already do that.

## What ran

| What | Commit |
|---|---|
| Method and pass marks | `3d4fa2d` |
| Installed files frozen by hash | `a9ae0ec` |
| The 24 sessions and their answers added | `0bb6369` |
| First score: 15 against 8 | `a426854` |
| Comparison with memory: 18 against 18 | `8f10333` |
| Start note removed, files frozen again, scored again: the same result for every session | `9fcff9a` |
| Fixes from the release review, frozen again, scored again: the same result for every session | `0933db6`; `SKILL.md` in the commit after it |

The released files, by sha256 (`eval/frozen.json`; `test/frozen.test.js` fails if one changes):

| File | sha256 |
|---|---|
| `SKILL.md` | `07737d27005a1577a731cc691b0c46ba0eefe11cb928a0c43a170c37ae635f87` |
| `hook.js` | `1ba9600ec023001565f864da9e3529acdee3ed61597f05fe07052604ec0f5e84` |
| `install-hook.js` | `09aa43076aca41027c40750bdd80eec01a290a614e49e10a1fe841582258bfc2` |

Version 1 is the last commit before this work, `9619da0`; its scripts are in `test/v1/`.

## Isolation and blinding

- The sessions were written by an agent that was told not to look at Snapshot's code, rules or plan. That is an instruction, not a lock.
- The files were frozen before the sessions existed.
- For the memory comparison, one agent wrote the memory files, following the public documentation. Another agent answered from 36 folders in mixed order
  (18 sessions, two sources) and wasn't told which source was which. The two kinds of file look different, so it could have guessed.

## Harness

`node eval/run.js` repeats the first test in a few seconds, without a model. It plays each session through the real `hook.js` of both versions and looks for
the 2 or 3 key terms of the next step in the first 1,200 characters under "Where you were". `test/eval.test.js` checks the scoring.

The behaviour tests were tested too: the code was broken on purpose in 22 places in the hook and 19 in the installer (`eval/tools/`). Tests were added for
the breaks that no test noticed at first; now all 41 are noticed.

## Files

- `eval/README.md`: the method as written beforehand.
- `eval/heldout/`: sessions, answers, both versions' pages, `results.json`.
- `eval/heldout/memory-comparison/`: memory files, answers, and `map.json`, which says which answer came from which source.

## Hand adjudication

- All 36 answers of the memory comparison were read. The scores were kept.
- The ten misses of version 1 and the three of version 2 were read. All were kept. Two are close: for `s21`, version 1's page says how far the translation is but
  not where to continue; for `s22` it names one of the two options to choose from. If both counted, version 1 would have 10, and the lead would be 5.

## Deviations and limits

- **Memory was imitated.** Real sessions can't be automated here. The imitation may have done better than the real feature, which doesn't save something in
  every session, or worse.
- **Small and invented.** One author wrote all the sessions and their key terms. Real work may look different.
- One run per version: the hooks contain no model, so a repeat gives the same page.
- Version 1 was allowed to run at the end of every session. In real use it usually didn't, because it was connected to one exit reason only.
- Test 3 of the method, whether the start note distracts, was not run. The note no longer exists.
- The installed files changed twice after the sessions had been scored. First the start note was removed, and headings in saved text were escaped in a more readable
  way. Then the release review's findings were fixed: which folder a look-up or note belongs to, and hiding passwords. Each time all sessions were
  scored again, with the same result.
- The 1,200-character window was chosen when version 2 already showed at most 1,130. It cost version 1 nothing: in its ten misses the step is nowhere on its page.
- Both sources in the memory comparison got every session right, so that test can't tell which is better on harder ones. It used Snapshot's page, not the start note.
- The times are the range over all CI runs of the hook, with 10, 1,000 and 20,000 files. CI machines vary, and every run repeats the test.
- **Cost.** A save uses no model and adds nothing to the conversation. What Claude always sees of the skill, its description, went from about 900 to about 500
  characters. How often a version asks the user something was not counted; neither is written to ask.
- **Not tested:** the hook in a real Windows session (CI on Windows runs the scripts, not Claude Code), the Desktop app, VS Code, and whether Snapshot
  saves anyone time.
