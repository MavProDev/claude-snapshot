---
name: snapshot
description: >
  Writes a quick "where I was" breadcrumb file every time a Claude Code session
  ends or is about to compact, so resuming tomorrow morning is one command
  instead of grepping JSONL transcripts. Captures the current goal, blocker, or
  next-action paragraph (Claude Code's own away_summary), enriched with git
  branch + dirty state, last 5 commits, active TodoWrite items, recently
  touched files, and the exact `claude --resume <id>` command. Pairs with
  /summary — Snapshot is the fast auto-fired breadcrumb, Summary is the manual
  Obsidian narrative log. Use this skill whenever the user says any of:
  "snapshot this", "save where I am", "checkpoint", "drop a breadcrumb",
  "where was I", "what was I doing", or invokes /snapshot. ALWAYS execute
  immediately without asking permission. This skill applies to ALL projects
  universally — it detects the project automatically from cwd.
---

# /snapshot — Session Breadcrumb Skill

## What this is

Two surfaces, one job: never lose where you were.

1. **Auto** — A SessionEnd + PreCompact hook fires `hook.js` on every
   session close (terminal closed, process killed, /clear, /compact). The
   hook writes `~/.claude/snapshots/<encoded-cwd>/latest.md` containing
   Claude Code's own `away_summary` paragraph plus git state, recent files,
   active TODOs, and the resume command. Wired into `~/.claude/settings.json`
   on first install.

2. **Manual** — Invoking `/snapshot` mid-session writes the same file on
   demand. Useful before risky operations or as an explicit checkpoint.

## When invoked manually as `/snapshot`

Execute immediately. Do not prompt.

### Live context (auto-injected)

**Working Directory:** !`pwd`
**Current Date:** !`date +%Y-%m-%d`
**Session ID:** read from `$CLAUDE_SESSION_ID` env if set; otherwise note "manual / unknown"
**Branch:** !`git branch --show-current 2>/dev/null || echo "not a git repo"`
**Recent Commits (last 5):**
```!
git log --oneline -5 2>/dev/null || echo "no git history"
```
**Uncommitted files:**
```!
git status --short 2>/dev/null || echo "no changes"
```

### What to write

Run the hook script directly:

```bash
node "$HOME/.claude/skills/snapshot/hook.js" --manual
```

The script reads `$PWD` and writes `~/.claude/snapshots/<encoded-cwd>/latest.md`
plus an `<ISO-timestamp>.md` sibling. On success, print:

```
Snapshot saved → ~/.claude/snapshots/<encoded-cwd>/latest.md
Resume:         claude --resume <session-id>
```

If the hook script is missing (skill installed but installer never ran), print:

```
Snapshot skill is installed but the SessionEnd hook is not wired.
Run: node ~/.claude/skills/snapshot/install-hook.js
```

## Snapshot file format

The hook writes a markdown file with YAML frontmatter (`project`, `session_id`,
`event`, `timestamp`, `cwd`, `branch`) followed by these sections:

- **Where you were** — one paragraph pulled from the latest `away_summary`
  record in the transcript, or from the last assistant message if no
  `away_summary` exists.
- **Resume command** — fenced bash block: `cd <cwd> && claude --resume <id>`.
- **Active TODOs** — checkbox list from the most recent TodoWrite tool_use,
  or "(none active)".
- **Git state** — branch, dirty status, last 5 commits, uncommitted files.
- **Recent files touched** — last 10 distinct file paths from Edit/Write/Read
  tool_use entries.

## Recovering a snapshot

Two ways:

```bash
# List every project's latest snapshot in a table
claudesuite snapshots

# Print the resume command for a specific project
claudesuite resume HEARD
```

Or just open `~/.claude/snapshots/<project>/latest.md` directly — it's
plain markdown, readable in any editor.

## When NOT to use

- For a durable narrative session log. Use `/summary` — it produces an
  Obsidian-vault note with wikilinks, mermaid diagrams, and concept notes.
  /snapshot is a breadcrumb; /summary is a memoir.
- To save in-flight code state. Use git — `git stash` or a WIP commit.
  /snapshot captures conversation state, not file state.
