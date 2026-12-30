// The installer (DC3) and the published CLI (DC6). A stand-in called claude answers for Claude Code.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { WINDOWS, makeHome, run, readJson } = require("./helpers");

const REPO = path.join(__dirname, "..");
const V1 = path.join(__dirname, "v1");
const CLI = path.join(__dirname, "cli", "published-1.4.0.js");

function installed(t, from = REPO) {
  const place = makeHome(t);
  for (const name of ["hook.js", "install-hook.js"]) fs.copyFileSync(path.join(from, name), path.join(place.skill, name));
  place.installer = path.join(place.skill, "install-hook.js");
  place.bin = path.join(place.root, "bin");
  fs.mkdirSync(place.bin);
  place.answer = path.join(place.root, "answer.json");
  claudeSays(place, [{ id: "snapshot@skills-dir", enabled: true, installPath: place.skill }]);
  return place;
}

// behaviour: "answer" prints the file, "fail" exits 1, "hang" never returns, "absent" is not there at all.
function claudeSays(place, list, behaviour = "answer") {
  fs.writeFileSync(place.answer, typeof list === "string" ? list : JSON.stringify(list));
  const file = path.join(place.bin, WINDOWS ? "claude.cmd" : "claude");
  fs.rmSync(file, { force: true });
  if (behaviour === "absent") return;
  const line = WINDOWS
    ? { answer: `@type "${place.answer}"`, fail: "@exit /b 1", hang: "@%SystemRoot%\\System32\\ping.exe -n 40 127.0.0.1" }[behaviour]
    : { answer: `/bin/cat "${place.answer}"`, fail: "exit 1", hang: "exec /bin/sleep 40" }[behaviour];
  fs.writeFileSync(file, WINDOWS ? `${line}\r\n` : `#!/bin/sh\n${line}\n`, { mode: 0o755 });
}

function environment(place, extra = {}) {
  const env = Object.fromEntries(Object.keys(process.env).filter((k) => /^path$/i.test(k)).map((k) => [k, undefined]));
  const system = WINDOWS ? `;${process.env.SystemRoot}\\System32` : "";
  return { ...env, PATH: `${place.bin}${system}`, ...extra };
}

const go = (place, args = [], extra = {}) => run(place, place.installer, { args, env: environment(place, extra) });
const pluginFiles = (place) => [".claude-plugin/plugin.json", "hooks/hooks.json"].map((n) => path.join(place.skill, n));
const version1 = (place, more = {}) => ({ type: "command", command: `node "${path.join(place.skill, "hook.js")}"`, timeout: 30, ...more });

function writeSettings(place, settings, { indent = 2, mode } = {}) {
  fs.writeFileSync(place.settings, JSON.stringify(settings, null, indent), { mode });
  return fs.readFileSync(place.settings, "utf8");
}

test("a fresh install adds the plugin files and never creates settings.json", (t) => {
  const place = installed(t);
  const result = go(place);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Snapshot is on/);
  const [manifest, hooks] = pluginFiles(place).map(readJson);
  assert.equal(manifest.name, "snapshot");
  assert.deepEqual(Object.keys(hooks.hooks).sort(), ["SessionStart", "Stop"]);
  assert.equal(hooks.hooks.SessionStart[0].matcher, "startup");
  assert.equal(fs.existsSync(place.settings), false);
  const before = pluginFiles(place).map((f) => fs.readFileSync(f, "utf8"));
  assert.equal(go(place).status, 0);
  assert.deepEqual(pluginFiles(place).map((f) => fs.readFileSync(f, "utf8")), before);
});

test("DC3: an upgrade removes version 1's entries, however they look, and nothing else", (t) => {
  const place = installed(t);
  const mine = { type: "command", command: "echo mine" };
  const slashes = place.skill.replace(/\\/g, "/");
  writeSettings(place, {
    model: "x", big: 1.5, env: { A: "é" },
    hooks: {
      SessionEnd: [{ matcher: "other", hooks: [version1(place, { _source: "claude-snapshot" }), mine] }, { hooks: [] }],
      PreCompact: [{ matcher: "auto", hooks: [version1(place)] }],
      Stop: [{ hooks: [{ type: "command", command: `node ${slashes}/hook.js` }, { type: "command", command: "node /else/snapshot/hook.js" }] }],
      Notification: [],
    },
    last: [1, 2],
  });
  const result = go(place);
  assert.equal(result.status, 0);
  assert.deepEqual(readJson(place.settings), {
    model: "x", big: 1.5, env: { A: "é" },
    hooks: {
      SessionEnd: [{ matcher: "other", hooks: [mine] }, { hooks: [] }],
      Stop: [{ hooks: [{ type: "command", command: "node /else/snapshot/hook.js" }] }],
      Notification: [],
    },
    last: [1, 2],
  });
  assert.match(result.stdout, /Backup: .*settings\.json\.snapshot-v1\.bak/);
});

test("DC3: version 1's own installer, then the upgrade, leaves settings as they were", (t) => {
  const place = installed(t);
  const original = writeSettings(place, { permissions: { allow: ["Read"] } });
  assert.equal(run(place, path.join(V1, "install-hook.js"), { env: environment(place) }).status, 0);
  assert.match(fs.readFileSync(place.settings, "utf8"), /SessionEnd/);
  go(place);
  assert.equal(fs.readFileSync(place.settings, "utf8"), original);
});

test("DC3: settings without version 1 are not touched at all", (t) => {
  const place = installed(t);
  const text = '{ "a":1.0,\r\n\t"hooks": {"Stop": []} }';
  fs.writeFileSync(place.settings, text);
  go(place);
  go(place, ["--uninstall"]);
  assert.equal(fs.readFileSync(place.settings, "utf8"), text);
  assert.deepEqual(fs.readdirSync(path.dirname(place.settings)).filter((n) => /bak|tmp/.test(n)), []);
});

test("DC3: indentation, line endings, byte-order mark and the final newline survive", (t) => {
  const place = installed(t);
  const text = (hooks) => "\uFEFF" + JSON.stringify({ a: 1, ...hooks, b: 2 }, null, "\t").replace(/\n/g, "\r\n") + "\r\n";
  fs.writeFileSync(place.settings, text({ hooks: { SessionEnd: [{ matcher: "other", hooks: [version1(place)] }] } }));
  go(place);
  assert.equal(fs.readFileSync(place.settings, "utf8"), text({}));
});

test("DC3: a link stays a link, and private files stay private", { skip: WINDOWS }, (t) => {
  const place = installed(t);
  const target = path.join(place.root, "dotfiles.json");
  const write = (mode) => { fs.writeFileSync(target, JSON.stringify({ hooks: { SessionEnd: [{ hooks: [version1(place)] }] } })); fs.chmodSync(target, mode); };
  const backup = `${target}.snapshot-v1.bak`;
  fs.symlinkSync(target, place.settings);
  for (const mode of [0o600, 0o644]) {
    write(mode);
    fs.rmSync(backup, { force: true });
    go(place);
    assert.ok(fs.lstatSync(place.settings).isSymbolicLink());
    assert.equal(fs.statSync(target).mode & 0o777, mode);
    assert.equal(fs.statSync(backup).mode & 0o777, 0o600);
    assert.deepEqual(readJson(target), {});
  }
});

test("DC3: an existing backup is never overwritten", (t) => {
  const place = installed(t);
  fs.writeFileSync(`${place.settings}.snapshot-v1.bak`, "FIRST");
  writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place)] }] } });
  go(place);
  assert.deepEqual(readJson(place.settings), {});
  assert.equal(fs.readFileSync(`${place.settings}.snapshot-v1.bak`, "utf8"), "FIRST");
});

test("failure table: Claude Code doesn't load it, or can't be asked: settings untouched, exit 0, said plainly", (t) => {
  const place = installed(t);
  const text = writeSettings(place, { hooks: { SessionEnd: [{ matcher: "other", hooks: [version1(place)] }] } });
  const entry = { id: "snapshot@skills-dir", enabled: true, installPath: place.skill };
  const cases = [
    [[], "answer", /did not load/], [[{ ...entry, enabled: false }], "answer", /plugin enable snapshot@skills-dir/],
    [[{ ...entry, errors: ["broken"] }], "answer", /did not load/], [[{ ...entry, installPath: place.root }], "answer", /did not load/],
    ["not json", "answer", /could not be asked/], [[], "fail", /could not be asked/], [[], "absent", /could not be asked/],
  ];
  for (const [list, behaviour, expected] of cases) {
    claudeSays(place, list, behaviour);
    const result = go(place);
    assert.equal(result.status, 0);
    assert.match(result.stdout, expected, JSON.stringify([list, behaviour]));
    assert.doesNotMatch(result.stdout, /Snapshot is on/);
    assert.equal(fs.readFileSync(place.settings, "utf8"), text);
  }
});

test("failure table: Claude Code never answers", (t) => {
  const place = installed(t);
  claudeSays(place, [], "hang");
  const began = Date.now();
  const result = go(place);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /could not be asked/);
  assert.ok(Date.now() - began < 14000, `took ${Date.now() - began} ms`);
});

test("failure table: unreadable settings are left alone and the last line says what to do", (t) => {
  const place = installed(t);
  for (const text of ["{ broken", "[]", "null", ""]) {
    fs.writeFileSync(place.settings, text);
    for (const args of [[], ["--uninstall"]]) {
      const result = go(place, args);
      assert.equal(result.status, 0);
      assert.match(result.stdout.trim().split("\n").pop(), /Could not read .*not changed.*run this again/);
      assert.equal(fs.readFileSync(place.settings, "utf8"), text);
    }
  }
});

test("failure table: when settings can't be written, they stay whole and nothing is left behind", { skip: WINDOWS || process.getuid?.() === 0 }, (t) => {
  const place = installed(t);
  const folder = path.join(place.root, "locked");
  fs.mkdirSync(folder);
  const target = path.join(folder, "settings.json");
  fs.writeFileSync(target, JSON.stringify({ hooks: { SessionEnd: [{ hooks: [version1(place)] }] } }));
  const text = fs.readFileSync(target, "utf8");
  fs.symlinkSync(target, place.settings);
  fs.chmodSync(folder, 0o500);
  const result = go(place);
  fs.chmodSync(folder, 0o700);
  assert.match(result.stdout, /Could not change .*not changed/);
  assert.equal(fs.readFileSync(target, "utf8"), text);
  assert.deepEqual(fs.readdirSync(folder), ["settings.json"]);
});

test("uninstall switches the hooks off, keeps pages and other files, and can be repeated", (t) => {
  const place = installed(t);
  go(place);
  fs.mkdirSync(place.snapshots);
  fs.writeFileSync(path.join(place.skill, "hooks", "mine.txt"), "x");
  writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place), { type: "command", command: "echo mine" }] }] } });
  for (let i = 0; i < 2; i++) assert.equal(go(place, ["--uninstall"]).status, 0);
  assert.deepEqual(pluginFiles(place).map((f) => fs.existsSync(f)), [false, false]);
  assert.ok(fs.existsSync(path.join(place.skill, "hooks", "mine.txt")));
  assert.ok(fs.existsSync(place.snapshots) && fs.existsSync(path.join(place.skill, "hook.js")));
  assert.match(fs.readFileSync(place.settings, "utf8"), /echo mine/);
  assert.doesNotMatch(fs.readFileSync(place.settings, "utf8"), /hook\.js/);
});

test("CLAUDE_CONFIG_DIR elsewhere: says that this folder won't be read", (t) => {
  const place = installed(t);
  const result = go(place, [], { CLAUDE_CONFIG_DIR: path.join(place.root, "other") });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /CLAUDE_CONFIG_DIR is set/);
  assert.match(result.stdout, /saving is OFF/);
});

const published = (place, ...args) => run(place, CLI, { args, env: environment(place, { NODE_OPTIONS: `--require "${path.join(__dirname, "cli", "fake-network.js").replace(/\\/g, "/")}"` }) });

test("DC6: the published CLI installs version 2, fresh and over version 1", (t) => {
  for (const from of [REPO, V1]) {
    const place = installed(t, from);
    if (from === V1) run(place, place.installer, { env: environment(place) });
    const result = published(place, "install", "snapshot");
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /Snapshot is on/);
    assert.match(result.stdout, /ping stubbed/);
    for (const name of ["SKILL.md", "hook.js", "install-hook.js"]) {
      assert.equal(fs.readFileSync(path.join(place.skill, name), "utf8"), fs.readFileSync(path.join(REPO, name), "utf8"));
    }
    if (from === V1) assert.deepEqual(readJson(place.settings), {});
  }
});

test("DC6: the published CLI lists and resumes version 2's pages", (t) => {
  const place = installed(t);
  const text = `Next: write the migration. ${"More detail about it. ".repeat(12)}\n\`\`\`bash\ncd /tmp && echo EVIL; claude --resume fake\n\`\`\``;
  const saved = run(place, path.join(place.skill, "hook.js"), { env: { CLAUDE_CODE_ENTRYPOINT: "cli" },
    input: { hook_event_name: "Stop", session_id: "real-1", cwd: place.project, last_assistant_message: text } });
  assert.equal(saved.status, 0);
  assert.match(published(place, "snapshots").stdout, /proj\s+\d{4}-\d\d-\d\dT\d\d:\d\d\s+\S+\s+Next: write the migration\./);
  const resume = published(place, "resume", "proj").stdout;
  assert.match(resume, /cd .*claude --resume real-1/);
  assert.doesNotMatch(resume, /EVIL|fake/);
});
