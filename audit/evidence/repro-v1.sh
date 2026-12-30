#!/bin/sh
# Reproduces the version 1 defects in 01-AUDIT.md inside a throwaway home folder.
# Usage: sh audit/evidence/repro-v1.sh <folder holding version 1's SKILL.md, hook.js and install-hook.js>
set -eu
V1=$(cd "$1" && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export HOME="$T/home" USERPROFILE="$T/home"
S="$HOME/.claude/skills/snapshot"; OUT="$HOME/.claude/snapshots"; SET="$HOME/.claude/settings.json"
mkdir -p "$S" "$T/proj"; cp "$V1/hook.js" "$V1/install-hook.js" "$S/"
fire() { printf '{"session_id":"%s","cwd":"%s","hook_event_name":"SessionEnd","transcript_path":"%s"}' "$1" "$T/proj" "$2" | node "$S/hook.js"; }
where() { sed -n '/^## Where/{n;p;}' "$OUT"/*/latest.md; }
say() { printf '{"type":"assistant","message":{"content":"%s"}}\n' "$1"; }

say "GOOD NEXT STEP" > "$T/good.jsonl"; : > "$T/empty.jsonl"
{ echo null; say hello; echo null; } > "$T/null.jsonl"

node "$S/install-hook.js" >/dev/null
echo "C1 SessionEnd matcher: $(node -p 'require(process.argv[1]).hooks.SessionEnd[0].matcher' "$SET")"

node -e 'const fs=require("fs"),p=process.argv[1],s=JSON.parse(fs.readFileSync(p));s.hooks.SessionEnd[0].hooks.push({type:"command",command:"echo mine"});fs.writeFileSync(p,JSON.stringify(s))' "$SET"
node "$S/install-hook.js" --uninstall >/dev/null
echo "C2 other tool's hook left after uninstall: $(grep -c 'echo mine' "$SET" || true)"

fire good "$T/good.jsonl"; (cd "$T/proj" && node "$S/hook.js" --manual >/dev/null)
echo "C3 after a manual snapshot: $(where)"

rm -rf "$OUT"; fire n "$T/null.jsonl"
echo "H1 snapshots after a null line: $(ls "$OUT" 2>/dev/null | wc -l | tr -d ' ')"

fire good "$T/good.jsonl"; fire empty "$T/empty.jsonl"
echo "H2 after an empty session: $(where)"

echo '{}' > "$T/dot.json"; chmod 600 "$T/dot.json"; rm "$SET"; ln -s "$T/dot.json" "$SET"
node "$S/install-hook.js" >/dev/null
echo "H3 settings.json was a link to a 600 file, now: $(ls -l "$SET" | cut -c1-10)"
