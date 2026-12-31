"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("./title_signs.js");

// 70 backs, 80 receivers, 30 tight ends and 20 quarterbacks in market order; everybody
// scores what is usual at his price and shares his backfield.
const id = (position, rank) => `${position}${rank}`;
const LISTED = { RB: 70, WR: 80, TE: 30, QB: 20 };
function league(change = {}) {
  const priced = [], stats = new Map(), weeks = Array.from({ length: 8 }, () => []), backs = [];
  for (const [position, many] of Object.entries(LISTED)) for (let rank = 1; rank <= many; rank++) {
    const own = id(position, rank), price = S.usual(position, rank) ?? 15, { above = 0, late = above, games = 12, lateGames = 6, carries = 10, team = `T${rank % 30}` } = change[own] || {};
    priced.push({ id: own, position, value: 1000 - rank });
    stats.set(own, S.season({ gp: games, pts_ppr: games * (price + above), rush_att: games * carries, rec_tgt: 0 }));
    weeks.forEach((week, i) => { if (i < lateGames) week.push({ id: own, points: price + late }); });
    if (position === "RB") backs.push({ id: own, team });
  }
  return { priced, seasons: stats, lates: S.late(weeks), backs };
}
const found = change => S.find(league(change)).map(player => player.id);
const only = change => found(change).filter(own => change[own]);

test("the usual points fall with the market rank and are between the places of the table", () => {
  for (const [position, table] of Object.entries(S.PRICE)) {
    for (const [rank, points] of table) assert.equal(S.usual(position, rank), points);
    for (let rank = 2; rank <= S.RANKS[position][1]; rank++) assert.ok(S.usual(position, rank) <= S.usual(position, rank - 1), `${position}${rank}`);
    assert.equal(S.usual(position, 500), table.at(-1)[1]);
    assert.deepEqual([table[0][0], table.at(-1)[0]], [1, S.RANKS[position][1]]);
  }
  assert.ok(Math.abs(S.usual("RB", 22) - 11.6) < 1e-9);
  assert.equal(S.usual("QB", 5), null);
  assert.equal(S.usual("RB", undefined), null);
});

test("a season without games or points is unknown, not zero", () => {
  assert.deepEqual(S.season({ gp: 10, pts_ppr: 120, rush_att: 100, rec_tgt: 30 }), { games: 10, points: 12, chances: 13 });
  assert.equal(S.season({ gp: 0, pts_ppr: 0 }), null);
  assert.equal(S.season({ gp: 5 }), null);
  assert.equal(S.season(undefined), null);
  assert.equal(S.season({ gp: 2, pts_ppr: 0 }).points, 0);
});

test("the last weeks count only the games he played", () => {
  const lates = S.late([[{ id: "a", points: 10 }, { id: "b", points: 0 }], [{ id: "a", points: 20 }], [{ id: "a", points: null }]]);
  assert.deepEqual(lates.get("a"), { games: 2, points: 15 });
  assert.deepEqual(lates.get("b"), { games: 1, points: 0 });
  assert.equal(S.late([]).size, 0);
});

test("nobody has a sign when all score what their price says", () => assert.deepEqual(found({}), []));

test("the first sign: 3 points above the price in the season and 1.5 in the last weeks", () => {
  assert.deepEqual(only({ WR40: { above: 3.01, late: 1.51 } }), ["WR40"]);
  assert.deepEqual(only({ WR40: { above: 2.9, late: 5 } }), []);
  assert.deepEqual(only({ WR40: { above: 6, late: 1.4 } }), []);
  assert.deepEqual(only({ WR40: { above: 6, games: 3 } }), [], "too few games");
  assert.deepEqual(only({ WR40: { above: 6, games: 4 } }), ["WR40"]);
  assert.deepEqual(only({ WR40: { above: 6, lateGames: 2 } }), [], "hardly played at the end");
  const [player] = S.find(league({ WR40: { above: 5 } }));
  assert.equal(player.rank, 40);
  assert.equal(player.points, true);
  assert.equal(player.backfield, null);
  assert.equal(player.usual, 9.9);
});

test("only below the top of the position, down to the last place tested, and no quarterbacks", () => {
  const above = { above: 8 };
  assert.deepEqual(only({ RB18: above, RB19: above, WR24: above, WR25: above, TE8: above, TE9: above, RB65: above, RB66: above, QB15: above }).sort(), ["RB19", "RB65", "TE9", "WR25"]);
});

test("the second sign: led his backfield, and no strong rival there today", () => {
  // RB40 is on T10 with RB10 and RB70.
  const lead = { RB40: { carries: 15, team: "X" } };
  assert.deepEqual(only(lead), ["RB40"]);
  assert.equal(S.find(league(lead))[0].backfield.rival, null, "nobody else there");
  const with_ = carries => S.find(league({ ...lead, RB70: { carries, team: "X" } })).find(player => player.id === "RB40");
  assert.deepEqual(with_(8.9).backfield, { rival: { id: "RB70", chances: 8.9 } });
  assert.equal(with_(9), undefined, "a rival with 9");
  assert.equal(only({ RB40: { carries: 5, team: "X" }, RB70: { carries: 6, team: "X" } }).length, 0, "not the leader");
  assert.deepEqual(only({ ...lead, RB70: { carries: 20, games: 3, team: "X" } }), ["RB40"], "a rival of three games does not count");
  assert.deepEqual(only({ RB40: { carries: 15, team: "" } }), [], "no team");
  assert.deepEqual(only({ RB10: { carries: 15, team: "X" } }), [], "not for the top of the position");
});

test("those above their price first, widest gap first, whatever the order of the market", () => {
  const data = league({ RB40: { carries: 15, team: "X" }, WR60: { above: 4 }, TE12: { above: 7 } });
  assert.deepEqual(S.find(data).map(player => player.id), ["TE12", "WR60", "RB40"]);
  assert.deepEqual(S.find({ ...data, priced: [...data.priced].reverse() }), S.find(data));
});

test("missing stats give no sign", () => {
  const data = league({ WR40: { above: 8 }, WR41: { above: 8 } });
  data.seasons.delete("WR40");
  data.lates.delete("WR41");
  assert.deepEqual(S.find(data), []);
  assert.deepEqual(S.find({ priced: [], seasons: new Map(), lates: new Map(), backs: [] }), []);
});
