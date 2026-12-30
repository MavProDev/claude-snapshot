#!/usr/bin/env node
// Snapshot: keeps a one-page "where I was" for every project.
//
// Claude Code runs this file after each reply (Stop) and when a session starts (SessionStart). /snapshot runs it with --manual.
// It uses only documented hook fields and never reads the conversation transcript, whose format can change at any time.
// A save prints nothing and always exits 0, so it can't disturb a session.

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(os.homedir(), ".claude", "snapshots");
const LONG_REPLY = 200; // characters; shorter replies never replace a longer one
const KEEP_SESSIONS = 10;
const NOTE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const GIT_BUDGET_MS = 500;
const SUMMARY = { head: 450, tail: 680 }; // "where you were": the opening, and the end, where the open question usually is
const FULL = { head: 3000, tail: 3000 };
const NOTE_LIMIT = 600; // characters of a manual note repeated to a new session

// ---------- text ----------

const SECRETS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[hidden key]"],
  [/\bsk-[A-Za-z0-9_-]{16,}/g, "[hidden key]"],
  [/\b[rsp]k_(?:live|test)_[A-Za-z0-9]{10,}/g, "[hidden key]"],
  [/\bgh[a-z]_[A-Za-z0-9]{20,}/g, "[hidden key]"],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, "[hidden key]"],
  [/\bglpat-[A-Za-z0-9_-]{16,}/g, "[hidden key]"],
  [/\bnpm_[A-Za-z0-9]{20,}/g, "[hidden key]"],
  [/(?:AKIA|ASIA)[A-Z0-9]{16}/g, "[hidden key]"],
  [/\bAIza[A-Za-z0-9_-]{30,}/g, "[hidden key]"],
  [/\bxox[a-z]-[A-Za-z0-9-]{10,}/g, "[hidden key]"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, "[hidden token]"],
  [/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi, "$1 [hidden]"],
  [/([a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:)[^\s@/]+@/gi, "$1[hidden]@"],
  [/((?:password|passwd|passphrase|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)[\w.-]*["']?\s*[:=]\s*)(?:"[^"\n]{6,}"|'[^'\n]{6,}'|[^\s"'`,;]{8,})/gi, "$1[hidden]"],
];

const hideSecrets = (text) => SECRETS.reduce((out, [pattern, instead]) => out.replace(pattern, instead), text);

// Removes characters that are invisible or can reorder text on screen.
const visible = (text) => text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
  .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "");

// Secrets go first: shortening could cut one in half and hide it from the patterns.
const clean = (text) => hideSecrets(visible(text)).trim();
const oneLine = (text, limit) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > limit ? `${line.slice(0, limit - 3)}...` : line;
};

function shorten(text, { head, tail }) {
  if (text.length <= head + tail) return text;
  return `${text.slice(0, head).trimEnd()}\n[...]\n${text.slice(-tail).trimStart()}`;
}

// Saved text must not look like the headings and code blocks that the CLI searches for.
const defuse = (text) => text.replace(/`{3,}|~{3,}/g, "'''").replace(/^(\s*)#/gm, "$1\\#");

// ---------- folders and files ----------

const encode = (folder) => folder.replace(/[\\/]+$/, "").replace(/^([A-Za-z]):/, "$1-").replace(/[\\/]/g, "-").replace(/[^A-Za-z0-9_-]/g, "-");

function comparable(folder) {
  let real = folder;
  try { real = fs.realpathSync.native(folder); } catch { /* deleted or unreachable: compare as written */ }
  return process.platform === "win32" || process.platform === "darwin" ? real.toLowerCase() : real;
}

function readRecords(folder) {
  const records = [];
  let names = [];
  try { names = fs.readdirSync(path.join(folder, "sessions")); } catch { /* nothing saved yet */ }
  for (const name of names.filter((n) => n.endsWith(".json"))) {
    try {
      const record = JSON.parse(fs.readFileSync(path.join(folder, "sessions", name), "utf8"));
      if (record && record.version === 2 && record.session && record.project) records.push(record);
    } catch { /* damaged or just being replaced: skip it */ }
  }
  return records;
}

// Which project a snapshot folder belongs to, or null if it is free.
function ownerOf(folder) {
  const [record] = readRecords(folder);
  if (record) return record.project;
  try {
    const line = fs.readFileSync(path.join(folder, "latest.md"), "utf8").match(/^cwd: (.+)$/m);
    return line ? line[1] : null;
  } catch { return null; }
}

// Different projects can end up with the same folder name. The second one gets a hash, placed before the project's own name because
// `claudesuite resume <project>` looks at the end.
function folderFor(project) {
  const name = encode(project);
  const plain = path.join(ROOT, name);
  const owner = name.length <= 200 ? ownerOf(plain) : undefined;
  if (owner === null || (owner && comparable(owner) === comparable(project))) return plain;
  const hash = crypto.createHash("sha256").update(comparable(project)).digest("hex").slice(0, 8);
  const last = encode(path.basename(project)).slice(-100);
  return path.join(ROOT, `${name.slice(0, 80)}-${hash}-${last}`);
}

function writePrivately(file, text) {
  const temporary = `${file}.${process.pid}-${crypto.randomBytes(3).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(temporary, text, { mode: 0o600 });
    // On Windows a rename fails while another program has the file open, usually for a moment.
    for (let attempt = 1; ; attempt++) {
      try { fs.renameSync(temporary, file); return; } catch (error) {
        if (attempt === 10 || !["EPERM", "EACCES", "EBUSY"].includes(error.code)) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
      }
    }
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

// Version 1 left its files readable by everyone on the computer.
function makePrivate(folder) {
  const close = (item, mode) => { if (fs.statSync(item).mode & 0o077) { fs.chmodSync(item, mode); return true; } return false; };
  const closeFiles = (inside) => {
    for (const entry of fs.readdirSync(inside, { withFileTypes: true })) if (entry.isFile()) close(path.join(inside, entry.name), 0o600);
  };
  try {
    close(ROOT, 0o700);
    close(folder, 0o700);
    closeFiles(folder);
    const archive = path.join(folder, "archive");
    if (fs.existsSync(archive) && close(archive, 0o700)) closeFiles(archive);
  } catch { /* not our files, or a system without modes */ }
}

// ---------- which reply counts ----------

const newer = (a, b) => a.time > b.time || (a.time === b.time && a.session > b.session);

// The one rule: latest.md is about the newest long reply or manual note in the folder. A later short reply gets one line.
function choose(records) {
  let subject = null;
  let last = null;
  for (const record of records) {
    for (const part of [record.long, record.manual]) {
      if (part && (!subject || newer({ ...part, session: record.session }, subject))) subject = { time: part.time, session: record.session, record };
    }
    if (record.latest && (!last || newer({ ...record.latest, session: record.session }, last))) last = { ...record.latest, session: record.session, record };
  }
  if (!subject) return last && { record: last.record, time: last.time, later: null };
  return { record: subject.record, time: subject.time, later: last && last.time > subject.time ? last : null };
}

// ---------- git ----------

function readGit(cwd) {
  const deadline = Date.now() + GIT_BUDGET_MS;
  const git = (...args) => execFileSync("git", ["--no-optional-locks", "-C", cwd, ...args], {
    encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, killSignal: "SIGKILL",
    timeout: Math.max(1, deadline - Date.now()), maxBuffer: 16 * 1024 * 1024,
  });
  try {
    const [head, ...changes] = git("status", "--porcelain=v1", "--branch").split("\n").filter(Boolean);
    const branch = head.replace(/^## (No commits yet on )?/, "").replace(/\.\.\..*$/, "");
    const state = {
      branch: oneLine(clean(head.includes("(no branch)") ? "DETACHED" : branch), 100),
      changed: changes.length,
      files: changes.slice(0, 20).map((line) => oneLine(clean(line), 200)),
      commits: [],
    };
    try { state.commits = git("log", "--oneline", "-5").split("\n").filter(Boolean).map((line) => oneLine(clean(line), 200)); } catch { /* no commits yet */ }
    return state;
  } catch { return null; } // not a repository, no git, or too slow
}

// ---------- latest.md ----------

function resumeCommand(project, session) {
  const windows = process.platform === "win32";
  const resume = `claude --resume ${session}`;
  // PowerShell also treats typographic quotes as quotes. Resuming works from any folder, so an odd name just gets no cd.
  if (/[\r\n]/.test(project) || (windows && /['\u2018-\u201B]/.test(project))) return resume;
  return windows ? `cd '${project}'; ${resume}` : `cd '${project.replace(/'/g, "'\\''")}' && ${resume}`;
}

function render({ record, time, later }) {
  const reply = record.long || record.latest;
  const { git, manual } = record;
  const name = oneLine(path.basename(record.project) || record.project, 100);
  const lines = [
    "---", `project: ${name}`, `session_id: ${record.session}`, `event: ${record.event}`, `timestamp: ${time}`,
    `cwd: ${record.project.replace(/[\r\n]/g, " ")}`, `branch: ${git ? git.branch : "null"}`, "---", "",
    `# Snapshot: ${name}`, "", "## Resume command", "```bash", resumeCommand(record.project, record.session), "```", "",
  ];
  if (later) {
    const who = later.session === record.session ? "Later in this session" : `A later session (${later.session})`;
    lines.push(`> ${who}, ${later.time}, ended with: ${defuse(oneLine(later.text, 200))}`, "");
  }
  lines.push("## Where you were");
  if (manual) lines.push(defuse(shorten(manual.text, FULL)), "", `(your own note, ${manual.time})`, "");
  if (reply) {
    if (manual) lines.push(`Claude's ${reply.time > manual.time ? "reply after that" : "reply before that"}, ${reply.time}:`, "");
    lines.push(defuse(shorten(reply.text, SUMMARY)), "");
    if (record.background) lines.push(`(${record.background} background task${record.background === 1 ? "" : "s"} still running at the time)`, "");
  }
  if (git) {
    lines.push("## Git state", `- **Branch:** ${defuse(git.branch)}`, `- **Status:** ${git.changed ? `${git.changed} changed` : "clean"}`);
    if (git.commits.length) lines.push("- **Last commits:**", ...git.commits.map((line) => `  - ${defuse(line)}`));
    if (git.files.length) lines.push("- **Uncommitted:**", ...git.files.map((line) => `  - ${defuse(line)}`));
    if (git.changed > git.files.length) lines.push(`  - and ${git.changed - git.files.length} more`);
    lines.push("");
  }
  if (reply && reply.text.length > SUMMARY.head + SUMMARY.tail) lines.push("## The whole reply", defuse(reply.text), "");
  return lines.join("\n");
}

// Another session may save at the same moment, so look again after writing until nothing changed.
function writeLatest(folder) {
  let written = null;
  for (let round = 0; round < 5; round++) {
    const chosen = choose(readRecords(folder));
    const text = chosen && render(chosen);
    if (!text || text === written) return;
    writePrivately(path.join(folder, "latest.md"), text);
    written = text;
  }
}

function prune(folder) {
  const records = readRecords(folder);
  const chosen = choose(records);
  const lastTime = (r) => [r.long, r.latest, r.manual, r.scheduled].map((part) => (part ? part.time : "")).sort().pop();
  const spare = records.filter((r) => r.session !== chosen?.record.session).sort((a, b) => (lastTime(a) < lastTime(b) ? 1 : -1));
  for (const record of spare.slice(KEEP_SESSIONS - 1)) fs.rmSync(path.join(folder, "sessions", `${record.session}.json`), { force: true });
}

// ---------- what Claude Code and /snapshot call ----------

const validSession = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id);

function save(project, cwd, session, event, change) {
  const folder = folderFor(project);
  fs.mkdirSync(path.join(folder, "sessions"), { recursive: true, mode: 0o700 });
  makePrivate(folder);
  const file = path.join(folder, "sessions", `${session}.json`);
  const previous = readRecords(folder).find((r) => r.session === session);
  const record = { version: 2, ...previous, session, project, event, ...change };
  const store = () => { writePrivately(file, JSON.stringify(record)); writeLatest(folder); };
  store(); // the words first: git can be slow, and the window may be closing
  const git = readGit(cwd);
  if (git) { record.git = git; store(); }
  prune(folder);
  return path.join(folder, "latest.md");
}

function onStop(input, project) {
  const text = typeof input.last_assistant_message === "string" ? clean(input.last_assistant_message) : "";
  if (!text || !validSession(input.session_id)) return;
  const part = { text: shorten(text, FULL), time: new Date().toISOString() };
  const count = (list) => (Array.isArray(list) ? list.length : 0);
  // With wake-ups scheduled, a reply may come from the schedule and not from a person. It is kept, but never takes over.
  const change = count(input.session_crons) ? { scheduled: part } : { latest: part, ...(text.length >= LONG_REPLY && { long: part }) };
  save(project, input.cwd, input.session_id, "Stop", { ...change, background: count(input.background_tasks) });
}

function onSessionStart(input, project, mode) {
  if (input.source !== "startup" || mode === "save") return;
  const folder = folderFor(project);
  const chosen = choose(readRecords(folder));
  if (!chosen || Date.now() - Date.parse(chosen.time) > NOTE_MAX_AGE_MS) return;
  const { record, time, later } = chosen;
  const facts = [
    `Snapshot has a record of earlier work in this folder, which may be out of date. Session ${record.session}, ${time}${record.git ? `, branch ${record.git.branch}` : ""}.`,
    `Its summary is saved in ${path.join(folder, "latest.md")} and can be read if the user asks where they left off.`,
  ];
  if (later && later.session !== record.session) facts.push(`A later session, ${later.session}, had only short replies.`);
  if (record.manual) facts.push(`A note the user saved with /snapshot, ${record.manual.time}: "${oneLine(record.manual.text, NOTE_LIMIT)}"`);
  if (mode === "full" && (record.long || record.latest)) facts.push(`Claude's last reply then: "${shorten((record.long || record.latest).text, SUMMARY)}"`);
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: facts.join("\n") } }));
}

function hookMain() {
  const mode = process.env.CLAUDE_SNAPSHOT;
  // Scripts that run Claude Code would otherwise fill up a person's snapshots. The variable isn't documented, so anything unknown counts as a person.
  if (mode === "off" || /^sdk-/.test(process.env.CLAUDE_CODE_ENTRYPOINT || "")) return;
  const input = JSON.parse(fs.readFileSync(0, "utf8"));
  if (!input || typeof input.cwd !== "string") return;
  const project = process.env.CLAUDE_PROJECT_DIR || input.cwd;
  if (input.hook_event_name === "Stop") onStop(input, project);
  if (input.hook_event_name === "SessionStart") onSessionStart(input, project, mode);
}

const argument = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const projectArgument = () => path.resolve(argument("--project") || process.cwd());

function where() {
  const latest = path.join(folderFor(projectArgument()), "latest.md");
  return fs.existsSync(latest) ? latest : "No snapshot for this folder yet.";
}

function manualMain() {
  if (process.env.CLAUDE_CODE_REMOTE === "true") return "Not saved: this is a cloud session, and its files are deleted when it ends.";
  const file = argument("--file");
  if (!file) return "Not saved: no note was given (--file).";
  const text = clean(fs.readFileSync(file, "utf8"));
  if (!text) return "Not saved: the note is empty.";
  const now = new Date().toISOString();
  const known = validSession(process.env.CLAUDE_CODE_SESSION_ID);
  const session = known ? process.env.CLAUDE_CODE_SESSION_ID : `manual-${now.replace(/\D/g, "")}`;
  const latest = save(projectArgument(), process.cwd(), session, "manual", { manual: { text: shorten(text, FULL), time: now } });
  fs.rmSync(file, { force: true });
  return `Snapshot saved: ${latest}${known ? `\nResume: claude --resume ${session}` : ""}`;
}

if (process.argv.includes("--where")) {
  console.log(where());
} else if (process.argv.includes("--manual")) {
  try { console.log(manualMain()); } catch (error) { console.log(`Not saved: ${error.message}`); process.exitCode = 1; }
} else {
  try { hookMain(); } catch { /* a failed save must never disturb the session */ }
}
