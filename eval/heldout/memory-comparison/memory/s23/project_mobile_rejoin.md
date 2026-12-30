---
name: Mobile rejoin test
description: Reconnect on app resume works in the editor; the user still has to test it on a real Android phone
type: project
---

Players can rejoin a match within 60 seconds of losing connection. For phones, the client reconnects in `OnApplicationPause(false)`; this works in the Unity editor, which only simulates a pause.

**Waiting on the user:** install `builds/rejoin-test.apk` on a real Android phone, start a match, switch to another app for 30 seconds, come back, and see if the table is restored. Claude can't do this from here.

**Rejected:** a native Android plugin to keep the socket alive in the background. The user finds that a pain to maintain and prefers easier solutions; reconnecting is enough.
