const test = require("node:test");
const assert = require("node:assert/strict");

const H = require("./playoff_hub.js");
const M = require("./monday_night_miracles.js");

const league = {
  league_id: "L1",
  name: "Project Test",
  roster_positions: ["QB", "RB", "WR", "BN"],
  settings: { type: 2, playoff_week_start: 15 }
};
const rosters = [
  { roster_id: 3, owner_id: "u3", settings: { wins: 8, losses: 6, ties: 0 } },
  { roster_id: 5, owner_id: "u5", settings: { wins: 9, losses: 5, ties: 0 } },
  { roster_id: 8, owner_id: "u8", settings: { wins: 10, losses: 4, ties: 0 } }
];
const users = [
  { user_id: "u3", display_name: "me", metadata: { team_name: "Cultivating Mass" } },
  { user_id: "u5", display_name: "notmyopp" },
  { user_id: "u8", display_name: "DaWitcher" }
];
// Real week-15 shape: Sleeper's matchup_id pairs roster 3 with 5, but the
// bracket game is 3 vs 8.
const records = [
  { roster_id: 3, matchup_id: 2, points: 20.5, starters: ["a", "b", "0"], players_points: { a: 12.5, b: 8 } },
  { roster_id: 5, matchup_id: 2, points: 30, starters: ["x", "y", "z"], players_points: { x: 10, y: 10, z: 10 } },
  { roster_id: 8, matchup_id: 4, points: 15, starters: ["b", "c", "d"], players_points: { b: 8, c: 7 } }
];
const status = {
  status: "championship", shortLabel: "Championship", roundName: "First round",
  titleAlive: true, seed: 6, opponentRosterId: 8, opponentSeed: 3
};
const player = id => ({ name: `Player ${id.toUpperCase()}`, position: "WR", team: "SF" });

function game(overrides = {}) {
  return H.buildGame({
    league, rosters, users, records, myRosterId: 3, status,
    getPlayer: player,
    timing: id => ({ a: "final", b: "live", c: "final", d: "upcoming" })[id] || "unknown",
    projection: id => ({ d: 9.25 })[id] ?? null,
    ...overrides
  });
}

test("opponent comes from the bracket, not matchup_id", () => {
  const g = game();
  assert.equal(g.opponentRosterId, "8");
  assert.equal(g.opponentTeamName, "DaWitcher");
  assert.equal(g.myTeamName, "Cultivating Mass");
  assert.equal(g.opponentPoints, 15);
  assert.equal(g.margin, 5.5);
  assert.equal(g.mySeed, 6);
  assert.equal(g.opponentSeed, 3);
  assert.equal(g.roundName, "First round");
  assert.equal(g.myRecord, "8-6");
  // Matchup-id pairing would have said roster 5.
  assert.equal(M.findOpponent(records[0], records).roster_id, 5);
});

test("projected totals add actual points to projections for players yet to play", () => {
  const g = game();
  assert.equal(g.myProjected, 20.5);
  assert.equal(g.opponentProjected, 24.25);
  assert.equal(g.projectedMargin, -3.75);
  assert.equal(g.projectionIsEstimate, true);
  assert.equal(g.pregame, false);
  assert.equal(g.final, false);
  assert.equal(H.outlook(g), "behind");
});

test("a missing projection or unknown game time leaves the projection unknown, not zero", () => {
  const g = game({ projection: () => null });
  assert.equal(g.opponentProjected, null);
  assert.equal(g.projectedMargin, null);
  assert.equal(H.outlook(g), "unknown");
  const unknown = game({ timing: () => "unknown" });
  assert.equal(unknown.myProjected, null);
});

test("final games use the actual margin", () => {
  const g = game({ timing: () => "final", records: records.map(r => r.roster_id === 8 ? { ...r, players_points: { b: 8, c: 7, d: 0 } } : r) });
  assert.equal(g.final, true);
  assert.equal(H.outlook(g), "ahead");
});

test("byes, eliminated teams and missing opponents", () => {
  assert.equal(game({ status: { status: "bye", opponentRosterId: null } }), null);
  assert.equal(game({ status: { status: "eliminated" } }), null);
  assert.equal(game({ status: { status: "regular" } }), null);
  assert.throws(() => game({ records: records.filter(r => r.roster_id !== 8) }), /Opponent/);
  assert.throws(() => game({ records: records.filter(r => r.roster_id !== 3) }), /Your matchup/);
});

test("lineup pairs starters by slot and marks empty slots", () => {
  const g = game();
  assert.deepEqual(g.lineup.map(r => r.slot), ["QB", "RB", "WR"]);
  assert.equal(g.lineup[0].mine.name, "Player A");
  assert.equal(g.lineup[2].mine.name, "Empty slot");
  assert.equal(g.lineup[2].opponent.points, null);
});

test("Players tab rows count each game once with the opponent's username and a playoff badge", () => {
  const title = game();
  const consolation = H.buildGame({
    league: { ...league, league_id: "L2", name: "Toilet League" }, rosters, users, records, myRosterId: 3,
    status: { status: "consolation", shortLabel: "Toilet bowl", roundName: "Toilet bowl first round", opponentRosterId: 5 },
    getPlayer: player, timing: () => "upcoming", projection: () => 5
  });
  const players = H.exposurePlayers([title, consolation], player, id => ({ b: 21.4 })[id] ?? null);
  const byId = Object.fromEntries(players.map(p => [p.id, p]));
  assert.equal(byId.a.mine.length, 2);
  assert.equal(byId.b.mine.length, 2);
  assert.equal(byId.b.opponents.length, 1);
  assert.equal(byId.b.opponents[0].opponent, "@DaWitcher");
  assert.equal(byId.b.mine[0].opponent, "");
  assert.equal(byId.b.ppr, 21.4);
  assert.equal(byId.a.ppr, null);
  assert.deepEqual(byId.b.bench, []);
  assert.equal(byId.b.mine[0].badge.text, "CHAMP");
  assert.equal(byId.a.mine[1].badge.text, "TOILET");
  assert.equal(byId.x.opponents[0].opponent, "@notmyopp");
});

test("playoff badges abbreviate the game", () => {
  assert.equal(H.gameBadge({ status: "championship", roundName: "Semifinal" }).text, "CHAMP");
  assert.equal(H.gameBadge({ status: "championship", roundName: "3rd-place game" }).text, "3RD");
  assert.equal(H.gameBadge({ status: "championship", roundName: "3rd-place game" }).status, "third");
  assert.equal(H.gameBadge({ status: "championship", roundName: "5th-place game" }).status, "championship");
  assert.equal(H.gameBadge({ status: "championship", roundName: "5th-place game" }).text, "5TH");
  assert.equal(H.gameBadge({ status: "consolation", shortLabel: "Consolation" }).text, "CONS");
  assert.equal(H.gameBadge({ status: "consolation", shortLabel: "Toilet bowl" }).text, "TOILET");
});

test("status dots count done, playing and yet-to-play starters", () => {
  const g = game();
  assert.deepEqual(g.myProgress, { done: 1, live: 1, upcoming: 0, unknown: 0 });
  assert.deepEqual(g.opponentProgress, { done: 1, live: 1, upcoming: 1, unknown: 0 });
  assert.equal(g.opponentUsername, "DaWitcher");
  // Lineup carries the projection only for players yet to play.
  const d = g.lineup.find(r => r.opponent.id === "d").opponent;
  assert.equal(d.state, "upcoming");
  assert.equal(d.projection, 9.25);
  assert.equal(g.lineup[0].mine.projection, null);
});

test("summary and ordering put title games first, then closest", () => {
  const close = { ...game(), leagueName: "B", projectedMargin: 1, final: false, status: "championship", titleAlive: true };
  const far = { ...game(), leagueName: "A", projectedMargin: -30, final: false, status: "championship", titleAlive: true };
  const cons = { ...game(), leagueName: "C", projectedMargin: 0.1, final: false, status: "consolation", titleAlive: false };
  const sorted = [cons, far, close].sort(H.compareGames);
  assert.deepEqual(sorted.map(g => g.leagueName), ["B", "A", "C"]);
  const s = H.summarize(sorted);
  assert.equal(s.games, 3);
  assert.equal(s.title, 2);
  assert.equal(s.titleAhead, 1);
  assert.equal(s.behind, 1);
});

test("Monday Night Miracles accepts the bracket opponent row", () => {
  const m = M.buildMatchup({
    league, mine: records[0], records, myRoster: rosters[0], opponentRow: records[2],
    getRoster: id => rosters.find(r => r.roster_id === id),
    getPlayer: player,
    getGame: () => ({ date: "2026-12-21T19:15:00-06:00", state: "Scheduled", opponent: "LAR", home: true })
  });
  assert.equal(m.opponentRosterId, 8);
  assert.equal(m.opponentPoints, 15);
  const fallback = M.buildMatchup({
    league, mine: records[0], records, myRoster: rosters[0],
    getRoster: () => null, getPlayer: player,
    getGame: () => ({ date: "2026-12-21T19:15:00-06:00", state: "Scheduled" })
  });
  assert.equal(fallback.opponentRosterId, 5);
});
