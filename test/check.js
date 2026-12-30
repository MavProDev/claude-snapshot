#!/usr/bin/env node
// Checks the shipped text: format limits, facts that go stale, links, and the paths the installer downloads.
// Run: node test/check.js. A line may carry a stale-prone fact if it, or the line above, says: check-ok: <reason>
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
// Every published CLI downloads these from master. They must never move.
const INSTALLED = ["SKILL.md", "hook.js", "install-hook.js"];
const TEXTS = [...INSTALLED, "README.md", "CHANGELOG.md"];
const SPEC_KEYS = ["name", "description", "license", "compatibility", "metadata", "allowed-tools"];

const STALE = [
  ["model name", /\b(opus|sonnet|haiku|fable|mythos|gpt-?\d|gemini)\b|\bclaude-[a-z]*-?\d/i],
  ["version number", /\bv?\d+\.\d+\.\d+\b/],
  ["price", /\$\d/],
  ["percentage", /\b\d+(\.\d+)?\s?%/],
  ["dated claim", /\b(as of|since|until|currently|latest version)\s+(\w+\s+)?20\d\d\b/i],
  ["vulnerability id", /\bCVE-\d{4}-\d+/i],
  ["unprovable claim", /\b(any claude code install|every surface|costs? nothing|never fails|100 ?percent)\b/i],
];

// In code, $1 is part of a text replacement and not a price.
function staleFacts(text, { code = false } = {}) {
  const lines = text.split(/\r?\n/);
  const found = [];
  lines.forEach((line, i) => {
    if (/check-ok: \S/.test(line) || /check-ok: \S/.test(lines[i - 1] || "")) return;
    for (const [what, pattern] of STALE) if (!(code && what === "price") && pattern.test(line)) found.push(`line ${i + 1}: ${what}: ${line.trim().slice(0, 80)}`);
  });
  return found;
}

function skillFormat(text) {
  const problems = [];
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) return ["no frontmatter"];
  const fields = {};
  let key = null;
  for (const line of match[1].split(/\r?\n/)) {
    const top = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (top) { key = top[1]; fields[key] = /^[>|][+-]?$/.test(top[2]) ? "" : top[2]; }
    else if (key) fields[key] = `${fields[key]} ${line.trim()}`.trim();
  }
  for (const name of Object.keys(fields)) if (!SPEC_KEYS.includes(name)) problems.push(`frontmatter key not in the spec: ${name}`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fields.name || "") || fields.name.length > 64) problems.push("bad name");
  if (/claude|anthropic/.test(fields.name || "")) problems.push("name uses a reserved word");
  const length = (fields.description || "").length;
  if (length < 1 || length > 1024) problems.push(`description has ${length} characters, limit 1024`);
  if (text.split("\n").length > 500) problems.push("more than 500 lines");
  return problems;
}

function brokenLinks(text, exists) {
  return [...text.matchAll(/\]\((?!https?:|mailto:|#)([^)#\s]+)/g)].map((m) => m[1]).filter((target) => !exists(target))
    .map((target) => `broken link: ${target}`);
}

function checkRepository(root = ROOT) {
  const problems = [];
  const exists = (name) => fs.existsSync(path.join(root, name));
  for (const name of INSTALLED) if (!exists(name)) problems.push(`${name}: missing, but the installer downloads it`);
  for (const name of TEXTS.filter(exists)) {
    const text = fs.readFileSync(path.join(root, name), "utf8");
    const own = [...staleFacts(text, { code: name.endsWith(".js") }), ...(name === "SKILL.md" ? skillFormat(text) : []), ...(name.endsWith(".md") ? brokenLinks(text, exists) : [])];
    problems.push(...own.map((problem) => `${name}: ${problem}`));
  }
  return problems;
}

module.exports = { staleFacts, skillFormat, brokenLinks, checkRepository };

if (require.main === module) {
  const problems = checkRepository();
  for (const problem of problems) console.error(problem);
  console.log(problems.length ? `${problems.length} problem(s)` : "checks passed");
  process.exit(problems.length ? 1 : 0);
}
