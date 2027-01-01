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

test("ROSTER-SORT.1 a roster sorts by market rank, players without one last, by season rank", () => {
  const players = () => [["Season", 1, 9], ["Value", 30, 2], ["No market B", 12, null], ["No market A", 5, null], ["Nothing Z", null, null], ["Nothing C", null, null]]
    .map(([name, rank, market]) => ({ name, position: "WR", rank, market }));
  const names = by => H.rosterGroups(players(), by)[0].players.map(player => player.name);
  assert.deepEqual(names("market"), ["Value", "Season", "No market A", "No market B", "Nothing C", "Nothing Z"]);
  assert.deepEqual(names("rank"), ["Season", "No market A", "No market B", "Value", "Nothing C", "Nothing Z"]);
  assert.deepEqual(names(), names("rank"));
});

test("descriptions read as text for screen readers", () => {
  assert.equal(H.seasonDescription({ season: "2025", place: 1, teams: 12, record: "15-13", tier: "gold" }),
    "2025: 1st of 12, record 15-13, champion");
  assert.equal(H.seasonDescription({ season: "2024", place: 9, teams: 12, record: "13-15", tier: "missed", inBracket: false }),
    "2024: 9th of 12, record 13-15, missed the playoffs");
});

// PORTFOLIO.2 — Chopped finishes, best-ball Max PF and the trophy case.
const choppedRosters = [
  { roster_id: 1, owner_id: "a", settings: { eliminated: 5 } },
  { roster_id: 2, owner_id: "me", settings: { eliminated: null } },
  { roster_id: 3, owner_id: "c", settings: { eliminated: 17 } },
  { roster_id: 4, owner_id: "d", settings: { eliminated: 16 } },
  { roster_id: 5, owner_id: "e", settings: { eliminated: 9 } },
  { roster_id: 6, owner_id: "f", settings: { eliminated: 9 } }
];
const choppedLeague = { league_id: "C1", season: "2025", name: "Sabbath", status: "complete", settings: { type: 3 } };

test("Chopped: last team standing is 1st, then the latest teams chopped", () => {
  const places = H.choppedPlaces(choppedRosters);
  assert.equal(places.get(2), 1);
  assert.equal(places.get(3), 2);
  assert.equal(places.get(4), 3);
  assert.equal(places.get(1), 6);
  // Same-week chops share an unknown place.
  assert.equal(places.get(5), undefined);
  assert.equal(places.get(6), undefined);
  const row = H.seasonResult({ league: choppedLeague, rosters: choppedRosters, winners: null, userId: "me" });
  assert.equal(row.place, 1);
  assert.equal(row.chopped, true);
  assert.equal(row.inBracket, false);
  assert.equal(row.name, "Sabbath");
  // An unfinished Chopped league (two teams alive) has no places.
  const unfinished = choppedRosters.map(r => r.roster_id === 3 ? { ...r, settings: { eliminated: 0 } } : r);
  assert.equal(H.choppedPlaces(unfinished), null);
});

test("best ball: Max PF falls back to points scored", () => {
  const { rosters, winners } = real.fm2_2025;
  const noMax = rosters.map(r => ({ ...r, settings: { ...r.settings, ppts: null, fpts: r.settings.ppts, fpts_decimal: r.settings.ppts_decimal } }));
  assert.equal(H.finalPlaces(noMax, winners).get(11), undefined);
  assert.deepEqual(order(H.finalPlaces(noMax, winners, true)), order(H.finalPlaces(rosters, winners)));
  const league = { ...real.fm2_2025.league, settings: { type: 2, best_ball: 1 } };
  assert.equal(H.seasonResult({ league, rosters: noMax, winners, userId: "u11" }).place, 12);
});

test("trophy case groups top-3 finishes by season, gold first", () => {
  const rows = [
    { leagueId: "a", season: "2024", place: 3, name: "Zeta" },
    { leagueId: "b", season: "2025", place: 2, name: "Revenge" },
    { leagueId: "c", season: "2025", place: 1, name: "Sabbath", chopped: true },
    { leagueId: "d", season: "2025", place: 1, name: "Fight Milk 2" },
    { leagueId: "e", season: "2025", place: 4, name: "Fourth" },
    { leagueId: "f", season: "2023", place: null, name: "Unknown" },
    { leagueId: "g", season: "2026", live: true, place: null, name: "Live" }
  ];
  const t = H.trophyCase(rows);
  assert.deepEqual(t.totals, { gold: 2, silver: 1, bronze: 1 });
  assert.equal(t.count, 4);
  assert.deepEqual(t.years.map(y => y.season), ["2025", "2024"]);
  assert.deepEqual(t.years[0].trophies.map(x => [x.tier, x.name, x.chopped]),
    [["gold", "Fight Milk 2", false], ["gold", "Sabbath", true], ["silver", "Revenge", false]]);
  assert.deepEqual(H.trophyCase([]).years, []);
});

// CHOPPED-ROWS.1: shapes of the owner's real 2026 Chopped leagues (recorded
// snapshot, 2026-12-17): 18 teams with 4 left, and a 32-team league that
// chops two teams a week.
test("choppedStanding: alive, eliminated, shared week and winner", () => {
  const single = Array.from({ length: 18 }, (_, i) => ({
    roster_id: i + 1, settings: { eliminated: i < 14 ? 14 - i : null }
  })); // roster 1 chopped week 14, rosters 15-18 alive
  assert.deepEqual(H.choppedStanding(single, 1),
    { status: "out", place: 5, placeTo: 5, tied: false, teamsLeft: 4, total: 18, week: 14 });
  assert.equal(H.choppedStanding(single, 14).place, 18);
  assert.deepEqual(H.choppedStanding(single, "16"),
    { status: "alive", place: null, placeTo: null, tied: false, teamsLeft: 4, total: 18, week: null });

  const double = Array.from({ length: 32 }, (_, i) => ({
    roster_id: i + 1, settings: { eliminated: i < 27 ? Math.floor(i / 2) + 1 : 0 }
  })); // weeks 1-13 chop two, week 14 one; five alive (eliminated 0 = alive)
  const week9 = double.find(r => r.settings.eliminated === 9).roster_id;
  assert.deepEqual(H.choppedStanding(double, week9),
    { status: "out", place: 15, placeTo: 16, tied: true, teamsLeft: 5, total: 32, week: 9 });

  const won = single.map(r => r.roster_id === 18 ? r : { ...r, settings: { eliminated: r.settings.eliminated ?? 15 + (r.roster_id - 15) } });
  assert.equal(H.choppedStanding(won, 18).status, "won");
  assert.equal(H.choppedStanding(won, 18).place, 1);

  assert.equal(H.choppedStanding([], 1), null);
  assert.equal(H.choppedStanding(single, 99), null);
  assert.equal(H.choppedStanding(null, 1), null);
});

test("LIVE-OFFSEASON.1 a season's end: best place first, bigger league first, unknown last", () => {
  const row = (name, place, teams = 12) => ({ name, place, teams });
  const end = H.seasonEnd([row("Unknown", null), row("Fifth", 5), row("Title B", 1), row("Third", 3), null, row("Title of 18", 1, 18), row("Title A", 1), row("Fourth", 4)]);
  assert.deepEqual(end.podium.map(entry => entry.name), ["Title of 18", "Title A", "Title B", "Third"]);
  assert.deepEqual(end.others.map(entry => entry.name), ["Fourth", "Fifth", "Unknown"]);
  assert.equal(end.titles, 3);
  assert.deepEqual(H.seasonEnd(null), { podium: [], others: [], titles: 0 });
});
