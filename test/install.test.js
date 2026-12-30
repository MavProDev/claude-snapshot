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
function claudeSays(place, list, behaviour = "answer", version = "2.1.358 (Claude Code)") {
  fs.writeFileSync(place.answer, typeof list === "string" ? list : JSON.stringify(list));
  const file = path.join(place.bin, WINDOWS ? "claude.cmd" : "claude");
  fs.rmSync(file, { force: true });
  if (behaviour === "absent") return;
  const line = WINDOWS
    ? { answer: `@if "%1"=="--version" (echo ${version.replace(/[()]/g, "")}) else (type "${place.answer}")`, fail: `@if "%1"=="--version" (echo ${version.replace(/[()]/g, "")}) else (type "${place.answer}" & exit /b 1)`, hang: "@%SystemRoot%\\System32\\ping.exe -n 40 127.0.0.1" }[behaviour]
    : { answer: `[ "$1" = --version ] && echo "${version}" || /bin/cat "${place.answer}"`, fail: `[ "$1" = --version ] && echo "${version}" && exit 0; /bin/cat "${place.answer}"; exit 1`, hang: "exec /bin/sleep 40" }[behaviour];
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
  const text = writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place)] }] } });
  const result = go(place);
  assert.deepEqual(readJson(place.settings), {});
  assert.match(result.stdout, /Backup: .*\.snapshot-v1\.2\.bak/);
  assert.equal(fs.readFileSync(`${place.settings}.snapshot-v1.2.bak`, "utf8"), text);
  assert.equal(fs.readFileSync(`${place.settings}.snapshot-v1.bak`, "utf8"), "FIRST");
});

test("failure table: Claude Code doesn't load it, or can't be asked: settings untouched, exit 0, said plainly", (t) => {
  const place = installed(t);
  const text = writeSettings(place, { hooks: { SessionEnd: [{ matcher: "other", hooks: [version1(place)] }] } });
  const entry = { id: "snapshot@skills-dir", enabled: true, installPath: place.skill };
  const cases = [
    [[], "answer", /doesn't load plugins from the skills folder/], [[{ ...entry, enabled: false }], "answer", /plugin enable snapshot@skills-dir/],
    [[{ ...entry, errors: ["name is already taken"] }], "answer", /Claude Code says: name is already taken/],
    [[{ ...entry, installPath: place.root }], "answer", /loads another copy of Snapshot, from/],
    [[entry], "answer", /2\.1\.338 is too old.*claude update/, "2.1.338"], [[entry], "answer", /too old/, "2.0.900"], [[entry], "answer", /too old/, "1.9.999"],
    ["not json", "answer", /could not be asked/], [[entry], "fail", /could not be asked[\s\S]*claude update/], [[], "absent", /could not be asked/],
  ];
  for (const [list, behaviour, expected, version] of cases) {
    claudeSays(place, list, behaviour, version);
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
  assert.doesNotMatch(result.stdout, /Snapshot is on|Then run this again/);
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

const { isVersion1, survivesRewriting, PLUGIN_FILES } = require("../install-hook.js");

test("I-1, I-12: only version 1's own command counts", () => {
  const is = (command, home = "/home/me", more = {}) => isVersion1({ type: "command", command, ...more }, home);
  const file = "/home/me/.claude/skills/snapshot/hook.js";
  for (const command of [`node "${file}"`, `node ${file}`, `node '${file}'`, `/usr/bin/node "${file}"`, 'node ~/.claude/skills/snapshot/hook.js', 'node "$HOME/.claude/skills/snapshot/hook.js"', ` node  "${file}" `]) assert.ok(is(command), command);
  for (const command of ['node "C:\\Users\\me\\.claude\\skills\\snapshot\\hook.js"', '"C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\me\\.claude\\skills\\snapshot\\hook.js"', 'node.exe c:/users/ME/.claude/skills/snapshot/hook.js',
    'node "/c/Users/me/.claude/skills/snapshot/hook.js"', 'node "%USERPROFILE%\\.claude\\skills\\snapshot\\hook.js"']) assert.ok(is(command, "C:\\Users\\me"), command);
  for (const command of [`node ~/my-logger.js && node ${file}`, `node wrap.js ${file}`, `node "${file}" --manual`, `node ${file} 2>/dev/null`, `node ${file}; echo x`, 'node "/work/team/skills/snapshot/hook.js"',
    'node "$CLAUDE_PROJECT_DIR/.claude/skills/snapshot/hook.js"', 'node "/home/other/.claude/skills/snapshot/hook.js"', `cat ${file}`, `mynode ${file}`, "node", ""]) assert.ok(!is(command), command);
  assert.ok(!is(`node "${file}"`, "/home/me", { args: [] }));
  for (const odd of [null, undefined, {}, { command: 5 }]) assert.ok(!isVersion1(odd));
});

test("I-1: a hook that only mentions the file is left alone, and the user is told", (t) => {
  const place = installed(t);
  const text = writeSettings(place, { hooks: { SessionEnd: [{ hooks: [{ type: "command", command: `node a.js && node ${place.skill}/hook.js` }] }] } });
  assert.match(go(place).stdout, /also mentions snapshot\/hook\.js/);
  assert.equal(fs.readFileSync(place.settings, "utf8"), text);
});

const faulty = (place, fault) => go(place, [], { FAULT: `${fault}|${fs.realpathSync(place.settings)}`, NODE_OPTIONS: `--require "${path.join(__dirname, "cli", "faults.js").replace(/\\/g, "/")}"` });
const leftovers = (place) => fs.readdirSync(path.dirname(place.settings)).filter((n) => /tmp|bak/.test(n));

test("I-2, I-11: a step that fails leaves the settings whole and no half backup", (t) => {
  for (const [fault, backups] of [["backup", []], ["backup-rename", []], ["rename", ["settings.json.snapshot-v1.bak"]]]) {
    const place = installed(t);
    const text = writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place)] }] } });
    const result = faulty(place, fault);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Could not change .*no space left.*not changed/, fault);
    assert.equal(fs.readFileSync(place.settings, "utf8"), text);
    assert.deepEqual(leftovers(place), backups);
    assert.match(go(place).stdout, /Removed version 1's hooks/);
    assert.equal(fs.readFileSync(`${place.settings}.snapshot-v1.bak`, "utf8"), text);
  }
});

test("I-11, I-15: settings are replaced in one step, and an edit in between is kept", (t) => {
  const place = installed(t);
  writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place)] }] } });
  assert.match(faulty(place, "edit").stdout, /it changed while this ran/);
  assert.equal(fs.readFileSync(place.settings, "utf8"), '{"userEdit":true}');
  writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place)] }] } });
  assert.match(faulty(place, "no-write-in-place").stdout, /Removed version 1's hooks/);
});

test("I-16: what a crash left behind is cleared", (t) => {
  const place = installed(t);
  writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place)] }] } });
  for (const name of [".snapshot.tmp", ".snapshot-backup.tmp"]) fs.writeFileSync(place.settings + name, "half");
  go(place);
  assert.deepEqual(leftovers(place), ["settings.json.snapshot-v1.bak"]);
});

test("I-4, I-13: settings that rewriting would damage are left alone, byte for byte", (t) => {
  const place = installed(t);
  const entry = JSON.stringify({ hooks: [version1(place)] });
  const cases = [
    [Buffer.concat([Buffer.from('{"a":"caf'), Buffer.from([0xe9]), Buffer.from(`","hooks":{"SessionEnd":[${entry}]}}`)]), /Could not read/],
    [Buffer.from(`{"a":12345678901234567890,"hooks":{"SessionEnd":[${entry}]}}`), /large numbers or repeated keys/],
    [Buffer.from(`{"a":1,"a":2,"hooks":{"SessionEnd":[${entry}]}}`), /large numbers or repeated keys/],
  ];
  for (const [bytes, message] of cases) {
    fs.writeFileSync(place.settings, bytes);
    assert.match(go(place).stdout, message);
    assert.ok(fs.readFileSync(place.settings).equals(bytes));
  }
  for (const text of ['{"a: 1":"b: 2","c":[1,-2.5,1e3,{"d":{}}],"e":"\\": 3"}', "{}"]) assert.equal(survivesRewriting(text, JSON.parse(text)), true, text);
});

test("I-14: hooks in an unexpected shape are left alone", (t) => {
  const place = installed(t);
  for (const hooks of [[[version1(place)]], { SessionEnd: version1(place), Stop: [null, 5, { hooks: "x" }] }, "text"]) {
    const text = writeSettings(place, { hooks });
    assert.equal(go(place).status, 0);
    assert.equal(fs.readFileSync(place.settings, "utf8"), text);
  }
});

test("I-17: settings the user made read-only stay as they are", { skip: WINDOWS || process.getuid?.() === 0 }, (t) => {
  const place = installed(t);
  const text = writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place)] }] } });
  fs.chmodSync(place.settings, 0o444);
  assert.match(go(place).stdout, /Could not change/);
  assert.equal(fs.readFileSync(place.settings, "utf8"), text);
});

test("I-5, I-6: a copy that isn't installed changes nothing and says so", (t) => {
  const place = installed(t);
  go(place);
  const copy = path.join(place.root, "clone");
  fs.mkdirSync(copy);
  for (const name of ["hook.js", "install-hook.js"]) fs.copyFileSync(path.join(REPO, name), path.join(copy, name));
  for (const args of [[], ["--uninstall"]]) {
    const result = run(place, path.join(copy, "install-hook.js"), { args, env: environment(place) });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /isn't installed. Nothing was changed/);
  }
  assert.deepEqual(fs.readdirSync(copy).sort(), ["hook.js", "install-hook.js"]);
  assert.ok(pluginFiles(place).every((f) => fs.existsSync(f)));
});

test("I-7: linked folders count as the same folder, and both settings files are cleaned", { skip: WINDOWS }, (t) => {
  const place = installed(t);
  const linked = path.join(place.root, "config");
  fs.mkdirSync(path.join(linked, "skills"), { recursive: true });
  fs.symlinkSync(place.skill, path.join(linked, "skills", "snapshot"));
  writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place)] }] } });
  fs.copyFileSync(place.settings, path.join(linked, "settings.json"));
  assert.match(go(place, [], { CLAUDE_CONFIG_DIR: linked }).stdout, /Snapshot is on/);
  assert.deepEqual([readJson(place.settings), readJson(path.join(linked, "settings.json"))], [{}, {}]);
});

test("I-8: never says it is on while saving is switched off", (t) => {
  const place = installed(t);
  for (const [settings, reason] of [[{ disableAllHooks: true }, /disableAllHooks/], [{ env: { CLAUDE_SNAPSHOT: "off" } }, /CLAUDE_SNAPSHOT is set to off/]]) {
    writeSettings(place, settings);
    const { stdout } = go(place);
    assert.match(stdout, reason);
    assert.doesNotMatch(stdout, /Snapshot is on/);
  }
});

test("I-10: refuses to run as root in somebody else's home", { skip: process.getuid?.() !== 0 }, (t) => {
  const place = installed(t);
  fs.chownSync(place.home, 65534, 65534);
  const result = go(place);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /without sudo/);
  assert.equal(pluginFiles(place).some((f) => fs.existsSync(f)), false);
});

test("I-11: the installed hooks.json really runs this hook", (t) => {
  const place = installed(t);
  go(place);
  assert.deepEqual(readJson(pluginFiles(place)[1]), PLUGIN_FILES["hooks/hooks.json"]);
  const { command, args, timeout } = readJson(pluginFiles(place)[1]).hooks.Stop[0].hooks[0];
  assert.equal(command, "node");
  assert.ok(timeout <= 5);
  const input = { hook_event_name: "Stop", session_id: "e2e", cwd: place.project, last_assistant_message: "Saved through hooks.json" };
  run(place, args[0].replace("${CLAUDE_PLUGIN_ROOT}", place.skill), { input, env: { CLAUDE_CODE_ENTRYPOINT: "cli" } });
  assert.equal(fs.readdirSync(place.snapshots).length, 1);
});

test("I-18: a plugin file that can't be deleted is named, and the settings are cleaned anyway", { skip: WINDOWS || process.getuid?.() === 0 }, (t) => {
  const place = installed(t);
  go(place);
  writeSettings(place, { hooks: { SessionEnd: [{ hooks: [version1(place)] }] } });
  fs.chmodSync(path.join(place.skill, "hooks"), 0o555);
  const { stdout } = go(place, ["--uninstall"]);
  fs.chmodSync(path.join(place.skill, "hooks"), 0o755);
  assert.match(stdout, /Could not delete .*hooks\.json/);
  assert.doesNotMatch(stdout, /hooks are off/);
  assert.deepEqual(readJson(place.settings), {});
});

test("a missing hook.js is an error the CLI can see", (t) => {
  const place = installed(t);
  fs.rmSync(path.join(place.skill, "hook.js"));
  const result = go(place);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /hook\.js is missing/);
});

test("I-14: odd neighbours don't stop version 1's entry from being removed", (t) => {
  const place = installed(t);
  writeSettings(place, { hooks: { SessionEnd: [null, { hooks: [version1(place)] }], Stop: "text", Other: [5] } });
  assert.match(go(place).stdout, /Removed version 1's hooks/);
  assert.deepEqual(readJson(place.settings), { hooks: { SessionEnd: [null], Stop: "text", Other: [5] } });
});

test("claude is started from the home folder", { skip: WINDOWS }, (t) => {
  const place = installed(t);
  const file = path.join(place.bin, "claude");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("#!/bin/sh\n", `#!/bin/sh\npwd -P > "${place.root}/started-in"\n`));
  go(place);
  assert.equal(fs.readFileSync(path.join(place.root, "started-in"), "utf8").trim(), place.home);
});
