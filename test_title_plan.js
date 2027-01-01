"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("./title_plan.js");
const T = require("./title_chance.js");
const { between } = require("./trade_partners.js");
const calendar = require("./market_calendar.js");

const slots = ["QB", "RB", "WR", "TE", "SUPER_FLEX"], config = { level: 0 };
const sum = list => list.reduce((total, n) => total + n, 0);
const player = (id, position, points, value, age = 25) => ({ id, position, eligible: [position], points, value, age: String(age) });
// Twelve teams, the first the best; mine is the sixth, with a spare quarterback and poor backs.
const ME = 6;
const roster = n => [player(`q${n}`, "QB", 24 - n / 2, 500 - 20 * n), player(`s${n}`, "QB", 20 - n / 2, 300 - 10 * n), player(`b${n}`, "RB", n === ME ? 4 : 16 - n / 2, n === ME ? 20 : 300 - 10 * n),
  player(`w${n}`, "WR", 17 - n / 2, 400 - 10 * n), player(`t${n}`, "TE", 12 - n / 2, 200 - 10 * n), ...(n === ME ? [player("spare", "QB", 19, 290)] : [player(`c${n}`, "RB", 13 - n / 2, 180 - 5 * n, n === 9 ? 28 : 25)])];
const picksOf = n => [{ key: `p${n}`, id: "2028 R1", name: "2028 1st", points: 250 }, { key: `r${n}`, id: "2029 R1", name: "2029 1st", points: 160 - n }];
const teams = Array.from({ length: 12 }, (_, i) => ({ rosterId: i + 1, players: roster(i + 1), picks: sum(picksOf(i + 1).map(pick => pick.points)) }));
const begin = extra => P.begin({ teams, slots, ...extra });
// The same teams as Trade Suggestions has them.
const partner = n => {
  const pieces = [...roster(n).map(p => ({ key: p.id, id: p.id, name: p.id, position: p.position, value: p.value, points: p.value, average: p.points, next: T.expected(p, 1), rating: p.position === "RB" ? 2 : 5, keeps: p.position !== "RB", age: Number(p.age), eligible: p.eligible })),
    ...picksOf(n).map(p => ({ ...p, position: "PICK", value: p.points, average: null, next: null, rating: null }))];
  return { rosterId: n, next: true, teams: 12, close: false, positions: { QB: 6, RB: 12, WR: 6, TE: 10 }, pieces, active: roster(n).map(p => ({ id: p.id, eligible: p.eligible, points: T.expected(p, 1) })) };
};
const find = (state, goal, n, theirGoal = "build", mine = partner(ME)) => P.search(state, { me: ME, mine, theirs: partner(n), goal, theirGoal, config, slots });
const chance = (state, id = ME) => state.chances.get(id);
const names = pieces => pieces.map(piece => piece.id).join("+");
const near = (a, b, text) => assert.ok(Math.abs(a - b) < 1e-9, `${text}: ${a} against ${b}`);

test("a goal says what it means, with both seasons", () => {
  assert.equal(P.meaning("now", 2027), "Win now raises your chance to reach the 2027 championship game. It may cost some of your chance for 2028.");
  assert.equal(P.meaning("build", 2027), "Build raises your chance to reach the 2028 championship game, with picks and players in their prime. It may cost some of your chance for 2027.");
  assert.equal(P.meaning("both", 2027), "Both looks for the best average of 2027 and 2028.");
});

test("a plan starts from the chances of Title Profile", () => {
  for (const drafted of [false, true]) {
    const state = begin({ drafted });
    for (const row of T.league({ teams, slots, drafted }).teams) {
      near(chance(state, row.rosterId).next, row.next, "next");
      near(chance(state, row.rosterId).after, row.after, "after");
    }
  }
});

test("a trade is worth it from two points on, and not when it costs more in the other season", () => {
  assert.equal(P.worth("now", { next: .0199, after: .1 }), null);
  assert.ok(P.worth("now", { next: .02, after: 0 }) > 0);
  assert.ok(P.worth("now", { next: .03, after: -.03 }) > 0);
  assert.equal(P.worth("now", { next: .03, after: -.031 }), null);
  assert.equal(P.worth("build", { next: .05, after: .019 }), null);
  assert.ok(P.worth("build", { next: -.01, after: .02 }) > 0);
  assert.equal(P.worth("both", { next: .05, after: -.012 }), null);
  assert.ok(P.worth("both", { next: .05, after: -.01 }) > 0);
});

test("a trade changes both teams, the league still adds up to 2, and undoing it brings the same chances back", () => {
  const state = begin(), out = partner(ME).pieces.filter(p => p.id === "spare" || p.key === `p${ME}`), into = partner(9).pieces.filter(p => ["b9", "c9"].includes(p.id));
  const after = P.commit(state, ME, 9, out, into);
  for (const key of ["next", "after"]) near(sum([...after.chances.values()].map(row => row[key])), 2, key);
  assert.ok(chance(after).next > chance(state).next && chance(after, 9).next < chance(state, 9).next);
  // Quick and thorough ways of working it out agree.
  const quick = P.trade(state, ME, 9, out, into);
  near(chance(quick).next, chance(after).next, "next");
  near(chance(quick).after, chance(after).after, "after");
  const back = P.commit(after, ME, 9, into, out);
  for (const [id, row] of state.chances) {
    near(chance(back, id).next, row.next, `next of ${id}`);
    near(chance(back, id).after, row.after, `after of ${id}`);
  }
});

test("it finds a fair trade that raises the chance, and says by how much", () => {
  const state = begin(), idea = find(state, "now", 9);
  assert.ok(idea.title.next >= P.LEAST);
  const after = P.commit(state, ME, 9, idea.sends, idea.gets);
  near(chance(after).next - chance(state).next, idea.title.next, "next");
  near(chance(after).after - chance(state).after, idea.title.after, "after");
});

test("a plan may ask for a running back for either season, which Trade Suggestions would not", () => {
  const state = begin(), all = goal => [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12].map(n => find(state, goal, n)).filter(Boolean);
  const backs = goal => all(goal).filter(idea => idea.gets.some(piece => piece.position === "RB")).length;
  assert.ok(backs("now") > 0);
  assert.ok(backs("build") > 0);
  // Trade Suggestions keep the rule: no backs for a team that is thin at tight end.
  const usual = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12].flatMap(n => between({ slots, mine: partner(ME), theirs: partner(n), goal: "now", theirGoal: "build", config }));
  assert.equal(usual.filter(idea => idea.gets.some(piece => piece.position === "RB")).length, 0);
});

test("looking closer works out every trade: never worse than the first look", () => {
  const state = begin(), others = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12];
  for (const goal of ["now", "build", "both"]) for (const n of others) {
    const own = { me: ME, mine: partner(ME), theirs: partner(n), goal, theirGoal: "build", config, slots }, quick = P.search(state, own), deep = P.search(state, { ...own, deep: true });
    assert.ok(!quick || deep.score >= quick.score - 1e-12, `${goal} ${n}`);
  }
  // A limit of one trade is a limit of one trade.
  let worked = 0;
  between({ slots, mine: partner(ME), theirs: partner(9), goal: "now", theirGoal: "build", config, judge: { ...P.judge(state, { me: ME, them: 9, goal: "now" }), looks: 1, near: () => true, exact: () => { worked++; return null; } } });
  assert.ok(worked <= 1);
});

test("the first guess knows my lineup: a player who would sit on my bench brings no points", () => {
  const state = begin(), { quick } = P.judge(state, { me: ME, them: 9, goal: "now" }), piece = key => partner(9).pieces.find(entry => entry.key === key);
  const guess = key => quick({ set: [partner(ME).pieces.find(entry => entry.key === `p${ME}`)] }, { set: [piece(key)] });
  // Worth the same. The back would start for me; the quarterback scores more, but mine are better.
  assert.equal(piece("b9").points, piece("s9").points);
  assert.ok(T.expected(roster(9)[1], 1) > T.expected(roster(9)[2], 1) && guess("b9") > guess("s9"));
});

test("who came in the plan is not sent on, and who left is gone", () => {
  const state = begin(), idea = find(state, "now", 9), next = P.after(partner(ME), idea), left = new Set(idea.sends.map(piece => piece.key)), came = new Set(idea.gets.map(piece => piece.key));
  assert.ok(next.pieces.every(piece => !left.has(piece.key)) && next.active.every(entry => !left.has(entry.id)));
  assert.equal(next.pieces.length, partner(ME).pieces.length - idea.sends.length + idea.gets.length);
  const league = P.commit(state, ME, 9, idea.sends, idea.gets);
  for (const n of [1, 2, 3, 4, 5, 7, 8, 10, 11, 12]) for (const goal of ["now", "build", "both"]) {
    const second = find(league, goal, n, "build", next);
    if (second) assert.ok(second.sends.every(piece => !came.has(piece.key) && !left.has(piece.key)));
  }
});

test("the steps of a plan add up, in any order", () => {
  const state = begin(), first = find(state, "now", 9), piece = (n, key) => partner(n).pieces.find(entry => entry.key === key);
  const moves = [{ them: 9, ...first }, { them: 4, sends: [piece(ME, `r${ME}`)], gets: [piece(4, "c4")] }];
  const one = P.path(state, ME, moves, { mine: partner(ME), slots }), two = P.path(state, ME, [...moves].reverse(), { mine: partner(ME), slots });
  assert.equal(one.steps.length, 3);
  near(one.steps[0].next, chance(state).next, "start");
  near(one.steps[2].next, two.steps[2].next, "end");
  near(one.steps[2].after, two.steps[2].after, "end after");
  near(one.lineups[0], first.lineup, "lineup of the first trade");
  near(sum(one.lineups), sum(two.lineups), "all lineups");
});

const back = { id: "old", position: "RB", points: 200, age: 28 }, first = { id: "2028 R1", position: "PICK", points: 250 }, receiver = { id: "w", position: "WR", points: 250, age: 24 };
const on = (month, day) => { const date = new Date(2027, month - 1, day); return { date, seasonOf: piece => calendar.of({ position: piece.position, age: piece.age, first: piece.position === "PICK" }, date) }; };

test("when: selling an old back or getting a 1st is better soon, the other way round it can wait", () => {
  const { seasonOf } = on(1, 10), when = (sends, gets) => P.timing({ sends, gets }, seasonOf);
  assert.equal(when([back], [receiver]).when, "now");
  assert.equal(when([receiver], [first]).when, "now");
  const later = when([receiver], [back]);
  assert.deepEqual([later.when, later.reason.piece.id, later.reason.season.until], ["later", "old", "mid-March"]);
  assert.equal(when([first], [receiver]).when, "later");
  assert.deepEqual(when([receiver], [receiver]), { when: "any", reason: null });
  // Too small a part of the trade to wait for: a back of 50 in a trade of 600.
  assert.equal(when([{ ...receiver, points: 600 }], [{ ...receiver, points: 550 }, { ...back, points: 50 }]).when, "any");
});

test("when: the hints end with their dates", () => {
  const at = (month, day) => P.timing({ sends: [receiver], gets: [back] }, on(month, day).seasonOf).when;
  assert.deepEqual([at(2, 20), at(2, 21)], ["later", "any"]);
  const pick = (month, day) => P.timing({ sends: [receiver], gets: [first] }, on(month, day).seasonOf).when;
  assert.deepEqual([pick(3, 20), pick(3, 21)], ["now", "any"]);
});

test("the order: now, the next 30 days, later by month; without a hurry the best comes now", () => {
  const { date, seasonOf } = on(1, 10), plain = { id: "plain", sends: [receiver], gets: [receiver] }, other = { ...plain, id: "other" };
  const sells = { id: "sells", sends: [back], gets: [receiver] }, buys = { id: "buys", sends: [receiver], gets: [back] }, pays = { id: "pays", sends: [first], gets: [receiver] };
  const order = moves => P.schedule(moves, seasonOf, date).map(move => `${move.id} ${move.group}`);
  assert.deepEqual(order([plain, other]), ["plain now", "other soon"]);
  assert.deepEqual(order([plain, sells, other]), ["sells now", "plain soon", "other soon"]);
  assert.deepEqual(order([pays, buys, plain]), ["plain now", "buys later", "pays later"]);
  assert.deepEqual(order([buys]), ["buys later"]);
  assert.deepEqual(order([]), []);
});

test("what would lower the chance: stars for picks and a 1st for an old player, the worst first, one per position", () => {
  const state = begin(), others = [9, 10].map(n => ({ rosterId: n, pieces: [...partner(n).pieces, ...(n === 9 ? [{ key: "vet", id: "c9", position: "RB", name: "vet", value: 250, points: 250, age: 28 }] : [])] }));
  const list = P.warnings(state, { me: ME, goal: "now", pieces: partner(ME).pieces, others });
  assert.ok(list.length >= 2 && list.length <= 3);
  assert.ok(list.every(row => row.next <= -P.LEAST + 1e-9));
  const sells = list.filter(row => row.kind === "sell");
  assert.ok(sells.every((row, i) => !i || row.cost >= sells[i - 1].cost));
  assert.equal(new Set(sells.map(row => row.sends[0].position)).size, sells.length);
});
