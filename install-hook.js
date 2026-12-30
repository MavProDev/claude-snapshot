#!/usr/bin/env node
// Turns the skill's folder into a small Claude Code plugin, so that Claude Code runs hook.js by itself.
//
// Nothing is added to settings.json. Version 1 did add entries there; they are removed once Claude Code confirms that it loads the
// new hooks. Run it again at any time. --uninstall switches the hooks off.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const FOLDER = __dirname;
const PLUGIN = "snapshot@skills-dir";
const CHECK_MS = 10000;
const configFolder = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");

const hook = { type: "command", command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/hook.js"], timeout: 5 };
const PLUGIN_FILES = {
  ".claude-plugin/plugin.json": {
    name: "snapshot",
    version: "2.0.0", // check-ok: this tool's own version
    description: "Keeps a one-page 'where I was' for every project.",
    author: { name: "ReelDad" },
    license: "MIT",
  },
  "hooks/hooks.json": {
    hooks: { Stop: [{ hooks: [hook] }], SessionStart: [{ matcher: "startup", hooks: [hook] }] },
  },
};

// ---------- files ----------

// Writes next to the target and renames, so the target is always either the old or the new text.
function replaceFile(target, text, mode) {
  const temporary = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporary, text, { mode });
    fs.chmodSync(temporary, mode);
    fs.renameSync(temporary, target);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function writePluginFiles() {
  for (const [name, content] of Object.entries(PLUGIN_FILES)) {
    const file = path.join(FOLDER, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    replaceFile(file, `${JSON.stringify(content, null, 2)}\n`, 0o644);
  }
}

// ---------- does Claude Code load it? ----------

// "loaded", "not loaded", or "unknown" when Claude Code could not be asked.
function askClaudeCode() {
  // npm installs claude on Windows as a .cmd file, which only a shell can start. The command is fixed text. It runs from the home
  // folder because cmd.exe looks for programs in the current folder first.
  const options = { cwd: os.homedir(), encoding: "utf8", timeout: CHECK_MS, killSignal: "SIGKILL", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] };
  const result = process.platform === "win32"
    ? spawnSync("claude plugin list --json", { ...options, shell: true })
    : spawnSync("claude", ["plugin", "list", "--json"], options);
  if (result.error || result.status !== 0) return "unknown";
  let list;
  try { list = JSON.parse(result.stdout); } catch { return "unknown"; }
  if (!Array.isArray(list)) return "unknown";
  const entry = list.find((item) => item && item.id === PLUGIN);
  const failed = entry && Array.isArray(entry.errors) && entry.errors.length > 0;
  return entry && entry.enabled === true && !failed && isThisFolder(entry.installPath) ? "loaded" : "not loaded";
}

// Another copy of Snapshot may be the one that Claude Code loads.
function isThisFolder(other) {
  try { return fs.realpathSync.native(other) === fs.realpathSync.native(FOLDER); } catch { return false; }
}

// ---------- version 1's entries in settings.json ----------

// Claude Code drops unknown keys when it rewrites the file, so version 1's own marker may be gone. Its command is what identifies it.
const isVersion1 = (item) => typeof item?.command === "string" && !item.args
  && /^\s*"?node(\.exe)?"?\s+"?[^"]*[\\/]skills[\\/]snapshot[\\/]hook\.js"?\s*$/i.test(item.command);

function withoutVersion1(settings) {
  let removed = 0;
  if (!settings.hooks || typeof settings.hooks !== "object") return removed;
  for (const [event, groups] of Object.entries(settings.hooks)) {
    if (!Array.isArray(groups)) continue;
    const kept = [];
    for (const group of groups) {
      const before = Array.isArray(group?.hooks) ? group.hooks.length : 0;
      if (before) group.hooks = group.hooks.filter((item) => !isVersion1(item));
      const gone = before - (Array.isArray(group?.hooks) ? group.hooks.length : 0);
      removed += gone;
      if (!(gone && group.hooks.length === 0)) kept.push(group); // drop a group only if we emptied it
    }
    if (kept.length) settings.hooks[event] = kept;
    else if (groups.length) delete settings.hooks[event];
  }
  if (removed && Object.keys(settings.hooks).length === 0) delete settings.hooks;
  return removed;
}

function backUp(target, text, mode) {
  const backup = `${target}.snapshot-v1.bak`;
  try { fs.writeFileSync(backup, text, { mode: mode & 0o600, flag: "wx" }); } catch (error) {
    if (error.code !== "EEXIST") throw error; // an earlier backup is the older, better one: keep it
  }
  return backup;
}

// Returns { state: "none" | "found" | "removed" | "unreadable" | "failed", ... }. With change false it only looks.
function cleanSettings(settingsFile, change) {
  let target; let text; let settings;
  try {
    target = fs.realpathSync(settingsFile); // settings.json may be a link into a dotfiles folder: keep the link
    text = fs.readFileSync(target, "utf8");
  } catch (error) {
    return error.code === "ENOENT" ? { state: "none" } : { state: "unreadable", why: error.message };
  }
  const mark = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  try { settings = JSON.parse(text.slice(mark.length)); } catch (error) { return { state: "unreadable", why: error.message }; }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return { state: "unreadable", why: "it isn't a JSON object" };
  if (!withoutVersion1(settings)) return { state: "none" };
  if (!change) return { state: "found" };
  try {
    const mode = fs.statSync(target).mode & 0o777;
    const backup = backUp(target, text, mode);
    const indent = (text.match(/\n([ \t]+)"/) || [])[1] || 2;
    const lineEnd = text.includes("\r\n") ? "\r\n" : "\n";
    const next = JSON.stringify(settings, null, indent).replace(/\n/g, lineEnd) + (/\n$/.test(text) ? lineEnd : "");
    if (fs.readFileSync(target, "utf8") !== text) return { state: "failed", why: "it changed while this ran" };
    replaceFile(target, mark + next, mode);
    return { state: "removed", backup };
  } catch (error) { return { state: "failed", why: error.message }; }
}

// ---------- commands ----------

function settingsFiles() {
  const usual = path.join(os.homedir(), ".claude", "settings.json"); // version 1 always wrote here
  return [...new Set([usual, path.join(configFolder(), "settings.json")])];
}

function reportSettings(change) {
  const problems = [];
  for (const file of settingsFiles()) {
    const result = cleanSettings(file, change);
    if (result.state === "removed") console.log(`Removed version 1's hooks from ${file}\n  Backup: ${result.backup}`);
    if (result.state === "unreadable") problems.push(`Could not read ${file} (${result.why}). It was not changed, and version 1's hooks may still be in it. Fix the file and run this again.`);
    if (result.state === "failed") problems.push(`Could not change ${file} (${result.why}). It was not changed. Run this again.`);
  }
  return problems;
}

function install() {
  if (!fs.existsSync(path.join(FOLDER, "hook.js"))) throw new Error(`hook.js is missing from ${FOLDER}. Run: npx claudesuite install snapshot`);
  writePluginFiles();
  const again = `node "${path.join(FOLDER, "install-hook.js")}"`;
  const own = path.join(configFolder(), "skills", "snapshot");
  if (process.env.CLAUDE_CONFIG_DIR && path.resolve(own) !== path.resolve(FOLDER)) {
    console.log(`CLAUDE_CONFIG_DIR is set, so Claude Code looks for skills in ${path.dirname(own)} and won't see this folder.`);
    console.log(`Automatic saving is OFF. Copy ${FOLDER} there and run install-hook.js in the copy.`);
    return;
  }
  const answer = askClaudeCode();
  if (answer === "loaded") {
    const problems = reportSettings(true);
    console.log("Snapshot is on. New Claude Code sessions save where you are after every reply.");
    console.log(`Pages: ${path.join(os.homedir(), ".claude", "snapshots")}   Switch off: set CLAUDE_SNAPSHOT=off`);
    problems.forEach((line) => console.log(line));
  } else if (answer === "not loaded") {
    console.log("Claude Code did not load Snapshot's hooks, so automatic saving is OFF. /snapshot still works. The usual reasons:");
    console.log("  - Claude Code is too old. Run: claude update");
    console.log("  - Snapshot was switched off. Run: claude plugin enable snapshot@skills-dir");
    console.log("  - Your organisation doesn't allow plugins from the skills folder.");
    console.log(`Then run this again: ${again}`);
  } else {
    console.log("Snapshot's files are in place, but Claude Code could not be asked whether it loads them.");
    console.log(`Check with: claude plugin list   It should show ${PLUGIN} as loaded. Then run this again: ${again}`);
  }
}

function uninstall() {
  for (const name of Object.keys(PLUGIN_FILES)) fs.rmSync(path.join(FOLDER, name), { force: true });
  for (const name of [".claude-plugin", "hooks"]) { try { fs.rmdirSync(path.join(FOLDER, name)); } catch { /* absent, or holds something that isn't ours */ } }
  const problems = reportSettings(true);
  console.log("Snapshot's hooks are off for new sessions. Your saved pages are still there.");
  console.log(`To remove the skill as well, delete this folder: ${FOLDER}`);
  problems.forEach((line) => console.log(line));
}

try {
  if (process.argv.includes("--uninstall")) uninstall(); else install();
} catch (error) {
  console.log(`Snapshot could not finish: ${error.message}`);
  process.exitCode = 1;
}
