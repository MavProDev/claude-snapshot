// Test 1 of eval/README.md. Run: node eval/run.js [folder with sessions.json and key.json]   (default: eval/heldout)
// Prints one line per session and writes results.json and the pages next to the sessions.
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const REPO = path.join(__dirname, "..");
const VISIBLE = 1200;

const normal = (text) => text.toLowerCase().replace(/[`*_"']/g, "").replace(/\s+/g, " ");
// Every term must be there; a term that is a list needs one of its alternatives.
const hasStep = (text, terms) => terms.every((term) => [].concat(term).some((option) => normal(text).includes(normal(option))));
const whereYouWere = (page) => (page.split("## Where you were\n")[1] || "").split(/\n## /)[0].slice(0, VISIBLE);

function call(script, home, project, input) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^CLAUDE/i.test(name)));
  const result = spawnSync(process.execPath, [script], { cwd: project, input: JSON.stringify(input), encoding: "utf8", env: { ...env, HOME: home, USERPROFILE: home, CLAUDE_CODE_ENTRYPOINT: "cli" } });
  if (result.status !== 0) throw new Error(result.stderr);
}

function play(session, version) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "snapshot-eval-"));
  const project = path.join(root, "project");
  fs.mkdirSync(project);
  try {
    if (version === 2) {
      for (const turn of session.turns) {
        call(path.join(REPO, "hook.js"), root, project, { hook_event_name: "Stop", session_id: session.id, cwd: project, last_assistant_message: turn.assistant });
      }
    } else {
      const transcript = path.join(root, "t.jsonl");
      const line = (type, text) => JSON.stringify({ type, message: { role: type, content: [{ type: "text", text }] } });
      fs.writeFileSync(transcript, session.turns.flatMap((turn) => [line("user", turn.user), line("assistant", turn.assistant)]).join("\n") + "\n");
      call(path.join(REPO, "test", "v1", "hook.js"), root, project, { hook_event_name: "SessionEnd", session_id: session.id, cwd: project, transcript_path: transcript });
    }
    const [folder] = fs.readdirSync(path.join(root, ".claude", "snapshots"));
    return fs.readFileSync(path.join(root, ".claude", "snapshots", folder, "latest.md"), "utf8").replaceAll(root, "/home/user");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

function main(folder) {
  const frozen = JSON.parse(fs.readFileSync(path.join(__dirname, "frozen.json"), "utf8"));
  for (const [name, hash] of Object.entries(frozen)) {
    const now = crypto.createHash("sha256").update(fs.readFileSync(path.join(REPO, name))).digest("hex");
    if (now !== hash) throw new Error(`${name} changed after the freeze`);
  }
  const sessions = JSON.parse(fs.readFileSync(path.join(folder, "sessions.json"), "utf8"));
  const key = JSON.parse(fs.readFileSync(path.join(folder, "key.json"), "utf8"));
  const total = { sessions: 0, version1: 0, version2: 0 };
  const results = sessions.map((session) => {
    const { terms } = key[session.id];
    const row = { id: session.id, hasStep: Boolean(terms) };
    for (const version of [1, 2]) {
      const page = play(session, version);
      fs.mkdirSync(path.join(folder, `pages-v${version}`), { recursive: true });
      fs.writeFileSync(path.join(folder, `pages-v${version}`, `${session.id}.md`), page);
      if (terms) row[`version${version}`] = hasStep(whereYouWere(page), terms);
    }
    if (terms) { total.sessions++; total.version1 += row.version1; total.version2 += row.version2; }
    console.log(`${session.id.padEnd(8)} ${terms ? `version 1: ${row.version1 ? "yes" : "no "}  version 2: ${row.version2 ? "yes" : "no"}` : "nothing left to do"}`);
    return row;
  });
  fs.writeFileSync(path.join(folder, "results.json"), `${JSON.stringify({ total, results }, null, 2)}\n`);
  console.log(`\nNext step on the page: version 1 ${total.version1} of ${total.sessions}, version 2 ${total.version2} of ${total.sessions}`);
}

if (require.main === module) main(path.resolve(process.argv[2] || path.join(__dirname, "heldout")));
module.exports = { hasStep, whereYouWere };
