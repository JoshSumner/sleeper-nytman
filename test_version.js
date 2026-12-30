"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { isNext, problem } = require("./check_version.js");
const version = require("./version.js");

test("the version is the newest line of VERSIONS.md, and every line follows the one below", () => {
  const listed = [...fs.readFileSync(`${__dirname}/VERSIONS.md`, "utf8").matchAll(/^\| (\d+\.\d+\.\d+) \|/gm)].map(match => match[1]);
  assert.equal(listed[0], version);
  assert.equal(listed.at(-1), "1.0.0");
  listed.slice(0, -1).forEach((entry, i) => assert.ok(isNext(listed[i + 1], entry), `${listed[i + 1]} -> ${entry}`));
});

test("a version goes up by one season, feature or fix", () => {
  for (const next of ["1.57.4", "1.58.0", "2.0.0"]) assert.ok(isNext("1.57.3", next), next);
  for (const wrong of ["1.57.3", "1.57.5", "1.58.1", "1.59.0", "2.58.0", "1.56.0", "v1.57.4", "1.57"]) assert.ok(!isNext("1.57.3", wrong), wrong);
});

test("a changed site needs a new version; data, tests and documents don't", () => {
  const served = ["app.js", "version.js", "player_market_values.json", "help/teams.html"];
  const check = (now, ...changed) => problem({ before: "1.2.3", now, changed, served });
  assert.match(check("1.2.3", "app.js"), /Raise it/);
  assert.match(check("1.2.3", "help/teams.html"), /help\/teams\.html/);
  assert.equal(check("1.2.3", "player_market_values.json", "test_x.js", "README.md"), "");
  assert.equal(check("1.2.4", "app.js", "version.js"), "");
  assert.match(check("1.4.0", "app.js"), /not the next version/);
  assert.match(check("1.2", "app.js"), /no valid version/);
  assert.equal(problem({ before: null, now: "1.0.0", changed: ["app.js"], served }), "");
});

test("only version.js holds the version", () => {
  const page = fs.readFileSync(`${__dirname}/index.html`, "utf8");
  assert.match(page, /<title>Sleeper Command Center<\/title>\s*<script src="version\.js"><\/script>/);
  assert.doesNotMatch(page, /v\d+\.\d+\.\d+/);
});
