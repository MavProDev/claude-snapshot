---
name: Orders index rollout
description: Migration 0047 must run on production by itself before the orders list code is deployed; so far only run on perf
type: project
---

The orders list speedup (index, select_related, cached count) is written and tested, but migration `0047_order_list_index` has only run on the `perf` database. Claude has no production access, so someone on the team has to run it.

- It must run on production **before** the code is deployed and **outside** the normal deploy.
- **Why:** the deploy job kills any migration after 120 seconds. The concurrent build took 4 min 10 s on `perf`, and a killed build leaves an invalid index behind.
- A quiet time such as early morning is best, since the build roughly doubles disk reads.

The user is presenting this work to their team. The old `tenant_id` index was left in place because the reporting queries use it and were not measured.

`perf` is a prod-sized copy, suitable for performance measurements.
