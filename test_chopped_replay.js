"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("./chopped.js");
const R = require("./chopped_replay.js");

const API = "https://sleeper/v1", DAY = 86400000, at = (week, day) => (week * 7 + day) * DAY;
const bid = (week, day, team, player, amount) => ({ type: "waiver", status: "complete", leg: week, status_updated: at(week, day), settings: { waiver_bid: amount }, adds: { [player]: team }, metadata: {} });
const chop = (week, team, players) => ({ type: "chopped", status: "complete", leg: week, status_updated: at(week, 6), roster_ids: [team], drops: Object.fromEntries(players.map(player => [player, team])) });
const league = { league_id: "9", season: "2026", status: "complete", settings: { type: 3, waiver_budget: 100 } };
// Week 2 is rehearsed: team 4 is out since week 1, team 3 is chopped at its end.
const answers = {
  "league/9/transactions/1": [chop(1, 4, ["d"]), bid(1, 7, 2, "x", 30)],
  "league/9/transactions/2": [bid(2, 1, 3, "y", 20), chop(2, 3, ["c", "y"]), bid(2, 7, 1, "z", 50)],
  "league/9/matchups/1": [{ roster_id: 1, players: ["a"], starters: ["a"] }, { roster_id: 2, players: ["b"], starters: ["b"] }, { roster_id: 3, players: ["c"], starters: [] }, { roster_id: 4, players: ["d"], starters: [] }],
  "stats/nfl/2026/1?season_type=regular": [{ player_id: "a", stats: { pts_ppr: 12, gp: 1 } }]
};
const now = [[1, null, 90], [2, null, 30], [3, 2, 20], [4, 1, 0]].map(([roster_id, eliminated, waiver_budget_used]) => ({ roster_id, reserve: ["q"], players: ["later"], settings: { eliminated, waiver_budget_used } }));
const rehearse = () => R.asOfWeek(2026, 2, async url => answers[url.replace(`${API}/`, "")], C);

test("teams, money and chops are those of the Tuesday of the week, before its waivers", async () => {
  const then = rehearse(), [shown, other] = then(`${API}/user/1/leagues/nfl/2026`, [league, { league_id: "8", season: "2026", status: "complete", settings: { type: 2 } }]);
  assert.equal(shown.status, "in_season");
  assert.equal(other.status, "complete");
  const teams = await then(`${API}/league/9/rosters`, now);
  assert.deepEqual(teams.map(team => [team.roster_id, team.players, team.settings.eliminated, team.settings.waiver_budget_used]),
    [[1, ["a"], null, 0], [2, ["b"], null, 0], [3, ["c"], null, 0], [4, [], 1, 0]]);
});

test("what came later is not there yet, and other leagues stay as they are", () => {
  const then = rehearse();
  then(`${API}/user/1/leagues/nfl/2026`, [league]);
  const moves = week => then(`${API}/league/9/transactions/${week}`, answers[`league/9/transactions/${week}`] || [bid(3, 1, 1, "w", 5)]);
  assert.deepEqual(moves(1).map(row => row.type), ["chopped"]);
  assert.deepEqual(moves(2), []);
  assert.deepEqual(moves(3), []);
  assert.equal(then(`${API}/league/8/rosters`, now), now);
  assert.equal(then(`${API}/players/nfl`, now), now);
});

test("points a game are those up to then", async () => {
  const rows = await rehearse()(`${API}/stats/nfl/2026?season_type=regular`, [{ player_id: "a", stats: { pts_ppr: 200, gp: 17, pos_rank_ppr: 3 } }, { player_id: "b", stats: { pts_ppr: 90, gp: 9 } }]);
  assert.deepEqual(rows.map(row => [row.stats.pts_ppr, row.stats.gp]), [[12, 1], [0, 0]]);
  assert.equal(rows[0].stats.pos_rank_ppr, 3);
});
