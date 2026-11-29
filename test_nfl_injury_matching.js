
const assert = require("node:assert/strict");
const test = require("node:test");

const {
  normalizeName,
  matchInjuryPlayer
} = require("./nfl_injury_matching.js");

test("matches exact player identity", () => {
  const teams = [{
    team: "SF",
    players: [{
      player: "Example Receiver",
      position: "WR",
      injury: "Ankle"
    }]
  }];

  const result = matchInjuryPlayer({
    name: "Example Receiver",
    team: "SF",
    position: "WR"
  }, teams);

  assert.equal(result?.player?.injury, "Ankle");
});

test("rejects wrong NFL team", () => {
  const teams = [{
    team: "SF",
    players: [{
      player: "Example Receiver",
      position: "WR"
    }]
  }];

  const result = matchInjuryPlayer({
    name: "Example Receiver",
    team: "DAL",
    position: "WR"
  }, teams);

  assert.equal(result, null);
});

test("rejects ambiguous player records", () => {
  const duplicate = {
    player: "Example Receiver",
    position: "WR"
  };

  const result = matchInjuryPlayer({
    name: "Example Receiver",
    team: "SF",
    position: "WR"
  }, [{
    team: "SF",
    players: [duplicate, duplicate]
  }]);

  assert.equal(result, null);
});

test("normalizes punctuation", () => {
  assert.equal(
    normalizeName("D'Andre Swift"),
    normalizeName("D’Andre Swift")
  );
});
