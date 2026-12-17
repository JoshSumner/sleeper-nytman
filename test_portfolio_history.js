const test = require("node:test");
const assert = require("node:assert/strict");

const H = require("./portfolio_history.js");
// Three of the owner's real 2025 leagues (Sleeper API, 2026-12-16), with
// other managers' user ids replaced by u<roster_id> and the owner's by "me".
const real = require("./portfolio_fixtures/real_2025_brackets.json");

const order = places => [...places.entries()]
  .sort((a, b) => a[1] - b[1]).map(([id]) => id);

test("12-team 6-team bracket: places 1-6 from placement games, 7-12 by Max PF", () => {
  const { rosters, winners } = real.fm2_2025;
  const places = H.finalPlaces(rosters, winners);
  assert.deepEqual(order(places), [1, 4, 7, 2, 9, 10, 8, 3, 5, 12, 6, 11]);
  // Non-bracket teams descend by Max PF; the lowest finishes 12th.
  const rest = rosters.filter(r => places.get(r.roster_id) >= 7)
    .sort((a, b) => places.get(a.roster_id) - places.get(b.roster_id))
    .map(H.maxPf);
  assert.deepEqual(rest, [...rest].sort((a, b) => b - a));
  const row = H.seasonResult({ ...real.fm2_2025, userId: "me" });
  assert.equal(row.place, 1);
  assert.equal(row.tier, "gold");
  assert.equal(row.pct, 100);
  assert.equal(row.record, "15-13");
  assert.equal(row.season, "2025");
});

test("5-team bracket: the first-round loser is 5th, then Max PF", () => {
  const places = H.finalPlaces(real.empire_2025.rosters, real.empire_2025.winners);
  assert.deepEqual(order(places).slice(0, 5), [1, 11, 8, 3, 10]);
  const row = H.seasonResult({ ...real.empire_2025, userId: "me" });
  assert.equal(row.place, 4);
  assert.equal(row.tier, "playoff");
  assert.equal(row.inBracket, true);
  assert.equal(row.pct, 75);
});

test("10-team league: a non-bracket team is placed by Max PF and is grey", () => {
  const row = H.seasonResult({ ...real.bush_2025, userId: "me" });
  assert.equal(row.teams, 10);
  assert.equal(row.place, 8);
  assert.equal(row.tier, "missed");
  assert.equal(row.inBracket, false);
  assert.equal(row.pct, 30);
});

test("unknown is never a place", () => {
  const { rosters, winners } = real.fm2_2025;
  assert.equal(H.finalPlaces(rosters, null), null);
  assert.equal(H.finalPlaces(rosters, []), null);
  const unplayed = winners.map(m => m.p === 1 ? { ...m, w: null, l: null } : m);
  assert.equal(H.finalPlaces(rosters, unplayed), null);
  const row = H.seasonResult({ league: real.fm2_2025.league, rosters, winners: null, userId: "me" });
  assert.equal(row.place, null);
  assert.equal(row.tier, "unknown");
  assert.equal(row.pct, 0);
  assert.equal(H.seasonLabel(row), "—");
  // A missing Max PF leaves every non-bracket place unknown.
  const missing = rosters.map(r => r.roster_id === 11
    ? { ...r, settings: { ...r.settings, ppts: null } } : r);
  const places = H.finalPlaces(missing, winners);
  assert.equal(places.get(1), 1);
  assert.equal(places.get(8), undefined);
  assert.equal(places.get(11), undefined);
});

test("seasons without the user's team are skipped; co-owners count", () => {
  const { league, rosters, winners } = real.fm2_2025;
  assert.equal(H.seasonResult({ league, rosters, winners, userId: "nobody" }), null);
  const shared = rosters.map(r => r.roster_id === 4 ? { ...r, co_owners: ["friend"] } : r);
  assert.equal(H.seasonResult({ league, rosters: shared, winners, userId: "friend" }).place, 2);
});

test("live season uses the current standing for the bar and has no place", () => {
  const row = H.seasonResult({ ...real.fm2_2025, userId: "me", live: true, livePlace: 3 });
  assert.equal(row.live, true);
  assert.equal(row.place, null);
  assert.equal(row.tier, "live");
  assert.equal(row.pct, 83);
  assert.equal(H.seasonLabel(row), "Live");
  assert.match(H.seasonDescription(row), /season in progress/);
});

test("summary counts titles and playoff trips, newest first sort", () => {
  const rows = [
    { season: "2023", place: 5, inBracket: true },
    { season: "2026", live: true, place: null, inBracket: true },
    { season: "2025", place: 1, inBracket: true },
    { season: "2024", place: 9, inBracket: false }
  ];
  assert.deepEqual(H.sortSeasons(rows).map(r => r.season), ["2026", "2025", "2024", "2023"]);
  assert.equal(H.summarize(rows).text, "1 title · 3 playoff trips");
  assert.equal(H.summarize([{ place: 2, inBracket: true }]).text, "0 titles · 1 playoff trip");
});

test("roster groups follow QB, RB, WR, TE then K and DEF, sorted by rank", () => {
  const groups = H.rosterGroups([
    { name: "Zed", position: "WR", rank: null },
    { name: "Kicker", position: "K", rank: 4 },
    { name: "Backup QB", position: "QB", rank: 30 },
    { name: "Alpha", position: "WR", rank: null },
    { name: "Starter QB", position: "QB", rank: 7 },
    { name: "Tight", position: "TE", rank: 2 },
    { name: "Bell", position: "RB", rank: 1 },
    { name: "Team D", position: "DEF", rank: null }
  ]);
  assert.deepEqual(groups.map(g => g.label),
    ["Quarterbacks", "Running Backs", "Wide Receivers", "Tight Ends", "Kickers", "Defenses"]);
  assert.deepEqual(groups[0].players.map(p => p.name), ["Starter QB", "Backup QB"]);
  assert.deepEqual(groups[2].players.map(p => p.name), ["Alpha", "Zed"]);
});

test("descriptions read as text for screen readers", () => {
  assert.equal(H.seasonDescription({ season: "2025", place: 1, teams: 12, record: "15-13", tier: "gold" }),
    "2025: 1st of 12, record 15-13, champion");
  assert.equal(H.seasonDescription({ season: "2024", place: 9, teams: 12, record: "13-15", tier: "missed", inBracket: false }),
    "2024: 9th of 12, record 13-15, missed the playoffs");
});
