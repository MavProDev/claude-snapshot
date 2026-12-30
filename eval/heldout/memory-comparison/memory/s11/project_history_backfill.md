---
name: Ride history backfill
description: Loader bugs are fixed for new loads only; 26 months of history are still wrong and the backfill has not been started
type: project
---

The four daily-total bugs are fixed on the branch `fix-daily-totals`, but only for days loaded from then on. The warehouse still holds wrong rows for the previous 26 months.

**Next:** backfill from the archived CSVs with `python -m loader backfill`, which has only been tried on the sample week. Proposed approach: month by month into a shadow table `rides_rebuilt`, compare monthly totals, then swap tables. Estimated five hours of loading.

**Not started because** it reads from the archive bucket and Claude wanted the user to know first. The user has not yet given a go-ahead.

Until it is done, in old data:
- Not usable: rides per day, rides per hour (shifted one or two hours; the real evening peak is 18:00 all year)
- Revenue per month is about 0.6% too low
- Usable: rides per month (within 0.5%), distance, duration, refund counts; rides per week roughly (within 1.5%)
