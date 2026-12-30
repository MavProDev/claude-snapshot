# Snapshot for Claude Code

**A one-page "where I was" for every project, saved by itself after every reply.**

You come back after lunch, or after a week. Type `/snapshot where was I?` in a project, or list all your projects in one table, and see what was done, what the
next step was, and the command that brings the conversation back.

**Measured:** in 18 invented work sessions, version 2's page had the next step near the top in 15, version 1's in 8. (Version 1 could have reached 11 with
Claude Code's session recaps, which our sessions didn't have.) The three misses have one cause: a very long reply with the step in the middle. It is still on
the page, further down. [Method, results and limits](eval/results/2.0.0-2026-12-30/METHOD.md) <!-- check-ok: the folder name of our own results -->

**Do you need it?** Maybe not. Claude Code can reopen old conversations (`claude --continue`, `claude --resume`), and its own memory may already answer "where were we?".
In our test, an imitation of that memory tied with Snapshot on all 18 sessions. Snapshot is for you if you want a plain file for every project and all of them in one table.

## Install

```
npx claudesuite install snapshot
```

The same command upgrades version 1. The last lines it prints tell you whether automatic saving is on. It starts with your next session.

<!-- check-ok: the oldest Claude Code that hands the hook the right reply, from its changelog -->
You need Claude Code 2.1.339 or later and Node.js 18 or later. If Claude Code came with its own installer, you may not have Node.js yet: `node --version` tells you.

## Use

| You do | You get |
|---|---|
| Nothing | After each finished reply, the page for this project is updated |
| Ask "where was I?", or `/snapshot where was I?` | Claude reads the page of your last session here and sums it up. If only a folder above has one, it says so |
| `/snapshot` | Claude writes a short note with goal, done and next step, and puts it at the top |
| `npx claudesuite snapshots` | One line for every project: when, branch, first words |
| `npx claudesuite resume my-project` | The command that reopens the conversation |

The pages are plain Markdown: `~/.claude/snapshots/<project>/latest.md`. A shortened example:

````markdown
# Snapshot: webshop

## Resume command
```bash
cd '/home/me/webshop' && claude --resume 38847dc5-31ab-4538-a429-20cddd9afec3
```

> Later in this session, 2026-12-30T12:04:11.072Z, ended with: Enjoy your lunch!

## Where you were
I switched to a multi-stage build and added a `.dockerignore`.
[...]
The next step is to point `.github/workflows/build.yml` at the new `Dockerfile` and delete `Dockerfile.ci`.

## Git state
- **Branch:** smaller-image
- **Status:** 2 changed
````

As you can see, "Enjoy your lunch!" didn't replace the reply that matters. The page is about your last reply of 200 characters or more, or your last `/snapshot` note.

## Where it works

| Where | |
|---|---|
| Terminal, and JetBrains (its terminal) | Yes |
| Desktop app (local sessions), VS Code | Should work according to the documentation. Not tried yet |
| Another computer over SSH | Only if you install it there |
| Cloud and web sessions, Cowork, claude.ai, WSL sessions in the Desktop app | No |

The scripts are tested on Linux, macOS and Windows. On Windows the resume line is for PowerShell, not for cmd.exe.

## What it doesn't do

- A reply you stop with Esc, a crash or an API error isn't saved. The page then shows the reply before it.
- While a session has scheduled wake-ups (for example a running `/loop`), its replies don't update the page, because a reply may come from the schedule and not from you.
- It keeps up to 6,000 characters of a reply: the first and last 3,000.
- The resume command works as long as Claude Code still has the conversation. It deletes old ones, by default after 30 days. The page stays.
- It keeps the 10 newest sessions of each project.
- Hiding passwords and keys is best effort. It knows common formats, not all of them, and your pages are not encrypted.
- Scripted runs (`claude -p`) aren't saved. One that is started from inside another session can look like a person and is.
- It doesn't sync between computers.

## Privacy and safety

- Nothing is sent anywhere. The hook uses no network and no model.
- Only you can read the files on Linux and macOS. On Windows they have the permissions of your user folder.
- It never reads the conversation's own log file. It uses the reply that Claude Code hands to it.
- A failed save prints nothing and never blocks Claude. In our tests a save usually took under 0.3 seconds.
- No npm packages, just Node.js and, if you have it, git.

## Switch off, uninstall, go back

**Switch off** automatic saving: put this in `~/.claude/settings.json`, or in a project's `.claude/settings.local.json` for that project only. `/snapshot` still works.

```json
{ "env": { "CLAUDE_SNAPSHOT": "off" } }
```

**Uninstall:** run this in PowerShell, or in a Mac or Linux terminal. Then delete the folder it names. Your pages stay.

```
node "$HOME/.claude/skills/snapshot/install-hook.js" --uninstall
```

**Go back to version 1:** uninstall as above, delete the folder, and copy the three files from the `v1-legacy` tag of this repository into a new one. Then run its `install-hook.js`.

## Goes well with /summary

`/snapshot` is a page about where you stopped. [`/summary`](https://github.com/MavProDev/claude-summary) writes a full log of a session for Obsidian, when you ask for it.

## Working on Snapshot

```
node --test test/*.test.js
node test/check.js
node eval/run.js
```

The first runs the tests, the second checks the texts, the third repeats the comparison with version 1 and rewrites its result files. All three use throwaway home folders and never touch your real settings. What changed: [CHANGELOG](CHANGELOG.md).

## License

MIT, © ReelDad. Part of [ClaudeSuite](https://claudesuite.xyz), open-source tools for Claude Code.
