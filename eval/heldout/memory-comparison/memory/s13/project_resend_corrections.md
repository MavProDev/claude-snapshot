---
name: Resending corrections
description: Open question whether to add a --resend option or always change the subject when sending a correction
type: project
---

`send_all.py` skips parents who already got a mail with the same subject. So a corrected mail with an unchanged subject would reach nobody.

Asked, not yet answered by the user:
- add an option `--resend` that ignores the log one time, or
- always change the subject, for example by adding "(correction)"; then no code change is needed.

Normal sending is ready. If the user says a correction was not sent, this is the likely reason.
