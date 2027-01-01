"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const checks = require("./lineup_checks.js");
const file = require("./player_week_status.json");

const status = checks.read({ schemaVersion: 1, season: 2026, through: 3, squad: ["7"], players: { 1: "AAA", 2: "BOA", 3: "IPR", 4: "LLA", 5: "A?N", 6: "AQA", 10: "AAA", 11: "AAA", PHI: "ABA" } }, "2026");
const teamless = id => id === "9";
const league = (id, weeks, owners = [[1, "o1"], [2, "o2"]]) => ({ id, name: `League ${id}`, owners: new Map(owners), weeks, canFill: () => true });

test("only the file of this season counts", () => {
  assert.equal(status.through, 3);
  assert.ok(status.squad.has("7"));
  const good = { schemaVersion: 1, season: 2026, through: 3, players: {} };
  for (const wrong of [null, undefined, [], {}, { ...good, schemaVersion: 2 }, { ...good, through: 0 }, { ...good, through: null }, { ...good, players: null }]) assert.equal(checks.read(wrong, "2026"), null);
  assert.equal(checks.read(good, "2027"), null);
});

test("the regular season ends before the league's playoffs", () => {
  const weeks = start => checks.regularWeeks({ settings: { playoff_week_start: start } });
  assert.deepEqual([15, 14, "15", 0, undefined].map(weeks), [14, 13, 14, 18, 18]);
  assert.equal(checks.regularWeeks(null), 18);
});

test("each letter of the file is a reason, and unknown is not one", () => {
  const at = (id, week) => checks.reasonAt(status, id, week, teamless);
  assert.deepEqual([at("1", 1), at("2", 1), at("2", 2), at("3", 1), at("3", 2), at("3", 3), at("4", 1), at("5", 3)], ["", "B", "O", "I", "P", "R", "L", "N"]);
  assert.deepEqual([at("0", 1), at("PHI", 2), at("PHI", 1)], ["E", "B", ""]);
  assert.equal(at("5", 2), "?");
  assert.equal(at("1", 4), "?");            // a week the file does not have
  assert.equal(at("9", 1), "N");            // on no roster all season, no team now
  assert.equal(at("8", 1), "?");            // not in the file, but Sleeper has a team for him
});

test("TRADE-RECORD.1 PUP and NFI are a reserve list as before", () => {
  const old = checks.read({ schemaVersion: 1, season: 2026, through: 2, players: { 1: "UR" } }, "2026");
  assert.deepEqual([1, 2].map(week => checks.reasonAt(old, "1", week, teamless)), ["R", "R"]);
});

test("TRADE-RECORD.1 the seasons before have a file of their own, complete, with fantasy positions only", () => {
  for (const season of [2022, 2023, 2024, 2025]) {
    const old = checks.read(require(`./player_week_status_${season}.json`), season), players = Object.entries(old.players);
    assert.equal(old.through, 18);
    assert.equal(old.squad.size, 0);
    assert.ok(players.length > 900 && players.length < 1000, `${season}: ${players.length}`);
    for (const [id, weeks] of players) assert.match(weeks, /^[ABILNOPQRU?]{18}$/, `${season} ${id}`);
    const teams = players.filter(([id]) => /^[A-Z]{2,3}$/.test(id));
    assert.equal(teams.length, 32);
    for (const [id, weeks] of teams) assert.match(weeks, /^A*BA*$/, `${season} ${id}`);
  }
});

test("red for a healthy replacement on the bench, yellow for everything else", () => {
  const result = checks.history([
    league("a", [[1, [[1, ["2", "1", "4"], ["1"]], [2, ["1", "4"], ["1"]]]], [2, [[1, ["2", "0", "5"], ["1", "4"]], [2, ["1"]]]]]),
    league("b", [[1, [[7, ["3"]], [8, ["2"], ["4"]]]]], [[7, "o1"], [8, null]])
  ], status, teamless);
  assert.deepEqual([result.red, result.orange, result.yellow, result.unknown], [2, 0, 5, 1]);
  assert.deepEqual(result.managers.map(manager => [manager.key, manager.red, manager.yellow, manager.with.red, manager.with.yellow, manager.lineups, manager.leagues]),
    [["o1", 2, 3, 2, 3, 3, 2], ["b:8", 0, 1, 0, 1, 1, 1], ["o2", 0, 1, 0, 1, 2, 1]]);
  // Newest week first; red first and late scratches last, which are yellow with any bench.
  assert.deepEqual(result.managers[0].entries.map(entry => [entry.week, entry.league, entry.players.map(player => `${player.id}${player.reason}${player.level === "red" ? "!" : ""}${player.bench ? "" : "?"}`).join()]),
    [[2, "League a", "2O!,0E"], [1, "League a", "2B!,4L"], [1, "League b", "3I?"]]);
  assert.deepEqual(checks.history([], status, teamless), { managers: [], red: 0, orange: 0, yellow: 0, unknown: 0 });
});

const week = (points, more = {}) => ({ status, week: 1, teamless, canFill: () => true, points: id => points[id] ?? null, ...more });

test("a week without readable lineups is no week without mistakes", () => {
  assert.deepEqual(checks.compact([{ roster_id: 1, starters: ["1", null, 2] }], week({})), [[1, ["1", "0", "2"], null, []]]);
  for (const wrong of [null, {}, [], [{ roster_id: 1 }], [{ roster_id: 1, starters: null }], [{ starters: [] }], [null]]) assert.equal(checks.compact(wrong, week({})), null);
});

test("the bench is kept for a lineup with a problem only, a better bench player always", () => {
  const rows = [{ roster_id: 1, starters: ["1"], players: ["1", "10"] }, { roster_id: 2, starters: ["2"], players: ["2", 5] }, { roster_id: 3, starters: ["2"] }];
  assert.deepEqual(checks.compact(rows, week({ 1: 3, 10: 11 })), [[1, ["1"], null, [["1", 3, "10", 11]]], [2, ["2"], ["5"], []], [3, ["2"], null, []]]);
});

test("a much better player on the bench: 8 projected points or more", () => {
  const found = (starters, bench, points, more) => checks.choices(starters, bench, week(points, more));
  assert.equal(checks.GAP, 8);
  assert.deepEqual(found(["1"], ["10"], { 1: 4, 10: 12 }), [["1", 4, "10", 12]]);
  assert.deepEqual(found(["1"], ["10"], { 1: 4.1, 10: 12 }), []);
  // He has to fit the spot, and to have been able to play without a question mark.
  assert.deepEqual(found(["1"], ["10"], { 1: 1, 10: 20 }, { canFill: () => false }), []);
  assert.deepEqual(found(["1"], ["6"], { 1: 1, 6: 20 }, { week: 2 }), []);
  assert.deepEqual(found(["1"], ["2", "4", "0"], { 1: 1, 2: 20, 4: 20 }), []);
  // No projection (0) is a backup, unless the injury report explains it; unknown is no case.
  assert.deepEqual(found(["1"], ["10"], { 1: 0, 10: 9 }), [["1", 0, "10", 9]]);
  assert.deepEqual(found(["6"], ["10"], { 6: 0, 10: 9 }, { week: 2 }), []);
  assert.deepEqual([found(["1"], ["10"], { 10: 30 }), found(["1"], ["10"], { 1: 0 })], [[], []]);
  // A starter who could not play is a case of his own.
  assert.deepEqual(found(["2", "4", "0"], ["10"], { 2: 0, 4: 0, 10: 30 }), []);
  // One bench player, one spot: the biggest gap first.
  assert.deepEqual(found(["1", "5"], ["10"], { 1: 5, 5: 2, 10: 20 }), [["5", 2, "10", 20]]);
  assert.deepEqual(found(["1", "5"], ["10", "11"], { 1: 5, 5: 2, 10: 20, 11: 14 }), [["5", 2, "10", 20], ["1", 5, "11", 14]]);
});

test("a bench player needed for a spot nobody could play in is not counted twice", () => {
  const points = { 1: 1, 10: 20, 11: 15 };
  assert.deepEqual(checks.choices(["2", "1"], ["10"], week(points)), []);
  assert.deepEqual(checks.choices(["2", "1"], ["10", "11"], week(points)), [["1", 1, "10", 20]]);
  // 11 does not fit the open spot, so 10 has to stay for it.
  assert.deepEqual(checks.choices(["2", "1"], ["10", "11"], week(points, { canFill: (id, index) => index === 1 || id === "10" })), [["1", 1, "11", 15]]);
  const result = checks.history([league("a", [[1, [[1, ["2", "1"], ["10", "11"], [["1", 1, "10", 20]]], [2, ["1"], null, [["1", 1, "10", 20]]]]]])], status, teamless);
  assert.deepEqual([result.red, result.orange, result.yellow], [1, 2, 0]);
  assert.deepEqual(result.managers[1].entries[0].players, [{ id: "1", level: "orange", points: 1, over: "10", overPoints: 20 }]);
  assert.equal(checks.avoidable(result), 3);
  assert.deepEqual(result.managers[1].with, { red: 0, orange: 1, yellow: 0 });
});

test("one bench player fills one spot, and moves over for another", () => {
  // Spot 0 takes a or b, spot 1 only a.
  const fits = (id, index) => index === 0 || (index === 1 && id === "a");
  assert.deepEqual([...checks.fillable([0, 1], ["a", "b"], fits)].sort(), [0, 1]);
  assert.deepEqual([...checks.fillable([0, 1], ["a"], fits)], [0]);
  assert.deepEqual([...checks.fillable([1], ["b"], fits)], []);
});

test("the report card: where, when, why and how bad", () => {
  // The worst lineup is the one with the most that was avoidable, before the most yellow.
  const manager = checks.history([
    league("a", [[1, [[1, ["2", "4"], ["1"], [["10", 2, "11", 20]]]]], [2, [[1, ["2", "0", "3"], ["4"]]]]]),
    league("b", [[2, [[1, ["2"]]]], [3, [[1, ["1"], null, [["10", 3, "11", 20]]]]]]),
    league("c", [[1, [[1, ["1"]]]]])
  ], status, teamless).managers[0], card = checks.card(manager);
  assert.deepEqual([manager.red, manager.orange, manager.yellow, manager.lineups, manager.leagues], [1, 2, 5, 5, 3]);
  assert.deepEqual(card.worst, { week: 1, league: "League a", red: 1, orange: 1, yellow: 1 });
  assert.deepEqual(card.reasons, [["O", 2], ["E", 1], ["P", 1], ["B", 1], ["L", 1]]);
  assert.deepEqual([card.repeats, card.benched], [[["2", 3], ["10", 2]], [["11", 2]]]);
  assert.deepEqual(card.leagues.map(own => [own.league, own.red, own.orange, own.yellow, [...own.weeks]]),
    [["League a", 1, 1, 4, [[2, { red: 0, orange: 0, yellow: 3 }], [1, { red: 1, orange: 1, yellow: 1 }]]],
      ["League b", 0, 1, 1, [[3, { red: 0, orange: 1, yellow: 0 }], [2, { red: 0, orange: 0, yellow: 1 }]]]]);
});

test("the same cases by week: every week, newest first", () => {
  const result = checks.history([
    league("b", [[1, [[1, ["2"], ["1"]], [2, ["4"], []]]], [3, [[1, ["1"], null, [["1", 2, "10", 20]]]]]]),
    league("a", [[1, [[2, ["2"], []]]]])
  ], status, teamless), weeks = checks.byWeek(result, 3);
  assert.deepEqual(weeks.map(week => [week.week, week.red, week.orange, week.yellow]), [[3, 0, 1, 0], [2, 0, 0, 0], [1, 1, 0, 2]]);
  assert.deepEqual(weeks[2].leagues.map(own => [own.league, own.managers.map(({ manager, players }) => manager.key + players.map(player => player.id))]), [["League a", ["o22"]], ["League b", ["o12", "o24"]]]);
  assert.deepEqual(weeks[1].leagues, []);
  for (const level of checks.LEVELS) assert.equal(weeks.reduce((sum, week) => sum + week[level], 0), result[level]);
});

test("this week: Sleeper's status, and after kickoff only who did not play", () => {
  const now = (more, id = "1") => checks.now(id, { teamless: false, bye: false, injury: null, squad: false, timing: "upcoming", played: null, ...more });
  assert.equal(now({}), null);
  for (const injury of ["Questionable", "Doubtful", "", null]) assert.equal(now({ injury }), null);
  assert.deepEqual([["Out", "O"], ["IR", "I"], ["PUP", "R"], ["Sus", "R"], ["NA", "R"]].map(([injury, reason]) => now({ injury }).reason === reason), Array(5).fill(true));
  assert.deepEqual(now({ teamless: true, timing: "no_game" }), { reason: "N", started: false });
  assert.deepEqual(now({ bye: true, injury: "Out", timing: "bye" }), { reason: "B", started: false });
  assert.deepEqual(now({ squad: true }), { reason: "P", started: false });
  assert.deepEqual(now({ timing: "final" }, "0"), { reason: "E", started: false });
  // Hurt in the game: he played.
  assert.equal(now({ injury: "Out", timing: "live", played: true }), null);
  assert.deepEqual(now({ injury: "Out", timing: "final", played: false }), { reason: "O", started: true });
  assert.deepEqual(now({ injury: "Out", timing: "live" }), { reason: "?", started: true });
});

test("the published file: every week of every player is a known letter", () => {
  assert.ok(checks.read(file, file.season));
  const players = Object.values(file.players);
  assert.ok(players.length > 1500);
  assert.ok(players.every(weeks => weeks.length === file.through && /^[AQBOIRUPNL?]+$/.test(weeks)));
  // 32 defenses, with a bye at most once.
  const teams = Object.entries(file.players).filter(([id]) => /^[A-Z]+$/.test(id));
  assert.equal(teams.length, 32);
  assert.ok(teams.every(([, weeks]) => /^A*B?A*$/.test(weeks)));
});
