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

