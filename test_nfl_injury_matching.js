
/*
 * NFL Injury Player Matching — Standalone Tests
 * No browser access or live API calls required.
 */

const assert = require("node:assert/strict");
const test = require("node:test");

function normalizeName(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.\-']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function matchInjuryPlayer(sleeper, teams) {
  if (!sleeper || !Array.isArray(teams)) {
    return null;
  }

  const name = normalizeName(sleeper.name);
  const team = String(sleeper.team || "").toUpperCase();
  const position = String(
    sleeper.position || ""
  ).toUpperCase();

  if (!name || !team || !position) {
    return null;
  }

  const matchingTeams = teams.filter(
    entry => entry.team === team
  );

  if (matchingTeams.length !== 1) {
    return null;
  }

  const candidates = (
    matchingTeams[0].players || []
  ).filter(player =>
    normalizeName(player.player) === name &&
    String(player.position || "").toUpperCase()
      === position
  );

  return candidates.length === 1
    ? candidates[0]
    : null;
}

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

  assert.equal(result?.injury, "Ankle");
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
