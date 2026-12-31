"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { TEAM_COLORS, teamColors, peers, shortName, goalText } = require("./player_card.js");
const card = require("./player_card.js");

const channels = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
const light = rgb => rgb.map(value => value / 255).map(value => value <= .03928 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
  .reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => (Math.max(light(a), light(b)) + .05) / (Math.min(light(a), light(b)) + .05);

test("every NFL team of the app has its colors", () => {
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const teams = [...app.match(/const NFL_TEAMS = new Set\(\[([^\]]+)\]/)[1].matchAll(/"([A-Z]+)"/g)].map(match => match[1]);
  assert.equal(teams.length, 32);
  assert.deepEqual(Object.keys(TEAM_COLORS).sort(), teams.sort());
});

test("what is written on a team's color can be read", () => {
  for (const team of [...Object.keys(TEAM_COLORS), "FA"]) {
    const { field, trim } = teamColors(team), back = channels(field);
    assert.match(field + trim, /^(#[0-9a-f]{6}){2}$/);
    assert.ok(contrast([255, 255, 255], back) >= 4.5, `${team} white`);
    // The smaller words: 45% of the trim in white, as in player_card.css.
    assert.ok(contrast(channels(trim).map(value => value * .45 + 255 * .55), back) >= 4.5, `${team} tint`);
    assert.ok(contrast(channels(trim), back) >= 2, `${team} frame`);
  }
});

test("a player without a team, and names from the page's own objects, get the neutral card", () => {
  for (const team of ["", null, undefined, "FA", "toString", "__proto__"]) assert.deepEqual(teamColors(team), { field: "#2b3240", trim: "#8b95a7" });
});

test("the card's styles, scripts and typeface are part of the site", () => {
  const { preparePages } = require("./prepare_command_center_pages.js");
  const temporary = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "player-card-"));
  try {
    const files = preparePages(__dirname, path.join(temporary, "site"));
    const fonts = [...fs.readFileSync(path.join(__dirname, "player_card.css"), "utf8").matchAll(/url\("([^"]+)"\)/g)].map(match => match[1]);
    assert.equal(fonts.length, 2);
    for (const name of ["player_card.css", "player_card.js", "player_card_view.js", "fonts/OFL.txt", ...fonts]) assert.ok(files.includes(name), name);
  } finally { fs.rmSync(temporary, { recursive: true, force: true }); }
});

const rowsOf = list => list.map(([id, position, points], i) => ({ id, position, points, overall: i + 1 }));
const ids = list => list.map(row => row.id);

test("players at about his price: his position with him in it, the others beside it", () => {
  const rows = rowsOf([["far", "WR", 900], ["w1", "WR", 120], ["q1", "QB", 118], ["p1", "PICK", 112], ["w2", "WR", 110], ["me", "WR", 100], ["p2", "PICK", 99],
    ["r1", "RB", 97], ["w3", "WR", 90], ["t1", "TE", 80], ["w4", "WR", 60], ["zero", "WR", 0], ["zeroRb", "RB", 0]]);
  const { same, others } = peers(rows, "me");
  // 60 and 900 are too far off; nobody at waiver level.
  assert.deepEqual(ids(same), ["w1", "w2", "me", "w3"]);
  // Only the closest pick.
  assert.deepEqual(ids(others), ["q1", "p2", "r1", "t1"]);
});

test("the best player still gets the two closest, and never more than six and seven", () => {
  assert.deepEqual(ids(peers(rowsOf([["me", "QB", 1000], ["a", "QB", 600], ["b", "QB", 500], ["c", "QB", 400], ["r", "RB", 300]]), "me").same), ["me", "a", "b"]);
  const many = rowsOf([["me", "WR", 300], ...Array.from({ length: 40 }, (_, i) => [`x${i}`, i % 2 ? "WR" : "RB", 299 - i])]);
  assert.equal(peers(many, "me").same.length, 7);
  assert.equal(peers(many, "me").others.length, 7);
});

test("no prices to compare without a value above waiver level", () => {
  const rows = rowsOf([["a", "WR", 20], ["me", "WR", 0]]);
  for (const id of ["me", "nobody"]) assert.deepEqual(peers(rows, id), { same: [], others: [] });
  assert.deepEqual(peers([], "me"), { same: [], others: [] });
});

test("short names keep suffixes, and picks read as people say them", () => {
  const short = (name, position = "WR") => shortName({ name, position });
  assert.deepEqual(["Chris Olave", "Luther Burden III", "Amon-Ra St. Brown", "Cher"].map(name => short(name)), ["C. Olave", "L. Burden III", "A. St. Brown", "Cher"]);
  assert.deepEqual(["2027 early 1st", "2028 1st", "2027 2nd"].map(name => short(name, "PICK")), ["Early 2027 1st", "2028 1st", "2027 2nd"]);
});

test("goals in words, always with the season they are for", () => {
  assert.deepEqual([goalText("now", 2026), goalText("now", "2027"), goalText("build", "2027"), goalText("both", 2026), goalText("", 2026)], ["Win in 2026", "Win in 2027", "Build for 2028", "2026 and 2027", ""]);
});

// ---- Weeks off ----

// Two teams a game; `off` names a team's weeks without one.
const season = (off, weeks = 18) => Array.from({ length: weeks }, (_, i) => i + 1).flatMap(week => {
  const teams = Object.keys(off).filter(team => !off[team].includes(week));
  return teams.map(team => ({ week, home: team, away: `${team}-rival` }));
});

test("a team's week off comes from the season's schedule, and only when there is exactly one", () => {
  const byes = card.byeWeeks(season({ KC: [5], PIT: [9], NYJ: [], BUF: [7, 11] }));
  assert.equal(byes.get("KC"), 5);
  assert.equal(byes.get("PIT"), 9);
  assert.equal(byes.has("NYJ"), false);
  assert.equal(byes.has("BUF"), false);
  assert.equal(card.byeWeeks([]).size, 0);
  assert.equal(card.byeWeeks(season({ KC: [5] }, 10)).size, 0, "half a schedule says nothing");
});

test("his week off is the one of the team he was on then", () => {
  const byes = new Map([["KC", 5], ["PIT", 9], ["LV", 13]]);
  const of = (teams, team) => card.byesOf({ byes, teams, team });
  const weeks = (n, team, out = []) => Array.from({ length: n }, (_, i) => out.includes(i + 1) ? null : team);
  assert.deepEqual(of(weeks(16, "KC", [5]), "KC"), [5]);
  assert.deepEqual(of(weeks(16, "KC", [5, 6]), "KC"), [5], "hurt after it");
  assert.deepEqual(of(weeks(3, "KC"), "KC"), [5], "still ahead");
  assert.deepEqual(of([], "KC"), [5], "before the season");
  // Traded after Week 5 to a team that is off in Week 9: two weeks off. Before Week 5, only the new team's.
  assert.deepEqual(of([...weeks(5, "KC", [5]), ...weeks(11, "PIT", [4])], "PIT"), [5, 9]);
  assert.deepEqual(of([...weeks(4, "KC"), ...weeks(12, "PIT", [5])], "PIT"), [9]);
  // From a team off later to one that was off already: none.
  assert.deepEqual(of([...weeks(6, "LV"), ...weeks(10, "KC")], "KC"), []);
  // Hurt since Week 7 and on another team today: nobody knows which team counts for the weeks since.
  assert.deepEqual(of([...weeks(6, "LV"), ...weeks(8, null, [1, 2, 3, 4, 5, 6, 7, 8])], "PIT"), []);
  assert.deepEqual(of(weeks(16, "KC", [5]), null), [5], "without a team today");
  assert.deepEqual(of([], null), []);
  assert.deepEqual(of(weeks(16, "NYJ", [5]), "NYJ"), [], "a team whose week off is not known");
});
