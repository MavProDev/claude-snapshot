---
name: GIF test before pod limits
description: Memory fix is done, but lowering pod limits should wait for a replay with large animated GIFs, which needs sample files
type: project
---

The thumbnail cache fix keeps memory at about 410 MB (peak 620 MB) in the replay. The user is choosing new pod limits; Claude suggested a 512 MB request and a 1 GB limit, both moved along with `CACHE_MAX_BYTES`.

**Open before lowering the limits:** the replayed access log has no animated GIFs, and the decoder loads all frames at once, so a single 300-frame GIF could exceed 1 GB. Replay again with large animated GIFs. If it goes over, add a frame cap in `decode.rs`.

**Needed from the user:** around twenty real large GIFs from their storage; there are none in the repo.
