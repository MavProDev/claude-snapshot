---
name: Staging Redis move
description: Moving staging Redis to managed without copying data; nothing applied, waiting for the user to say the QA run is over
type: project
---

Staging Redis is moving from the bastion box to a managed cluster (`infra/staging/redis.tf`). Nothing has been applied.

**Decision (user):** don't copy any data. It's staging, nobody cares about sessions, and the jobs can just drain. The earlier snapshot/`dump.rdb` import plan is dropped.

Order of work:
1. Pause the scheduler
2. Let the workers drain `jobs:*` to zero (412 jobs, about 25 minutes when checked)
3. Apply the Terraform and switch `REDIS_URL`

**Waiting on:** the user confirming that the QA run is over. Pausing the scheduler earlier would break QA's nightly fixtures.
