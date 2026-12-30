#!/bin/sh
# Shows that Claude Code runs hooks from ~/.claude/skills/snapshot/ with no settings.json. Makes no model call.
# Uses a throwaway home folder and a stand-in hook that only writes a line to a log.
set -eu
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
S="$T/home/.claude/skills/snapshot"; mkdir -p "$S" "$T/work"
run() { (cd "$T/work" && env -i PATH="$PATH" HOME="$T/home" USERPROFILE="$T/home" LOG="$T/log" DISABLE_AUTOUPDATER=1 \
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 timeout 60 claude "$@" </dev/null); }
fired() { [ -s "$T/log" ] && cat "$T/log" || echo "nothing"; rm -f "$T/log"; }

# What the published CLI downloads: three files.
printf -- '---\nname: snapshot\ndescription: stand-in\n---\nStand-in.\n' > "$S/SKILL.md"
cat > "$S/hook.js" <<'JS'
const fs = require("fs");
fs.appendFileSync(process.env.LOG, `fired: ${JSON.parse(fs.readFileSync(0, "utf8")).hook_event_name}`);
JS
echo '// stand-in' > "$S/install-hook.js"
run --init-only >/dev/null 2>&1 || true
echo "three files only:            $(fired)"

# What install-hook.js will add: a manifest and a hook list, inside the same folder.
mkdir -p "$S/.claude-plugin" "$S/hooks"
echo '{"name":"snapshot","version":"2.0.0","description":"stand-in"}' > "$S/.claude-plugin/plugin.json"
echo '{"hooks":{"SessionStart":[{"matcher":"startup","hooks":[{"type":"command","command":"node","args":["${CLAUDE_PLUGIN_ROOT}/hook.js"],"timeout":5}]}],"Stop":[{"hooks":[{"type":"command","command":"node","args":["${CLAUDE_PLUGIN_ROOT}/hook.js"],"timeout":5}]}]}}' > "$S/hooks/hooks.json"
run --init-only >/dev/null 2>&1 || true
echo "plus manifest and hook list: $(fired)"
echo "hooks Claude Code lists:     $(run plugin details snapshot@skills-dir | grep -i 'hooks (')"
echo "settings.json exists:        $([ -e "$T/home/.claude/settings.json" ] && echo yes || echo no)"
