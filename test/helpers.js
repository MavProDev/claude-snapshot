// Shared by the tests. Every run gets its own throwaway home folder, so nothing touches the real ~/.claude.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const WINDOWS = process.platform === "win32";

function makeHome(t) {
  // realpath: macOS's temp folder is a link, and the scripts may report the real path.
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "snapshot-test-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const home = path.join(root, "home");
  const project = path.join(root, "proj");
  const skill = path.join(home, ".claude", "skills", "snapshot");
  fs.mkdirSync(skill, { recursive: true });
  fs.mkdirSync(project);
  return {
    root, home, project, skill,
    settings: path.join(home, ".claude", "settings.json"),
    snapshots: path.join(home, ".claude", "snapshots"),
  };
}

// Runs a script the way Claude Code would: JSON on stdin, no shell.
function run(place, script, { args = [], input = "", cwd = place.project, env = {} } = {}) {
  const clean = { ...process.env };
  for (const name of Object.keys(clean)) if (/^CLAUDE/i.test(name)) delete clean[name];
  return spawnSync(process.execPath, [script, ...args], {
    cwd,
    input: typeof input === "string" ? input : JSON.stringify(input),
    encoding: "utf8",
    env: { ...clean, HOME: place.home, USERPROFILE: place.home, ...env },
  });
}

function latestFiles(place) {
  if (!fs.existsSync(place.snapshots)) return [];
  return fs.readdirSync(place.snapshots)
    .map((name) => path.join(place.snapshots, name, "latest.md"))
    .filter((file) => fs.existsSync(file));
}

function onlyLatest(place) {
  const files = latestFiles(place);
  if (files.length !== 1) throw new Error(`expected one latest.md, found ${files.length}`);
  return fs.readFileSync(files[0], "utf8");
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

module.exports = { WINDOWS, makeHome, run, latestFiles, onlyLatest, readJson };
