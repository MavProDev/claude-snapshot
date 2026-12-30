#!/usr/bin/env node
// Snapshot: keeps a one-page "where I was" for every project.
//
// Claude Code runs this file after each reply (the Stop hook). /snapshot runs it with --manual or --show.
// It uses only documented hook fields and never reads the conversation transcript, whose format can change at any time.
// A save prints nothing and always exits 0, so it can't disturb a session.

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const ROOT = path.join(os.homedir(), ".claude", "snapshots");
const LONG_REPLY = 200; // characters; shorter replies never replace a longer one
const KEEP_SESSIONS = 10;
const CLOCK_SLACK_MS = 5 * 60 * 1000;
const GIT_BUDGET_MS = 500;
const SUMMARY = { head: 450, tail: 680 }; // "where you were": the opening, and the end, where the open question usually is
const FULL = { head: 3000, tail: 3000 };
const RAW = { head: 20000, tail: 20000 }; // read before hiding secrets; far more than is kept, so a secret cut here is never shown

// ---------- hiding secrets ----------

const KNOWN_KEYS = [
  /\bsk-[A-Za-z0-9_-]{16,}/g, /\b[rsp]k_(?:live|test)_[A-Za-z0-9]{10,}/g, /\bwhsec_[A-Za-z0-9+/=]{16,}/g, // AI services, Stripe
  /\bgh[a-z]_[A-Za-z0-9]{20,}/g, /\bgithub_pat_[A-Za-z0-9_]{20,}/g, /\bglpat-[A-Za-z0-9_-]{16,}/g, /\bnpm_[A-Za-z0-9]{20,}/g, /\bhf_[A-Za-z0-9]{20,}/g,
  /(?:AKIA|ASIA)[A-Z0-9]{16}/g, /\bAIza[A-Za-z0-9_-]{30,}/g, /\bGOCSPX-[A-Za-z0-9_-]{16,}/g, /\bya29\.[A-Za-z0-9_-]{16,}/g, // cloud services
  /\bxox[a-z]-[A-Za-z0-9-]{10,}/g, /\bxapp-[A-Za-z0-9-]{10,}/g, /hooks\.slack\.com\/services\/[A-Za-z0-9/_-]{10,}/g,
  /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g, /(?<![\w-])eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?/g,
];
const PRIVATE_KEY = /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----(?:[\s\S]{0,6000}?-----END [A-Z ]{0,30}PRIVATE KEY-----|(?:(?:\s|\\[nr])+[A-Za-z0-9+/=]{16,})+)/g;
const AUTHORIZATION = /(\bauthorization["'`]?\s*[:=]\s*["'`]?(?:basic|bearer|token)\s+|\s-u\s+["']?[^\s:"']{1,60}:|--(?:password|passwd|token|secret|api-?key)[= ]["']?)[^\s"'`]{4,}/gi;
const BEARER = /\b(bearer\s+)(?=[^\s\d]{0,200}\d)[A-Za-z0-9._~+/=-]{16,}/gi;
const URL_LOGIN = /(?<![a-z0-9+.-])([a-z][a-z0-9+.-]{0,30}):\/\/([^\s@"'`<>]{1,200}(?:@[^\s/?#@"'`<>]{1,100}(?=@))*)@/gi;
// A name such as DB_PASSWORD, then : or = or a table's |, with the quotes, stars and backslashes that Markdown and JSON put around them.
// A quoted value ends at its own kind of quote. Right after "=", as in a settings file, a value ends at the next space or the next setting.
const NAMED = new RegExp("((password|passwd|passphrase|pwd|secret|token(?!iz)|api[_-]?key|access[_-]?key|private[_-]?key|account[_-]?key)[\\w.-]{0,40}"
  + "[\"'`*\\\\ \\t]{0,6}(?:=>|:=|[:=|])[*\\\\ \\t]{0,6})(?:([\"'`])(?!(?<=`)\\s)((?:(?!\\3)[^\\n]){1,300}(?=\\3)|[^\"'`\\n]{1,300})"
  + "|(?<==)((?:[^\\s\"'`|<>,;]|[,;](?![\\w.-]{1,40}=)|[\"'](?=\\w)){1,300})|([^\\s\"'`|*,;<>]{1,300}))", "gi");
const HARMLESS = /^(?:null|undefined|none|true|false|required|optional|string|number|empty|missing|yes|no)$/i;

function looksSecret(name, value, quoted) {
  if (value.length < 4 || HARMLESS.test(value)) return false;
  if (/^(?:process\.env|os\.environ|import\.meta|env[.[(]|\$|<|\[|\{|%|\*+$|\.\.\.)/.test(value)) return false; // a reference or a placeholder
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\(/.test(value)) return false; // a function call
  if (/^token/i.test(name) && /^\d+$/.test(value)) return false; // max_tokens: 4096
  if (!quoted && /^[A-Za-z_]+(?:\.[A-Za-z_]+)*[.!?:)]*$/.test(value)) return false; // "token: configured", config.password
  return true;
}

function hideSecrets(text) {
  let out = text.replace(PRIVATE_KEY, (all) => (/[A-Za-z0-9+/=]{16,}/.test(all) ? "[hidden key]" : all));
  for (const pattern of KNOWN_KEYS) out = out.replace(pattern, "[hidden key]");
  out = out.replace(AUTHORIZATION, "$1[hidden]").replace(BEARER, "$1[hidden]");
  out = out.replace(URL_LOGIN, (all, scheme, login) => {
    if (login.includes("/") && /^https?$/i.test(scheme)) return all; // an @ later in an ordinary web address
    const colon = login.indexOf(":");
    if (colon >= 0) return `${scheme}://${login.slice(0, colon)}:[hidden]@`;
    return /^[a-z_-]{1,20}$/i.test(login) ? all : `${scheme}://[hidden]@`; // ssh://git@host is not a secret
  });
  return out.replace(NAMED, (all, before, name, quote, inQuotes, setting, bare) => {
    const value = quote ? inQuotes : (setting || bare).replace(/(?<=.)[,;]+$/, "");
    return looksSecret(name, value, Boolean(quote)) ? `${before}${quote || ""}[hidden]` : all;
  });
}

// ---------- text ----------

// Removes characters that are invisible or can reorder text on screen. The last range can carry text that only a model would read.
const visible = (text) => text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
  .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069]|[\u{E0000}-\u{E007F}]/gu, "");

// Cuts between whole characters, so an emoji is never split.
const first = (text, count) => text.slice(0, count).replace(/[\uD800-\uDBFF]$/, "");
const final = (text, count) => text.slice(-count).replace(/^[\uDC00-\uDFFF]/, "");

function shorten(text, { head, tail }) {
  if (text.length <= head + tail) return text;
  return `${first(text, head).trimEnd()}\n[...]\n${final(text, tail).trimStart()}`;
}

// Secrets go before the final shortening: a cut could leave half a key that no pattern recognises.
const clean = (text) => hideSecrets(visible(shorten(text, RAW))).trim();
const oneLine = (text, limit) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > limit ? `${first(line, limit - 3)}...` : line;
};

// Saved text must not look like the headings and code blocks that the CLI searches for.
const defuse = (text) => text.replace(/`{3,}|~{3,}/g, "'''").replace(/^(\s*)#/gm, "$1\\#").replace(/#(?=#\s*Where you were)/gi, "#\\");

// ---------- folders and files ----------

const encode = (folder) => folder.replace(/[\\/]+$/, "").replace(/^([A-Za-z]):/, "$1-").replace(/[\\/]/g, "-").replace(/[^A-Za-z0-9_-]/g, "-") || "root";

function comparable(folder) {
  let real = folder;
  try { real = fs.realpathSync.native(folder); } catch { /* deleted or unreachable: compare as written */ }
  return process.platform === "win32" || process.platform === "darwin" ? real.toLowerCase() : real;
}
const sameFolder = (a, b) => a === b || comparable(a) === comparable(b);

const validSession = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id);

// Keeps only what is well formed. A damaged time could otherwise win for ever.
function validRecord(record, name) {
  if (!record || record.version !== 2 || `${record.session}.json` !== name || !validSession(record.session) || typeof record.project !== "string") return null;
  const kept = { version: 2, session: record.session, project: record.project, event: record.event === "manual" ? "manual" : "Stop", git: record.git };
  for (const key of ["long", "latest", "manual", "scheduled"]) {
    const part = record[key];
    const time = part && typeof part.text === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(part.time) ? Date.parse(part.time) : NaN;
    if (time <= Date.now() + CLOCK_SLACK_MS) kept[key] = part;
  }
  return kept;
}

function readRecord(folder, name) {
  try { return validRecord(JSON.parse(fs.readFileSync(path.join(folder, "sessions", name), "utf8")), name); } catch { return null; } // absent or damaged
}

function readRecords(folder, project) {
  let names = [];
  try { names = fs.readdirSync(path.join(folder, "sessions")); } catch { /* nothing saved yet */ }
  return names.map((name) => readRecord(folder, name)).filter((record) => record && sameFolder(record.project, project));
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Which project a snapshot folder belongs to, or null if it is free. Version 1 folders have no owner file, but their page names the project.
function ownerOf(folder) {
  for (let attempt = 0; attempt < 5; attempt++) {
    let owner;
    try { owner = fs.readFileSync(path.join(folder, "owner"), "utf8"); } catch { break; }
    if (owner) return owner;
    pause(10); // another session is just writing it
  }
  try {
    const line = fs.readFileSync(path.join(folder, "latest.md"), "utf8").match(/^cwd: (.+)$/m);
    return line ? line[1] : null;
  } catch { return null; }
}

function claim(folder, project) {
  fs.mkdirSync(path.join(folder, "sessions"), { recursive: true, mode: 0o700 });
  // "wx" lets only one of two sessions create the file, so two projects can't both take the folder.
  try { fs.writeFileSync(path.join(folder, "owner"), project, { flag: "wx", mode: 0o600 }); } catch (error) { if (error.code !== "EEXIST") throw error; }
  return sameFolder(ownerOf(folder), project);
}

// Different projects can end up with the same folder name. The second one gets a hash, placed before the project's own name because
// `claudesuite resume <project>` looks at the end.
function folderFor(project, { take = false } = {}) {
  const name = encode(project);
  if (name.length <= 200) {
    const plain = path.join(ROOT, name);
    const owner = ownerOf(plain);
    if ((!owner || sameFolder(owner, project)) && (!take || claim(plain, project))) return plain;
  }
  const hash = crypto.createHash("sha256").update(comparable(project)).digest("hex").slice(0, 8);
  const hashed = path.join(ROOT, `${name.slice(0, 80)}-${hash}-${encode(path.basename(project)).slice(-100)}`);
  if (take) claim(hashed, project);
  return hashed;
}

function writePrivately(file, text) {
  const temporary = `${file}.${process.pid}-${crypto.randomBytes(3).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(temporary, text, { mode: 0o600 });
    // On Windows a rename fails while another program has the file open, usually for a moment.
    for (let attempt = 1; ; attempt++) {
      try { fs.renameSync(temporary, file); return; } catch (error) {
        if (attempt === 10 || !["EPERM", "EACCES", "EBUSY"].includes(error.code)) throw error;
        pause(20);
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

const isNewer = (part, session, than) => !than || part.time > than.time || (part.time === than.time && session > than.session);

// The one rule: the page is about the newest long reply or manual note in the folder. A later short reply gets one line.
function choose(records) {
  let subject = null;
  let last = null;
  for (const record of records) {
    for (const part of [record.long, record.manual]) if (part && isNewer(part, record.session, subject)) subject = { time: part.time, session: record.session, record };
    if (record.latest && isNewer(record.latest, record.session, last)) last = { ...record.latest, session: record.session, record };
  }
  if (!subject) return last && { record: last.record, time: last.time, later: null, substantial: false };
  return { record: subject.record, time: subject.time, later: last && last.time > subject.time ? last : null, substantial: true };
}

// ---------- git ----------

// Runs a program and gives back what it printed, or null if it failed or took longer than allowed.
function runWithin(ms, program, args) {
  return new Promise((done) => {
    const child = spawn(program, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    const chunks = [];
    const timer = setTimeout(() => {
      // On Windows, git is a small starter for the real program. Stopping only the starter would leave the real one running.
      if (process.platform === "win32") spawnSync(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"), ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true });
      child.kill("SIGKILL");
      child.stdout.destroy();
      child.unref();
      done(null);
    }, ms);
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.on("error", () => { clearTimeout(timer); done(null); });
    child.on("close", (code) => { clearTimeout(timer); done(code === 0 ? Buffer.concat(chunks).toString("utf8") : null); });
  });
}

async function readGit(cwd) {
  const deadline = Date.now() + GIT_BUDGET_MS;
  // No locks, so that the user's own git commands aren't disturbed. No fsmonitor: git would start that program, or leave its own
  // watcher running, which on Windows keeps the project folder from being moved or deleted.
  const git = async (...args) => {
    const left = deadline - Date.now();
    const text = left > 0 ? await runWithin(left, "git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-C", cwd, ...args]) : null;
    return text && text.split("\n").filter(Boolean);
  };
  const tidy = (line, limit) => oneLine(clean(line), limit);
  const status = await git("status", "--porcelain=v1", "--branch");
  if (!status || !status.length) return null; // not a repository, no git, or too slow
  const [head, ...changes] = status;
  const branch = head.includes("(no branch)") ? "DETACHED" : head.replace(/^## (No commits yet on )?/, "").replace(/\.\.\..*$/, "");
  const commits = await git("log", "-5", "--format=%h %s", "--no-color", "--no-show-signature") || []; // none yet, or no time left
  return {
    branch: tidy(branch, 100), changed: changes.length,
    files: changes.slice(0, 20).map((line) => tidy(line, 200)), commits: commits.map((line) => tidy(line, 200)),
  };
}

// ---------- the page ----------

function resumeCommand(project, session, platform = process.platform) {
  if (session.startsWith("manual-")) return null; // saved outside a session: nothing to resume
  const resume = `claude --resume ${session}`;
  const windows = platform === "win32";
  // Resuming works from any folder, so an odd name just gets no cd. PowerShell also treats typographic quotes as quotes.
  if (visible(project) !== project || /\n/.test(project) || hideSecrets(project) !== project || (windows && /['\u2018-\u201B]/.test(project))) return resume;
  return windows ? `cd '${project}'; ${resume}` : `cd '${project.replace(/'/g, "'\\''")}' && ${resume}`;
}

const tasksLine = (count) => (count ? [`(${count} background task${count === 1 ? "" : "s"} still running at the time)`, ""] : []);

function whereYouWere({ long, latest, manual }) {
  const reply = long || latest;
  const note = manual && { time: manual.time, title: `Your own note, ${manual.time}:`, lines: [defuse(shorten(manual.text, FULL)), ""] };
  const answer = reply && { time: reply.time, title: `Claude's reply, ${reply.time}:`, lines: [defuse(shorten(reply.text, SUMMARY)), "", ...tasksLine(reply.background)] };
  const [newest, older] = [note, answer].filter(Boolean).sort((a, b) => (a.time < b.time ? 1 : -1));
  return [...newest.lines, ...(older ? [older.title, "", ...older.lines] : [])];
}

function render({ record, time, later }, records) {
  const { git } = record;
  const name = oneLine(clean(path.basename(record.project)) || "root", 100);
  const command = resumeCommand(record.project, record.session);
  const lines = [
    "---", `project: ${name}`, `session_id: ${record.session}`, `event: ${record.event}`, `timestamp: ${time}`,
    `cwd: ${oneLine(clean(record.project), 1000)}`, `branch: ${git ? git.branch : "null"}`, "---", "", `# Snapshot: ${defuse(name)}`, "",
  ];
  if (command) lines.push("## Resume command", "```bash", command, "```", "");
  if (later) {
    const who = later.session === record.session ? "Later in this session" : `A later session (${later.session})`;
    lines.push(`> ${who}, ${later.time}, ended with: ${defuse(oneLine(later.text, 200))}`, "");
  }
  lines.push("## Where you were", ...whereYouWere(record));
  if (git) {
    lines.push("## Git state", `- **Branch:** ${defuse(git.branch)}`, `- **Status:** ${git.changed ? `${git.changed} changed` : "clean"}`);
    if (git.commits.length) lines.push("- **Last commits:**", ...git.commits.map((line) => `  - ${defuse(line)}`));
    if (git.files.length) lines.push("- **Uncommitted:**", ...git.files.map((line) => `  - ${defuse(line)}`));
    if (git.changed > git.files.length) lines.push(`  - and ${git.changed - git.files.length} more`);
    lines.push("");
  }
  const mainPart = (r) => [r.long, r.manual].filter(Boolean).sort((a, b) => (a.time < b.time ? 1 : -1))[0];
  const earlier = records.filter((r) => r.session !== record.session && mainPart(r)).sort((a, b) => (mainPart(a).time < mainPart(b).time ? 1 : -1)).slice(0, 3);
  if (earlier.length) {
    lines.push("## Earlier sessions here");
    for (const r of earlier) lines.push(`- ${mainPart(r).time}, session ${r.session}: ${defuse(oneLine(mainPart(r).text, 160))}`);
    lines.push("");
  }
  if (record.long && record.long.text.length > SUMMARY.head + SUMMARY.tail) lines.push("## The whole reply", defuse(record.long.text), "");
  return lines.join("\n");
}

const isVersion1Page = (file) => { try { return /^# Snapshot \u2014 /m.test(fs.readFileSync(file, "utf8")); } catch { return false; } };

// Another session may save at the same moment, so look again after writing until nothing changed.
function writeLatest(folder, project, { write = writePrivately } = {}) {
  const file = path.join(folder, "latest.md");
  let written = null;
  for (let round = 0; round < 5; round++) {
    const records = readRecords(folder, project);
    const chosen = choose(records);
    if (!chosen || (!chosen.substantial && isVersion1Page(file))) return; // "Hi!" must not replace a page from version 1
    const text = render(chosen, records);
    if (text === written) return;
    write(file, text);
    written = text;
  }
}

const lastTime = (r) => [r.long, r.latest, r.manual, r.scheduled].map((part) => (part ? part.time : "")).sort().pop();

function prune(folder, project) {
  const records = readRecords(folder, project);
  const chosen = choose(records);
  const spare = records.filter((r) => r.session !== chosen?.record.session).sort((a, b) => (lastTime(a) < lastTime(b) ? 1 : -1));
  for (const record of spare.slice(KEEP_SESSIONS - 1)) fs.rmSync(path.join(folder, "sessions", `${record.session}.json`), { force: true });
}

// ---------- what Claude Code and /snapshot call ----------

// Changes only what is given and keeps the newer of each part, because the same session can be open in two windows.
function updateRecord(folder, project, session, change) {
  const name = `${session}.json`;
  const record = readRecord(folder, name) || { version: 2, session, project };
  for (const [key, value] of Object.entries(change)) {
    if (!(value && value.time && record[key] && record[key].time > value.time)) record[key] = value;
  }
  writePrivately(path.join(folder, "sessions", name), JSON.stringify({ ...record, project }));
}

async function save(project, cwd, session, event, parts) {
  const folder = folderFor(project, { take: true });
  makePrivate(folder);
  if (parts.scheduled) { // kept for the record; the page, its git state and its session stay as they are
    updateRecord(folder, project, session, parts);
  } else {
    // The words go first: git can be slow, and the window may be closing. The old git state goes too, so it can't pass for the current one.
    updateRecord(folder, project, session, { ...parts, event, git: null });
    writeLatest(folder, project);
    const git = await readGit(cwd);
    if (git) { updateRecord(folder, project, session, { git }); writeLatest(folder, project); }
  }
  prune(folder, project);
  return path.join(folder, "latest.md");
}

async function onStop(input, project) {
  const text = typeof input.last_assistant_message === "string" ? clean(input.last_assistant_message) : "";
  if (!text || !validSession(input.session_id)) return;
  const count = (list) => (Array.isArray(list) ? list.length : 0);
  const part = { text: shorten(text, FULL), time: new Date().toISOString(), background: count(input.background_tasks) };
  // With wake-ups scheduled, a reply may come from the schedule and not from a person. It is kept, but never takes over.
  await save(project, input.cwd, input.session_id, "Stop",
    count(input.session_crons) ? { scheduled: part } : { latest: part, ...(text.length >= LONG_REPLY && { long: part }) });
}

async function hookMain() {
  // Scripts that run Claude Code would otherwise fill up a person's snapshots. The variable isn't documented, so anything unknown counts as a person.
  if (process.env.CLAUDE_SNAPSHOT === "off" || /^sdk-/.test(process.env.CLAUDE_CODE_ENTRYPOINT || "")) return;
  const input = JSON.parse(fs.readFileSync(0, "utf8"));
  if (!input || typeof input.cwd !== "string") return;
  // Version 1 also ran this for SessionEnd and PreCompact. Those entries may still be there, and do nothing.
  if (input.hook_event_name === "Stop") await onStop(input, process.env.CLAUDE_PROJECT_DIR || input.cwd);
}

// /snapshot runs in Claude's shell, which may have moved to a subfolder. The project is worked out here and never passed in the command,
// so a folder name can't break the command or add to it. A session that saved before belongs where it saved last.
function currentProject(session) {
  let folders = [];
  try { folders = session ? fs.readdirSync(ROOT) : []; } catch { /* nothing saved yet */ }
  const known = folders.map((name) => readRecord(path.join(ROOT, name), `${session}.json`)).filter(Boolean);
  return known.sort((a, b) => (lastTime(a) < lastTime(b) ? 1 : -1))[0]?.project || process.cwd();
}

// The nearest folder above that has a page, up to the top of the git repository.
function projectAbove(start) {
  for (let folder = start; !fs.existsSync(path.join(folder, ".git")) && path.dirname(folder) !== folder;) {
    folder = path.dirname(folder);
    if (sameFolder(ownerOf(folderFor(folder)) || "", folder)) return folder;
  }
  return null;
}

const currentSession = () => (validSession(process.env.CLAUDE_CODE_SESSION_ID) ? process.env.CLAUDE_CODE_SESSION_ID : null);

// Leaves out the session that asks: its own replies aren't what "where was I?" means.
function pageOf(project, session) {
  const folder = folderFor(project);
  const file = path.join(folder, "latest.md");
  const records = readRecords(folder, project);
  const others = records.filter((r) => r.session !== session && (r.long || r.manual));
  const from = others.length ? others : records;
  const chosen = choose(from);
  if (chosen && (chosen.substantial || !isVersion1Page(file))) return render(chosen, from);
  try { return fs.readFileSync(file, "utf8"); } catch { return null; }
}

const folderName = (folder) => oneLine(clean(folder), 1000);

function show() {
  const session = currentSession();
  const project = currentProject(session);
  const page = pageOf(project, session);
  if (page) return page;
  for (let above = projectAbove(project); above; above = projectAbove(above)) {
    const pageAbove = pageOf(above, session);
    if (pageAbove) return `${folderName(project)} has no page of its own. This is the page of a folder above it, ${folderName(above)}:\n\n${pageAbove}`;
  }
  return "No snapshot for this folder yet.";
}

async function manualMain() {
  if (process.env.CLAUDE_CODE_REMOTE === "true") return "Not saved: this is a cloud session, and its files are deleted when it ends.";
  const file = process.argv[process.argv.indexOf("--file") + 1];
  if (!process.argv.includes("--file") || !file) return "Not saved: no note was given (--file).";
  const text = clean(fs.readFileSync(file, "utf8"));
  if (!text) return "Not saved: the note is empty.";
  const now = new Date().toISOString();
  const known = currentSession();
  const session = known || `manual-${now.replace(/\D/g, "")}`;
  const note = shorten(text, FULL);
  const project = currentProject(known);
  const isNew = !fs.existsSync(path.join(folderFor(project), "latest.md"));
  const latest = await save(project, process.cwd(), session, "manual", { manual: { text: note, time: now } });
  // Only a temporary file is removed, and only if all of it was kept: it might be a document of the user's.
  if (note === text && comparable(file).startsWith(comparable(os.tmpdir()) + path.sep)) fs.rmSync(file, { force: true });
  // Claude's shell may have been in a subfolder. That can't be known here, so the user is told instead.
  const above = isNew && projectAbove(project);
  const place = above ? `\nSaved for: ${folderName(project)}\nA folder above it has its own page: ${folderName(above)}. If the note belongs there, save it again from that folder.` : "";
  return `Snapshot saved: ${latest}${place}${known ? `\nResume: claude --resume ${session}` : ""}`;
}

async function say(work) {
  try { console.log(await work()); } catch (error) { console.log(`Snapshot failed: ${error.message}`); process.exitCode = 1; }
}

if (require.main !== module) module.exports = { hideSecrets, visible, shorten, resumeCommand, choose, writeLatest, SUMMARY }; // for the tests
else if (process.argv.includes("--show")) say(show);
else if (process.argv.includes("--manual")) say(manualMain);
else hookMain().catch(() => { /* a failed save must never disturb the session */ });
