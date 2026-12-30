---
name: Fall speed fix choice
description: User dislikes the floaty level 3 drop caused by the fall speed cap; three fixes offered, choice still open
type: project
---

The fall speed cap (900 px/s in `player.gd`) stopped the player passing through thin platforms, but the user finds the big drop in level 3 slow and floaty (2.6 s, was 1.9 s) and doesn't like it. The cap should not be treated as the final fix.

Options offered, no answer yet:
- **A.** Thicker colliders (48 px, extending down), no cap. Player bumps their head earlier from below.
- **B.** Sweep test along the velocity in `player.gd`, full speed everywhere. Claude's recommendation, as it doesn't depend on level design.
- **C.** `Area2D` that lifts the cap in level 3. Has to be remembered for each new level.
