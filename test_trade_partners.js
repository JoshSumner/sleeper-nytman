"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("./trade_partners.js");

const slots = ["QB", "RB", "WR", "SUPER_FLEX"], config = { level: 0 };
const piece = (id, position, points, average, rating = 5, extra = {}) =>
  ({ key: id, id, name: id, position, value: points, points, average, rating, eligible: [position], out: false, ...extra });
const pick = (key, points) => ({ key, id: `R1 ${points}`, name: key, position: "PICK", value: points, points, average: null, rating: null });
const team = (rosterId, pieces, active = pieces) => ({ rosterId, pieces,
  active: active.filter(p => p.position !== "PICK" && !p.out).map(p => ({ id: p.id, eligible: p.eligible, points: p.average })) });
const run = (mine, theirs, goal, theirGoal) => P.between({ slots, mine, theirs, goal, theirGoal, config });
const names = ideas => ideas.map(idea => `${idea.sends.map(p => p.id).join("+")} for ${idea.gets.map(p => p.id).join("+")}`);

// I have a spare young receiver; they have an old running back who still scores.
const me = () => team(1, [piece("myQ", "QB", 900, 20), piece("myR", "RB", 60, 5, 1), piece("myW", "WR", 700, 15), piece("kid", "WR", 200, 6)]);
const them = () => team(2, [piece("theirQ", "QB", 3000, 18, 2), piece("oldR", "RB", 200, 16, 0), piece("theirW", "WR", 30, 12, 2)]);

test("goals start from the Team Outlook label", () => {
  assert.deepEqual(["contending", "allIn", "rising", "rebuilding", "middle", undefined].map(P.goalOf), ["now", "now", "build", "build", "both", "both"]);
});

test("a goal names its season: Win now the one the team goes by, Build the one after", () => {
  assert.deepEqual(["now", "build", "both"].map(goal => P.goalName(goal, 2027)), ["Win now · 2027", "Build · 2028", "Both · 2027 + 2028"]);
  assert.deepEqual(["now", "build", "both"].map(goal => P.goalText(goal, "2026")), ["Win now (2026)", "Build (2027)", "Both (2026 + 2027)"]);
  assert.match(P.goalMeaning("now", 2027), /lineup for 2027\. It may cost .* 2028 and later\.$/);
  assert.match(P.goalMeaning("build", 2027), /for 2028 and later\. It may cost points in 2027\.$/);
  assert.match(P.goalMeaning("both", 2027), /for 2027, or more value for 2028 and later\.$/);
});

test("win now meets build: points for me, prime value for them", () => {
  const [idea] = run(me(), them(), "now", "build");
  assert.equal(names([idea])[0], "kid for oldR");
  assert.equal(idea.lineup, 10);          // out of the last spot goes 6, in comes 16
  assert.equal(idea.prime, -200);
  assert.ok(idea.theirLineup < 0);
});

test("both teams have to gain by their own goal", () => {
  // Nobody wants prime value: they would only lose points.
  assert.deepEqual(names(run(me(), them(), "now", "now")).filter(name => name === "kid for oldR"), []);
  // I want prime value, and he costs me some.
  assert.deepEqual(names(run(me(), them(), "build", "build")), []);
  assert.equal(P.gain("now", .9, 999), null);
  assert.equal(P.gain("build", 99, 99), null);
  assert.equal(P.gain("build", -20, 200), 2);
  // On Both, prime value may cost at most a point a week.
  assert.equal(P.gain("both", -1, 200), 2);
  assert.equal(P.gain("both", -1.1, 200), null);
  assert.equal(P.gain("both", 3, -500), 3);
});

test("a smaller gain, or a small loss for the other team, only when asked for", () => {
  // The kid for a receiver who scores a little more: half a point for me, half less for them.
  const mine = () => team(1, [piece("q", "QB", 900, 20), piece("r", "RB", 30, 5), piece("w", "WR", 700, 15), piece("kid", "WR", 200, 12)]);
  const theirs = change => team(2, [piece("q2", "QB", 3000, 18), piece("r2", "RB", 30, 5), piece("w2", "WR", 900, 15), piece("late", "WR", 200, 12 + change)]);
  const small = (change, least) => names(P.between({ slots, mine: mine(), theirs: theirs(change), goal: "now", theirGoal: "now", config, least }));
  assert.deepEqual(small(.5), []);
  assert.deepEqual(small(.5, { mine: .25, theirs: .25 }), []);
  assert.deepEqual(small(.5, { mine: .25, theirs: -.5 }), ["kid for late"]);
  assert.deepEqual(small(.6, { mine: .25, theirs: -.5 }), []);
  assert.deepEqual(small(.2, { mine: .25, theirs: -.5 }), []);
  // Whatever its goal, its lineup loses no more than asked.
  assert.deepEqual(small(.5, { mine: .25, theirs: -.5, points: .4 }), []);
  // A team on Both may not pay with its lineup either.
  assert.equal(P.gain("both", -5, 0, -.5), null);
  assert.equal(P.gain("both", -.5, 0, -.5), 0);
});

test("only fair trades", () => {
  const cheap = team(2, them().pieces.map(p => p.id === "oldR" ? { ...p, value: 150, points: 150 } : p));
  assert.deepEqual(run(me(), cheap, "now", "build").filter(idea => idea.sends.length === 1 && idea.sends[0].id === "kid"), []);
});

test("two pieces a side, no throw-ins, nothing without a value or with too few games", () => {
  const sets = P.bundles([piece("star", "RB", 1000, 20), piece("half", "WR", 500, 10), piece("small", "WR", 100, 5),
    piece("tiny", "WR", 39, 9), piece("rookie", "WR", 400, null), piece("unpriced", "WR", 0, 12, 5, { value: null }), pick("2027 1st", 200)]);
  assert.deepEqual(sets.map(set => set.set.map(p => p.key).join("+")).sort(),
    ["half", "half+2027 1st", "half+small", "small", "star", "star+2027 1st", "star+half", "2027 1st", "2027 1st+small"].sort());
  const two = run(team(1, [piece("q", "QB", 800, 20), piece("w1", "WR", 300, 10), piece("w2", "WR", 100, 9)]),
    team(2, [piece("back", "RB", 400, 20, 0), piece("q2", "QB", 900, 20)]), "now", "build");
  assert.deepEqual(names(two), ["w1+w2 for back"]);
});

test("a pick is never traded for an equal pick", () => {
  const mine = team(1, [piece("q", "QB", 800, 20), piece("w", "WR", 100, 3, 5), pick("mine 2028", 180)]);
  const theirs = team(2, [piece("back", "RB", 100, 12, 0), piece("q2", "QB", 900, 20), pick("theirs 2028", 180)]);
  assert.deepEqual(names(run(mine, theirs, "now", "build")), ["w for back"]);
});

test("a pick buys a player from a building team", () => {
  const mine = team(1, [piece("q", "QB", 800, 20), pick("2027 1st", 200)]);
  assert.deepEqual(names(run(mine, them(), "now", "build")), ["R1 200 for oldR"]);
});

test("injured players help nobody's lineup today", () => {
  const hurt = team(2, them().pieces.map(p => p.id === "oldR" ? { ...p, out: true } : p));
  assert.deepEqual(run(me(), hurt, "now", "build").filter(idea => idea.gets.some(p => p.id === "oldR") && idea.gets.length === 1), []);
  // A good team that lost its running back buys one.
  const short = team(1, [piece("q", "QB", 800, 20), piece("star", "RB", 700, 22, 5, { out: true }), pick("2027 1st", 200)]);
  assert.equal(run(short, them(), "now", "build")[0].lineup, 16);
});

test("no piece is in two ideas, at most three, and the same every time", () => {
  const mine = team(1, [piece("q", "QB", 900, 20), ...[1, 2, 3, 4, 5].map(n => pick(`pick${n}`, 200 + n))]);
  const theirs = team(2, [piece("q2", "QB", 950, 20), ...[1, 2, 3, 4, 5].map(n => piece(`old${n}`, "RB", 195 + n, 10 + n, 0))]);
  const ideas = run(mine, theirs, "now", "build"), keys = ideas.flatMap(idea => [...idea.sends, ...idea.gets].map(p => p.key));
  assert.ok(ideas.length > 1 && ideas.length <= P.IDEAS);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(names(run(mine, theirs, "now", "build")), names(ideas));
});

test("reasons name the best and worst position, only when they stand out", () => {
  assert.deepEqual(P.reasons({ QB: 2, RB: 6, WR: 11, TE: 7 }, 12), { strong: { position: "QB", rank: 2 }, thin: { position: "WR", rank: 11 } });
  assert.deepEqual(P.reasons({ QB: 5, RB: 6, WR: 8, TE: 7 }, 12), { strong: null, thin: null });
});

test("partners go by their best idea, five at most, none without one", () => {
  const list = [3, 9, 1, 5, 7, 8].map(score => ({ score, ideas: [{ score }] }));
  assert.deepEqual(P.rank([...list, { ideas: [] }]).map(row => row.score), [9, 8, 7, 5, 3]);
});

test("my starting goal is always win now or build, also for a team in the middle", () => {
  const team = (label, lineup, full, value) => ({ label, parts: { lineup, full, value } });
  assert.equal(P.suggest(team("contending", 10, 10, 90)), "now");
  assert.equal(P.suggest(team("rebuilding", 90, 90, 10)), "build");
  assert.equal(P.suggest(team("middle", 55, 40, 50)), "now");
  assert.equal(P.suggest(team("middle", 40, 45, 50)), "build");
  assert.equal(P.suggest(team("middle", 50, 50, 50)), "now");
});

test("nobody is added just to even out the values", () => {
  // Three better quarterbacks for two spots: a fourth one never starts for me.
  const mine = team(1, [piece("q1", "QB", 900, 24), piece("q2", "QB", 700, 22), piece("q3", "QB", 690, 21), piece("r", "RB", 50, 4, 1), pick("2027 1st", 250)]);
  const back = piece("back", "RB", 195, 14, 0), spare = piece("spareQ", "QB", 55, 15, 1);
  const theirs = extra => team(2, [piece("theirQ", "QB", 3000, 18, 2), back, ...extra]);
  assert.deepEqual(names(run(mine, theirs([spare]), "now", "build")), []);
  // A receiver who starts makes the same trade fine.
  assert.deepEqual(names(run(mine, theirs([piece("starts", "WR", 55, 8, 1)]), "now", "build")), ["R1 250 for back+starts"]);
  // In his prime he is of use to a team that builds, not to one that wants to win now.
  const kid = piece("kidQ", "QB", 200, 12, 5), old = team(1, [piece("q1", "QB", 900, 24), piece("q2", "QB", 700, 22), piece("vet", "RB", 200, 16, 0)]);
  const needy = team(2, [piece("theirQ", "QB", 3000, 18, 2), piece("theirR", "RB", 45, 3, 1), kid]);
  assert.deepEqual(names(run(old, needy, "build", "now")), ["vet for kidQ"]);
});

test("a team with quarterbacks to spare gets one only for one", () => {
  // Two spots, three worth trading; the new one would start.
  const qbs = [piece("q1", "QB", 900, 24), piece("q2", "QB", 295, 18), piece("q3", "QB", 100, 17)];
  const theirs = team(2, [piece("newQ", "QB", 300, 22, 0), piece("theirQ", "QB", 3000, 18, 2)]);
  const run3 = mine => names(run(team(1, mine), theirs, "now", "build"));
  assert.deepEqual(run3([...qbs, pick("2027 1st", 300)]), ["q2 for newQ"]);
  // With two he is welcome for a pick.
  assert.deepEqual(run3([...qbs.slice(0, 1), { ...qbs[2], points: 45, value: 45 }, pick("2027 1st", 300)]), ["R1 300 for newQ"]);
});

test("a team that goes by next season counts next season's points", () => {
  const next = (list, share) => list.map(p => p.position === "PICK" ? p : { ...p, next: p.average * (share[p.id] ?? 1) });
  const later = t => ({ ...t, next: true, active: t.pieces.filter(p => p.position !== "PICK").map(p => ({ id: p.id, eligible: p.eligible, points: p.next })) });
  const mine = team(1, next(me().pieces, {})), theirs = share => team(2, next(them().pieces, { oldR: share }));
  // He scores 16 now and 8 next season: 2 more than the kid, not 10. An injury today no longer matters.
  const [idea] = run(later(mine), later(theirs(.5)), "now", "build");
  assert.equal(names([idea])[0], "kid for oldR");
  assert.equal(idea.lineup, 2);
  // At a quarter of his points he does not start.
  assert.deepEqual(names(run(later(mine), later(theirs(.25)), "now", "build")), []);
  // Each team goes by its own season: I still play for this one.
  const [live] = run(mine, later(theirs(.25)), "now", "build");
  assert.equal(live.lineup, 10);
  // Past his prime: only for a team that is a player away.
  const old = later(team(2, theirs(.5).pieces.map(p => p.id === "oldR" ? { ...p, past: true } : p)));
  assert.deepEqual(names(run(later(mine), old, "now", "build")), []);
  assert.deepEqual(names(run({ ...later(mine), close: true }, old, "now", "build")), ["kid for oldR"]);
  assert.deepEqual(names(run(mine, old, "now", "build")), ["kid for oldR"]);
});

test("running backs are the last piece, and never for a team that builds", () => {
  const two = ["QB", "RB", "RB", "WR", "TE", "FLEX", "SUPER_FLEX"], one = ["QB", "RB", "WR", "TE", "FLEX", "SUPER_FLEX"];
  const back = age => ({ position: "RB", age }), wr = { position: "WR", age: 24 }, first = { position: "PICK" };
  const club = (QB, WR, TE) => ({ teams: 12, positions: { QB, RB: 9, WR, TE } });
  // Build: quarterbacks, receivers, elite tight ends and picks.
  assert.equal(P.welcome(club(1, 1, 1), "build", [first], [back(21)], two), false);
  assert.equal(P.welcome(club(1, 1, 1), "build", [back(28)], [back(21)], two), false);
  assert.equal(P.welcome(club(9, 9, 9), "build", [back(28)], [wr, first], two), true);
  assert.equal(P.welcome(club(9, 9, 9), "build", [back(28)], [{ position: "TE", elite: false }], two), false);
  assert.equal(P.welcome(club(9, 9, 9), "build", [back(28)], [{ position: "TE", elite: true }], two), true);
  // Otherwise: two must start, and no weak spot elsewhere.
  assert.equal(P.welcome(club(6, 8, 8), "now", [first], [back(24)], two), true);
  assert.equal(P.welcome(club(6, 8, 8), "now", [first], [back(24)], one), false);
  assert.equal(P.welcome(club(6, 9, 3), "now", [first], [back(24)], two), false);
  // Over 26: good everywhere else.
  assert.equal(P.welcome(club(6, 8, 3), "now", [first], [back(27)], two), false);
  assert.equal(P.welcome(club(6, 6, 3), "both", [first], [back(27)], two), true);
  // One back for another adds none, unless he is older.
  assert.equal(P.welcome(club(12, 12, 12), "now", [back(25)], [back(24)], one), true);
  assert.equal(P.welcome(club(12, 12, 12), "now", [back(25)], [back(29)], two), false);
});

test("another judge of my side: its gain counts, all other rules stay, and nothing it kept is sent", () => {
  const asked = [], judge = extra => ({ quick: () => 5, near: () => true, exact: (sends, gets) => { asked.push(sends); return { score: 1, next: .02 }; }, ...extra });
  const search = (own, theirGoal = "build", mine = me()) => names(P.between({ slots, mine, theirs: them(), goal: "now", theirGoal, config, judge: own }));
  const [idea] = P.between({ slots, mine: me(), theirs: them(), goal: "now", theirGoal: "build", config, judge: judge() });
  assert.deepEqual([names([idea])[0], idea.title.next, idea.score], ["kid for oldR", .02, 1]);
  // The judge says no, or the other team gains nothing by its own goal.
  assert.deepEqual(search(judge({ exact: () => null })), []);
  assert.deepEqual(search(judge(), "now").filter(name => name === "kid for oldR"), []);
  // Only fair trades that help the other team ever reach it.
  assert.ok(asked.length && asked.every(sends => sends.length <= 2));
  const kept = me();
  kept.pieces = kept.pieces.map(p => p.id === "kid" ? { ...p, keep: true } : p);
  assert.ok(search(judge(), "build", kept).every(name => !name.split(" for ")[0].includes("kid")));
  // Backs are the last piece for a team that is thin elsewhere, and not with a judge.
  const thin = { ...me(), teams: 12, positions: { QB: 12, RB: 12, WR: 12, TE: 12 } };
  assert.deepEqual(names(run(thin, them(), "now", "build")), []);
  assert.deepEqual(search(judge(), "build", thin), ["kid for oldR"]);
  // Also for a team that builds; its rule on tight ends stays.
  const builds = theirs => names(P.between({ slots: [...slots, "TE"], mine: thin, theirs, goal: "build", theirGoal: "build", config, judge: judge() }));
  assert.deepEqual(builds(them()), ["kid for oldR"]);
  const tight = elite => team(2, [...them().pieces.filter(p => p.id !== "oldR"), piece("te", "TE", 200, 16, 0, { elite })]);
  assert.deepEqual([builds(tight(false)), builds(tight(true))], [[], ["kid for te"]]);
});

// ---- Long injuries (INJURY-TRADES.1) ----

// He is hurt, in his prime next season and worth 200. They win now and lose nothing today
// without him; I build, and my old receiver of the same value still scores.
const hurtOne = (position, extra = {}) => piece("him", position, 200, 18, 5, { out: true, keeps: true, hurt: true, ...extra });
const builder = (rating = 1) => team(1, [piece("q", "QB", 900, 20), piece("r", "RB", 30, 5), piece("w", "WR", 30, 8), piece("vet", "WR", 200, 16, rating)]);
const contender = him => team(2, [piece("q2", "QB", 3000, 18), piece("r2", "RB", 30, 5), piece("w2", "WR", 30, 9), him]);
const swap = (him, mine = builder(5), goal = "build", theirGoal = "now") => run(mine, contender(him), goal, theirGoal).filter(idea => idea.sends.some(p => p.id === "vet") && idea.gets.some(p => p.id === "him"));

test("a team that builds takes a hurt player in his prime for equal value, at any position", () => {
  for (const position of ["QB", "RB", "WR", "TE"]) {
    const [idea] = swap(hurtOne(position));
    assert.ok(idea, position);
    assert.equal(idea.prime, 0);
    assert.equal(idea.hurt.id, "him");
    assert.ok(idea.theirLineup >= 1 && idea.lineup < 0);
    // Healthy, he would have to bring future value, and a back or a tight end is not wanted.
    assert.deepEqual(swap(hurtOne(position, { hurt: false })), [], position);
  }
});

test("about equal: it may cost a building team half the usual gain, not more", () => {
  const costs = value => swap(hurtOne("WR", { value, points: value }), builder(5)).length;
  assert.equal(P.PRIME_GAIN * P.HURT_LEAST, -50);
  assert.equal(P.gain("build", -9, -50, 1, true), 1);
  assert.equal(P.gain("build", -9, -51, 1, true), null);
  assert.equal(P.gain("build", -9, 250, 1, true), 2.5);
  assert.equal(P.gain("build", -9, 0), null);
  assert.equal(costs(190), 1);
  // Only a team that builds: on Both and on Win now the usual gain is asked for.
  assert.equal(P.gain("now", -1, 500, 1, true), null);
  assert.equal(P.gain("both", -5, 0, 1, true), null);
  assert.deepEqual(swap(hurtOne("WR"), builder(5), "both"), []);
});

test("the hurt player has to be what the trade is about", () => {
  const big = piece("big", "WR", 300, 10), small = hurtOne("WR", { value: 100, points: 100 });
  assert.equal(P.hurtOf([small]), small);
  assert.equal(P.hurtOf([big, small]), null);
  assert.equal(P.hurtOf([big]), null);
});

test("his points need not be known while both teams go by this season", () => {
  const him = hurtOne("WR", { average: null });
  assert.equal(swap(him).length, 1);
  const later = { ...contender({ ...him, next: null }), next: true };
  assert.deepEqual(P.between({ slots, mine: builder(5), theirs: later, goal: "build", theirGoal: "now", config }).filter(idea => idea.gets.some(p => p.id === "him")), []);
  assert.equal(P.played(piece("rookie", "WR", 200, null), true), false);
});

test("the other way around: I win now and send my hurt starter, ranked by my own points", () => {
  const mine = team(1, [piece("q", "QB", 900, 20), piece("r", "RB", 30, 5), piece("w", "WR", 30, 8), hurtOne("RB")]);
  const theirs = team(2, [piece("q2", "QB", 3000, 18), piece("r2", "RB", 30, 5), piece("w2", "WR", 30, 9), piece("good", "WR", 200, 17), piece("better", "WR", 205, 19)]);
  const found = P.between({ slots, mine, theirs, goal: "now", theirGoal: "build", config, focus: { send: p => p.id === "him" }, rate: idea => idea.lineup });
  assert.equal(names(found)[0], "him for better");
  assert.equal(found[0].score, found[0].lineup);
  assert.equal(found[0].hurt.id, "him");
  // Who is out adds nothing today, so sending him costs nothing.
  assert.equal(P.bundles([hurtOne("RB")])[0].average, 0);
});

test("a general search finds the other trades as before, and one for a hurt player after them", () => {
  const healthy = [piece("q2", "QB", 3000, 18), piece("r2", "RB", 30, 5), piece("w2", "WR", 30, 9), piece("kid", "WR", 320, 2)];
  const mine = () => team(1, [piece("q", "QB", 900, 20), piece("r", "RB", 30, 5), piece("w", "WR", 30, 8), piece("vet", "WR", 300, 16, 1), piece("vet2", "WR", 200, 14, 5), piece("vet3", "WR", 150, 13, 5)]);
  const ill = (id, value) => piece(id, "WR", value, 18, 5, { out: true, keeps: true, hurt: true });
  const before = names(run(mine(), team(2, healthy), "build", "now"));
  const found = run(mine(), team(2, [...healthy, ill("h1", 205), ill("h2", 155)]), "build", "now");
  assert.ok(before.length);
  assert.deepEqual(names(found.filter(idea => !idea.hurt)), before);
  assert.deepEqual(found.map(idea => Boolean(idea.hurt)), [...before.map(() => false), true]);
  // Asked for, he comes with as many trades as anybody.
  const ranked = P.rank([{ id: "hurt", ideas: [{ score: 9, hurt: {} }] }, { id: "low", ideas: [{ score: 1 }] }, { id: "high", ideas: [{ score: 2 }] }]);
  assert.deepEqual(ranked.map(partner => partner.id), ["high", "low", "hurt"]);
});
