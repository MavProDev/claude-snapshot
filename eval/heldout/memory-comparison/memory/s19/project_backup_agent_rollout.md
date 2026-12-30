---
name: Backup agent rollout
description: Backup agent runs on 11 of 12 file servers; fs07 waits for a decision on 41 GB of crash dumps
type: project
---

The `backup_agent` role is applied and reporting on all file servers except `fs07`.

`fs07` failed because its root filesystem is 100% full: `/var/crash` holds 41 GB of kernel dumps from March. They were not deleted, since someone may still need them for analysis.

**Waiting on the user:** say the dumps can go, or move them. Then run the role on `fs07` again. Until then `fs07` has no backups from this agent.
