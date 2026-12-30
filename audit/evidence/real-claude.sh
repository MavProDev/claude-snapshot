#!/bin/sh
# Installs Snapshot from this repository over version 1 in a throwaway home, and lets the real Claude Code load it. No model call.
# Usage: sh audit/evidence/real-claude.sh   (needs claude and node)
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
S="$T/home/.claude/skills/snapshot"; mkdir -p "$S" "$T/proj"
in_home() { (cd "$T/proj" && env -i PATH="$PATH" HOME="$T/home" USERPROFILE="$T/home" DISABLE_AUTOUPDATER=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 "$@" </dev/null); }

cp "$REPO/test/v1/hook.js" "$REPO/test/v1/install-hook.js" "$S/"; in_home node "$S/install-hook.js" >/dev/null
echo "version 1's entries before: $(grep -c 'hook.js' "$T/home/.claude/settings.json")"
cp "$REPO/SKILL.md" "$REPO/hook.js" "$REPO/install-hook.js" "$S/"; in_home node "$S/install-hook.js" | head -1
echo "version 1's entries after:  $(grep -c 'hook.js' "$T/home/.claude/settings.json" || true)"
in_home claude plugin details snapshot@skills-dir | grep 'Hooks ('

printf '{"hook_event_name":"Stop","session_id":"earlier-1","cwd":"%s","last_assistant_message":"%s"}' "$T/proj" "Next: write the migration. $(printf 'More about it. %.0s' 1 2 3 4 5 6 7 8 9 10 11 12 13 14)" \
  | (cd "$T/proj" && env -i PATH="$PATH" HOME="$T/home" CLAUDE_CODE_ENTRYPOINT=cli node "$S/hook.js")
note() { in_home env "$@" claude --debug-file "$T/log" --init-only >/dev/null 2>&1 || true
  grep -c 'SessionStart:startup.*snapshot@skills-dir.*status 0' "$T/log" | sed 's/^/  hook runs in the log: /'
  if grep -q 'Snapshot has a record' "$T/log"; then echo "  note given: yes"; else echo "  note given: no"; fi; rm -f "$T/log"; }
echo "started like a person (VS Code):"; note CLAUDE_CODE_ENTRYPOINT=claude-vscode
echo "started like a script:";           note X=1
