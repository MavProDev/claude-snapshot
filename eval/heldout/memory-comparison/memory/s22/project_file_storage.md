---
name: Upload storage decision
description: Uploads must move off local disk before a second web server arrives, and may not leave the company's own data center; option not chosen
type: project
---

A second web server is planned for the month after this conversation, so uploads (about 80 GB, mostly PDFs, Active Storage on local disk) need shared storage.

**Constraint (legal):** the files are contracts and can't leave the company's own data center. This rules out cloud storage providers.

**Still open, for the user to decide:**
- Self-hosted S3-compatible storage such as MinIO on its own machine: Claude's preference if someone can patch and monitor it
- NFS share: better if nobody can, but a hanging mount can take both web servers down

Nothing has changed in the repo. Useful with either option, and offered: a list of files on disk that have no database record.
