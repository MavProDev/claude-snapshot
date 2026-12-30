#!/usr/bin/env node
// Turns the skill's folder into a small Claude Code plugin, so that Claude Code runs hook.js by itself.
//
// Nothing is added to settings.json. Version 1 did add entries there; they are removed once Claude Code confirms that it loads the
// new hooks. Run it again at any time. --uninstall switches the hooks off.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const FOLDER = __dirname;
const PLUGIN = "snapshot@skills-dir";
const CHECK_MS = 10000;
// Before this version Claude Code could hand the hook the reply of an earlier turn.
const OLDEST = [2, 1, 339];

const claudeFolder = path.join(os.homedir(), ".claude");
const configFolder = process.env.CLAUDE_CONFIG_DIR || claudeFolder;
const skillIn = (folder) => path.join(folder, "skills", "snapshot");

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

function sameFolder(a, b) {
  try { return fs.realpathSync.native(a) === fs.realpathSync.native(b); } catch { return false; }
}

// Writes next to the target and renames, so the target is always either the old or the new text. check runs just before the rename.
function replaceFile(target, content, mode, check = () => {}) {
  const temporary = `${target}.snapshot.tmp`; // a fixed name, so that one left by a crash is cleared by the next run
  fs.rmSync(temporary, { force: true });
  try {
    fs.writeFileSync(temporary, content, { mode, flag: "wx" });
    fs.chmodSync(temporary, mode);
    check();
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

// Runs claude and gives back what it printed, or null if it is missing, failed or didn't answer in time.
function askClaude(args) {
  return new Promise((done) => {
    const windows = process.platform === "win32";
    const options = { cwd: os.homedir(), windowsHide: true, stdio: ["ignore", "pipe", "ignore"] };
    // npm installs claude on Windows as a .cmd file, which only a shell can start. The arguments are fixed words, never anyone's text. It
    // runs from the home folder because cmd.exe looks for programs in the current folder first.
    const child = windows ? spawn(`claude ${args.join(" ")}`, { ...options, shell: true }) : spawn("claude", args, options);
    let text = "";
    const timer = setTimeout(() => {
      // Stopping only the shell would leave claude running.
      if (windows) spawnSync(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"), ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true });
      child.kill("SIGKILL");
      child.stdout.destroy();
      child.unref();
      done(null);
    }, CHECK_MS);
    child.stdout.on("data", (chunk) => { text += chunk; });
    child.on("error", () => { clearTimeout(timer); done(null); });
    child.on("close", (code) => { clearTimeout(timer); done(code === 0 ? text : null); });
  });
}

// { state: "loaded" | "old" | "off" | "elsewhere" | "missing" | "unknown", ... }
async function checkClaudeCode() {
  const version = (await askClaude(["--version"]) || "").match(/(\d+)\.(\d+)\.(\d+)/);
  if (!version) return { state: "unknown" };
  const numbers = version.slice(1).map(Number);
  const differs = numbers.findIndex((n, i) => n !== OLDEST[i]);
  if (differs >= 0 && numbers[differs] < OLDEST[differs]) return { state: "old", version: version[0] };
  let list;
  try { list = JSON.parse(await askClaude(["plugin", "list", "--json"])); } catch { /* not JSON */ }
  if (!Array.isArray(list)) return { state: "unknown" };
  const entry = list.find((item) => item && item.id === PLUGIN);
  if (!entry) return { state: "missing" };
  if (Array.isArray(entry.errors) && entry.errors.length) return { state: "missing", why: entry.errors.map(String).join("; ") };
  if (entry.enabled !== true) return { state: "off" };
  return sameFolder(entry.installPath, FOLDER) ? { state: "loaded" } : { state: "elsewhere", folder: entry.installPath };
}

// ---------- version 1's entries in settings.json ----------

const slashes = (text) => text.replace(/\\/g, "/");
const ignoreCase = process.platform === "win32" || process.platform === "darwin";

// Claude Code drops unknown keys when it rewrites the file, so version 1's own marker may be gone. What identifies an entry is its command:
// node, then exactly one path, which is hook.js in this user's skills folder. Anything else is somebody's own hook and stays.
function isVersion1(item, home = os.homedir()) {
  if (typeof item?.command !== "string" || item.args) return false;
  const parts = item.command.match(/^\s*(?:"[^"]*[\\/]node(?:\.exe)?"|(?:[^\s"';&|<>]*[\\/])?node(?:\.exe)?)\s+(?:"([^"]+)"|'([^']+)'|([^\s"'`;&|<>]+))\s*$/i);
  if (!parts) return false;
  const own = slashes(home).replace(/\/$/, "");
  const file = slashes(parts[1] || parts[2] || parts[3])
    .replace(/^(?:~|\$HOME|\$\{HOME\}|%USERPROFILE%|\$env:USERPROFILE)(?=\/)/i, () => own)
    .replace(/^\/([a-z])\/(?=Users\/)/i, "$1:/"); // Git Bash writes C:\Users as /c/Users
  const wanted = `${own}/.claude/skills/snapshot/hook.js`;
  return ignoreCase || /^[a-z]:/i.test(own) ? file.toLowerCase() === wanted.toLowerCase() : file === wanted;
}

function withoutVersion1(settings) {
  let removed = 0;
  if (!settings.hooks || typeof settings.hooks !== "object" || Array.isArray(settings.hooks)) return removed;
  for (const [event, groups] of Object.entries(settings.hooks)) {
    if (!Array.isArray(groups)) continue;
    const kept = groups.filter((group) => {
      if (!Array.isArray(group?.hooks)) return true;
      const others = group.hooks.filter((item) => !isVersion1(item));
      const gone = group.hooks.length - others.length;
      removed += gone;
      group.hooks = others;
      return !(gone && others.length === 0); // drop a group only if we emptied it
    });
    if (kept.length || !groups.length) settings.hooks[event] = kept;
    else delete settings.hooks[event];
  }
  if (removed && Object.keys(settings.hooks).length === 0) delete settings.hooks;
  return removed;
}

// Reading and writing JSON again loses very large numbers and repeated keys. Such a file is left for its owner to edit.
function survivesRewriting(text, settings) {
  const tokens = text.match(/"(?:[^"\\]|\\.)*"(?:\s*:)?|-?\d[\d.eE+-]*/g) || [];
  const countKeys = (value) => (value && typeof value === "object"
    ? Object.values(value).reduce((sum, inner) => sum + countKeys(inner), Array.isArray(value) ? 0 : Object.keys(value).length) : 0);
  if (tokens.filter((token) => /^"[\s\S]*:$/.test(token)).length !== countKeys(settings)) return false;
  return tokens.filter((token) => !token.startsWith('"')).every((n) => Number.isFinite(Number(n)) && (/[.eE]/.test(n) || Number.isSafeInteger(Number(n))));
}

// Never overwrites an earlier backup, and never leaves half of one: the finished file gets its name in one step.
function backUp(target, bytes, mode) {
  const temporary = `${target}.snapshot-backup.tmp`;
  fs.rmSync(temporary, { force: true });
  try {
    fs.writeFileSync(temporary, bytes, { mode: mode & 0o600, flag: "wx" });
    for (let number = 1; ; number++) {
      const backup = `${target}.snapshot-v1${number > 1 ? `.${number}` : ""}.bak`;
      if (fs.existsSync(backup)) {
        if (fs.readFileSync(backup).equals(bytes)) return backup;
        continue;
      }
      fs.renameSync(temporary, backup);
      return backup;
    }
  } finally { fs.rmSync(temporary, { force: true }); }
}

// Returns { state: "none" | "removed" | "unreadable" | "failed", settings, why, backup, left }.
function cleanSettings(settingsFile) {
  let target; let bytes; let settings;
  try {
    target = fs.realpathSync(settingsFile); // settings.json may be a link into a dotfiles folder: keep the link
    bytes = fs.readFileSync(target);
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const mark = text.startsWith("\uFEFF") ? "\uFEFF" : "";
    settings = JSON.parse(text.slice(mark.length));
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("it isn't a JSON object");
    const safe = survivesRewriting(text, settings);
    const removed = withoutVersion1(settings);
    const left = /skills[\\/]+snapshot[\\/]+hook\.js/i.test(JSON.stringify(settings.hooks || {}));
    if (!removed) return { state: "none", settings, left };
    if (!safe) return { state: "failed", settings, why: "it has very large numbers or repeated keys, which rewriting would change. Remove the entries that run snapshot/hook.js by hand" };
    try {
      fs.accessSync(target, fs.constants.W_OK);
      const mode = fs.statSync(target).mode & 0o777;
      const backup = backUp(target, bytes, mode);
      const indent = (text.match(/\n([ \t]+)"/) || [])[1] || 2;
      const lineEnd = text.includes("\r\n") ? "\r\n" : "\n";
      const next = mark + JSON.stringify(settings, null, indent).replace(/\n/g, lineEnd) + (/\n$/.test(text) ? lineEnd : "");
      replaceFile(target, next, mode, () => { if (!fs.readFileSync(target).equals(bytes)) throw new Error("it changed while this ran"); });
      return { state: "removed", settings, backup, left };
    } catch (error) { return { state: "failed", settings, why: error.message }; }
  } catch (error) {
    return error.code === "ENOENT" && !isLink(settingsFile) ? { state: "none", settings: {} } : { state: "unreadable", settings: {}, why: error.message };
  }
}

const isLink = (file) => { try { return fs.lstatSync(file).isSymbolicLink(); } catch { return false; } };

// Version 1 always wrote to the usual folder, whatever CLAUDE_CONFIG_DIR said. Gives back the problems, for printing last.
function cleanAllSettings() {
  const problems = [];
  const files = [...new Set([claudeFolder, configFolder].map((folder) => path.join(folder, "settings.json")))];
  for (const file of files) {
    const result = cleanSettings(file);
    if (result.state === "removed") console.log(`Removed version 1's hooks from ${file}\n  Backup: ${result.backup}`);
    if (result.left) console.log(`Another hook in ${file} also mentions snapshot/hook.js. It isn't exactly version 1's, so it was left alone.`);
    if (result.state === "unreadable") problems.push(`Could not read ${file} (${result.why}). It was not changed, and version 1's hooks may still be in it. Fix the file and run this again.`);
    if (result.state === "failed") problems.push(`Could not change ${file} (${result.why}). It was not changed. Version 1's hooks are still in it, and do nothing. Then run this again.`);
  }
  return problems;
}

// Why nothing is saved although the hooks are loaded, or null.
function switchedOff() {
  let settings = {};
  try { settings = JSON.parse(fs.readFileSync(path.join(configFolder, "settings.json"), "utf8").replace(/^\uFEFF/, "")) || {}; } catch { /* absent or reported elsewhere */ }
  if (settings.disableAllHooks === true) return '"disableAllHooks" is true in your settings';
  if ((process.env.CLAUDE_SNAPSHOT || settings.env?.CLAUDE_SNAPSHOT) === "off") return "CLAUDE_SNAPSHOT is set to off";
  return null;
}

// ---------- commands ----------

const again = `node "${path.join(FOLDER, "install-hook.js")}"`;

// Stops before anything is changed when the result could only mislead: a copy that isn't installed, or another user's files.
function checkPlace() {
  const usual = skillIn(claudeFolder);
  if (!sameFolder(FOLDER, usual) && !sameFolder(FOLDER, skillIn(configFolder))) {
    throw new Error(`this copy, in ${FOLDER}, isn't installed. Nothing was changed. To install: npx claudesuite install snapshot. An installed copy has its own ${path.join(usual, "install-hook.js")}`);
  }
  if (process.getuid?.() === 0 && fs.statSync(os.homedir()).uid !== 0) {
    throw new Error("this runs as root in another user's home folder, and that user could lose access to their settings. Nothing was changed. Run it without sudo");
  }
}

async function install() {
  if (!fs.existsSync(path.join(FOLDER, "hook.js"))) throw new Error(`hook.js is missing from ${FOLDER}. Run: npx claudesuite install snapshot`);
  writePluginFiles();
  if (!sameFolder(FOLDER, skillIn(configFolder))) {
    console.log(`CLAUDE_CONFIG_DIR is set, so Claude Code looks for skills in ${path.join(configFolder, "skills")} and won't see this folder.`);
    console.log(`Automatic saving is OFF. Copy ${FOLDER} there and run install-hook.js in the copy.`);
    return;
  }
  const answer = await checkClaudeCode();
  if (answer.state === "loaded") {
    const problems = cleanAllSettings();
    const off = switchedOff();
    if (off) console.log(`Claude Code loads Snapshot's hooks, but nothing is saved while ${off}.`);
    else console.log("Snapshot is on: Claude Code loads its hooks. New sessions save where you are after every reply.");
    console.log(`Pages: ${path.join(claudeFolder, "snapshots")}   Switch off: set CLAUDE_SNAPSHOT=off`);
    problems.forEach((line) => console.log(line));
    return;
  }
  if (answer.state === "unknown") {
    console.log("Snapshot's files are in place, but Claude Code could not be asked whether it loads them.");
    console.log(`Check with: claude plugin list   It should show ${PLUGIN} as loaded. If that command fails, run: claude update`);
  } else {
    console.log("Automatic saving is OFF. /snapshot still works.");
    if (answer.state === "old") console.log(`Claude Code ${answer.version} is too old: Snapshot needs ${OLDEST.join(".")}. Run: claude update`);
    if (answer.state === "off") console.log(`Snapshot was switched off in Claude Code. Run: claude plugin enable ${PLUGIN}`);
    if (answer.state === "elsewhere") console.log(`Claude Code loads another copy of Snapshot, from ${answer.folder}.`);
    if (answer.state === "missing" && answer.why) console.log(`Claude Code says: ${answer.why}`);
    if (answer.state === "missing" && !answer.why) console.log("Claude Code doesn't load plugins from the skills folder. An organisation's settings can cause that.");
  }
  console.log(`Then run this again: ${again}`);
}

function uninstall() {
  const stuck = [];
  for (const name of Object.keys(PLUGIN_FILES)) {
    const file = path.join(FOLDER, name);
    try { fs.rmSync(file, { force: true }); } catch (error) { stuck.push(`Could not delete ${file} (${error.message}). Delete it by hand, or the hooks stay on.`); }
  }
  for (const name of [".claude-plugin", "hooks"]) { try { fs.rmdirSync(path.join(FOLDER, name)); } catch { /* absent, or holds something that isn't ours */ } }
  const problems = [...cleanAllSettings(), ...stuck];
  if (!stuck.length) console.log("Snapshot's hooks are off for new sessions. Your saved pages are still there.");
  console.log(`To remove the skill as well, delete this folder: ${FOLDER}`);
  problems.forEach((line) => console.log(line));
}

async function main() {
  try {
    checkPlace();
    if (process.argv.includes("--uninstall")) uninstall(); else await install();
  } catch (error) {
    console.log(`Snapshot could not finish: ${error.message}.`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();
else module.exports = { isVersion1, withoutVersion1, survivesRewriting, PLUGIN_FILES }; // for the tests
