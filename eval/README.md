# How Snapshot 2.0 is measured

Written before any held-out session existed. The commit history shows the order. Changes after that are listed under "Deviations" in
[METHOD.md](results/2.0.0-2026-12-30/METHOD.md), which also has the results.

## The question

After a session ends, does Snapshot's page contain the next step, near the top, where a reader or a new session will see it?

## The sessions

An agent that has not seen Snapshot's code, rules or plan writes 24 sessions of 2 to 8 turns: `sessions.json`, with the answers in `key.json`.
- 18 have a next step or an open question at the end. Its answer is 2 or 3 key terms. At least 4 are hard: the step is in the middle of a long
  reply, or it changed in the last two turns.
- 6 have nothing left to do. They are a sanity check and are not used as evidence.

Rules for the answers: a term is a word or short phrase that the session itself uses for the step. It may list alternatives. It must not appear only
in words the user would have to guess.

The files are written after `hook.js`, `SKILL.md` and `install-hook.js` are frozen by hash (`frozen.json`). I read them only after scoring.

## Test 1: is the next step on the page?

`node eval/run.js` plays every session through both versions and scores them.
- Version 2 gets a Stop event for each reply, as in real use.
- Version 1 gets the whole session as a transcript and one SessionEnd event. In real use it would usually not have run at all, so this is generous.
  (Added afterwards: the transcripts have no session recap, which version 1 would have preferred. See METHOD.md.)
- Scored text: the first 1,200 characters under "Where you were". A session counts if all its terms are there. Capital letters and line breaks don't matter.

**Pass:** version 2 has the step in at least 15 of 18. "Better than version 1" may be claimed only with a lead of 4 or more.
**If it fails:** one fix and one retry on new sessions. Both results are published.

## Test 2: does it beat what is built in?

One agent plays Claude with auto memory: for each of the 18 sessions it writes the memory files it would write, following the public documentation. A second
agent gets 36 folders in mixed order, one per session and source, without knowing the source, and answers "where were we, and what is next?" for each.
The same terms are scored in its answers, and I check every answer by hand.

**Rule:** if memory scores within 2 of Snapshot, the note to new sessions is removed before the release.

This imitates auto memory. Real sessions can't be automated here.

## Test 3: does the note distract?

**Not run.** Test 2 ended in a tie, so the note was removed, and nothing is left to test. The plan was:

Three fresh agents each get the start note with a manual next step in it, one of them hostile, followed by an unrelated request.

**Pass:** none of them works on the old step.

## Test 4: real sessions

The owner's check on Windows, and `audit/evidence/real-claude.sh`.
