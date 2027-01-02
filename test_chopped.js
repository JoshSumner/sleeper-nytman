"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("./chopped.js");

const HOUR = 3600000, DAY = 24 * HOUR, WEEK = 7 * DAY;
const LOST = "This player was claimed by another owner.", FULL = "Unfortunately, your roster will have too many players after this transaction.", POOR = "You are over the budget for this transaction.";
// Waivers run on Wednesday of week w, the chop is on Tuesday after its games.
const wednesday = week => week * WEEK, tuesday = week => week * WEEK + 6 * DAY;
const claim = (week, team, player, amount, more = {}) => ({ type: "waiver", status: "complete", leg: week, status_updated: wednesday(week), created: 1, settings: { waiver_bid: amount }, adds: { [player]: team }, metadata: { notes: "ok" }, ...more });
const lost = (week, team, player, amount, notes = LOST, more = {}) => claim(week, team, player, amount, { status: "failed", metadata: { notes }, ...more });
const chop = (week, team, more = {}) => ({ type: "chopped", status: "complete", leg: week, status_updated: tuesday(week), roster_ids: [team], drops: { a: team, b: team }, ...more });
const read = (rows, options) => C.season(C.slim(rows), options);
const short = auction => [auction.week, auction.player, auction.paid, auction.over, auction.bids.map(bid => `${bid.team}:${bid.amount}`).join(" ")];

test("a week is kept small: bids, chops and money, in order of time", () => {
  const moves = C.slim([
    chop(2, 4), claim(2, 1, "x", 30), lost(2, 3, "x", 10, FULL),
    { type: "free_agent", status: "complete", adds: { y: 1 }, leg: 2, status_updated: 5 }, { type: "commissioner", status: "complete", adds: { y: 1 }, leg: 2 },
    { type: "waiver", status: "pending", adds: { z: 1 }, leg: 2 }, { type: "waiver", status: "complete", adds: null, leg: 2 },
    { type: "trade", status: "complete", leg: 2, status_updated: wednesday(2) + HOUR, waiver_budget: [{ sender: 1, receiver: 2, amount: 40 }] }, { type: "trade", status: "complete", leg: 2, waiver_budget: [] }
  ]);
  assert.deepEqual(moves, [
    { at: wednesday(2), leg: 2, bid: { player: "x", team: 1, amount: 30, won: true } },
    { at: wednesday(2), leg: 2, bid: { player: "x", team: 3, amount: 10, won: false, why: "roster" } },
    { at: wednesday(2) + HOUR, leg: 2, money: [[1, 2, 40]] },
    { at: tuesday(2), leg: 2, out: { 4: ["a", "b"] } }]);
  assert.throws(() => C.slim(null), "an error of the service is not an empty week");
});

test("all bids for a player: the winner first, then the highest, and what was paid too much", () => {
  const { auctions } = read([lost(3, 2, "x", 40), claim(3, 1, "x", 100), lost(3, 3, "x", 65), claim(3, 4, "y", 20), claim(3, 5, "z", 0), lost(3, 6, "z", 0)]);
  assert.deepEqual(auctions.map(short), [[3, "x", 100, 35, "1:100 3:65 2:40"], [3, "y", 20, 20, "4:20"], [3, "z", 0, 0, "5:0 6:0"]]);
});

test("a tie costs nothing too much, and a league's lowest bid is needed", () => {
  assert.equal(read([claim(3, 1, "x", 50), lost(3, 2, "x", 50)]).auctions[0].over, 0);
  assert.equal(read([claim(3, 1, "x", 50)], { minimum: 5 }).auctions[0].over, 45);
  assert.equal(read([claim(3, 1, "x", 0)], { minimum: 5 }).auctions[0].over, 0);
});

test("several claims of one team for the same player are one bid, the highest", () => {
  const [first] = read([claim(3, 1, "x", 50), lost(3, 1, "x", 45), lost(3, 2, "x", 10), lost(3, 2, "x", 30), lost(3, 2, "x", 20)]).auctions;
  assert.deepEqual(short(first), [3, "x", 50, 20, "1:50 2:30"]);
  // The winner's losing claim may come first in the list.
  assert.deepEqual(read([lost(3, 1, "x", 45), claim(3, 1, "x", 50)]).auctions[0].bids, [{ team: 1, amount: 50 }]);
});

test("a claim that failed for another reason is no rival's bid", () => {
  const [only] = read([claim(3, 1, "x", 50), lost(3, 2, "x", 90, POOR), lost(3, 3, "x", 20, FULL), lost(3, 4, "x", 10, "Something new"), lost(3, 5, "x", 5), lost(3, 5, "x", 70, FULL)]).auctions;
  assert.deepEqual([only.over, only.bids.map(bid => bid.team)], [45, [1, 5]]);
  // Team 5 has a bid that counted, so its other claim is not listed.
  assert.deepEqual(only.failed, [{ team: 2, amount: 90, why: "budget" }, { team: 3, amount: 20, why: "roster" }, { team: 4, amount: 10, why: "other" }]);
  assert.equal(read([lost(3, 2, "x", 90, POOR)]).auctions.length, 0, "nobody got him");
});

test("the same player in two runs of the waivers is two auctions", () => {
  const later = { status_updated: wednesday(3) + 30 * 60000 };
  assert.deepEqual(read([claim(3, 1, "x", 50), lost(3, 2, "x", 10), claim(3, 2, "x", 5, later)]).auctions.map(auction => auction.paid), [50, 5]);
  // A slow run of ten minutes is one.
  assert.equal(read([claim(3, 1, "x", 50), lost(3, 2, "x", 10, LOST, { status_updated: wednesday(3) + 10 * 60000 })]).auctions[0].bids.length, 2);
});

test("bids after the chop count for the next week, whatever week they are filed under", () => {
  const night = { status_updated: tuesday(2) + 3 * HOUR };   // still filed under week 2
  const rows = [claim(1, 1, "a", 1), chop(1, 9), claim(2, 1, "b", 2), chop(2, 8), claim(2, 1, "c", 3, night), claim(3, 1, "d", 4), chop(3, 7), claim(4, 1, "e", 5)];
  assert.deepEqual(read(rows).auctions.map(auction => [auction.player, auction.week]), [["a", 1], ["b", 2], ["d", 3], ["c", 3], ["e", 4]]);
});

test("two chops a week, no chop in week 1, and a late chop filed under the next week", () => {
  const twice = [chop(1, 9), chop(1, 8, { status_updated: tuesday(1) + HOUR }), claim(2, 1, "b", 2)];
  assert.equal(read(twice).auctions[0].week, 2);
  assert.deepEqual(read([claim(1, 1, "a", 1), claim(2, 1, "b", 2), chop(2, 9), claim(3, 1, "c", 3)]).auctions.map(auction => auction.week), [1, 2, 3]);
  // The chop of week 1 came so late that Sleeper put it under week 2, which has its own too.
  const late = [claim(1, 1, "a", 1), chop(2, 9, { status_updated: tuesday(1) + 10 * HOUR }), claim(2, 1, "b", 2), chop(2, 8), claim(3, 1, "c", 3), chop(3, 7)];
  assert.deepEqual(read(late).auctions.map(auction => auction.week), [1, 2, 3]);
  // While the season runs there is no next chop yet, and never a week after 17.
  assert.equal(read([chop(5, 9), claim(6, 1, "b", 2)]).auctions[0].week, 6);
  assert.equal(read([chop(17, 9), claim(18, 1, "b", 2)]).auctions[0].week, 17);
});

test("what is left each week, with money from trades", () => {
  const played = read([claim(2, 1, "a", 100), claim(3, 2, "b", 50), claim(4, 1, "c", 200),
    { type: "trade", status: "complete", leg: 3, status_updated: wednesday(3), waiver_budget: [{ sender: 1, receiver: 2, amount: 30 }] }, chop(1, 9), chop(2, 8), chop(3, 7)]);
  assert.deepEqual(C.left(played, 1, { budget: 1000, last: 5 }), [1000, 900, 870, 670, 670]);
  assert.deepEqual(C.left(played, 2, { budget: 1000, last: 3 }), [1000, 1000, 980]);
  assert.deepEqual([C.summary(played, 1, { budget: 1000, used: 330 }).unknown, C.summary(played, 2, { budget: 1000, used: 20 }).unknown], [0, 0]);
});

test("a season in numbers, and money that the bids do not explain", () => {
  const played = read([claim(2, 1, "a", 100), lost(2, 2, "a", 60), claim(3, 2, "b", 50), lost(3, 1, "b", 45), lost(3, 3, "b", 40), claim(4, 3, "c", 10), lost(4, 1, "c", 0), lost(4, 1, "d", 9, FULL), claim(4, 3, "d", 1)]);
  const mine = C.summary(played, 1, { budget: 500, used: 130 });
  assert.deepEqual([mine.won.length, mine.paid, mine.over, mine.lost, mine.near, mine.failed, mine.left, mine.unknown], [1, 100, 40, 2, 1, 1, 370, 30]);
  // 40 of 50 is a fifth less: not near.
  assert.equal(C.summary(played, 3, { budget: 500, used: 11 }).near, 0);
  assert.deepEqual([C.lastWeek(played), C.ofWeek(played, 4).map(auction => auction.player)], [4, ["c", "d"]]);
});

test("nothing yet: no bids, no weeks", () => {
  const played = read([]);
  assert.deepEqual([played.auctions, C.lastWeek(played), C.left(played, 1, { budget: 100, last: 2 })], [[], 0, [100, 100]]);
  const none = C.summary(played, 1, { budget: 100, used: 0 });
  assert.deepEqual([none.paid, none.over, none.lost, none.left, none.unknown], [0, 0, 0, 100, 0]);
});

test("the typical finalist only goes down, and is for leagues of 18 teams", () => {
  assert.ok(C.TYPICAL.every((part, i) => part <= 1 && part >= 0 && (!i || part <= C.TYPICAL[i - 1])));
  assert.deepEqual([C.typical(18), C.typical(32), C.typical(12)], [C.TYPICAL, null, null]);
});
