// claude-snapshot — smoke test
// Feeds a synthetic transcript + hook input into hook.js, asserts output.

const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawnSync } = require("child_process");

const TMP = path.join(os.tmpdir(), `snapshot-smoke-${Date.now()}`);
fs.mkdirSync(TMP, { recursive: true });

const fixturePath = path.join(__dirname, "fixture-jsonl.txt");
const transcriptInTmp = path.join(TMP, "fake-session.jsonl");
fs.copyFileSync(fixturePath, transcriptInTmp);

const fakeInput = {
  session_id: "smoke-test-12345",
  cwd: TMP,
  hook_event_name: "SessionEnd",
  transcript_path: transcriptInTmp,
};

const hookScript = path.resolve(__dirname, "..", "hook.js");
const r = spawnSync(process.execPath, [hookScript], {
  input: JSON.stringify(fakeInput),
  encoding: "utf8",
  env: { ...process.env, HOME: TMP, USERPROFILE: TMP },
});

if (r.status !== 0) {
  console.error("FAIL: hook exited", r.status, r.stderr);
  process.exit(1);
}

const snapRoot = path.join(TMP, ".claude", "snapshots");
const dirs = fs.readdirSync(snapRoot);
if (dirs.length !== 1) {
  console.error(`FAIL: expected 1 snapshot dir, found ${dirs.length}`, dirs);
  process.exit(1);
}
const latestPath = path.join(snapRoot, dirs[0], "latest.md");
const body = fs.readFileSync(latestPath, "utf8");

const checks = [
  ["frontmatter exists", () => /^---\n[\s\S]+?\n---/.test(body)],
  ["session_id present", () => body.includes("smoke-test-12345")],
  ["event is SessionEnd", () => body.includes("event: SessionEnd")],
  ["away_summary content extracted", () => body.includes("Refactoring auth middleware")],
  ["recap suffix stripped", () => !body.includes("disable recaps in /config")],
  ["resume command present", () => body.includes("claude --resume smoke-test-12345")],
  ["TODOs section present with in_progress marker", () => body.includes("[~] Draft new session model")],
  ["recent file picked up from tool_use", () => body.includes("/repo/src/auth/middleware.ts")],
];

let failed = 0;
for (const [name, fn] of checks) {
  const ok = fn();
  console.log(`  ${ok ? "OK  " : "FAIL"}  ${name}`);
  if (!ok) failed++;
}
if (failed) {
  console.error(`\n${failed} check(s) failed`);
  console.error("---snapshot body---");
  console.error(body);
  process.exit(1);
}
console.log("\nAll smoke checks passed.");
fs.rmSync(TMP, { recursive: true, force: true });
