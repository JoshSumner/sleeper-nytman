"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("./long_injuries.js");

test("injured reserve counts at once, without a missed game", () => {
  for (const injury of ["IR", "ir", " Injured Reserve "]) assert.equal(L.isLong({ injury, out: true, missed: 0 }), true, injury);
});

test("only out counts after three missed games in a row; suspended players never", () => {
  assert.deepEqual([0, 1, 2, 3, 5].map(missed => L.isLong({ injury: "Out", out: true, missed })), [false, false, false, true, true]);
  assert.equal(L.isLong({ injury: "PUP", out: true, missed: 3 }), true);
  for (const injury of ["Sus", "NA", "DNR"]) assert.equal(L.isLong({ injury, out: true, missed: 5 }), false, injury);
  // Healthy, or questionable after a long break.
  assert.equal(L.isLong({ injury: "—", out: false, missed: 5 }), false);
  assert.equal(L.isLong({ injury: "Questionable", out: false, missed: 5 }), false);
});

test("the finished weeks: how long on injured reserve, and the last week he could play", () => {
  assert.deepEqual(L.weeks("AAAII", 5), { reserve: 2, since: 4, healthy: 3 });
  // A bye inside or after it is no missed game.
  assert.deepEqual(L.weeks("AAIBI", 5), { reserve: 2, since: 3, healthy: 2 });
  assert.deepEqual(L.weeks("AAIIB", 5), { reserve: 2, since: 3, healthy: 2 });
  // He came back in between: only the last time counts.
  assert.deepEqual(L.weeks("AIIIIAQI", 8), { reserve: 1, since: 8, healthy: 7 });
  assert.deepEqual(L.weeks("AAOO", 4), { reserve: 0, since: null, healthy: 2 });
  assert.deepEqual(L.weeks("III", 3), { reserve: 3, since: 1, healthy: 0 });
  // Letters after the last finished week are not read.
  assert.deepEqual(L.weeks("AAAI", 3), { reserve: 0, since: null, healthy: 3 });
  assert.equal(L.weeks(undefined, 5), null);
  assert.equal(L.weeks("AA", 0), null);
});

test("news from the day he goes on injured reserve until he has missed two games there", () => {
  const fresh = letters => L.facts({ injury: "IR", missed: 0 }, L.weeks(letters, letters.length)).fresh;
  assert.deepEqual(["AAA", "AAI", "AAII", "AAIBI"].map(fresh), [true, true, false, false]);
  // Out for weeks, and only now on injured reserve: that is news too.
  assert.equal(fresh("AOOO"), true);
  // Not on injured reserve is never news, and the games missed decide without the weeks.
  assert.equal(L.facts({ injury: "Out", missed: 3 }, L.weeks("AOOO", 4)).fresh, false);
  assert.deepEqual([0, 1, 2].map(missed => L.facts({ injury: "IR", missed }, null).fresh), [true, true, false]);
});

test("the words say how many games he still has to miss", () => {
  const say = (injury, missed, letters) => L.words(L.facts({ injury, missed }, letters ? L.weeks(letters, letters.length) : null));
  assert.equal(say("IR", 0, "AAAA"), "Just went on IR: out at least 4 games.");
  assert.equal(say("IR", 2, "AAOO"), "Just went on IR: out at least 4 more games.");
  assert.equal(say("IR", 1, "AAAI"), "On IR since Week 4: out at least 3 more games.");
  assert.equal(say("IR", 3, "AIII"), "On IR since Week 2: out at least 1 more game.");
  assert.equal(say("IR", 5, "AIIII"), "On IR since Week 2: he may be back any week.");
  assert.equal(say("Out", 3, "AOOO"), "Out for 3 games in a row, not on IR.");
  assert.equal(say("Out", 5), "Out for 5 or more games in a row, not on IR.");
});

test("the price before the injury: the last one that knew nothing of it, and not too old", () => {
  const day = 86400000, opening = Date.UTC(2026, 8, 10), at = (date, value) => ({ time: Date.parse(date), value });
  // Last healthy in Week 4: the day before its Thursday.
  assert.equal(L.lastGoodDay(opening, 4), Date.UTC(2026, 8, 30));
  assert.equal(L.lastGoodDay(opening, 0), Date.UTC(2026, 8, 9));
  const points = [at("2026-08-20", 400), at("2026-09-20", 480), at("2026-09-27", null), at("2026-10-04", 386)];
  assert.equal(L.priceOn(points, L.lastGoodDay(opening, 4)), 480);
  assert.equal(L.priceOn(points, Date.UTC(2026, 7, 1)), null);
  assert.equal(L.priceOn(points.slice(0, 1), Date.UTC(2026, 7, 20) + 36 * day), null);
  assert.equal(L.priceOn([], opening), null);
});
