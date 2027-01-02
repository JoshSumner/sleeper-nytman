"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const clock = require("./season_clock.js");

const on = day => new Date(`${day}T12:00:00`);
const read = (state, day) => {
  const found = clock.read(state, on(day));
  return found && [found.phase, found.season, found.week, found.starts];
};
const memory = (start = {}) => ({ data: { ...start }, getItem(key) { return this.data[key] ?? null; }, setItem(key, value) { this.data[key] = String(value); } });
const place = (hostname, search = "") => ({ hostname, search });

test("the regular season keeps Sleeper's own week", () => {
  const state = week => ({ season: "2026", season_type: "regular", week, season_start_date: "2026-09-09", season_has_scores: true });
  assert.deepEqual(read(state(1), "2026-09-10"), ["season", 2026, 1, null]);
  assert.deepEqual(read(state(16), "2026-12-28"), ["season", 2026, 16, null]);
  assert.deepEqual(read(state(18), "2027-01-10"), ["season", 2026, 18, null]);
});

test("after week 18 the finished season stays, at week 18", () => {
  assert.deepEqual(read({ season: "2026", season_type: "post", week: 1 }, "2027-01-13"), ["playoffs", 2026, 18, null]);
  assert.deepEqual(read({ season: "2026", season_type: "POST", week: 22 }, "2027-02-08"), ["playoffs", 2026, 18, null]);
  assert.deepEqual(read({ season: "2026", season_type: "regular", week: 19 }, "2027-01-13"), ["playoffs", 2026, 18, null]);
});

test("the offseason is about the season last played, before and after Sleeper names the next", () => {
  const off = extra => ({ season_type: "off", week: 0, ...extra });
  assert.deepEqual(read(off({ season: "2026", season_has_scores: true, season_start_date: "2026-09-09" }), "2027-02-20"), ["offseason", 2026, 18, null]);
  assert.deepEqual(read(off({ season: "2027", season_has_scores: false }), "2027-03-20"), ["offseason", 2026, 18, null]);
  assert.deepEqual(read(off({ season: "2027", season_has_scores: false, season_start_date: "2027-09-09" }), "2027-05-20"), ["offseason", 2026, 18, "2027-09-09"]);
  // The start date decides when the two disagree.
  assert.deepEqual(read(off({ season: "2027", season_has_scores: true, season_start_date: "2027-09-09" }), "2027-06-20"), ["offseason", 2026, 18, "2027-09-09"]);
  // Last year's start date says nothing about the new season.
  assert.deepEqual(read(off({ season: "2027", season_has_scores: false, season_start_date: "2026-09-09" }), "2027-03-20"), ["offseason", 2026, 18, null]);
  // Without either, the date decides.
  assert.deepEqual(read(off({ season: "2026" }), "2027-02-20"), ["offseason", 2026, 18, null]);
  assert.deepEqual(read(off({ season: "2027" }), "2027-02-20"), ["offseason", 2026, 18, null]);
});

test("the preseason still shows the season before it, and week 1 the new one", () => {
  const start = { season: "2027", season_start_date: "2027-09-09" };
  assert.deepEqual(read({ ...start, season_type: "pre", week: 2, season_has_scores: true }, "2027-08-20"), ["preseason", 2026, 18, "2027-09-09"]);
  assert.deepEqual(read({ ...start, season_type: "regular", week: 0 }, "2027-09-02"), ["preseason", 2026, 18, "2027-09-09"]);
  assert.deepEqual(read({ ...start, season_type: "regular", week: 1 }, "2027-09-07"), ["season", 2027, 1, null]);
});

test("an answer without sense is unknown", () => {
  for (const state of [null, undefined, "x", {}, { season: "2026" }, { season: "2026", season_type: "summer", week: 1 }, { season: "", season_type: "regular", week: 3 },
    { season: "26", season_type: "regular", week: 3 }, { season: "2026", season_type: "regular", week: null }, { season: "2026", season_type: "regular", week: 2.5 },
    { season: "2026", season_type: "regular", week: -1 }]) assert.equal(clock.read(state, on("2026-12-28")), null);
});

test("the season from the date changes in September, not at New Year", () => {
  for (const [day, season] of [["2026-08-31", 2025], ["2026-09-01", 2026], ["2026-12-31", 2026], ["2027-01-01", 2026], ["2027-08-31", 2026], ["2027-09-01", 2027]]) {
    assert.equal(clock.seasonFor(on(day)), season, day);
  }
});

test("the page starts with Sleeper's last answer, else the date", () => {
  const start = (store, day, where = place("joshsumner.github.io")) => clock.startSeason({ store, now: on(day), place: where });
  assert.equal(start(memory(), "2026-12-28"), "2026");
  assert.equal(start(memory({ [clock.STORE]: "2026" }), "2027-09-03"), "2026");
  assert.equal(start(memory({ [clock.STORE]: "nonsense" }), "2026-12-28"), "2026");
  assert.equal(start(null, "2026-12-28"), "2026");
  assert.equal(start({ getItem() { throw new Error("blocked"); } }, "2026-12-28"), "2026");
  assert.equal(start(memory({ [clock.STORE]: "2026" }), "2026-12-28", place("localhost", "?season=offseason")), "2025");
});

test("another season is saved once; what can't be saved never reloads the page", () => {
  const store = memory({ [clock.STORE]: "2026" });
  assert.equal(clock.adopt(2027, store), true);
  assert.equal(clock.startSeason({ store, now: on("2027-09-07"), place: place("x") }), "2027");
  assert.equal(clock.adopt(2027, store), false);
  assert.equal(clock.adopt(2027, null), false);
  assert.equal(clock.adopt(2027, { getItem: () => null, setItem() { throw new Error("full"); } }), false);
  assert.equal(clock.adopt(2027, { getItem: () => null, setItem() {} }), false);
});

test("previews work on this computer only, and each is a part of the year", () => {
  const phase = name => clock.read(clock.preview(place("localhost", `?season=${name}`)), on("2026-12-28"));
  assert.deepEqual(["lastweek", "playoffs", "offseason", "preseason"].map(name => phase(name).phase), ["season", "playoffs", "offseason", "preseason"]);
  assert.deepEqual(["lastweek", "playoffs", "offseason", "preseason"].map(name => phase(name).season), [2025, 2025, 2025, 2025]);
  // Next season's leagues are there in renewed and preseason only; outside a preview Sleeper says.
  assert.deepEqual(["offseason", "renewed", "preseason"].map(name => clock.previewRenewed(place("localhost", `?season=${name}`))), [false, true, true]);
  assert.equal(phase("renewed").phase, "offseason");
  assert.equal(clock.previewRenewed(place("joshsumner.github.io", "?season=renewed")), null);
  for (const where of [place("joshsumner.github.io", "?season=offseason"), place("localhost"), place("localhost", "?season=constructor"), undefined]) assert.equal(clock.preview(where), null);
});

test("a finished week of Chopped leagues can be rehearsed, on this computer only", () => {
  assert.deepEqual(clock.preview(place("localhost", "?season=chopped&week=12&year=2025")), { season: "2025", season_type: "regular", week: 12 });
  assert.deepEqual(clock.previewChopped(place("127.0.0.1", "?season=chopped")), { season: 2026, week: 7 });
  for (const where of [place("joshsumner.github.io", "?season=chopped&week=7"), place("localhost", "?season=chopped&week=18"), place("localhost", "?season=renewed"), undefined]) assert.equal(clock.previewChopped(where), null);
});

test("only a league Sleeper calls complete is finished", () => {
  assert.equal(clock.leagueFinished({ status: "complete" }), true);
  for (const status of ["in_season", "post_season", "pre_draft", "drafting", undefined]) assert.equal(clock.leagueFinished({ status }), false);
  assert.equal(clock.leagueFinished(null), false);
});
