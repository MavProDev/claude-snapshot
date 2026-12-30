---
name: shipit --env prompt
description: Missing --env prompts in a terminal and still uses prod in scripts; done for deploy, rollback and migrate remain
type: project
---

Too many people deployed to prod by accident because prod is the default for `--env`.

**Decision (user's lead):** it must be hard for people right now, without breaking scripts; many scripts in other repos rely on the default. So:
- Terminal: ask for the environment; for prod, the service name must be typed
- CI or no TTY: use prod, as before

**Rejected:** a deprecation warning in 4.8.0 followed by a required flag in v5, because nobody reads warnings in CI logs. The branch `env-flag-warning` belongs to that dropped plan. Making the flag simply required was also undone, as it breaks the other repos' scripts.

**State:** `deploy` works this way on the branch `env-prompt`. Next: move the logic from `deploy.ts` into a shared base command, use it for `rollback` and `migrate`, then ship as a normal minor release.
