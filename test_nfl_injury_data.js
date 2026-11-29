
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");

const {
  matchInjuryPlayer
} = require("./nfl_injury_matching.js");

const data = JSON.parse(
  fs.readFileSync(
    "./nfl_injuries_combined.json",
    "utf8"
  )
);

test("NFL injury JSON has valid structure", () => {
  assert.ok(Array.isArray(data.teams));
  assert.equal(data.coverage.total_nfl_teams, 32);
  assert.equal(data.coverage.teams_with_data, 32);
  assert.equal(data.coverage.total_players, 350);
});

test("every team has a unique abbreviation", () => {
  const codes = data.teams.map(t => t.team);

  assert.equal(
    new Set(codes).size,
    codes.length
  );

  assert.equal(codes.length, 32);
});

test("all player records have required fields", () => {
  for (const team of data.teams) {
    assert.ok(Array.isArray(team.players));

    for (const player of team.players) {
      assert.ok(player.player);
      assert.ok(player.position);
      assert.ok(
        player.practice &&
        typeof player.practice === "object"
      );
    }
  }
});

test("matching module recognizes a real record", () => {
  const team = data.teams.find(
    t => t.team === "ARI"
  );

  const player = team.players.find(
    p => p.player === "Budda Baker"
  );

  assert.ok(player);

  const result = matchInjuryPlayer({
    name: "Budda Baker",
    team: "ARI",
    position: "S"
  }, data.teams);

  assert.equal(
    result?.player?.player,
    "Budda Baker"
  );

  assert.equal(
    result?.player?.practice?.wednesday?.status,
    "DNP"
  );
});

test("wrong team cannot match real record", () => {
  const result = matchInjuryPlayer({
    name: "Budda Baker",
    team: "DAL",
    position: "S"
  }, data.teams);

  assert.equal(result, null);
});
