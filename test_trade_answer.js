"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("./trade_answer.js");
const P = require("./trade_partners.js");

const slots = ["QB", "RB", "WR", "SUPER_FLEX"], config = { level: 0 };
const piece = (id, position, points, average, rating = 5, extra = {}) =>
  ({ key: id, id, name: id, position, value: points, points, average, next: average, rating, eligible: [position], out: false, ...extra });
const pick = (key, points) => ({ key, id: key, name: key, position: "PICK", value: points, points, average: null, rating: null });
const team = (rosterId, pieces, extra = {}) => ({ rosterId, pieces, ...extra,
  active: pieces.filter(p => p.position !== "PICK" && !p.out && Number.isFinite(p.average)).map(p => ({ id: p.id, eligible: p.eligible, points: p.average })) });
const ask = (mine, theirs, sends, gets, goal = "now", theirGoal = "now") => A.answer({ slots, mine, theirs, goal, theirGoal, config, sends, gets });
const text = ({ sends, gets }) => `${sends.map(p => p.id).join("+")} for ${gets.map(p => p.id).join("+")}`;

// My lineup is 20 + 5 + 15 + 14. I can spare a receiver, and need a back.
const me = (extra = []) => team(1, [piece("myQ", "QB", 900, 20), piece("myR", "RB", 30, 5, 1), piece("myW", "WR", 700, 15), piece("kid", "WR", 400, 14), piece("spare", "WR", 120, 13, 3), ...extra]);
const them = (extra = []) => team(2, [piece("theirQ", "QB", 3000, 18), piece("back", "RB", 300, 12, 2), piece("back2", "RB", 390, 13, 2), piece("theirW", "WR", 60, 11, 2), pick("late", 90), ...extra]);

test("a fair offer that helps my goal is taken, without counters", () => {
  const found = ask(me(), them(), ["kid"], ["back2"]);
  assert.equal(found.answer, "take");
  assert.deepEqual([found.asked.id, found.result.level, found.mine.why, found.counters], ["kid", "fair", null, []]);
  assert.equal(found.mine.lineup, 7);      // the back adds 8, the spare receiver is 1 worse
  assert.equal(found.mine.prime, -400);
});

test("a price that is too low gets fair counters close to it, fewest changes first", () => {
  const found = ask(me(), them(), ["kid"], ["back"]);
  assert.equal(found.answer, "counter");
  assert.equal(found.mine.why, null);      // it helps, only the price is wrong
  assert.deepEqual(found.counters.slice(0, 2).map(text).sort(), ["kid for back+late", "kid for back2"]);
  assert.deepEqual(found.counters.slice(0, 2).map(c => [c.changes, c.helps]), [[1, true], [1, true]]);
  assert.deepEqual(ask(me(), them(), ["kid"], ["back"]), found);
});

test("every counter is fair, keeps the piece they want, and adds no top player of mine", () => {
  const { evaluate } = require("./trade_calculator.js");
  const mine = me([pick("my1st", 180), pick("my2nd", 100), piece("star", "WR", 380, 15)]), theirs = them([pick("their1st", 250), piece("w3", "WR", 200, 13), piece("w4", "WR", 320, 14)]);
  let seen = 0;
  for (const goal of ["now", "build", "both"]) for (const theirGoal of ["now", "build", "both"]) for (const gets of [["back"], ["theirW", "late"], ["their1st"]]) {
    const offer = ["kid", ...gets], found = ask(mine, theirs, ["kid"], gets, goal, theirGoal), added = [];
    assert.ok(found.counters.length <= A.COUNTERS);
    assert.equal(found.answer === "counter", found.counters.length > 0);
    for (const counter of found.counters) {
      seen++;
      const all = [...counter.sends, ...counter.gets].map(p => p.id), fresh = all.filter(id => !offer.includes(id)), gone = offer.filter(id => !all.includes(id));
      assert.equal(evaluate([counter.sends, counter.gets], config).level, "fair");
      assert.ok(all.includes("kid") && !all.includes("star") && !all.includes("myQ") && !all.includes("myW"));
      assert.ok(counter.changes <= 2 && Math.max(fresh.length, gone.length) <= counter.changes);
      assert.ok(counter.sends.length <= 3 && counter.gets.length <= 3);
      if (!counter.helps) assert.ok(counter.lineup >= -1 && counter.prime >= -100);
      added.push(...fresh);
    }
    // Helping ones first, and no piece is added twice.
    assert.deepEqual(found.counters.map(c => c.helps), found.counters.map(c => c.helps).sort((a, b) => Number(b) - Number(a)));
    assert.equal(new Set(added).size, added.length);
  }
  assert.ok(seen > 15, String(seen));
});

test("nothing fair that helps means pass, with the rule that says no", () => {
  const backs = team(2, [piece("theirQ", "QB", 3000, 18), piece("back", "RB", 390, 13, 2), piece("back2", "RB", 300, 12, 2)]);
  const found = ask(me(), backs, ["kid"], ["back"], "build");
  assert.deepEqual([found.answer, found.mine.why, found.mine.piece.id, found.counters], ["pass", "unwanted", "back", []]);
});

test("the reasons: a full quarterback room, past his prime, no use, too few games, no gain", () => {
  const why = (mine, theirs, sends, gets, goal) => { const { mine: my } = ask(mine, theirs, sends, gets, goal); return [my.why, my.piece?.id]; };
  const many = me([piece("q2", "QB", 300, 15), piece("q3", "QB", 200, 14)]), third = them([piece("q4", "QB", 390, 21)]);
  assert.deepEqual(why(many, third, ["kid"], ["q4"]), ["crowded", "q4"]);
  // One for one is no extra quarterback.
  assert.notEqual(why(many, third, ["q2"], ["q4"])[0], "crowded");
  const next = { ...me(), next: true }, old = them([piece("old", "WR", 390, 19, 1, { past: true })]);
  assert.deepEqual(why(next, old, ["kid"], ["old"]), ["past", "old"]);
  assert.deepEqual(why({ ...next, close: true }, old, ["kid"], ["old"]), [null, undefined]);
  assert.deepEqual(why(me(), them([piece("filler", "WR", 50, 4, 2)]), ["kid"], ["back2", "filler"]), ["idle", "filler"]);
  const rookie = them([piece("rookie", "WR", 50, null)]);
  assert.deepEqual(why(me(), rookie, ["kid"], ["back2", "rookie"]), ["unknown", "rookie"]);
  assert.deepEqual(why(me(), them([piece("same", "WR", 400, 14)]), ["kid"], ["same"]), ["gain", undefined]);
});

test("far more value than I give is taken, unless it costs me now or later", () => {
  const gift = them([piece("gift", "WR", 480, 14)]);
  assert.equal(ask(me(), gift, ["kid"], ["gift"]).result.favors, 0);
  assert.equal(ask(me(), gift, ["kid"], ["gift"]).answer, "take");
  // Twice the value, but my quarterback for a receiver ruins the lineup.
  const q = them([piece("gift", "WR", 2000, 16)]);
  assert.notEqual(ask(me(), q, ["myQ"], ["gift"]).answer, "take");
});

test("the other team helps its goal, or pays little now and later, or no more than it offered", () => {
  const theirs = them([piece("good", "WR", 395, 17, 2)]);
  for (const counter of ask(me(), theirs, ["kid"], ["theirW"], "now", "now").counters) assert.ok(counter.theirLineup >= -1, text(counter));
  for (const counter of ask(me(), theirs, ["kid"], ["theirW"], "now", "build").counters) assert.ok(counter.theirPrime >= 100 || counter.theirLineup >= -1, text(counter));
  // It offers its best receiver itself, which costs it more than a little.
  const own = ask(me(), theirs, ["spare"], ["good"]);
  assert.equal(own.answer, "take");
});

test("picks for picks only when they help, and a kept piece is never asked for", () => {
  const mine = me([pick("a", 150)]), theirs = team(2, [piece("theirQ", "QB", 3000, 18), pick("b", 100), pick("c", 60), pick("d", 155)]);
  assert.deepEqual(ask(mine, theirs, ["a"], ["b"], "build", "build").counters, []);
  const held = them(); held.pieces.find(p => p.id === "back2").keep = true;
  assert.ok(!ask(me(), held, ["kid"], ["back"]).counters.some(c => c.gets.some(p => p.id === "back2")));
});

test("no answer without values or for pieces nobody has", () => {
  assert.equal(ask(me([piece("new", "WR", null, 3)]), them(), ["new"], ["back"]), null);
  assert.equal(ask(me(), them(), ["kid"], ["gone"]), null);
  assert.equal(ask(me(), them(), [], ["back"]), null);
});

test("an offer with four pieces keeps its size", () => {
  const theirs = them([pick("p1", 60), pick("p2", 60), pick("p3", 70)]);
  const found = ask(me(), theirs, ["kid"], ["p1", "p2", "p3", "late"], "both", "both");
  assert.ok(found.counters.every(c => c.gets.length <= 4));
  assert.equal(P.lineupRules(slots, [theirs]).full(theirs), false);
});

test("a team that builds takes a hurt player in his prime for equal value (INJURY-TRADES.1)", () => {
  const him = extra => piece("him", "RB", 400, 18, 5, { out: true, keeps: true, hurt: true, ...extra });
  const offer = (extra, goal = "build") => ask(me(), them([him(extra)]), ["kid"], ["him"], goal, "now");
  const found = offer({});
  assert.equal(found.answer, "take");
  assert.deepEqual([found.mine.why, found.mine.prime], [null, 0]);
  assert.ok(found.mine.lineup < 0);
  assert.equal(offer({ hurt: false }).mine.why, "unwanted");
  assert.equal(offer({}, "now").mine.why, "gain");
  // Under three games he can still be judged, since he adds nothing this season.
  assert.equal(offer({ average: null, next: null }).answer, "take");
});
