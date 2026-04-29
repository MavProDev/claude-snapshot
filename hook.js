#!/usr/bin/env node
// claude-snapshot — session breadcrumb hook
// Run by Claude Code on SessionEnd + PreCompact via ~/.claude/settings.json.
// Also runs in --manual mode for the /snapshot slash command.
//
// Security: every shell-out uses execFileSync with array args, no shell.
// Inputs (cwd, transcript_path) flow as exec arguments, never as command strings.

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const HOME = os.homedir();
const SNAPSHOTS_ROOT = path.join(HOME, ".claude", "snapshots");
const MAX_KEEP = 10;

function readStdinJsonOrEmpty() {
  if (process.argv.includes("--manual")) return null;
  try {
    const raw = fs.readFileSync(0, "utf8");
    return raw.trim() ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function encodeCwd(cwd) {
  // Mirror Claude Code's transcript-folder convention:
  // C:\Projects\HEARD -> C--Projects-HEARD
  return cwd
    .replace(/[\\/]+$/, "")
    .replace(/^([A-Za-z]):/, "$1-")
    .replace(/[\\/]/g, "-")
    .replace(/[^A-Za-z0-9_-]/g, "-");
}

function safeGit(cwd, args) {
  // execFileSync with array args -> no shell interpretation, no injection.
  try {
    return execFileSync("git", ["-C", cwd, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

function readTranscript(transcriptPath) {
  // { records, transcriptExisted } — distinguishes "missing file" from "empty file"
  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    return { records: [], transcriptExisted: false };
  }
  const raw = fs.readFileSync(transcriptPath, "utf8").split(/\r?\n/).filter(Boolean);
  const parsed = [];
  for (const line of raw) {
    try { parsed.push(JSON.parse(line)); } catch { /* skip malformed */ }
  }
  return { records: parsed, transcriptExisted: true };
}

function extractAwaySummary(records) {
  for (let i = records.length - 1; i >= 0; i--) {
    const r = records[i];
    if (r && r.type === "system" && r.subtype === "away_summary" && typeof r.content === "string") {
      return r.content.replace(/\s*\(disable recaps in \/config\)\s*$/, "").trim();
    }
  }
  return null;
}

function extractLastAssistant(records) {
  for (let i = records.length - 1; i >= 0; i--) {
    const r = records[i];
    if (r.type !== "assistant") continue;
    if (typeof r.message?.content === "string") return r.message.content;
    if (Array.isArray(r.message?.content)) {
      const txt = r.message.content.find(c => c.type === "text" && c.text)?.text;
      if (txt) return txt;
    }
  }
  return null;
}

function extractRecentFiles(records, limit = 10) {
  const seen = new Set();
  const files = [];
  for (let i = records.length - 1; i >= 0 && files.length < limit; i--) {
    const r = records[i];
    if (r.type !== "assistant" || !Array.isArray(r.message?.content)) continue;
    for (const block of r.message.content) {
      if (block.type !== "tool_use") continue;
      const fp = block.input?.file_path;
      if (typeof fp === "string" && !seen.has(fp)) {
        seen.add(fp);
        files.push({ tool: block.name, path: fp });
        if (files.length >= limit) break;
      }
    }
  }
  return files;
}

function extractActiveTodos(records) {
  for (let i = records.length - 1; i >= 0; i--) {
    const r = records[i];
    if (r.type !== "assistant" || !Array.isArray(r.message?.content)) continue;
    for (const block of r.message.content) {
      if (block.type === "tool_use" && block.name === "TodoWrite" && Array.isArray(block.input?.todos)) {
        return block.input.todos;
      }
    }
  }
  return [];
}

function gitState(cwd) {
  const inGit = safeGit(cwd, ["rev-parse", "--is-inside-work-tree"]) === "true";
  if (!inGit) return null;
  const branch = safeGit(cwd, ["branch", "--show-current"]) || "DETACHED";
  const status = safeGit(cwd, ["status", "--short"]);
  const log5 = safeGit(cwd, ["log", "--oneline", "-5"]);
  let dirtySummary = "clean";
  if (status) {
    const lines = status.split("\n").filter(Boolean);
    const modified = lines.filter(l => /^[ MARCD?][MD]/.test(l) || /^M/.test(l)).length;
    const untracked = lines.filter(l => /^\?\?/.test(l)).length;
    const parts = [];
    if (modified) parts.push(`${modified} modified`);
    if (untracked) parts.push(`${untracked} untracked`);
    dirtySummary = parts.join(", ") || `${lines.length} changed`;
  }
  return { branch, dirtySummary, status, log5 };
}

function formatSnapshot({ projectName, sessionId, event, cwd, transcriptRecords, transcriptExisted, git }) {
  const now = new Date();
  const iso = now.toISOString();
  const human = now.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

  const awaySummary = extractAwaySummary(transcriptRecords);
  const lastAssistant = extractLastAssistant(transcriptRecords);
  let whereYouWere;
  if (awaySummary) {
    whereYouWere = awaySummary;
  } else if (lastAssistant) {
    whereYouWere = lastAssistant.split("\n").slice(0, 5).join("\n");
  } else if (!transcriptExisted) {
    whereYouWere = "(empty session — no conversation before close)";
  } else {
    whereYouWere = "(no summary captured — try /summary mid-session for narrative recap)";
  }

  const todos = extractActiveTodos(transcriptRecords);
  const recentFiles = extractRecentFiles(transcriptRecords);

  const fm = [
    "---",
    `project: ${projectName}`,
    `session_id: ${sessionId || "unknown"}`,
    `event: ${event}`,
    `timestamp: ${iso}`,
    `cwd: ${cwd}`,
    `branch: ${git?.branch || "null"}`,
    "---",
    "",
  ].join("\n");

  const sections = [];
  sections.push(`# Snapshot — ${projectName} — ${human}`);
  sections.push("");
  sections.push("## Where you were");
  sections.push(whereYouWere);
  sections.push("");
  sections.push("## Resume command");
  sections.push("```bash");
  sections.push(`cd "${cwd}" && claude --resume ${sessionId || "<unknown>"}`);
  sections.push("```");
  sections.push("");
  sections.push("## Active TODOs");
  if (todos.length === 0) {
    sections.push("(none active)");
  } else {
    for (const t of todos) {
      const mark = t.status === "completed" ? "x" : t.status === "in_progress" ? "~" : " ";
      sections.push(`- [${mark}] ${t.content || t.activeForm || "(unnamed)"}`);
    }
  }
  sections.push("");
  if (git) {
    sections.push("## Git state");
    sections.push(`- **Branch:** ${git.branch}`);
    sections.push(`- **Status:** ${git.dirtySummary}`);
    if (git.log5) {
      sections.push("- **Last 5 commits:**");
      for (const line of git.log5.split("\n")) sections.push(`  - ${line}`);
    }
    if (git.status) {
      sections.push("- **Uncommitted:**");
      sections.push("  ```");
      sections.push("  " + git.status.replace(/\n/g, "\n  "));
      sections.push("  ```");
    }
    sections.push("");
  }
  if (recentFiles.length) {
    sections.push("## Recent files touched");
    for (const f of recentFiles) sections.push(`- \`${f.path}\` *(${f.tool})*`);
    sections.push("");
  }
  return fm + sections.join("\n") + "\n";
}

function rotateAndWrite(snapshotDir, isoTimestamp, body) {
  fs.mkdirSync(snapshotDir, { recursive: true });
  const archiveDir = path.join(snapshotDir, "archive");

  const existing = fs.readdirSync(snapshotDir)
    .filter(n => /^\d{4}-\d{2}-\d{2}T.+\.md$/.test(n))
    .sort();
  if (existing.length >= MAX_KEEP) {
    fs.mkdirSync(archiveDir, { recursive: true });
    const overflow = existing.slice(0, existing.length - MAX_KEEP + 1);
    for (const name of overflow) {
      try { fs.renameSync(path.join(snapshotDir, name), path.join(archiveDir, name)); } catch {}
    }
  }

  const safeStamp = isoTimestamp.replace(/[:]/g, "-").replace(/\..+$/, "");
  const tsPath = path.join(snapshotDir, `${safeStamp}.md`);
  const latestPath = path.join(snapshotDir, "latest.md");
  fs.writeFileSync(tsPath, body, "utf8");
  fs.writeFileSync(latestPath, body, "utf8");
  return latestPath;
}

function main() {
  const stdinJson = readStdinJsonOrEmpty();
  const isManual = process.argv.includes("--manual");

  const cwd = stdinJson?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const sessionId = stdinJson?.session_id || process.env.CLAUDE_SESSION_ID || null;
  const event = stdinJson?.hook_event_name || (isManual ? "manual" : "unknown");
  const transcriptPath = stdinJson?.transcript_path || null;

  const projectName = path.basename(cwd);
  const encoded = encodeCwd(cwd);
  const snapshotDir = path.join(SNAPSHOTS_ROOT, encoded);

  const { records, transcriptExisted } = readTranscript(transcriptPath);
  const git = gitState(cwd);

  const body = formatSnapshot({
    projectName,
    sessionId,
    event,
    cwd,
    transcriptRecords: records,
    transcriptExisted,
    git,
  });

  const written = rotateAndWrite(snapshotDir, new Date().toISOString(), body);

  if (isManual) {
    process.stdout.write(`Snapshot saved -> ${written}\n`);
    if (sessionId) process.stdout.write(`Resume:         claude --resume ${sessionId}\n`);
  }
  process.exit(0);
}

try { main(); } catch (err) {
  if (process.argv.includes("--manual")) {
    process.stderr.write(`snapshot failed: ${err.message}\n`);
  }
  process.exit(0);
}
