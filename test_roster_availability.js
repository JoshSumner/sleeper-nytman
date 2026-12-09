const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const availability = require("./roster_availability.js");

test("populated current roster is not empty and is usable", () => {
  const roster = { players: ["p1"], starters: ["p1"] };
  assert.equal(availability.isEmptyLeagueEntry([roster], roster), false);
  assert.equal(availability.hasUsableCurrentRoster(roster), true);
});

test("pre-draft null players is an empty league entry, not a retrieval failure", () => {
  const roster = { players: null, starters: Array(10).fill("0") };
  assert.equal(availability.isEmptyLeagueEntry([roster], roster), true);
  assert.equal(availability.hasUsableCurrentRoster(roster), false);
  assert.equal(availability.isRetrievalSuccessful({ league: {}, roster }), true);
});

test("in-season Guillotine null players is empty/non-usable without implying retrieval failure", () => {
  const roster = { players: null, starters: Array(9).fill("0") };
  const rosters = [
    roster,
    { players: Array(15).fill("p"), starters: Array(9).fill("p") }
  ];
  assert.equal(availability.isEmptyLeagueEntry(rosters, roster), true);
  assert.equal(availability.hasUsableCurrentRoster(roster), false);
  assert.equal(availability.isRetrievalSuccessful({ failed: false }), true);
});

test("successful league membership with no matching roster is empty/non-usable", () => {
  const rosters = [{ players: null, starters: Array(10).fill("0") }];
  assert.equal(availability.isEmptyLeagueEntry(rosters, null), true);
  assert.equal(availability.hasUsableCurrentRoster(null), false);
  assert.equal(availability.isRetrievalSuccessful({ failed: false }), true);
});

test("empty players array is treated as empty", () => {
  const roster = { players: [], starters: [] };
  assert.equal(availability.isEmptyLeagueEntry([roster], roster), true);
  assert.equal(availability.hasUsableCurrentRoster(roster), true);
});

test("actual failed retrieval remains a retrieval failure", () => {
  assert.equal(availability.isRetrievalSuccessful({ failed: true }), false);
});

test("app integrates user-specific empty classification and retrieval health", () => {
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(app, /empty:isEmptyLeague\(rosters, myRoster\)/);
  assert.match(app, /selectedLeagueLoadEntries\(\)/);
  assert.match(app, /SCCRosterAvailability\.isRetrievalSuccessful\(item\)/);
});

test("browser loads roster availability module before app", () => {
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const moduleIndex = html.indexOf('src="roster_availability.js"');
  const appIndex = html.indexOf('src="app.js"');
  assert.ok(moduleIndex >= 0);
  assert.ok(appIndex > moduleIndex);
});
