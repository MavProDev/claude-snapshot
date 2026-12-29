# 02 — Research: Snapshot

All documentation pages were fetched on 2026-12-29 from `https://code.claude.com/docs/en/<page>.md`. Quotes are verbatim.
✔︎ = also checked by running it here with Claude Code 2.1.358. Changelog facts give the version; release dates are from the npm registry.

## 0. Headline findings

1. **Version 1 never saves on a normal exit.** `other` is one of five reasons, and leaving at the prompt is `prompt_input_exit`.
2. **There is a documented field for what Snapshot needs.** The Stop event carries Claude's last reply after every finished turn.
   Saving then survives a later crash or closed window, which no end-of-session hook can promise, and the transcript is not needed.
3. **A skill folder can load its own hooks.** With a manifest in it, `~/.claude/skills/snapshot/` loads as a plugin, so
   `settings.json` need not be edited. ✔︎
4. **Resuming is built in now.** What is still missing is a new session that knows where the last one stopped.

## 1. Gap matrix

| R | Verified current practice | Change | Source |
|---|---|---|---|
| R0 resume | "`claude --continue`: Reopens the most recent session in the current directory". The picker has titles, preview, search, and "`Ctrl+A`: Show sessions from all projects on this machine" | Stop selling resume as the main benefit | sessions |
| R0 recap | "The recap generates in the background once at least three minutes have passed since the last completed turn and the terminal is unfocused"; "at least three turns"; "caps ... at 400 characters" | Use a recap only when one exists | interactive-mode |
| R0 memory | Auto memory is "on by default in local sessions" and saves "`project`: ongoing work, deadlines, and decisions", but "Claude doesn't save something every session" | Measure against it; don't claim that new sessions know nothing | memory |
| R0 look-up | Since 2.1.304, Pro and Max users resuming some inactive conversations are offered "start a new conversation and Claude can look up the previous one if you refer to it" | Same | changelog, sessions |
| R0 gap | "Each new session starts with a fresh context window, without the conversation history from previous sessions." | A new session gets a pointer to the last breadcrumb | how-claude-code-works |
| R0 surfaces | "The terminal, the desktop app's local sessions, and the VS Code extension on one computer read the same settings files, so a plugin you install at user scope in any of them is available in the other two." JetBrains runs it in its terminal | One local install covers four surfaces | plugins/install |
| R0 cloud | "Plugins you install on your computer at user or local scope aren't available in cloud sessions." Cloud sessions "start from a fresh clone" | Not claimed: a breadcrumb written there is lost with the machine | desktop, cloud-environments |
| R1 | SessionEnd reasons: `clear`, `resume`, `logout`, `prompt_input_exit`, `other`. "SessionEnd hooks have a default timeout of 1.5 seconds"; a `timeout` in a settings file raises it, up to 60 seconds; "Timeouts set on plugin-provided hooks don't raise the budget." | Don't depend on SessionEnd | hooks |
| R1 | Stop: "Runs when the main Claude Code agent has finished responding. Does not run if the stoppage occurred due to a user interrupt." | Save on Stop. API errors fire StopFailure, whose `last_assistant_message` is the error text: never save it | hooks |
| R1 | "set `"async": true` to run the hook in the background while Claude continues working" | **Not used.** "Claude Code kills any async hook still running at teardown" (`-p`), `timeout` is not enforced, and "Each execution creates a separate background process", so saves can finish out of order | hooks |
| R1 | UserPromptSubmit receives the `prompt` text; default timeout 30 seconds | **Not used.** It also fires for scheduled tasks, background subagents and messages from other sessions, and "a stuck hook stalls the session" | hooks |
| R1 | SessionStart sources include `startup`; "`additionalContext`: String added to Claude's context at the start of the conversation"; "Write the text as factual statements rather than imperative system instructions." | The note for a new session | hooks |
| R2 | "The entry format is internal to Claude Code and changes between versions, so scripts that parse these files directly can break on any release." | Transcript is optional extra detail only | sessions |
| R2 | "The `last_assistant_message` field contains the text content of Claude's final response, so hooks can access it without parsing the transcript file." Added in 2.1.47 (2026-02-18) | Main source of the text | hooks, changelog |
| R3 | To-do tools "are no longer available" by default on newer models since 2.1.233 | Drop "Active TODOs" | changelog, env-vars |
| R4 | `CLAUDE_CODE_SESSION_ID`: "Set automatically to the current session ID in Bash and PowerShell tool subprocesses, hook command subprocesses". `CLAUDE_CONFIG_DIR`: "All settings, session history, and plugins are stored under this path." `CLAUDE_PROJECT_DIR`: "the directory the session started in" | Use all three | env-vars, hooks |
| R5 | see R0 recap | Delete "every session writes one when it dies" | interactive-mode |
| R6 | "The installed `claude` binary does not itself invoke Node." Node 18 ended 2025-04-30 and 20 ended 2026-04-30; supported: 22, 24, 26 | State that Node is needed. Test 18 (the CLI's floor) and 26 | setup; github.com/nodejs/Release |
| R7 | "a folder there that contains a `.claude-plugin/plugin.json` is a skills-directory plugin. ... Claude Code loads each one when a session starts, with no flag and no install step" ✔︎ `claude plugin list` shows `snapshot@skills-dir`, loaded, and `plugin details` shows its hooks | The installer writes a manifest instead of editing settings | plugins/create |
| R7 | With only the CLI's three files, no hook runs. After adding `.claude-plugin/plugin.json` and `hooks/hooks.json` to the same folder, the SessionStart hook runs with no `settings.json` present ✔︎ `evidence/hooks-without-settings.sh` | This is the npx route: `install-hook.js` writes those two files | run here, 2026-12-29 |
| R7 | An installed marketplace plugin wins over it: "A skills-directory plugin of the same name gets the same `Not loaded` row" | They never run twice. But a marketplace copy that is installed and **disabled** still blocks the folder copy, so no hook runs (reproduced, review F-2). A version 1 folder is not a plugin and keeps running | plugins/loading |
| R7 | "A plugin with `SKILL.md` at its root, no `skills/`, and no `skills` key loads as a single skill" | The repository root can be the plugin; every old path stays | plugins/manifest-reference |
| R7 | `claude plugin init` into `.claude/skills` arrived in 2.1.157 (2026-05-29); hook `args` in 2.1.139 | 2.1.157: "Plugins in `.claude/skills` directories are now automatically loaded". 2.1.339 fixed Stop "receiving an earlier turn's reply". Minimum 2.1.157, recommended 2.1.339 | changelog |
| R7 | Exec form: "The `node` plus script-path pattern works on every platform because `node.exe` is a real binary." | No quoting problems on Windows | hooks |
| R8 | "Transcripts and history are not encrypted at rest. OS file permissions are the only protection." Transcripts are deleted after 30 days by default | Owner-only files, redaction, a limit on how many are kept | claude-directory |
| R9 | "You can run `claude --resume <session-id>` from any directory" | Keep `cd` for the published CLI's parser, quote it safely | sessions |

## 2. Status of the claims to verify

| B | Status |
|---|---|
| B1 a normal exit is not `other` | resolved: documented reason `prompt_input_exit`. Not yet observed in a real session |
| B2 a skill folder can ship hooks | resolved ✔︎ loads, and its SessionStart hook fires (as `sdk-cli`) under `claude --init-only`, which makes no model call. Stop still to be seen |
| B3 an unattended `claude -p` run can be told apart | likely: hooks receive `CLAUDE_CODE_ENTRYPOINT`. Its values are documented for telemetry (`cli`, `sdk-cli`, `sdk-ts`, `sdk-py`, `claude-vscode`, `claude-desktop`, `remote`), but the variable is not (§E) |
| B4 the Desktop app and VS Code run these hooks | documented, not observed |

## E. Could not verify

- That `CLAUDE_CODE_ENTRYPOINT` starts with `sdk-` in a real `claude -p` run and not in an interactive one. Seen as `sdk-cli` under
  `--init-only` only.
- Desktop: `node` may be missing from its PATH, and since 2.1.345 a failing hook is shown. Plugins don't work in its WSL sessions.
- Whether window close fires SessionEnd. The docs don't say. The plan no longer depends on it.
- The GitHub issues page is blocked from here (403), so user reports were not read.

## F. Decisions raised

**Positioning.** (a) build on built-in resume, (b) work beside it, (c) compete, (d) retire. Recommendation: **(a)**. Snapshot stops
competing with `--resume` and adds what it lacks: a new session that knows where the last one stopped, a cross-project table,
and a note that outlives the 30-day transcript.

**Verdict: MODERNIZE**, as a small rebuild.
