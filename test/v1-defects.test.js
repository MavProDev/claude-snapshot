// Shows the defects of version 1, using frozen copies of its scripts in test/v1/. Each test passes while the defect is there.
// Version 2's own tests cover the same cases the other way round. The IDs are those of audit/01-AUDIT.md.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { WINDOWS, makeHome, run, latestFiles, onlyLatest, readJson } = require("./helpers");

const V1 = path.join(__dirname, "v1");
const say = (text) => JSON.stringify({ type: "assistant", message: { content: text } });

function installed(t) {
  const place = makeHome(t);
  for (const name of ["hook.js", "install-hook.js"]) fs.copyFileSync(path.join(V1, name), path.join(place.skill, name));
  place.hook = path.join(place.skill, "hook.js");
  place.installer = path.join(place.skill, "install-hook.js");
  return place;
}

function endSession(place, id, lines, cwd = place.project) {
  const transcript = path.join(place.root, `${id}.jsonl`);
  fs.writeFileSync(transcript, lines.map((line) => line + "\n").join(""));
  const result = run(place, place.hook, {
    input: { session_id: id, cwd, hook_event_name: "SessionEnd", transcript_path: transcript },
  });
  assert.equal(result.status, 0);
}

test("the frozen scripts are version 1's", () => {
  // Line endings are ignored because git may change them on Windows.
  const hash = (name) => crypto.createHash("sha256")
    .update(fs.readFileSync(path.join(V1, name), "utf8").replace(/\r\n/g, "\n")).digest("hex").slice(0, 16);
  assert.equal(hash("hook.js"), "a958291b2c89becf");
  assert.equal(hash("install-hook.js"), "664851b4814b0b47");
});

test("control: version 1 works on its own happy path", (t) => {
  const place = installed(t);
  endSession(place, "abc-123", fs.readFileSync(path.join(V1, "transcript.jsonl"), "utf8").split(/\r?\n/).filter(Boolean));
  const body = onlyLatest(place);
  assert.match(body, /Refactoring auth middleware/);
  assert.match(body, /claude --resume abc-123/);
});

test("C1: the save is wired for one exit reason only", (t) => {
  const place = installed(t);
  assert.equal(run(place, place.installer).status, 0);
  assert.equal(readJson(place.settings).hooks.SessionEnd[0].matcher, "other");
});

test("C2: uninstalling deletes another tool's hook in the same group", (t) => {
  const place = installed(t);
  run(place, place.installer);
  const settings = readJson(place.settings);
  settings.hooks.SessionEnd[0].hooks.push({ type: "command", command: "echo mine" });
  fs.writeFileSync(place.settings, JSON.stringify(settings));
  run(place, place.installer, { args: ["--uninstall"] });
  assert.doesNotMatch(fs.readFileSync(place.settings, "utf8"), /echo mine/);
});

test("C3: a manual save replaces a good breadcrumb with an empty one", (t) => {
  const place = installed(t);
  endSession(place, "good", [say("GOOD NEXT STEP")]);
  run(place, place.hook, { args: ["--manual"] });
  assert.match(onlyLatest(place), /empty session/);
  assert.match(onlyLatest(place), /claude --resume <unknown>/);
});

test("H1: one null line in the transcript means nothing is saved", (t) => {
  const place = installed(t);
  endSession(place, "n", ["null", say("hello"), "null"]);
  assert.equal(latestFiles(place).length, 0);
});

test("H2: an empty session replaces a good breadcrumb", (t) => {
  const place = installed(t);
  endSession(place, "good", [say("GOOD NEXT STEP")]);
  endSession(place, "empty", []);
  assert.doesNotMatch(onlyLatest(place), /GOOD NEXT STEP/);
});

test("H3: a private, linked settings.json becomes a readable ordinary file", { skip: WINDOWS }, (t) => {
  const place = installed(t);
  const target = path.join(place.root, "dotfiles.json");
  fs.writeFileSync(target, "{}", { mode: 0o600 });
  fs.symlinkSync(target, place.settings);
  run(place, place.installer);
  const stat = fs.lstatSync(place.settings);
  assert.equal(stat.isSymbolicLink(), false);
  assert.notEqual(stat.mode & 0o077, 0);
});

test("H4: a key in a reply is copied into a file others can read", (t) => {
  const place = installed(t);
  const key = "sk-ant-" + "api03-" + "A".repeat(24);
  endSession(place, "s", [say(`Set it to ${key}`)]);
  assert.ok(onlyLatest(place).includes(key));
  if (!WINDOWS) assert.notEqual(fs.statSync(latestFiles(place)[0]).mode & 0o077, 0);
});

test("H7: an old recap hides the newest reply", (t) => {
  const place = installed(t);
  const recap = JSON.stringify({ type: "system", subtype: "away_summary", content: "OLD RECAP" });
  endSession(place, "s", [recap, say("NEWEST STATE")]);
  assert.match(onlyLatest(place), /OLD RECAP/);
  assert.doesNotMatch(onlyLatest(place), /NEWEST STATE/);
});

test("H8: without its private marker, uninstalling leaves the hooks and says they are gone", (t) => {
  const place = installed(t);
  run(place, place.installer);
  const settings = readJson(place.settings);
  for (const groups of Object.values(settings.hooks)) for (const g of groups) for (const h of g.hooks) delete h._source;
  fs.writeFileSync(place.settings, JSON.stringify(settings));
  const result = run(place, place.installer, { args: ["--uninstall"] });
  assert.match(result.stdout, /hooks removed/);
  assert.match(fs.readFileSync(place.settings, "utf8"), /hook\.js/);
});

test("H9: two projects share one folder", (t) => {
  const place = installed(t);
  const one = path.join(place.root, "a", "b");
  const two = path.join(place.root, "a-b");
  fs.mkdirSync(one, { recursive: true });
  fs.mkdirSync(two);
  endSession(place, "one", [say("PROJECT ONE")], one);
  endSession(place, "two", [say("PROJECT TWO")], two);
  assert.equal(latestFiles(place).length, 1);
  assert.doesNotMatch(onlyLatest(place), /PROJECT ONE/);
});
