---
name: pytest migration
description: unittest to pytest migration on branch pytest-migration, 19 of 31 modules done; MailTestCase needs a session fixture next
type: project
---

The user asked for the suite to be moved from unittest to pytest module by module, keeping it green. They approved the pattern set in `test_accounts.py`. Working method: alphabetical order, one commit per module, whole suite after every commit.

**State:** 19 of 31 modules converted (accounts to ledger), 540 passing, all committed on `pytest-migration`. The 12 from `test_mailer.py` to webhooks are still unittest. Mixing both styles is safe meanwhile.

**Next:** `test_mailer.py` and five later modules inherit from the home-made `MailTestCase`, which patches the SMTP client in `setUpClass`. Replace that with a session fixture first; the remaining modules then follow the usual pattern.
