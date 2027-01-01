"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const T = require("./today_offseason.js");
const league = (id, more = {}) => ({ id, name: `League ${id}`, type: "Dynasty", season: "2027", ahead: true, trades: "open", ...more });
const now = new Date(2027, 3, 20, 12).getTime(), day = 86400000, draft = (more = {}) => ({ season: "2027", status: "pre_draft", start_time: null, ...more });

test("only leagues that go on are waiting to be renewed", () => {
  const result = T.renewals([league("1"), league("2", { ahead: false, trades: "closed" }), league("3", { ahead: false, type: "Keeper", trades: "unknown" }),
    league("4", { ahead: false, type: "Redraft", trades: "closed" }), league("5", { ahead: false, type: "Chopped", trades: "closed" }), league("6", { type: "Redraft", trades: "closed" })]);
  assert.deepEqual(result.renewed.map(row => row.id), ["1", "6"]);
  assert.deepEqual(result.waiting.map(row => row.id), ["2", "3"]);
  assert.equal(result.total, 4);
  // An unknown deadline is never "open".
  assert.deepEqual(result.open.map(row => row.id), ["1"]);
  assert.equal(T.renewals().total, 0);
});

test("drafts: the next day first, and no day is made up", () => {
  const leagues = ["late", "soon", "none", "empty", "past", "done", "live", "paused", "failed"].map(id => league(id));
  const answers = new Map([["late", [draft({ start_time: now + 9 * day })]], ["soon", [draft({ start_time: now + 5 * day }), draft({ start_time: now + 2 * day })]],
    ["none", [draft()]], ["empty", []], ["past", [draft({ start_time: now - day })]], ["done", [draft({ status: "complete", start_time: now - day })]],
    ["live", [draft({ status: "drafting", start_time: now - 60000 })]], ["paused", [draft({ status: "paused" })]], ["failed", null]]);
  const ids = list => list.map(row => row.league.id), result = T.nextDrafts(leagues, answers, now);
  assert.deepEqual([ids(result.live), ids(result.dated), ids(result.undated), ids(result.failed), result.loading], [["live", "paused"], ["soon", "late"], ["none", "empty", "past"], ["failed"], 0]);
  assert.equal(result.dated[0].time, now + 2 * day);
  assert.deepEqual(result.live.map(row => row.paused), [false, true]);
});

test("drafts: last season's do not count, leagues not renewed are left out, missing answers load", () => {
  const result = T.nextDrafts([league("1"), league("2", { ahead: false }), league("3")], new Map([["1", [draft({ season: "2026", status: "complete" })]]]), now);
  assert.deepEqual([result.undated.length, result.loading, result.dated.length], [1, 1, 0]);
});

test("days are calendar days, also across a clock change", () => {
  assert.equal(T.daysUntil(new Date(2027, 3, 20, 23).getTime(), now), 0);
  assert.equal(T.daysUntil(new Date(2027, 3, 21, 1).getTime(), now), 1);
  assert.equal(T.daysUntil(new Date(2027, 2, 15, 0, 30).getTime(), new Date(2027, 2, 13, 23).getTime()), 2);
});

test("value moves: my players, clear moves, biggest first, no picks", () => {
  const row = (id, move, position = "WR") => ({ id, name: `P${id}`, position, team: "MIN", move });
  const owned = new Map(["1", "2", "3", "4", "5", "6", "7", "8"].map(id => [id, 2]));
  const { up, down } = T.valueMoves([row("1", 10), row("2", 40), row("3", 30), row("4", 20), row("5", -5), row("6", -50), row("7", 0), row("8", null), row("9", 99), row("2027 R1", 80, "PICK")], owned);
  assert.deepEqual(up.map(item => item.id), ["2", "3", "4"]);
  assert.deepEqual(down.map(item => item.id), ["6", "5"]);
  assert.equal(up[0].leagues, 2);
  assert.deepEqual(T.valueMoves(undefined, owned), { up: [], down: [] });
});
