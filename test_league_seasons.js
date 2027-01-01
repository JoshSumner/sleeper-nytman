"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("./league_seasons.js");

const league = (id, season, status = "complete", before = null) => ({ league_id: id, season: String(season), status, previous_league_id: before, name: id });
const ids = rows => rows.map(row => [row.league.league_id, row.old?.league_id ?? null]);

test("one row per league, the newest: renewed, waiting and new leagues", () => {
  const now = [league("a26", 2026), league("b26", 2026), league("c26", 2026)];
  const next = [league("c27", 2027, "pre_draft", "c26"), league("new27", 2027, "pre_draft", "0"), league("a27", 2027, "drafting", "a26")];
  assert.deepEqual(ids(L.join(now, next)), [["a27", "a26"], ["b26", null], ["c27", "c26"], ["new27", null]]);
  assert.deepEqual(ids(L.join(now, [])), [["a26", null], ["b26", null], ["c26", null]]);
  assert.deepEqual(L.join(null, undefined), []);
});

test("a league that is still played keeps its place, and its next season is not a second row", () => {
  const now = [league("a26", 2026, "in_season"), league("b26", 2026, "post_season")];
  assert.deepEqual(ids(L.join(now, [league("a27", 2027, "pre_draft", "a26")])), [["a26", null], ["b26", null]]);
});

test("a league renewed twice, or from a league I was not in, is a league of its own", () => {
  const rows = L.join([league("a26", 2026)], [league("a27", 2027, "pre_draft", "a26"), league("copy", 2027, "pre_draft", "a26"), league("joined", 2027, "pre_draft", "other")]);
  assert.deepEqual(ids(rows), [["a27", "a26"], ["copy", null], ["joined", null]]);
});

test("the season on screen: the league itself, the one before, or none", () => {
  const old = { league: league("a26", 2026) }, renewed = { league: league("a27", 2027), previous: old };
  assert.equal(L.inSeason(old, "2026"), old);
  assert.equal(L.inSeason(renewed, "2026"), old);
  assert.equal(L.inSeason({ league: league("new", 2027) }, "2026"), null);
  // In September the season moves on: the renewed league is simply the league.
  assert.equal(L.inSeason(renewed, "2027"), renewed);
  // Without a season nothing is guessed.
  const odd = { league: { league_id: "x" } };
  assert.equal(L.inSeason(odd, "2026"), odd);
});

test("saved choices move to the new id once, and never replace a newer choice", () => {
  const leagues = [league("a27", 2027, "pre_draft", "a26"), league("b27", 2027, "pre_draft", "b26"), league("c26", 2026)];
  assert.deepEqual(L.moveChoices({ a26: "now", c26: "future" }, leagues), { a27: "now", c26: "future" });
  assert.deepEqual(L.moveChoices({ a26: "now", a27: "future" }, leagues), { a27: "future" });
  assert.equal(L.moveChoices({ a27: "now", c26: "future" }, leagues), null);
  assert.equal(L.moveChoices({}, leagues), null);
});

test("the preview shows a played season as just renewed, and leaves other answers alone", () => {
  const show = L.asRenewed(2026), api = "https://api.sleeper.app/v1";
  const old = [league("a25", 2025)], rosters = [{ roster_id: 1, players: ["7"], settings: { wins: 9, losses: 4, fpts: 1500, ppts: 1700 } }];
  assert.equal(show(`${api}/user/1/leagues/nfl/2025`, old), old);
  const [shown] = show(`${api}/user/1/leagues/nfl/2026`, [{ ...league("a26", 2026, "in_season", "a25"), settings: { type: 2, trade_deadline: 11 } }]);
  assert.equal(shown.status, "pre_draft");
  assert.equal(shown.settings.trade_deadline, 11);
  assert.equal(show(`${api}/league/a25/rosters`, rosters), rosters);
  assert.deepEqual(show(`${api}/league/a26/rosters`, rosters), [{ roster_id: 1, players: ["7"], settings: { wins: 0, losses: 0, ties: 0, fpts: 0 } }]);
  assert.deepEqual(show(`${api}/league/a26/winners_bracket`, [{ m: 1 }]), []);
  assert.deepEqual(show(`${api}/league/a26/matchups/3`, [{ roster_id: 1 }]), []);
  const drafts = show(`${api}/league/a26/drafts`, [{ season: "2026", status: "complete", draft_order: { 1: 1 } }, { season: "2025", status: "complete" }]);
  assert.deepEqual(drafts.map(draft => [draft.status, draft.draft_order]), [["pre_draft", null], ["complete", undefined]]);
  // A draft's day moves on a year, so the preview has drafts to come.
  assert.equal(show(`${api}/league/a26/drafts`, [{ season: "2026", status: "complete", start_time: 1000 }])[0].start_time, 1000 + 364 * 86400000);
  assert.deepEqual(show(`${api}/league/a26/users`, [{ user_id: "1" }]), [{ user_id: "1" }]);
  assert.equal(show(`${api}/league/a26/rosters`, null), null);
});
