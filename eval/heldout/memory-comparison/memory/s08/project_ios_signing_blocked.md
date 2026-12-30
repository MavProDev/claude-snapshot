---
name: iOS CI signing blocked
description: iOS CI builds fail on an expired ad hoc profile until the account holder issues an App Manager API key
type: project
---

All iOS builds in CI fail because the "Trailmap AdHoc" provisioning profile expired. Android is not affected, and local builds work because Xcode manages signing there.

**Blocked on:** the App Store Connect key CI uses has the Developer role, and creating profiles needs App Manager. Only the Apple account holder can issue a new key.

**Once the new key is in the `ASC_KEY` secret:** re-run the `renew-profiles` job; nothing else is needed. The `Matchfile` fix and a warning for profiles with under 14 days left are already in.
