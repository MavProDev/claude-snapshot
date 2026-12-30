---
name: Partner feed on hold
description: Leave cron/send_partner_feed.php alone until the user has spoken to the partner by phone (planned for a Thursday)
type: project
---

The customer, invoice and stock exports now use proper CSV quoting. `cron/send_partner_feed.php` still builds CSV by hand, on purpose.

**User's instruction:** leave the partner feed until they have had the partner on the phone, "Thursday" (the first one after this conversation; exact date not recorded).

**Why:** the feed uses semicolons, and the partner's importer may not accept quoted fields.

**Afterwards:** convert it with or without quoted fields, depending on what the importer accepts. A sample file from the partner would help.

The CSV export broke three times in a month because earlier fixes only patched single fields. The user is fed up with it and doesn't want a fourth ticket, so fix causes and check for the same mistake elsewhere.
