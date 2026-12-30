// Proves the checker can fail, using bad lines seeded into good text.
const test = require("node:test");
const assert = require("node:assert/strict");
const { staleFacts, skillFormat, brokenLinks, checkRepository } = require("./check");

const BAD_LINES = [
  "Runs on any Claude Code install.", // from the version 1 site text
  "Run both, they cost nothing.", // the same
  "Works best with Opus.",
  "Tested with claude-sonnet-4.",
  "Needs version 2.1.339.",
  "Saves $20 a month.",
  "Finds 95% of next steps.",
  "As of 2026 this is the only tool.",
  "Fixes CVE-2026-12345.",
  "It never fails.",
];

test("every seeded bad line is caught", () => {
  for (const line of BAD_LINES) assert.equal(staleFacts(`Good line.\n${line}\nGood line.`).length >= 1, true, line);
});

test("ordinary lines pass, and an exception needs a reason", () => {
  assert.deepEqual(staleFacts("Keeps 10 sessions.\nFiles have mode 600.\nSee https://claudesuite.xyz"), []);
  assert.deepEqual(staleFacts("<!-- check-ok: minimum version, from the changelog -->\nNeeds 2.1.339."), []);
  assert.equal(staleFacts("Needs 2.1.339. check-ok:").length, 1);
});

test("format, link and missing-file problems are caught", () => {
  const skill = (fields) => `---\n${fields}\n---\nBody\n`;
  assert.deepEqual(skillFormat(skill("name: snapshot\ndescription: >\n  Saves\n  a note.")), []);
  assert.equal(skillFormat(skill("name: claude-snapshot\ndescription: x")).length, 1);
  assert.equal(skillFormat(skill("name: snapshot\ndescription: x\nhooks: y")).length, 1);
  assert.equal(skillFormat(skill(`name: snapshot\ndescription: ${"x".repeat(1025)}`)).length, 1);
  assert.equal(skillFormat("no frontmatter").length, 1);
  assert.deepEqual(brokenLinks("[a](gone.md) [b](https://x.y) [c](here.md)", (n) => n === "here.md"), ["broken link: gone.md"]);
  assert.equal(checkRepository("/nonexistent-folder").length, 3);
});
