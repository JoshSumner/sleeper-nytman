
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");

test("NFL modules load in browser order", () => {
  const context = vm.createContext({
    console
  });

  for (const filename of [
    "nfl_injury_matching.js",
    "nfl_practice_adapter.js"
  ]) {
    const source = fs.readFileSync(
      filename,
      "utf8"
    );

    vm.runInContext(source, context, {
      filename
    });
  }

  assert.equal(
    typeof context.NFLInjuryMatching
      .matchInjuryPlayer,
    "function"
  );

  assert.equal(
    typeof context.NFLPracticeAdapter
      .buildPracticeCard,
    "function"
  );
});
