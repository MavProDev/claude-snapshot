---
name: SyncWorker scope left to user
description: User is replacing GlobalScope in syncNow() themselves as a learning exercise; review it, don't fix it for them
type: project
---

From the SyncWorker review, swallowed `CancellationException` and the unneeded `withContext` are fixed. The remaining item is `GlobalScope.launch` in `syncNow()`, which keeps syncing after logout.

**The user wants to do this one on their own to learn.** Don't implement it unless they ask. Claude offered to review their version.

Hint already given: a session scope with a `SupervisorJob`, cancelled in `SessionManager.logout()`.
