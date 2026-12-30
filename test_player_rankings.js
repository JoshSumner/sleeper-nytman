"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("./player_rankings.js");
const { teamRecord } = require("./nfl_player_exposure.js");

const people = {
  1: { name: "Bucky Irving", first: "Bucky", last: "Irving", position: "RB" },
  2: { name: "James Cook III", first: "James", last: "Cook III", position: "RB" },
  3: { name: "C.J. Stroud", first: "C.J.", last: "Stroud", position: "QB" },
  4: { name: "Hurt Player", first: "Hurt", last: "Player", position: "WR" },
  5: { name: "Kick Er", first: "Kick", last: "Er", position: "K" }
};
const info = id => people[id] ? { id, ...people[id] } : null;

test("filler ranks and seasons without a game are not ranks", () => {
  assert.equal(R.realRank(9, 13), 9);
  for (const [rank, games] of [[999, 3], [13986, 3], [9, 0], [9, null], [0, 4], [null, 4], [2.5, 4]]) {
    assert.equal(R.realRank(rank, games), null);
  }
  const rows = R.compactSeason({
    1: { pos_rank_ppr: 34, gp: 10, pts_ppr: 138.5 }, 2: { pos_rank_ppr: 999 },
    3: { pos_rank_ppr: 2, gp: 1 }, 5: { pos_rank_ppr: 1, gp: 17, pts_ppr: 150 }, 77: null
  }, id => people[id]?.position);
  assert.deepEqual(rows, { 1: [34, 13.9], 3: [2, null] });
  assert.equal(R.validSeason(rows), true);
  for (const bad of [null, {}, [], { 1: 4 }, { 1: ["x", 2] }]) assert.equal(R.validSeason(bad), false);
});

test("draft ranks: PPR drafts, superflex for quarterbacks, and nothing past 18 rounds", () => {
  const at = { q1: "QB", q2: "QB", q3: "QB", r1: "RB", r2: "RB", r3: "RB", w: "WR", late: "WR", none: "TE", text: "TE", k: "K" };
  const ranks = R.draftRanks({
    // Superflex decides for quarterbacks, also for one the other drafts leave out.
    q1: { adp_ppr: 40, adp_2qb: 9 }, q2: { adp_ppr: 20, adp_2qb: 12 }, q3: { adp_ppr: 999, adp_2qb: 190.8 },
    // Two at the same pick share a rank, and the next one follows both.
    r1: { adp_ppr: 5, adp_2qb: 50 }, r2: { adp_ppr: 5 }, r3: { adp_ppr: 6.1, adp_2qb: 1 },
    w: { adp_ppr: 216 }, late: { adp_ppr: 216.1 }, none: { adp_ppr: 999 }, text: { adp_ppr: "12" }, k: { adp_ppr: 150 }, ghost: { adp_ppr: 3 }, empty: null
  }, id => at[id]);
  assert.deepEqual(ranks, { q1: 1, q2: 2, q3: 3, r1: 1, r2: 1, r3: 3, w: 1 });
  for (const nothing of [null, {}, []]) assert.deepEqual(R.draftRanks(nothing, id => at[id]), {});
});

test("a two-way player is listed and ranked at the position he can be played at", () => {
  assert.equal(R.listPosition({ position: "DB", fantasy_positions: ["DB", "WR"] }), "WR");
  assert.equal(R.listPosition({ position: "FB", eligible: ["RB"] }), "RB");
  assert.equal(R.listPosition({ position: "TE", fantasy_positions: ["QB", "TE"] }), "TE");
  assert.equal(R.listPosition({ position: "LB", fantasy_positions: ["LB"] }), "LB");
  for (const [player, position] of [[{ position: "K", eligible: ["K"] }, "K"], [{ position: "DB" }, "DB"], [null, ""], [{ position: "—", eligible: [] }, "—"]]) {
    assert.equal(R.listPosition(player), position);
  }
  // Sleeper's 5 is among defensive backs. Two receivers have more points; one ties him.
  const at = { a: "WR", b: "WR", c: "WR", d: "RB", two: "WR", idle: "WR" };
  const rows = R.compactSeason({
    a: { pos_rank_ppr: 1, gp: 10, pts_ppr: 200 }, b: { pos_rank_ppr: 2, gp: 10, pts_ppr: 90 }, c: { pos_rank_ppr: 3, gp: 10, pts_ppr: 60 },
    d: { pos_rank_ppr: 1, gp: 10, pts_ppr: 250 }, two: { pos_rank_ppr: 5, gp: 10, pts_ppr: 60 }, idle: { pos_rank_ppr: 9, gp: 0, pts_ppr: 0 }
  }, id => at[id], id => ["two", "idle"].includes(id) ? "DB" : at[id]);
  assert.deepEqual(rows, { a: [1, 20], b: [2, 9], c: [3, 6], d: [1, 25], two: [3, 6] });
});

test("lists every ranked player, then rostered players without a rank; no kickers", () => {
  const list = R.listPlayers({
    ranks: new Map([["1", { position: "RB", value: 9, ppg: 18.3 }], ["2", { position: "RB", value: 5, ppg: 18 }],
      ["3", { position: "QB", value: 7, ppg: 19 }], ["4", { position: "WR", value: 999, ppg: null }], ["5", { position: "K", value: 1, ppg: 9 }]]),
    rosteredIds: ["4", "5", "1", "404"], info
  });
  assert.deepEqual(R.sortPlayers(list, "rank").map(p => [p.id, p.rank]), [["2", 5], ["3", 7], ["1", 9], ["4", null]]);
  assert.deepEqual(R.sortPlayers(list, "first").map(p => p.id), ["1", "3", "4", "2"]);
  assert.deepEqual(R.sortPlayers(list, "last").map(p => p.id), ["2", "1", "4", "3"]);
});

test("equal ranks in All follow QB, RB, WR, TE", () => {
  const make = (id, position) => ({ id, position, rank: 1, first: "A", last: "A" });
  assert.deepEqual(R.sortPlayers([make("t", "TE"), make("w", "WR"), make("q", "QB"), make("r", "RB")], "rank").map(p => p.id), ["q", "r", "w", "t"]);
});

test("trade status: deadline week counts as open, 99 is no deadline, unknown stays unknown", () => {
  const status = (settings, week) => R.tradeStatus({ settings }, week).state;
  assert.equal(status({ trade_deadline: 14 }, 14), "open");
  assert.equal(status({ trade_deadline: 14 }, 15), "closed");
  assert.equal(status({ trade_deadline: 99 }, 16), "open");
  assert.equal(status({ trade_deadline: 99 }, null), "open");
  assert.equal(status({ trade_deadline: 99, disable_trades: 1 }, 3), "closed");
  for (const [settings, week] of [[{}, 3], [{ trade_deadline: null }, 3], [{ trade_deadline: 0 }, 3], [{ trade_deadline: 11 }, null]]) {
    assert.equal(status(settings, week), "unknown");
  }
  assert.equal(R.tradeStatus(null, 3).state, "unknown");
  // YEAR.2: a finished league waits for its renewal, whatever its deadline was.
  for (const trade_deadline of [11, 99, 0]) {
    const over = R.tradeStatus({ status: "complete", settings: { trade_deadline } }, 18);
    assert.deepEqual([over.state, over.over, over.label], ["closed", true, "Season over. Trading opens when the league is renewed"]);
  }
  assert.equal(R.tradeStatus({ status: "complete", settings: { trade_deadline: 99, disable_trades: 1 } }, 18).label, "Trades are off in this league");
});

test("other managers: my leagues left out, open trades first, then lowest place, chopped last, free agents counted", () => {
  const roster = (id, wins, players) => ({ roster_id: id, owner_id: `u${id}`, players, settings: { wins, losses: 10 - wins, ties: 0, fpts: 1 } });
  const item = (id, deadline, rosters, extra = {}) => ({ league: { league_id: id, name: `League ${id}`, status: "in_season", settings: { type: 2, trade_deadline: deadline, ...extra } }, rosters, myRoster: rosters[0] });
  const items = [
    item("mine", 99, [roster(1, 5, ["1"]), roster(2, 4, [])]),
    item("closedLast", 11, [roster(1, 9, []), roster(2, 5, []), roster(3, 1, ["1"])]),
    item("openFirst", 99, [roster(1, 5, []), roster(2, 9, ["1"])]),
    item("openLast", 99, [roster(1, 5, []), roster(2, 1, ["1"])]),
    item("chopped", 11, [roster(1, 0, []), roster(2, 0, ["1"])], { type: 3, disable_trades: 1 }),
    item("free", 99, [roster(1, 5, ["2"]), roster(2, 4, [])]),
    { league: { league_id: "new", status: "pre_draft", settings: {} }, rosters: [roster(1, 0, null)], myRoster: roster(1, 0, null) },
    { league: { league_id: "none", settings: {} }, rosters: [roster(2, 5, ["1"])] }
  ];
  const record = (item, roster) => teamRecord(item.league, roster, item.rosters);
  const result = R.otherManagers(items, "1", record, () => 16);
  assert.deepEqual(result.managers.map(m => m.leagueId), ["openLast", "openFirst", "closedLast", "chopped"]);
  assert.deepEqual(result.managers.map(m => m.record), ["1-9", "9-1", "1-9", null]);
  assert.equal(result.tradable, 2);
  assert.equal(result.freeAgent, 1);
  assert.equal(result.managers[0].ownerId, "u2");
  assert.deepEqual(result.managers.map(m => m.mine.record), ["5-5", "5-5", "9-1", null]);
  assert.deepEqual(result.managers.map(m => [m.stake, m.mine.stake]), Array(4).fill(["", ""]));
  // What each team plays for is asked for both teams.
  const asked = R.otherManagers(items, "1", record, () => 16, (item, roster) =>
    roster === item.myRoster ? "placement" : item.league.league_id === "openLast" ? "championship" : "eliminated");
  assert.deepEqual(asked.managers.map(m => [m.stake, m.mine.stake]),
    [["championship", "placement"], ["eliminated", "placement"], ["eliminated", "placement"], ["eliminated", "placement"]]);
});

test("search matches name, position or team like Player Exposure", () => {
  const irving = { name: "Bucky Irving", position: "RB", team: "TB" };
  for (const query of ["", "  ", "irv", "BUCKY i", "rb", "tb", " Irving "]) assert.equal(R.matches(irving, query), true, query);
  for (const query of ["cook", "qb", "kc"]) assert.equal(R.matches(irving, query), false, query);
});

test("age colors follow the owner's table by position", () => {
  const rating = (position, age) => ["bottom", "low", "middle", "good", "strong", "elite"].indexOf(R.ageColor(position, age).replace("portfolio-rank-", ""));
  const table = { QB: [5,5,5,5,5,5,5,5,5,5,4,4,4,3,3,3,2,1,1,1,0], RB: [5,5,5,5,4,4,3,2,1,1,1,0,0,0,0,0,0,0,0,0,0],
    WR: [5,5,5,5,5,5,4,4,4,3,2,2,1,1,0,0,0,0,0,0,0], TE: [4,4,4,5,5,5,5,4,4,4,3,3,3,2,2,1,1,0,0,0,0] };
  for (const [position, ratings] of Object.entries(table)) {
    assert.deepEqual(ratings.map((_, i) => rating(position, 20 + i)), ratings, position);
  }
  assert.equal(rating("RB", "26.9"), 3);
  assert.equal(rating("QB", 44), 0);
  assert.equal(rating("WR", 19), 5);
  for (const [position, age] of [["K", 30], ["PICK", 22], ["QB", null], ["QB", ""], ["QB", undefined]]) assert.equal(R.ageColor(position, age), "");
});
