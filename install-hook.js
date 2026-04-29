#!/usr/bin/env node
// claude-snapshot — installs SessionEnd + PreCompact hooks into ~/.claude/settings.json
// Idempotent: running twice produces the same final state. Preserves existing hooks.

const fs = require("fs");
const path = require("path");
const os = require("os");

const HOME = os.homedir();
const SETTINGS = path.join(HOME, ".claude", "settings.json");
const HOOK_SCRIPT = path.join(HOME, ".claude", "skills", "snapshot", "hook.js");
const COMMAND = `node "${HOOK_SCRIPT}"`;
const MARKER = "claude-snapshot";

function loadSettings() {
  if (!fs.existsSync(SETTINGS)) return {};
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(SETTINGS, "utf8"));
  } catch (err) {
    console.error(`Could not parse ${SETTINGS}: ${err.message}`);
    console.error(`Refusing to overwrite. Fix the JSON and re-run.`);
    process.exit(1);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    console.error(`${SETTINGS} did not parse to a JSON object (got ${Array.isArray(parsed) ? "array" : parsed === null ? "null" : typeof parsed}).`);
    console.error(`Refusing to overwrite. Restore a valid settings.json and re-run.`);
    process.exit(1);
  }
  return parsed;
}

function saveSettings(obj) {
  const tmp = SETTINGS + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmp, SETTINGS);
}

function ensureHook(settings, eventName, matcher) {
  if (!settings.hooks) settings.hooks = {};
  if (!Array.isArray(settings.hooks[eventName])) settings.hooks[eventName] = [];

  const ourEntry = {
    matcher,
    hooks: [
      {
        type: "command",
        command: COMMAND,
        timeout: 30,
        _source: MARKER,
      },
    ],
  };

  const idx = settings.hooks[eventName].findIndex(group =>
    Array.isArray(group?.hooks) && group.hooks.some(h => h?._source === MARKER)
  );
  if (idx >= 0) {
    settings.hooks[eventName][idx] = ourEntry;
  } else {
    settings.hooks[eventName].push(ourEntry);
  }
}

function uninstallMarker(settings) {
  if (!settings.hooks) return;
  for (const event of Object.keys(settings.hooks)) {
    if (!Array.isArray(settings.hooks[event])) continue;
    settings.hooks[event] = settings.hooks[event].filter(group => {
      if (!Array.isArray(group?.hooks)) return true;
      return !group.hooks.some(h => h?._source === MARKER);
    });
    if (settings.hooks[event].length === 0) delete settings.hooks[event];
  }
}

function main() {
  const args = process.argv.slice(2);
  const wantUninstall = args.includes("--uninstall");

  if (!fs.existsSync(HOOK_SCRIPT) && !wantUninstall) {
    console.error(`Hook script not found at ${HOOK_SCRIPT}`);
    console.error(`Install the snapshot skill first: npx claudesuite install snapshot`);
    process.exit(1);
  }

  const settings = loadSettings();

  if (wantUninstall) {
    uninstallMarker(settings);
    saveSettings(settings);
    console.log("snapshot hooks removed from ~/.claude/settings.json");
    return;
  }

  ensureHook(settings, "SessionEnd", "other");
  ensureHook(settings, "PreCompact", "auto");

  saveSettings(settings);
  console.log("snapshot hooks wired into ~/.claude/settings.json:");
  console.log("  - SessionEnd (matcher: other)");
  console.log("  - PreCompact (matcher: auto)");
  console.log(`Command: ${COMMAND}`);
}

try { main(); } catch (err) {
  console.error(`install-hook failed: ${err.message}`);
  process.exit(1);
}
