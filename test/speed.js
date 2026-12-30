// DC5: how long one save takes. Prints the 95th percentile of 50 runs per repository size and fails above one second.
// Run: node test/speed.js [files...]   (default: 10 1000 20000)
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const RUNS = 50;
const LIMIT_MS = 1000;
const sizes = process.argv.slice(2).map(Number);
let failed = false;

// If the folder can't be deleted, shows what is left in it and which of our programs still run, then tries once more.
function cleanUp(root) {
  try { fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (error) {
    const left = fs.existsSync(root) ? fs.readdirSync(root, { recursive: true }).map(String) : [];
    console.log(`clean-up: ${error.code} on ${error.path}; ${left.length} item(s) left: ${left.slice(0, 5).join(", ")}`);
    const list = process.platform === "win32" ? spawnSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) from $($_.ParentProcessId) $($_.CreationDate) $($_.CommandLine)\" }"], { encoding: "utf8" }) : spawnSync("ps", ["-axo", "pid,etime,args"], { encoding: "utf8" });
    console.log((list.stdout || "").split(/\r?\n/).filter((line) => /git|node|sh\.exe/i.test(line)).join("\n"));
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    console.log("clean-up: worked five seconds later");
  }
}

for (const files of sizes.length ? sizes : [10, 1000, 20000]) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "snapshot-speed-"));
  const project = path.join(root, "proj");
  for (let i = 0; i < files; i++) {
    const folder = path.join(project, `d${i % 100}`);
    if (i < 100) fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, `f${i}.txt`), `file ${i}\n`);
  }
  // Without the last two settings, git tidies up in the background after the commit, and that disturbs both the timing and the clean-up.
  for (const args of [["init", "-q"], ["config", "gc.auto", "0"], ["config", "maintenance.auto", "false"], ["add", "."], ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "all"]]) {
    spawnSync("git", ["-C", project, ...args]);
  }
  fs.appendFileSync(path.join(project, "d0", "f0.txt"), "changed\n");
  const env = { ...process.env, HOME: root, USERPROFILE: root, CLAUDE_CODE_ENTRYPOINT: "cli" };
  delete env.CLAUDE_PROJECT_DIR;
  const times = [];
  for (let i = 0; i < RUNS; i++) {
    const input = JSON.stringify({ session_id: `s${i % 12}`, cwd: project, hook_event_name: "Stop", last_assistant_message: `Reply ${i} ${"words ".repeat(500)}` });
    const began = process.hrtime.bigint();
    spawnSync(process.execPath, [path.join(__dirname, "..", "hook.js")], { cwd: project, input, env });
    times.push(Number(process.hrtime.bigint() - began) / 1e6);
  }
  times.sort((a, b) => a - b);
  const [saved] = fs.readdirSync(path.join(root, ".claude", "snapshots"));
  const page = fs.readFileSync(path.join(root, ".claude", "snapshots", saved, "latest.md"), "utf8");
  const p95 = times[Math.ceil(RUNS * 0.95) - 1];
  console.log(`${files} files: median ${times[RUNS / 2].toFixed(0)} ms, 95th percentile ${p95.toFixed(0)} ms, git state ${/## Git state/.test(page) ? "saved" : "MISSING"}`);
  if (p95 > LIMIT_MS) failed = true;
  cleanUp(root);
}
process.exit(failed ? 1 : 0);
