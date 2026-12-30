// The measured files must be the released ones. A deliberate change after the measurement needs a new measurement and a new eval/frozen.json.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");

test("the installed files are the measured ones", () => {
  const frozen = JSON.parse(fs.readFileSync(path.join(root, "eval", "frozen.json"), "utf8"));
  assert.deepEqual(Object.keys(frozen), ["SKILL.md", "hook.js", "install-hook.js"]);
  for (const [name, hash] of Object.entries(frozen)) {
    const text = fs.readFileSync(path.join(root, name), "utf8").replace(/\r\n/g, "\n"); // git may change line endings on Windows
    assert.equal(crypto.createHash("sha256").update(text).digest("hex"), hash, name);
  }
});
