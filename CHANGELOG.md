# Changelog

<!-- check-ok: this tool's own version -->
## 2.0.0

A rebuild. Same name, same install command, same folder for your pages.

**New**
- Saves after every finished reply. Version 1 was connected to one way of ending a session, so leaving normally usually saved nothing.
- "Where was I?" now looks the page up. In version 1 it started a save.
- A thank-you, a scheduled wake-up or a scripted run no longer replaces the page that matters.
- Known kinds of passwords and keys are hidden before anything is written, and only you can read the files (Linux and macOS).
- `CLAUDE_SNAPSHOT=off` switches automatic saving off.

**Fixed**
- `/snapshot` could overwrite a good page with an empty one.
- Uninstalling, or installing again, could delete another tool's hook from your settings.
- The installer could make a private `settings.json` readable by others, and replace a linked one with a copy.
- Two projects with similar folder names could overwrite each other's page.
- A folder name containing shell code could run when you pasted the resume line.

**Changed**
- The hooks are no longer in `settings.json`. The skill's folder is now a small Claude Code plugin. Upgrading removes version 1's two entries, keeps everything
  else, and leaves a backup next to the file.
- "Active TODOs" and "Recent files" are gone.
<!-- check-ok: the oldest Claude Code that hands the hook the right reply, from its changelog -->
- Needs Claude Code 2.1.339 or later, and Node.js 18 or later.

**Removed before release:** a note that told each new session where you stopped. In our test an imitation of Claude Code's own memory answered "where were we?" as well as Snapshot's page
<!-- check-ok: the folder name of our own results -->
([method and results](eval/results/2.0.0-2026-12-30/METHOD.md)).

## 1.x

The first version. Its last commit is tagged `v1-legacy`.
