# claude-snapshot

> Auto-saved breadcrumbs for Claude Code sessions. Wake up, pick up exactly where you left off.

`/snapshot` is a Claude Code skill + hook that writes a tiny "where I was" markdown file every time a session ends or is about to compact. No more grepping JSONL transcripts at 8am to remember what last night's three sessions were doing.

## Install

```bash
npx claudesuite install snapshot
```

That single command:

1. Downloads `SKILL.md`, `hook.js`, and `install-hook.js` into `~/.claude/skills/snapshot/`
2. Wires `SessionEnd` + `PreCompact` hooks into `~/.claude/settings.json` (idempotent — preserves existing hooks)

## What you get

| Surface | When | What it does |
|---|---|---|
| **Auto SessionEnd** | Terminal closed, process killed, `/clear`, session timeout | Writes `~/.claude/snapshots/<project>/latest.md` with goal, blocker, git state, recent files, resume command |
| **Auto PreCompact** | About to auto-compact context | Same file, captured before compaction destroys context |
| **Manual `/snapshot`** | You invoke it | Same file on demand. Use as an explicit checkpoint. |
| **`claudesuite snapshots`** | You run it | Table of every project's last snapshot — one-paragraph summary each |
| **`claudesuite resume <project>`** | You run it | Prints the exact `claude --resume <id>` command to pick up where you left off |

## What's in a snapshot

```markdown
---
project: HEARD
session_id: 38847dc5-31ab-4538-a429-20cddd9afec3
event: SessionEnd
timestamp: 2026-04-25T06:41:25Z
branch: HEAD
---

# Snapshot — HEARD — Apr 25, 2026, 6:41 AM

## Where you were
Goal is to plan Heard, a Toast-POS conversational AI for restaurants,
before any code. Awaiting your call on whether to lock the missing UI
components first and whether I draft them inline or as a separate artifact.

## Resume command
\`\`\`bash
cd "C:\Projects\HEARD" && claude --resume 38847dc5-31ab-4538-a429-20cddd9afec3
\`\`\`

## Active TODOs
(none active)

## Git state
- **Branch:** HEAD
- **Status:** clean
- **Last 5 commits:**
  - 9c8f4a2 docs: stub Heard architecture sketch
  - ...
```

## Pairs with /summary

`/snapshot` and `/summary` solve different problems:

| | When | Output | Audience |
|---|---|---|---|
| **/snapshot** | Auto + manual | One-paragraph breadcrumb file per project | Future-you tomorrow morning |
| **/summary** | Manual, end of session | Full Obsidian narrative log w/ wikilinks, mermaid, concept notes | Future-you weeks later |

Run both. They're cheap. /snapshot fires automatically; /summary you call by hand at session close.

## Why this exists

Claude Code already writes an `away_summary` record into the session JSONL when it goes idle — but those files live at `~/.claude/projects/<encoded-cwd>/<session-id>.jsonl` and no human ever opens them. /snapshot surfaces and enriches that data into a one-glance markdown file.

## Security

- Pure stdlib Node.js — zero npm dependencies.
- Every shell-out uses `execFileSync` with array args — no shell interpolation, no command injection surface.
- Hook NEVER blocks session termination — exits 0 on any error.
- Idempotent installer; running twice does not duplicate hooks. `--uninstall` cleanly removes only this skill's entries.

## License

MIT — © ReelDad

## Part of ClaudeSuite

[claudesuite.xyz](https://claudesuite.xyz) — open-source skills for Claude Code.
