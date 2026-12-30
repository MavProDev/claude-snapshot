---
name: Translation progress
description: Spanish strings are complete; Brazilian Portuguese is at 310 of 904, continuing from settings_title, and must not ship yet
type: project
---

Translating the Android strings into Spanish and Brazilian Portuguese, screen by screen, with terms fixed in `docs/glossary.md`. The user likes the glossary approach.

- **Spanish:** complete, 904 of 904, placeholders and plurals checked.
- **Portuguese (`values-pt-rBR`):** 310 of 904. Onboarding, home and profile done.

**Next:** continue at `settings_title` through settings, statistics and store texts, then run the placeholder script on that file.

Don't ship `values-pt-rBR` before it is complete, because users would see a mix of two languages.
