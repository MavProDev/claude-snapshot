// The scorer must be able to say no.
const test = require("node:test");
const assert = require("node:assert/strict");
const { hasStep, whereYouWere } = require("../eval/run.js");

test("every term is needed, alternatives count, and formatting doesn't matter", () => {
  assert.equal(hasStep("Next: run the **database\nmigration** on `staging`.", ["database migration", "staging"]), true);
  assert.equal(hasStep("Next: run the database migration.", ["database migration", "staging"]), false);
  assert.equal(hasStep("Use Postgres?", [["postgresql", "postgres"], "use"]), true);
  assert.equal(hasStep("Hello", ["migration"]), false);
});

test("only the first 1,200 characters under the right heading count", () => {
  const page = (text) => `## Resume command\nSECRET STEP\n\n## Where you were\n${text}\n\n## Git state\nLATER STEP\n`;
  assert.equal(whereYouWere(page("the step")).trim(), "the step");
  assert.equal(hasStep(whereYouWere(page(`${"x".repeat(1300)} the step`)), ["the step"]), false);
  assert.equal(hasStep(whereYouWere(page("a")), ["later step"]), false);
  assert.equal(whereYouWere("no heading"), "");
});
