// claude-snapshot — negative test
// Broken transcript MUST NOT block the session — hook always exits 0.

const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawnSync } = require("child_process");

const tmp = path.join(os.tmpdir(), `snap-neg-${Date.now()}.jsonl`);
fs.writeFileSync(tmp, "this is not valid JSON\nneither is this\n");

const r = spawnSync(process.execPath, [path.resolve(__dirname, "..", "hook.js")], {
  input: JSON.stringify({
    session_id: "bad",
    cwd: process.cwd(),
    hook_event_name: "SessionEnd",
    transcript_path: tmp,
  }),
  encoding: "utf8",
});

fs.unlinkSync(tmp);
if (r.status !== 0) {
  console.error("FAIL: hook should always exit 0 for SessionEnd, got", r.status, r.stderr);
  process.exit(1);
}
console.log("OK: hook exited 0 on broken transcript");
