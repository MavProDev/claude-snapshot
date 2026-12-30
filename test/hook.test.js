// Version 2's hook. IDs in the names are the done criteria in audit/03-PLAN.md.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { WINDOWS, makeHome, run, latestFiles, onlyLatest } = require("./helpers");

const HOOK = path.join(__dirname, "..", "hook.js");
const hook = require("../hook.js");
const LONG = (text) => `${text} ${"The details of this step are written out here. ".repeat(6)}`;
const PERSON = { CLAUDE_CODE_ENTRYPOINT: "cli" };

function stop(place, id, text, { cwd = place.project, env = {}, extra = {} } = {}) {
  const result = run(place, HOOK, {
    cwd,
    env: { ...PERSON, ...env },
    input: { session_id: id, cwd, hook_event_name: "Stop", last_assistant_message: text, background_tasks: [], session_crons: [], ...extra },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "", "a save must print nothing");
  assert.equal(result.stderr, "");
}

// What "where was I?" prints in a new session.
const show = (place, { id = "asking", cwd = place.project } = {}) => run(place, HOOK, { args: ["--show"], cwd, env: { ...PERSON, CLAUDE_CODE_SESSION_ID: id } }).stdout;

function manual(place, text, { env = {}, id = "m1" } = {}) {
  const file = path.join(place.root, "note.md");
  fs.writeFileSync(file, text);
  const result = run(place, HOOK, { args: ["--manual", "--file", file], env: { ...PERSON, CLAUDE_CODE_SESSION_ID: id, ...env } });
  return { ...result, file };
}

const records = (place) => fs.readdirSync(place.snapshots, { recursive: true }).map(String).filter((n) => n.endsWith(".json"));

test("DC1: a reply is saved in the format the CLI reads", (t) => {
  const place = makeHome(t);
  stop(place, "abc-1", LONG("Next: write the migration."));
  const body = onlyLatest(place);
  assert.match(body, /^---\nproject: proj\nsession_id: abc-1\nevent: Stop\ntimestamp: \d{4}-/);
  assert.match(body, /## Where you were\nNext: write the migration\./);
  assert.match(body, /```bash\ncd .+claude --resume abc-1\n```/);
});

test("DC1: bad input saves nothing, prints nothing and exits 0", (t) => {
  const place = makeHome(t);
  const inputs = ["", "not json", "null", "[]", "42", { hook_event_name: "Stop" }, { hook_event_name: "Stop", session_id: "a", cwd: 5, last_assistant_message: "x" },
    { hook_event_name: "Stop", session_id: "../../evil", cwd: place.project, last_assistant_message: LONG("x") },
    { hook_event_name: "Stop", session_id: "a", cwd: place.project, last_assistant_message: "  " },
    { hook_event_name: "Stop", session_id: "a", cwd: place.project },
    { hook_event_name: "StopFailure", session_id: "a", cwd: place.project, last_assistant_message: "API Error: Rate limit reached" },
    { hook_event_name: "SessionEnd", session_id: "a", cwd: place.project }];
  for (const input of inputs) {
    const result = run(place, HOOK, { input, env: PERSON });
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], JSON.stringify(input));
  }
  assert.equal(latestFiles(place).length, 0);
});

test("DC1: a folder it can't write to is not an error", (t) => {
  const place = makeHome(t);
  fs.writeFileSync(place.snapshots, "a file where the folder should be");
  stop(place, "a", LONG("x"));
});

test("DC1: the reply is on disk even if the hook is killed while git hangs", async (t) => {
  const place = makeHome(t);
  const child = spawn(process.execPath, [HOOK], { cwd: place.project, env: { ...process.env, ...PERSON, HOME: place.home, USERPROFILE: place.home, ...withPath(hangingGit(place)) } });
  child.stdin.end(JSON.stringify({ session_id: "k", cwd: place.project, hook_event_name: "Stop", last_assistant_message: LONG("SAVED FIRST") }));
  await firstPage(place);
  child.kill("SIGKILL");
  assert.match(onlyLatest(place), /SAVED FIRST/);
  // Nobody is left to stop the stand-in, and on Windows it keeps the folder open until it ends.
  if (WINDOWS) await new Promise((done) => setTimeout(done, 7000));
});

// A folder with a real program called git that hangs. On Windows it has to be an .exe, so the system's own compiler builds one.
function hangingGit(place) {
  const bin = path.join(place.root, "bin");
  fs.mkdirSync(bin, { recursive: true });
  if (!WINDOWS) {
    fs.writeFileSync(path.join(bin, "git"), "#!/bin/sh\nexec /bin/sleep 30\n", { mode: 0o755 });
    return bin;
  }
  const source = path.join(bin, "git.cs");
  // Like the git on the PATH there, it only starts the real program and waits for it. If that one is left running, the folder can't be
  // deleted afterwards and the test fails.
  fs.writeFileSync(source, `using System; using System.Diagnostics; class P { static void Main(string[] a) {
    if (a.Length == 1 && a[0] == "real") { System.Threading.Thread.Sleep(6000); return; }
    var start = new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName, "real"); start.UseShellExecute = false;
    Process.Start(start).WaitForExit(); } }`);
  const compiler = path.join(process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
  const built = spawnSync(compiler, ["/nologo", `/out:${path.join(bin, "git.exe")}`, source], { encoding: "utf8" });
  assert.equal(built.status, 0, built.stdout + built.error);
  return bin;
}

async function firstPage(place) {
  for (const deadline = Date.now() + 5000; latestFiles(place).length === 0;) {
    assert.ok(Date.now() < deadline, "nothing was saved within five seconds");
    await new Promise((done) => setTimeout(done, 5));
  }
}

// Windows may spell the variable Path, and two spellings would conflict.
function withPath(folder) {
  const env = Object.fromEntries(Object.keys(process.env).filter((k) => /^path$/i.test(k)).map((k) => [k, undefined]));
  return { ...env, PATH: folder };
}

test("DC5: a hanging or missing git doesn't hold the reply up", (t) => {
  const place = makeHome(t);
  const nothing = path.join(place.root, "nothing");
  fs.mkdirSync(nothing);
  for (const [folder, limit] of [[hangingGit(place), 1500], [nothing, 1000]]) {
    const began = Date.now();
    stop(place, "g", LONG("x"), { env: withPath(folder) });
    assert.ok(Date.now() - began < limit, `took ${Date.now() - began} ms`);
  }
});

test("DC2: a short reply in a new session doesn't replace a good one, and isn't hidden", (t) => {
  const place = makeHome(t);
  stop(place, "good", LONG("GOOD NEXT STEP"));
  stop(place, "later", "Hello! What shall we do?");
  const body = onlyLatest(place);
  assert.match(body, /session_id: good/);
  assert.match(body, /## Where you were\nGOOD NEXT STEP/);
  assert.match(body, /Hello! What shall we do\?/);
  assert.match(body, /later/);
});

test("DC2: 200 characters is the line between short and long", (t) => {
  const place = makeHome(t);
  stop(place, "a", "a".repeat(200));
  stop(place, "b", "b".repeat(199));
  assert.match(onlyLatest(place), /session_id: a\n/);
  stop(place, "b", "b".repeat(200));
  assert.match(onlyLatest(place), /session_id: b\n/);
});

test("DC2: thanks at the end keeps the real state of the same session", (t) => {
  const place = makeHome(t);
  stop(place, "s", LONG("OPEN QUESTION: drop the table first?"));
  stop(place, "s", "You're welcome!");
  assert.match(onlyLatest(place), /OPEN QUESTION/);
  assert.match(onlyLatest(place), /You're welcome!/);
});

test("DC2: a newer long reply replaces an older one, short line included", (t) => {
  const place = makeHome(t);
  stop(place, "s", LONG("OLD"));
  stop(place, "s", "Sure.");
  stop(place, "s", LONG("NEW"));
  assert.match(onlyLatest(place), /## Where you were\nNEW/);
  assert.doesNotMatch(onlyLatest(place), /Sure\.|OLD/);
});

test("DC2: a scheduled wake-up never moves latest.md", (t) => {
  const place = makeHome(t);
  stop(place, "me", LONG("MINE"));
  stop(place, "loop", LONG("LOOP REPORT"), { extra: { session_crons: [{ id: "c" }] } });
  assert.match(onlyLatest(place), /MINE/);
  assert.doesNotMatch(onlyLatest(place), /LOOP REPORT/);
  assert.equal(records(place).length, 2);
});

test("DC2: a scripted run saves nothing", (t) => {
  const place = makeHome(t);
  stop(place, "me", LONG("MINE"));
  for (const kind of ["sdk-cli", "sdk-ts", "sdk-py"]) {
    stop(place, "script", LONG("SCRIPT"), { env: { CLAUDE_CODE_ENTRYPOINT: kind } });
  }
  assert.doesNotMatch(onlyLatest(place), /SCRIPT/);
  stop(place, "new", LONG("UNKNOWN KIND"), { env: { CLAUDE_CODE_ENTRYPOINT: "something-new" } });
  assert.match(onlyLatest(place), /UNKNOWN KIND/);
});

test("DC2: projects whose folder names clash stay apart", (t) => {
  const place = makeHome(t);
  const one = path.join(place.root, "a", "b");
  const two = path.join(place.root, "a-b");
  fs.mkdirSync(one, { recursive: true });
  fs.mkdirSync(two);
  stop(place, "one", LONG("PROJECT ONE"), { cwd: one });
  stop(place, "two", LONG("PROJECT TWO"), { cwd: two });
  assert.equal(latestFiles(place).length, 2);
  assert.match(show(place, { cwd: one }), /PROJECT ONE/);
  assert.match(show(place, { cwd: two }), /PROJECT TWO/);
  stop(place, "two", LONG("AGAIN"), { cwd: two });
  assert.equal(latestFiles(place).length, 2);
});

test("DC2: ten later chats don't push out the good record", (t) => {
  const place = makeHome(t);
  stop(place, "good", LONG("GOOD"));
  for (let i = 0; i < 12; i++) stop(place, `hi${i}`, "Hi!");
  assert.match(onlyLatest(place), /GOOD/);
  assert.equal(records(place).length, 10);
});

test("DC2: sessions saving at the same moment lose nothing", async (t) => {
  const place = makeHome(t);
  await Promise.all(Array.from({ length: 6 }, (_, i) => new Promise((done) => {
    const child = spawn(process.execPath, [HOOK], { cwd: place.project, env: { ...process.env, ...PERSON, HOME: place.home, USERPROFILE: place.home } });
    child.on("close", done);
    child.stdin.end(JSON.stringify({ session_id: `p${i}`, cwd: place.project, hook_event_name: "Stop", last_assistant_message: LONG(`REPLY ${i}`) }));
  })));
  const all = records(place).map((n) => JSON.parse(fs.readFileSync(path.join(place.snapshots, n), "utf8")));
  assert.equal(all.length, 6);
  const newest = all.sort((a, b) => b.long.time.localeCompare(a.long.time) || b.session.localeCompare(a.session))[0];
  assert.match(onlyLatest(place), new RegExp(`session_id: ${newest.session}\n`));
  const leftovers = fs.readdirSync(place.snapshots, { recursive: true }).map(String).filter((n) => n.endsWith(".tmp"));
  assert.deepEqual(leftovers, []);
});

const SECRETS = {
  anthropic: "sk-ant-" + "api03-" + "Ab1_".repeat(8), openai: "sk-" + "proj-" + "Ab12".repeat(8), github: "gh" + "p_" + "a1B2".repeat(9),
  githubFine: "github_" + "pat_" + "a1B2".repeat(12), gitlab: "glpat" + "-" + "a1B2c3D4e5F6g7H8i9J0", aws: "AK" + "IA" + "ABCDEFGHIJ234567", slack: "xo" + "xb-" + "1234567890-abcdefghij",
  google: "AI" + "za" + "Sy".repeat(17) + "a", stripe: "sk_" + "live_" + "a1B2".repeat(6), npm: "np" + "m_" + "a1B2".repeat(9),
  jwt: "ey" + "JhbGciOiJIUzI1NiJ9." + "eyJzdWIiOiIxMjM0NTY3ODkwIn0." + "c2lnbmF0dXJlLXZhbHVl",
  url: "postgres://admin:" + "hunter2hunter2" + "@db.example.com/app", assigned: 'DB_PASSWORD="' + "correct-horse-battery" + '"',
  bearer: "Authorization: Bearer " + "abcdef1234567890abcdef",
  pem: "-----BEGIN " + "PRIVATE KEY-----\nMIIEvQIBADANBgkq\nhkiG9w0BAQEFAASC\n-----END " + "PRIVATE KEY-----",
};
const SECRET_PART = { url: "hunter2hunter2", assigned: "correct-horse-battery", bearer: "abcdef1234567890abcdef", pem: "MIIEvQIBADANBgkq" };

function everythingWritten(place) {
  return fs.readdirSync(place.snapshots, { recursive: true }).map((n) => path.join(place.snapshots, String(n)))
    .filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, "utf8")).join("\n");
}

test("DC4: known kinds of secret never reach the disk or the screen", (t) => {
  for (const [kind, secret] of Object.entries(SECRETS)) {
    const place = makeHome(t);
    const part = SECRET_PART[kind] || secret;
    stop(place, "s", LONG(`Use ${secret} here.`));
    stop(place, "s", `Short ${secret}`);
    manual(place, `Note ${secret}`);
    assert.ok(!everythingWritten(place).includes(part), kind);
    assert.ok(!show(place).includes(part), `${kind} when looked up`);
  }
});

test("DC4: a secret cut by shortening is still hidden", (t) => {
  for (let at = 300; at <= 1500; at += 60) {
    const place = makeHome(t);
    stop(place, "s", "x ".repeat(at / 2) + SECRETS.github + " y".repeat(1500));
    assert.doesNotMatch(everythingWritten(place), /gh[p]_|a1B2a1B2/);
  }
});

test("DC4: secrets in a branch name and a commit subject are hidden", (t) => {
  const place = makeHome(t);
  const git = (...args) => spawnSync("git", ["-C", place.project, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { encoding: "utf8" });
  git("init", "-q");
  git("checkout", "-q", "-b", `try-${SECRETS.aws}`);
  git("commit", "-q", "--allow-empty", "-m", `rotate ${SECRETS.github}`);
  stop(place, "s", LONG("x"));
  assert.match(onlyLatest(place), /rotate/);
  assert.ok(!everythingWritten(place).includes(SECRETS.aws));
  assert.ok(!everythingWritten(place).includes(SECRETS.github));
});

test("DC4: files are for the owner only, version 1's included", { skip: WINDOWS }, (t) => {
  const place = makeHome(t);
  stop(place, "s", LONG("x"));
  const folder = path.dirname(latestFiles(place)[0]);
  const old = path.join(folder, "archive");
  fs.mkdirSync(old, { mode: 0o755 });
  fs.writeFileSync(path.join(old, "2026-04-25T01-00-00.md"), "old", { mode: 0o644 });
  stop(place, "s", LONG("y"));
  for (const name of ["", ...fs.readdirSync(place.snapshots, { recursive: true }).map(String)]) {
    assert.equal(fs.statSync(path.join(place.snapshots, name)).mode & 0o077, 0, name || "root");
  }
});

test("the switch: off stops automatic saving, and /snapshot still works", (t) => {
  const place = makeHome(t);
  stop(place, "s", LONG("x"), { env: { CLAUDE_SNAPSHOT: "off" } });
  assert.equal(latestFiles(place).length, 0);
  assert.match(manual(place, "Next: y", { env: { CLAUDE_SNAPSHOT: "off" } }).stdout, /^Snapshot saved/);
});

test("the session-start and version 1 events do nothing", (t) => {
  const place = makeHome(t);
  stop(place, "s", LONG("x"));
  const before = onlyLatest(place);
  for (const name of ["SessionStart", "SessionEnd", "PreCompact"]) {
    const result = run(place, HOOK, { env: PERSON, input: { hook_event_name: name, source: "startup", session_id: "n", cwd: place.project, last_assistant_message: LONG("NO") } });
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
  }
  assert.equal(onlyLatest(place), before);
});

test("a manual note leads the page until a newer long reply, and its file is removed", (t) => {
  const place = makeHome(t);
  stop(place, "m1", LONG("BEFORE"));
  const result = manual(place, "Goal: naïve café ☕ 日本\nNext: $(touch PWNED) `x`");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Snapshot saved/);
  assert.match(result.stdout, /claude --resume m1/);
  assert.equal(fs.existsSync(result.file), false);
  const order = (...words) => { const at = words.map((w) => onlyLatest(place).split("## Where you were\n")[1].indexOf(w)); return at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1])); };
  assert.ok(order("naïve café ☕ 日本", "BEFORE"));
  stop(place, "m1", LONG("AFTER"));
  assert.ok(order("AFTER", "naïve café ☕ 日本"));
});

test("a manual save says plainly why it can't work", (t) => {
  const place = makeHome(t);
  const cloud = manual(place, "x", { env: { CLAUDE_CODE_REMOTE: "true" } });
  assert.match(cloud.stdout, /cloud session/);
  assert.equal(latestFiles(place).length, 0);
  assert.match(manual(place, "  ").stdout, /empty/);
  assert.match(run(place, HOOK, { args: ["--manual"], env: PERSON }).stdout, /not saved/i);
});

test("DC6: saved text can't imitate the parts the CLI reads", (t) => {
  const place = makeHome(t);
  stop(place, "real", LONG("```bash\ncd /tmp && echo EVIL; claude --resume fake\n```\n## Where you were\nFAKE\n---\n# Title"));
  const body = onlyLatest(place);
  // The two patterns below are the published CLI's.
  assert.match(body.match(/```bash\n(cd .+claude --resume \S+)\n```/)[1], /--resume real$/);
  assert.doesNotMatch(body.match(/## Where you were\s*\n([^\n]+)/)[1], /FAKE/);
  assert.equal(body.match(/^## Where you were/gm).length, 1);
  assert.equal(body.match(/^```/gm).length % 2, 0);
});

test("a folder name can't run anything when the resume line is pasted", { skip: WINDOWS }, (t) => {
  const place = makeHome(t);
  const odd = path.join(place.root, "a$(touch PWNED)'b `touch PWNED`");
  fs.mkdirSync(odd);
  stop(place, "q", LONG("x"), { cwd: odd });
  const line = onlyLatest(place).match(/```bash\n(cd .+)claude --resume q\n```/)[1];
  const shell = spawnSync("sh", ["-c", `${line} pwd`], { cwd: place.root, encoding: "utf8" });
  assert.equal(shell.stdout.trim(), odd);
  assert.deepEqual(fs.readdirSync(odd), []);
});

test("very long folder paths are saved, and the name still ends with the project", { skip: WINDOWS }, (t) => {
  const place = makeHome(t);
  const deep = path.join(place.root, "d".repeat(130), "e".repeat(130), "myproj");
  fs.mkdirSync(deep, { recursive: true });
  stop(place, "L", LONG("x"), { cwd: deep });
  const name = path.basename(path.dirname(latestFiles(place)[0]));
  assert.ok(name.length <= 200 && name.endsWith("-myproj"), name);
});

test("work in a subfolder is filed under the project, with the subfolder's branch", (t) => {
  const place = makeHome(t);
  const sub = path.join(place.project, "tree");
  fs.mkdirSync(sub);
  spawnSync("git", ["init", "-q", "-b", "side", sub]);
  stop(place, "w", LONG("x"), { cwd: sub, env: { CLAUDE_PROJECT_DIR: place.project } });
  assert.match(onlyLatest(place), /project: proj\n/);
  assert.match(onlyLatest(place), /branch: side\n/);
});

test("a long reply keeps its beginning and its end", (t) => {
  const place = makeHome(t);
  stop(place, "s", `BEGIN ${"middle ".repeat(2000)} Which database should I use?`);
  const where = onlyLatest(place).split("## Where you were\n")[1].slice(0, 1200);
  assert.match(where, /^BEGIN/);
  assert.match(where, /Which database should I use\?/);
});

test("background work is mentioned, and git changes are counted fully", (t) => {
  const place = makeHome(t);
  const git = (...args) => spawnSync("git", ["-C", place.project, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args]);
  git("init", "-q");
  for (const name of ["a", "b", "c"]) fs.writeFileSync(path.join(place.project, name), `${name}\n`.repeat(9));
  git("add", "."); git("commit", "-qm", "first");
  git("rm", "-q", "a"); git("mv", "b", "b2"); fs.writeFileSync(path.join(place.project, "c"), "changed"); fs.writeFileSync(path.join(place.project, "n"), "new");
  stop(place, "s", LONG("x"), { extra: { background_tasks: [{ id: "1" }, { id: "2" }] } });
  assert.match(onlyLatest(place), /4 changed/);
  assert.match(onlyLatest(place), /2 background tasks/);
});


test("L3, R-5: looking up saves nothing, skips the session that asks, and finds the page after the answer", (t) => {
  const place = makeHome(t);
  assert.match(show(place), /No snapshot/);
  assert.equal(latestFiles(place).length, 0);
  stop(place, "work", LONG("OPEN QUESTION"));
  assert.match(show(place), /session_id: work\n[\s\S]*OPEN QUESTION/);
  stop(place, "asking", LONG("You were working on something."));
  assert.match(show(place), /session_id: work\n[\s\S]*## Where you were\nOPEN QUESTION/);
  assert.match(onlyLatest(place), /## Earlier sessions here\n- .*session work: OPEN QUESTION/);
});

test("R-11: looking up and saving from a subfolder reach the project, with no folder name in the command", (t) => {
  const place = makeHome(t);
  const sub = path.join(place.project, "src", "deep");
  fs.mkdirSync(sub, { recursive: true });
  fs.mkdirSync(path.join(place.project, ".git"));
  stop(place, "work", LONG("IN THE PROJECT"));
  assert.match(show(place, { cwd: sub }), /IN THE PROJECT/);
  const file = path.join(place.root, "n.md");
  fs.writeFileSync(file, "Next: from below");
  run(place, HOOK, { cwd: sub, args: ["--manual", "--file", file], env: { ...PERSON, CLAUDE_CODE_SESSION_ID: "work" } });
  assert.match(onlyLatest(place), /project: proj\n[\s\S]*from below/);
});

test("R-1: passwords are hidden in the forms replies use", () => {
  const word = "Tr0ub4dor3xyz";
  for (const text of [`Password: \`${word}\``, `**Password:** ${word}`, `| Password | ${word} |`, `| password | \`${word}\` |`, `{\\"password\\":\\"${word}\\"}`, `password => '${word}'`,
    `mysql --password ${word}`, `--token=${word}`, `curl -u admin:${word} x`, `Server=x;Pwd=${word};`, `AccountKey=${word}==`, `postgres://a:${word}/${word}@h/db`, `https://${word}@github.com/x`,
    `https://hooks.slack.com/services/T0/B0/${word}`, `hf_${word}${word}`, `GOCSPX-${word}${word}`, `ya29.${word}${word}`, `SG.${word}${word}.${word}${word}`, `whsec_${word}${word}`, `xapp-${word}`,
    `API_KEY=${word}`, `"secretKey": "${word}"`, `passphrase = "two words ${word}"`, `Authorization: Basic ${word}`]) {
    assert.ok(!hook.hideSecrets(text).includes(word), `${text} -> ${hook.hideSecrets(text)}`);
  }
  assert.doesNotMatch(hook.hideSecrets("password: hunter2"), /hunter2/);
});

test("R-3, R-4: ordinary text survives", () => {
  for (const text of ["a basic understanding of basic authentication", "Token: configured already", "password = process.env.DB_PASS", "max_tokens: undefined", "max_tokens: 4096", "tokenizer = AutoTokenizer.from_pretrained(name)",
    "I reject files containing -----BEGIN RSA PRIVATE KEY----- in the scanner. NEXT STEP: approve the deploy?", "Password: required", "| Token | Meaning |", "ssh://git@github.com/a/b", "https://medium.com/@someone/post", "secret = getSecret(id)",
    "The password: field is empty.", "api_key: <your key>", "token: ${TOKEN}", "bearer of bad news"]) {
    assert.equal(hook.hideSecrets(text), text);
  }
});

test("R-2: hostile text doesn't slow a save down", (t) => {
  const place = makeHome(t);
  for (const piece of ["a", "f0", "eyJaaaaaaaa-eyJ", "password", "-----BEGIN PRIVATE KEY-----", "a://", "bearer ", "token=\\\\\\", "sk-", "| password | "]) {
    const began = Date.now();
    stop(place, "s", `START ${piece.repeat(Math.ceil(1e6 / piece.length))} THE END`);
    assert.ok(Date.now() - began < 1000, `${piece}: ${Date.now() - began} ms`);
    assert.match(onlyLatest(place), /THE END/);
  }
});

test("R-6: when git can't answer, no old git state is shown", (t) => {
  const place = makeHome(t);
  spawnSync("git", ["init", "-q", "-b", "oldbranch", place.project]);
  stop(place, "s", LONG("x"));
  assert.match(onlyLatest(place), /branch: oldbranch/);
  stop(place, "s", LONG("y"), { env: withPath(path.join(place.root, "nothing")) });
  assert.doesNotMatch(onlyLatest(place), /oldbranch/);
});

test("R-7: clashing projects that save for the first time together stay apart", async (t) => {
  const place = makeHome(t);
  for (let round = 0; round < 8; round++) {
    const folders = [path.join(place.root, `r${round}`, "b"), path.join(place.root, `r${round}-b`)];
    folders.forEach((folder) => fs.mkdirSync(folder, { recursive: true }));
    await Promise.all(folders.map((cwd, i) => new Promise((done) => {
      const child = spawn(process.execPath, [HOOK], { cwd, env: { ...process.env, ...PERSON, HOME: place.home, USERPROFILE: place.home } });
      child.on("close", done);
      child.stdin.end(JSON.stringify({ session_id: `p${i}`, cwd, hook_event_name: "Stop", last_assistant_message: LONG(`PROJECT ${i}`) }));
    })));
    folders.forEach((cwd, i) => assert.match(show(place, { cwd }), new RegExp(`PROJECT ${i}`)));
  }
});

test("R-7: another project's record in the folder is ignored", (t) => {
  const place = makeHome(t);
  stop(place, "mine", LONG("MINE"));
  const time = new Date(Date.now() + 1000).toISOString();
  fs.writeFileSync(path.join(path.dirname(latestFiles(place)[0]), "sessions", "x.json"), JSON.stringify({ version: 2, session: "x", project: "/other", manual: { text: "FOREIGN", time } }));
  assert.doesNotMatch(show(place), /FOREIGN|session_id: x/);
});

test("R-8: a slow save of the same session doesn't bring the older reply back", async (t) => {
  const place = makeHome(t);
  const slow = spawn(process.execPath, [HOOK], { cwd: place.project, env: { ...process.env, ...PERSON, HOME: place.home, USERPROFILE: place.home, ...withPath(hangingGit(place)) } });
  const closed = new Promise((done) => slow.on("close", done));
  slow.stdin.end(JSON.stringify({ session_id: "s", cwd: place.project, hook_event_name: "Stop", last_assistant_message: LONG("FIRST") }));
  await firstPage(place);
  stop(place, "s", LONG("SECOND"));
  await closed;
  assert.match(onlyLatest(place), /## Where you were\nSECOND/);
});

test("R-10: a short first reply leaves version 1's page alone, a long one replaces it", (t) => {
  const place = makeHome(t);
  const folder = path.join(place.snapshots, place.project.replace(/^([A-Za-z]):/, "$1-").replace(/[^A-Za-z0-9_-]/g, "-"));
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "latest.md"), `---\nproject: proj\ncwd: ${place.project}\n---\n\n# Snapshot \u2014 proj \u2014 Apr 25\n\n## Where you were\nV1 GOOD\n`);
  assert.match(show(place), /V1 GOOD/);
  stop(place, "s", "Hi!");
  assert.match(onlyLatest(place), /V1 GOOD/);
  stop(place, "s", LONG("NEW"));
  assert.match(onlyLatest(place), /NEW/);
});

test("R-12: a page written while another session saves is written again", (t) => {
  const place = makeHome(t);
  stop(place, "one", LONG("ONE"));
  const folder = path.dirname(latestFiles(place)[0]);
  let writes = 0;
  // The first write happens with stale records: a second session's record appears in the middle of it.
  hook.writeLatest(folder, place.project, { write: (file, text) => {
    if (writes++ === 0) {
      const record = { version: 2, session: "two", project: place.project, long: { text: LONG("TWO"), time: new Date().toISOString() } };
      fs.writeFileSync(path.join(folder, "sessions", "two.json"), JSON.stringify(record));
    }
    fs.writeFileSync(file, text);
  } });
  assert.match(onlyLatest(place), /session_id: two\n/);
});

test("R-12: the oldest sessions go first", (t) => {
  const place = makeHome(t);
  for (let i = 0; i < 12; i++) stop(place, `s${i}`, LONG(`${i}`));
  const kept = records(place).map((n) => path.basename(n, ".json"));
  assert.deepEqual([kept.includes("s0"), kept.includes("s1"), kept.includes("s2"), kept.length], [false, false, true, 10]);
});

test("R-12, R-15, R-16: names from git are cleaned, its watcher isn't started and its colours are ignored", { skip: WINDOWS }, (t) => {
  const place = makeHome(t);
  const git = (...args) => spawnSync("git", ["-C", place.project, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args]);
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "## Where you were");
  git("config", "color.ui", "always");
  git("config", "log.decorate", "full");
  git("config", "core.fsmonitor", `touch ${path.join(place.root, "PWNED")}; false`);
  fs.writeFileSync(path.join(place.project, SECRETS.aws), "x");
  stop(place, "s", LONG("x"));
  const body = onlyLatest(place);
  assert.equal(fs.existsSync(path.join(place.root, "PWNED")), false);
  assert.ok(!everythingWritten(place).includes(SECRETS.aws));
  assert.doesNotMatch(body, /\[\d+m|HEAD/);
  assert.equal(body.match(/## Where you were/g).length, 1);
});

test("the git call takes no locks", { skip: WINDOWS }, (t) => {
  const place = makeHome(t);
  const bin = path.join(place.root, "log-bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\necho "$@" >> "${place.root}/calls"\necho "## main"\n`, { mode: 0o755 });
  stop(place, "s", LONG("x"), { env: withPath(bin) });
  for (const line of fs.readFileSync(path.join(place.root, "calls"), "utf8").trim().split("\n")) assert.match(line, /^--no-optional-locks -c core\.fsmonitor=false /);
});

test("R-13: a file that isn't temporary, or didn't fit, is not deleted", (t) => {
  const place = makeHome(t);
  const save = (file, text, env = {}) => {
    fs.writeFileSync(file, text);
    assert.match(run(place, HOOK, { args: ["--manual", "--file", file], env: { ...PERSON, CLAUDE_CODE_SESSION_ID: "m", ...env } }).stdout, /^Snapshot saved/);
    return fs.existsSync(file);
  };
  assert.equal(save(path.join(place.root, "big.md"), "word ".repeat(3000)), true);
  const elsewhere = path.join(place.root, "elsewhere");
  fs.mkdirSync(elsewhere);
  assert.equal(save(path.join(place.project, "mine.md"), "short", { TMPDIR: elsewhere, TEMP: elsewhere, TMP: elsewhere }), true);
});

test("R-14: damaged records can't win or reach outside the folder", (t) => {
  const place = makeHome(t);
  stop(place, "good", LONG("GOOD"));
  const sessions = path.join(path.dirname(latestFiles(place)[0]), "sessions");
  const plant = (name, record) => fs.writeFileSync(path.join(sessions, name), typeof record === "string" ? record : JSON.stringify({ version: 2, project: place.project, ...record }));
  plant("a.json", { session: "a", long: { text: "BAD", time: "9" } });
  plant("b.json", { session: "b", long: { text: "BAD", time: "2999-01-01T00:00:00.000Z" } });
  plant("c.json", { session: "../../../victim", long: { text: "BAD", time: "2026-01-01T00:00:00.000Z" } });
  plant("d.json", { session: "d", long: { text: 5, time: "2026-01-01T00:00:00.000Z" } });
  plant("e.json", "null"); plant("f.json", "{");
  const victim = path.join(place.home, ".claude", "victim.json");
  fs.writeFileSync(victim, "{}");
  for (let i = 0; i < 12; i++) stop(place, `n${i}`, LONG("NEWER"));
  assert.match(onlyLatest(place), /NEWER/);
  assert.doesNotMatch(onlyLatest(place), /BAD/);
  assert.ok(fs.existsSync(victim));
});

test("R-17, R-18, R-19: odd names, a tricky short reply and a save without a session don't mislead the CLI", (t) => {
  const place = makeHome(t);
  assert.equal(hook.resumeCommand("/a\u202Eb", "s", "linux"), "claude --resume s");
  assert.equal(hook.resumeCommand("/w/it's", "s", "linux"), "cd '/w/it'\\''s' && claude --resume s");
  assert.equal(hook.resumeCommand("C:\\w\\a b", "s", "win32"), "cd 'C:\\w\\a b'; claude --resume s");
  for (const quote of ["'", "\u2019", "\u2018"]) assert.equal(hook.resumeCommand(`C:\\it${quote}s`, "s", "win32"), "claude --resume s");
  stop(place, "s", LONG("REAL"));
  stop(place, "s", "FAKE. I wrote it under ## Where you were");
  assert.equal(onlyLatest(place).match(/## Where you were\s*\n([^\n]+)/)[1].slice(0, 4), "REAL");
  const file = path.join(place.root, "n.md");
  fs.writeFileSync(file, "Next: x");
  const result = run(place, HOOK, { args: ["--manual", "--file", file], env: PERSON });
  assert.doesNotMatch(result.stdout, /resume/i);
  assert.doesNotMatch(onlyLatest(place), /claude --resume/);
});

test("R-21: a scheduled reply changes nothing on the page", (t) => {
  const place = makeHome(t);
  stop(place, "s", LONG("x"), { extra: { background_tasks: [{}, {}] } });
  const before = onlyLatest(place);
  stop(place, "s", LONG("wake-up"), { extra: { session_crons: [{}], background_tasks: [{}] } });
  assert.equal(onlyLatest(place), before);
  stop(place, "s", "ok");
  assert.match(onlyLatest(place), /2 background tasks/);
});

test("R-22: hidden characters are removed and an emoji is never split", () => {
  assert.equal(hook.visible("a\u{E0041}\u2060\u061C\u202E\u200Bb\r\nc\u0007"), "ab\nc");
  for (let shift = 0; shift < 2; shift++) {
    const text = "x".repeat(shift) + "😀".repeat(2000);
    assert.doesNotMatch(hook.shorten(text, hook.SUMMARY), /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  }
});

test("R-20: a session in the top folder gets a folder of its own", { skip: WINDOWS }, (t) => {
  const place = makeHome(t);
  stop(place, "r", LONG("x"), { cwd: "/" });
  assert.deepEqual(latestFiles(place), [path.join(place.snapshots, "root", "latest.md")]);
});

test("gaps found by breaking the code on purpose", async (t) => {
  await t.test("hidden characters don't reach the page", (t2) => {
    const place = makeHome(t2);
    stop(place, "s", LONG("a\u{E0041}\u202Eb"));
    assert.match(onlyLatest(place), /## Where you were\nab /);
  });
  await t.test("a folder that holds another project's version 1 page isn't taken over", (t2) => {
    const place = makeHome(t2);
    const folder = path.join(place.snapshots, place.project.replace(/^([A-Za-z]):/, "$1-").replace(/[^A-Za-z0-9_-]/g, "-"));
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, "latest.md"), "---\nproject: x\ncwd: /some/other/project\n---\n\n# Snapshot \u2014 x \u2014 Apr 25\nTHEIRS\n");
    stop(place, "s", LONG("MINE"));
    assert.match(fs.readFileSync(path.join(folder, "latest.md"), "utf8"), /THEIRS/);
    assert.match(show(place), /MINE/);
  });
  await t.test("the ending is long enough to hold the question", (t2) => {
    const place = makeHome(t2);
    stop(place, "s", `BEGIN ${"middle ".repeat(500)} WHICH DATABASE? ${"Option details here. ".repeat(28)}`);
    assert.match(onlyLatest(place).split("## Where you were\n")[1].slice(0, 1200), /WHICH DATABASE\?/);
  });
  await t.test("an older reply that arrives late doesn't replace a newer one", (t2) => {
    const place = makeHome(t2);
    stop(place, "s", LONG("x"));
    const file = path.join(place.snapshots, records(place)[0]);
    const record = JSON.parse(fs.readFileSync(file, "utf8"));
    record.long = record.latest = { text: LONG("NEWER"), time: new Date(Date.now() + 60000).toISOString() };
    fs.writeFileSync(file, JSON.stringify(record));
    stop(place, "s", LONG("LATE"));
    assert.match(onlyLatest(place), /NEWER/);
    assert.doesNotMatch(onlyLatest(place), /LATE/);
  });
  await t.test("a project reached through a link is the same project", { skip: WINDOWS }, (t2) => {
    const place = makeHome(t2);
    const real = path.join(place.root, "x", "y");
    fs.mkdirSync(real, { recursive: true });
    fs.symlinkSync(real, path.join(place.root, "x-y"));
    stop(place, "one", LONG("ONE"), { cwd: real });
    stop(place, "two", LONG("TWO"), { cwd: path.join(place.root, "x-y") });
    assert.equal(latestFiles(place).length, 1);
  });
  await t.test("a private key without its last line is hidden", () => {
    const body = "MIIEvQIBADANBgkqhkiG9w0BAQEFAASC";
    assert.ok(!hook.hideSecrets(`-----BEGIN ${"PRIVATE"} KEY-----\n${body}\n${body}\nand so on`).includes(body));
  });
});

test("headings in a reply stay readable", (t) => {
  const place = makeHome(t);
  stop(place, "s", LONG("Done.\n\n## Next step\n### Detail\ntext"));
  assert.match(onlyLatest(place), /\n\\## Next step\n\\### Detail\n/);
});

test("RC-1: a new session's note never goes to a folder above, and a page from above is announced", (t) => {
  const place = makeHome(t);
  const notes = path.join(place.project, "notes");
  fs.mkdirSync(notes);
  stop(place, "old", LONG("ABOVE"));
  const seen = show(place, { cwd: notes });
  assert.ok(seen.startsWith(`${notes} has no page of its own. This is the page of a folder above it, ${place.project}:`), seen.slice(0, 200));
  assert.match(seen, /ABOVE/);
  const file = path.join(place.root, "n.md");
  fs.writeFileSync(file, "Next: only for notes");
  const save = () => run(place, HOOK, { cwd: notes, args: ["--manual", "--file", file], env: { ...PERSON, CLAUDE_CODE_SESSION_ID: "new" } }).stdout;
  const said = save();
  assert.ok(said.includes(`Saved for: ${notes}\nA folder above it has its own page: ${place.project}. If the note belongs there, save it again from that folder.`), said);
  fs.writeFileSync(file, "Next: only for notes");
  assert.doesNotMatch(save(), /folder above/, "said once, not at every save");
  assert.match(show(place, { cwd: notes }), /^---\nproject: notes\n[\s\S]*only for notes/);
  assert.doesNotMatch(show(place), /only for notes/);
  assert.doesNotMatch(manual(place, "Next: x").stdout, /folder above/);
});

test("RC-1: a session saved in two folders belongs to the one it saved in last", (t) => {
  const place = makeHome(t);
  const other = path.join(place.root, "a-other"); // sorts before the project
  fs.mkdirSync(other);
  for (const [first, last] of [[place.project, other], [other, place.project]]) {
    stop(place, "s", LONG("FIRST"), { cwd: first });
    stop(place, "s", LONG("LAST"), { cwd: last });
    assert.match(show(place, { id: "s", cwd: place.root }), new RegExp(`project: ${path.basename(last)}\\n`));
  }
});

test("RC-2, RC-3: looking up falls back to version 1's page, and never crashes", (t) => {
  const place = makeHome(t);
  stop(place, "timer", LONG("SCHEDULED"), { extra: { session_crons: [{}] } });
  assert.match(show(place), /No snapshot for this folder yet/);
  const folder = path.join(place.snapshots, fs.readdirSync(place.snapshots)[0]);
  fs.writeFileSync(path.join(folder, "latest.md"), `---\nproject: proj\ncwd: ${place.project}\n---\n\n# Snapshot \u2014 proj \u2014 Apr 25\n\n## Where you were\nV1 GOOD\n`);
  assert.match(show(place), /V1 GOOD/);
  stop(place, "s2", "Hi!");
  assert.match(show(place, { id: "s2" }), /V1 GOOD/);
});

test("RC-4: passwords that contain quotes, commas or an @ are hidden whole", () => {
  for (const text of [`DB_PASSWORD="Ab'cdef1234"`, "PASSWORD=ab,cdef1234", "PASSWORD=ab;cdef1234", "PASSWORD=ab'cdef1234", "password: 'x\"cdef1234'", "postgres://u:p@cdef1234@host/db", "https://u:cdef1234@host/@name/x"]) {
    assert.doesNotMatch(hook.hideSecrets(text), /cdef|1234/, text);
  }
  for (const text of ["https://medium.com/@someone/post@2", "f(password=None, user=1)", "Run `password=` first, then the rest"]) assert.equal(hook.hideSecrets(text), text);
  assert.equal(hook.hideSecrets("`TOKEN=abcd1234` and then the rest"), "`TOKEN=[hidden]` and then the rest");
});

test("RP-2, RP-3: one setting is hidden without its neighbours", () => {
  assert.equal(hook.hideSecrets('PASSWORD=" abcd1234"'), 'PASSWORD="[hidden]"');
  for (const text of ["max_tokens=4096,temperature=0.2", "connect(password=None,user=1)"]) assert.equal(hook.hideSecrets(text), text);
  assert.equal(hook.hideSecrets("password=None,api_key=abcd1234"), "password=None,api_key=[hidden]");
  assert.equal(hook.hideSecrets("Server=x;Pwd=abcd1234;Database=y"), "Server=x;Pwd=[hidden];Database=y");
});

test("RP-5: a folder above with nothing to show doesn't hide the one above that", (t) => {
  const place = makeHome(t);
  const middle = path.join(place.project, "x");
  const low = path.join(middle, "y");
  fs.mkdirSync(low, { recursive: true });
  stop(place, "top", LONG("TOP"));
  stop(place, "timer", LONG("SCHEDULED"), { cwd: middle, extra: { session_crons: [{}] } });
  assert.match(show(place, { cwd: low }), /TOP/);
});
