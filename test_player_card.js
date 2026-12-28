"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { TEAM_COLORS, teamColors } = require("./player_card.js");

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
