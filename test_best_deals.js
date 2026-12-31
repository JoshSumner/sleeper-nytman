"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("./best_deals.js");
const P = require("./trade_partners.js");

const DAY = 86400000, day0 = Date.parse("2026-10-01");
const days = [{ date: "2026-10-01", values: { a: 300, b: 200, c: 200, "2027 R1 mid": 250, "2027 R3": 120 } }];
const trade = (id, teams, gets, extra = {}) => ({ id, time: day0 + DAY, by: teams[1], teams, gets, ...extra });
const league = (trades, extra = {}) => ({ shared: true, owners: ["x", "y", "me"], trades, ...extra });

test("only the chosen usernames see it, however they are typed", () => {
  assert.equal(B.members.size, 2);
  assert.equal(B.allowed(" NYTMAN "), true);
  for (const name of ["", null, undefined, "nytman2", "someone"]) assert.equal(B.allowed(name), false);
  // The file names nobody but shows how to add someone.
  assert.ok(B.members.has(B.code("nytman")));
});

test("completed trades are kept small; money and third teams are marked", () => {
  const owners = new Map([[1, "x"], [2, "y"]]);
  const raw = { type: "trade", status: "complete", transaction_id: 7, status_updated: 5, creator: "y", roster_ids: [1, 2],
    adds: { a: 1, b: 2 }, draft_picks: [{ season: "2027", round: 1, roster_id: 2, owner_id: 1 }], waiver_budget: [] };
  assert.deepEqual(B.compact([raw, { ...raw, type: "waiver" }, { ...raw, status: "failed" }], owners),
    [{ id: "7", time: 5, by: "y", teams: ["x", "y"], gets: [["a", "2027 R1"], ["b"]] }]);
  assert.equal(B.compact([{ ...raw, waiver_budget: [{ amount: 5 }] }], owners)[0].more, 1);
  assert.equal(B.compact([{ ...raw, roster_ids: [1, 2, 3] }], owners)[0].more, 1);
  assert.equal(B.compact({ error: true }, owners), null);
  // A pick of a new league's startup draft is no rookie pick.
  const pick = { ...raw, draft_picks: [{ season: "2026", round: 5, owner_id: 1 }] };
  assert.equal(B.compact([pick], owners, 2026)[0].more, 1);
  assert.equal(B.compact([pick], owners, 2025)[0].more, undefined);
  assert.equal(B.compact([pick], owners)[0].more, undefined);
  assert.equal(B.startupOf({ season: "2026", previous_league_id: null }), 2026);
  assert.equal(B.startupOf({ season: "2026", previous_league_id: "0" }), 2026);
  assert.equal(B.startupOf({ season: "2026", previous_league_id: "9" }), null);
});

test("a trade is priced on its own day, and never when a piece has no price", () => {
  assert.equal(B.won(trade("1", ["x", "y"], [["a"], ["b"]]), 0, days, 0) > 0, true);
  assert.equal(B.won(trade("1", ["x", "y"], [["a"], ["b"]]), 1, days, 0) < 0, true);
  // A 1st counts as a middle one.
  assert.equal(Number.isFinite(B.won(trade("1", ["x", "y"], [["2027 R1"], ["b"]]), 0, days, 0)), true);
  assert.equal(B.won(trade("1", ["x", "y"], [["a", "unknown"], ["b"]]), 0, days, 0), null);
  assert.equal(B.won(trade("1", ["x", "y"], [["a"], []]), 0, days, 0), null);
  assert.equal(B.won(trade("1", ["x", "y"], [["a"], ["b"]], { more: 1 }), 0, days, 0), null);
  // Before the first saved day, or long after the last.
  assert.equal(B.won({ ...trade("1", ["x", "y"], [["a"], ["b"]]), time: day0 - DAY }, 0, days, 0), null);
  assert.equal(B.won({ ...trade("1", ["x", "y"], [["a"], ["b"]]), time: day0 + 30 * DAY }, 0, days, 0), null);
});

test("a profile counts each trade once, and judges only with enough of them", () => {
  const lose = n => trade(`l${n}`, ["x", "y"], [["b"], ["a"]]), four = [1, 2, 3, 4].map(lose);
  const known = { days, level: 0, position: id => id === "a" ? "QB" : "WR", me: "me" };
  let facts = B.profile("x", [league(four), league(four, { shared: false })], known);
  assert.deepEqual([facts.trades, facts.shared, facts.seasons, facts.others, facts.priced, facts.average], [4, 4, 1, 1, 4, null]);
  facts = B.profile("x", [league([...four, lose(5), trade("n", ["x", "me"], [["c"], ["2027 R1", "2027 R3"]])])], known);
  assert.equal(facts.priced, 6);
  assert.ok(facts.average < -.2);
  assert.deepEqual([facts.accepted, facts.costly, facts.withMe, facts.oneForMore, facts.moreForOne], [6, 6, 1, 1, 0]);
  assert.deepEqual([facts.got, facts.gave], [{ WR: 6 }, { QB: 5, "1st": 1 }]);
  // The other side of the same trades made the offers.
  assert.equal(B.profile("y", [league(four)], known).accepted, 0);
  assert.equal(B.profile("new", [league(four)], known).trades, 0);
});

test("activity is measured against the usual, and little is known about a newcomer", () => {
  const leagues = [league([1, 2, 3, 4, 5, 6].map(n => trade(`${n}`, ["x", "y"], [["a"], ["b"]])))], usual = B.usual(leagues);
  assert.equal(usual, 4);
  assert.equal(B.activity({ shared: 0, seasons: 0 }, usual), 1);
  assert.equal(B.activity({ shared: 100, seasons: 2 }, usual), 1.5);
  assert.equal(B.activity({ shared: 0, seasons: 9 }, usual), .5);
  assert.equal(B.activity({ shared: 3, seasons: 1 }, 0), 1);
  assert.deepEqual([1.3, 1, .7].map(B.often), ["often", "about average", "rarely"]);
});

test("a player they like: tiers 2 to 8, in clearly more leagues than usual", () => {
  const teams = ids => Array.from({ length: 10 }, (_, i) => ({ owner_id: i ? `o${i}` : "x", players: i ? [] : ids }));
  const lists = [...Array(5)].map((_, i) => teams(["star", "stash", "twice", "liked"].filter(id => id !== "twice" || i < 2)));
  const held = B.holdings([...lists, [{ owner_id: "other", players: ["liked"] }]], "x");
  assert.equal(held.leagues, 5);
  assert.ok(Math.abs(held.usual - .5) < 1e-9);
  const tier = id => ({ star: 1, stash: 9, twice: 4, liked: 4 })[id];
  assert.deepEqual(B.favorites(held, tier).map(player => [player.id, player.count]), [["liked", 5]]);
  assert.deepEqual(B.favorites(B.combine(held, held), tier).map(player => [player.id, player.count]), [["liked", 10], ["twice", 4]]);
  // Three of 30 leagues is what anybody would have.
  assert.deepEqual(B.favorites({ leagues: 30, usual: 3, counts: { liked: 3 } }, tier), []);
  assert.ok(Math.abs(B.atLeast(1, 1) - (1 - Math.exp(-1))) < 1e-9);
});

test("who could rise: young, scoring above his price, and worth what was tested", () => {
  const group = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, position: "WR", age: 29, value: 400 - i * 10, points: 300 - i * 10, average: 20 - i * .5 }));
  const with_ = changes => B.rising(group.map((player, i) => i === 10 ? { ...player, ...changes } : player));
  assert.deepEqual([...with_({ age: 25.9, average: 19.8 }).values()], [{ id: "p10", scoring: 2, price: 11 }]);
  assert.equal(with_({ age: 26, average: 19.8 }).size, 0);
  assert.equal(with_({ age: 23, average: 14.6 }).size, 0);
  assert.equal(with_({ age: 23, average: null }).size, 0);
  assert.equal(with_({ age: NaN, average: 19.8 }).size, 0);
  assert.equal(with_({ age: 23, average: 19.8, points: 39 }).size, 0);
  assert.equal(with_({ age: 23, average: 19.8, points: 501 }).size, 0);
});

const piece = (id, position = "WR", points = 100) => ({ key: id, id, position, points });
const idea = (sends, gets, value) => ({ sends, gets, value });

test("the order counts value first, then shape, need, and players they like or who could rise", () => {
  const one = idea([piece("a")], [piece("b")], 100);
  assert.equal(B.rate(one), 100);
  assert.ok(B.rate(one, { thin: "WR" }) > 100);
  assert.ok(B.rate(one, { liked: new Set(["a"]) }) > 100);
  assert.ok(B.rate(one, { liked: new Set(["b"]) }) < 100);
  assert.ok(B.rate(one, { rise: new Map([["b", {}]]) }) > 100);
  // The time of year: getting what gains or sending what loses, once, however many pieces.
  const season = map => ({ season: p => map[p.id] || 0 });
  assert.ok(B.rate(one, season({ b: 1 })) > 100 && B.rate(one, season({ a: -1 })) > 100);
  assert.ok(B.rate(one, season({ a: 1 })) < 100);
  assert.equal(B.rate(one, season({ a: 1, b: 1 })), 100);
  assert.equal(B.rate(one, season({ a: -1, b: 1 })), B.rate(one, season({ b: 1 })));
  const split = idea([piece("a")], [piece("b"), piece("c")], 100);
  assert.ok(B.rate(split) > 100 && B.rate(split, { habit: true }) > B.rate(split));
});

test("one row per manager, three deals, the last one for a player they like", () => {
  const entry = (owner, ideas, extra = {}) => ({ owner, thin: null, ideas, ...extra });
  const four = [400, 300, 200, 100].map(value => idea([piece(`s${value}`)], [piece(`g${value}`)], value));
  const profiles = new Map([["x", { activity: .5, liked: new Set(["s100"]) }], ["y", { activity: 1.5, liked: new Set() }]]);
  const rows = B.rows([entry("x", four), entry("y", [idea([piece("m")], [piece("n")], 150)]), entry("z", [])], profiles);
  assert.deepEqual(rows.map(row => [row.owner, row.all, row.deals.map(deal => deal.idea.value)]), [["y", 1, [150]], ["x", 4, [400, 300, 100]]]);
  // A piece is in one deal of a team only, and leagues that can trade come first.
  assert.equal(B.rows([entry("x", [four[0], idea([piece("s400")], [piece("other")], 50)])])[0].all, 1);
  assert.deepEqual(B.rows([entry("x", [four[0]], { closed: true }), entry("y", [four[3]])]).map(row => row.owner), ["y", "x"]);
});

// ---- The search itself (trade_partners.js) ----

const slots = ["QB", "WR", "WR"];
const player = (id, position, points, average, rating = 5) => ({ key: id, id, name: id, position, value: points, points, average, rating, eligible: [position], out: false });
const team = (rosterId, pieces) => ({ rosterId, pieces, active: pieces.map(p => ({ id: p.id, eligible: p.eligible, points: p.average })) });
const mine = team(1, [player("myQ", "QB", 9000, 20), player("old", "WR", 400, 16, 1), player("w", "WR", 60, 9, 1), player("w2", "WR", 60, 9, 1)]);
const theirs = team(2, [player("theirQ", "QB", 3000, 18), player("kid", "WR", 500, 6), player("same", "WR", 410, 6), player("top", "WR", 700, 6), player("t", "WR", 45, 8, 1)]);
const search = extra => P.between({ slots, mine, theirs, goal: "build", theirGoal: "now", config: { level: 0 }, ...extra });
const edge = { ...B.EDGE, rate: found => B.rate(found) };

test("with an edge every trade favors me by 10 to 25%, and still helps them", () => {
  const found = search({ edge });
  assert.ok(found.length);
  for (const deal of found) {
    assert.ok(deal.pct > .10 && deal.pct <= .25, String(deal.pct));
    assert.equal(deal.value, deal.gets.reduce((n, p) => n + p.points, 0) - deal.sends.reduce((n, p) => n + p.points, 0));
    assert.ok(deal.theirLineup >= 1);
  }
  assert.ok(found.some(deal => deal.sends[0].id === "old" && deal.gets[0].id === "kid"));
  // Without one, only the fair trade is there, and nothing about value.
  const fair = search({});
  assert.deepEqual(fair.map(deal => [deal.sends[0].id, deal.gets[0].id, deal.value]), [["old", "same", undefined]]);
});

test("a search can be about one piece I send", () => {
  for (const deal of search({ edge, focus: { with: p => p.id === "w" } })) assert.ok(deal.sends.some(p => p.id === "w"));
  assert.deepEqual(search({ edge, focus: { with: p => p.id === "nobody" } }), []);
});
