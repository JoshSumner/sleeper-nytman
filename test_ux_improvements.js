"use strict";

// UX.1: league short names, Players tab picture, Playoffs player sort,
// Trophy case league types.
const test = require("node:test");
const assert = require("node:assert/strict");
const Icons = require("./league_type_icons.js");
const PlayersIcon = require("./players_icon.js");
const Hub = require("./playoff_hub.js");
const History = require("./portfolio_history.js");

test("UX.1 short league names drop Dynasty League, Dynasty and Best Ball anywhere", () => {
  const s = Icons.shortLeagueName;
  assert.equal(s("Fight Milk 6 Dynasty League"), "Fight Milk 6");
  assert.equal(s("Milk Steak 🥛🥩 Dynasty Bestball"), "Milk Steak 🥛🥩");
  assert.equal(s("Dynasty Bestball Degeneration X"), "Degeneration X");
  assert.equal(s("Fight Milk 8, The Ocho Dynasty"), "Fight Milk 8, The Ocho");
  assert.equal(s("Best-Ball Brawl"), "Brawl");
  assert.equal(s("SF Auction Draft League"), "SF Auction Draft League");
  assert.equal(s("Dynastyland"), "Dynastyland");
  assert.equal(s("Dynasty"), "Dynasty");
  assert.equal(s("  "), "");
  assert.equal(s(undefined), "");
});

test("UX.1 Players tab picture: best qualifying score wins", () => {
  // 10 leagues. A: WR4 on 4 rosters = .4 x 9/12 = .30. B: RB1 on 2 = .2 x 12/12 = .20.
  // C: TE14 on 8 rosters (not top 12). D: QB2 on 1 roster (10%, under 20%).
  const rosters = Array.from({ length: 10 }, (_, i) => [
    ...(i < 4 ? ["A"] : []), ...(i < 2 ? ["B"] : []), ...(i < 8 ? ["C"] : []), ...(i < 1 ? ["D"] : []), "0"
  ]);
  const ranks = new Map([
    ["A", { position: "WR", value: 4, ppg: 18 }],
    ["B", { position: "RB", value: 1, ppg: 25 }],
    ["C", { position: "TE", value: 14, ppg: 9 }],
    ["D", { position: "QB", value: 2, ppg: 24 }]
  ]);
  const pick = PlayersIcon.choose(rosters, ranks);
  assert.equal(pick.id, "A");
  assert.equal(pick.reason, "top");
  assert.equal(pick.owned, 4);
  assert.ok(Math.abs(pick.score - 0.3) < 1e-9);
});

test("UX.1 Players tab picture: ties, kickers, fallback and nobody", () => {
  const ranks = new Map([
    ["X", { position: "WR", value: 3, ppg: 15 }],
    ["Y", { position: "WR", value: 3, ppg: 19 }],
    ["K", { position: "K", value: 1, ppg: 12 }]
  ]);
  // Same score: more points per game wins. Kickers never count.
  assert.equal(PlayersIcon.choose([["X", "Y", "K"], ["X", "Y", "K"]], ranks).id, "Y");
  // Nobody top 12: most-owned top-24 player.
  const fallback = PlayersIcon.choose([["M", "N"], ["M"], ["M"]],
    new Map([["M", { position: "RB", value: 20 }], ["N", { position: "RB", value: 13 }]]));
  assert.equal(fallback.id, "M");
  assert.equal(fallback.reason, "most-owned");
  // Nobody ranked top 24, or no leagues: null (helmet).
  assert.equal(PlayersIcon.choose([["Z"]], new Map([["Z", { position: "QB", value: 30 }]])), null);
  assert.equal(PlayersIcon.choose([], new Map()), null);
  // A player listed twice on one roster counts once.
  assert.equal(PlayersIcon.ownership([["A", "A"], ["A"]]).counts.get("A"), 2);
});

test("UX.1 Playoffs Players sort by first name, last name and points", () => {
  const players = [
    { id: "1", name: "Luther Burden III", ppr: 21.2 },
    { id: "2", name: "Brock Bowers", ppr: null },
    { id: "3", name: "Kenneth Walker", ppr: 3 },
    { id: "4", name: "Amon-Ra St. Brown", ppr: 21.2 },
    { id: "5", name: "Jahmyr Gibbs" }
  ];
  const names = mode => Hub.sortPlayers(players, mode).map(p => p.name);
  assert.deepEqual(names("first"), ["Amon-Ra St. Brown", "Brock Bowers", "Jahmyr Gibbs", "Kenneth Walker", "Luther Burden III"]);
  assert.deepEqual(names("last"), ["Brock Bowers", "Luther Burden III", "Jahmyr Gibbs", "Amon-Ra St. Brown", "Kenneth Walker"]);
  assert.deepEqual(names("points"), ["Amon-Ra St. Brown", "Luther Burden III", "Kenneth Walker", "Brock Bowers", "Jahmyr Gibbs"]);
  assert.deepEqual(names("impact"), players.map(p => p.name));
  assert.deepEqual(Hub.nameParts("Odell Beckham Jr."), { first: "Odell", last: "Beckham" });
  assert.equal(players[0].name, "Luther Burden III", "input list is not reordered");
});

test("UX.1 Trophy case rows carry the league type for the glyph", () => {
  const rosters = [
    { roster_id: 1, owner_id: "u1", settings: { wins: 10, losses: 3, fpts: 1500 } },
    { roster_id: 2, owner_id: "u2", settings: { wins: 8, losses: 5, fpts: 1400 } }
  ];
  const winners = [{ r: 1, m: 1, t1: 1, t2: 2, w: 1, l: 2, p: 1 }];
  const row = History.seasonResult({ league: { league_id: "L", season: "2025", name: "Fight Milk 2 Dynasty League", settings: { type: 2 } }, rosters, winners, userId: "u1" });
  assert.equal(row.leagueType, "Dynasty");
  assert.equal(History.leagueTypeOf({ settings: { type: 3 } }), "Chopped");
  assert.equal(History.leagueTypeOf({ settings: { type: 0 } }), "Redraft");
  assert.equal(History.leagueTypeOf({}), "Other");
  const trophies = History.trophyCase([row, { leagueId: "old", season: "2024", name: "Old", place: 1, chopped: true }]);
  assert.equal(trophies.years[0].trophies[0].leagueType, "Dynasty");
  // Saved before UX.1 (no type): Chopped still known from the flag.
  assert.equal(trophies.years[1].trophies[0].leagueType, "Chopped");
});
