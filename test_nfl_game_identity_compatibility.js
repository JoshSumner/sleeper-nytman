"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  canonicalGameId,
  buildGameIdentityCompatibility
} = require("./nfl_game_identity_compatibility.js");

const PERIOD = Object.freeze({
  season: 2026,
  week: 13,
  season_type: "REG"
});

function fixtures() {
  const previous = {
    ...PERIOD,

    games: [
      {
        game_id: "401873096",
        home_team: "LAR",
        away_team: "KC",
        kickoff: "2026-12-04T01:15:00Z",
        game_state: "LIVE"
      },
      {
        game_id: "401873095",
        home_team: "NYG",
        away_team: "SF",
        kickoff: "2026-12-06T18:00:00Z",
        game_state: "SCHEDULED"
      }
    ],

    events: [
      {
        player: "Example Player A",
        team: "LAR",
        game_id: "401873096",
        practice_date: "2026-11-30",
        status: "FP"
      },
      {
        player: "Example Player B",
        team: "SF",
        game_id: "401873095",
        practice_date: "2026-12-02",
        status: "DNP"
      },
      {
        player: "Example Player B",
        team: "SF",
        game_id: "401873095",
        practice_date: "2026-12-03",
        status: "LP"
      }
    ]
  };

  const sleeper = {
    ...PERIOD,

    source: "Sleeper",

    games: [
      {
        canonical_game_id: "2026:REG:13:KC:LAR",
        sleeper_game_id: "202611332",
        home_team: "LAR",
        away_team: "KC",
        game_date: "2026-12-03",
        kickoff: "2026-12-04T01:15:00.000Z",
        game_state: "FINAL",
        canceled: false
      },
      {
        canonical_game_id: "2026:REG:13:SF:NYG",
        sleeper_game_id: "202611323",
        home_team: "NYG",
        away_team: "SF",
        game_date: "2026-12-06",
        kickoff: "2026-12-06T18:00:00.000Z",
        game_state: "SCHEDULED",
        canceled: false
      }
    ]
  };

  return {
    previous,
    sleeper
  };
}

function evaluate(f) {
  return buildGameIdentityCompatibility(
    f.previous,
    f.sleeper
  );
}

function assertValid(f = fixtures()) {
  const result = evaluate(f);

  assert.equal(
    result.valid,
    true,
    JSON.stringify(result.errors)
  );

  assert.equal(result.error_count, 0);
  assert.deepEqual(result.errors, []);
  assert.ok(Array.isArray(result.games));
  assert.ok(Array.isArray(result.identities));

  return result;
}

function assertInvalid(f, code) {
  const result = evaluate(f);

  assert.equal(result.valid, false);
  assert.equal(result.games, null);
  assert.equal(result.identities, null);

  assert.equal(
    result.error_count,
    result.errors.length
  );

  assert.ok(
    result.errors.some(
      error => error.code === code
    ),
    `Expected ${code}: ` +
      JSON.stringify(result.errors)
  );

  return result;
}

test("creates provider-independent canonical game identity", () => {
  assert.equal(
    canonicalGameId(PERIOD, {
      home_team: "LAR",
      away_team: "KC"
    }),
    "2026:REG:13:KC:LAR"
  );
});

test("normalizes team aliases in canonical identity", () => {
  assert.equal(
    canonicalGameId(PERIOD, {
      home_team: "LA",
      away_team: "KC"
    }),
    "2026:REG:13:KC:LAR"
  );
});

test("rejects unknown teams in canonical identity", () => {
  assert.equal(
    canonicalGameId(PERIOD, {
      home_team: "UNKNOWN",
      away_team: "KC"
    }),
    null
  );
});

test("rejects identical teams in canonical identity", () => {
  assert.equal(
    canonicalGameId(PERIOD, {
      home_team: "KC",
      away_team: "KC"
    }),
    null
  );
});

test("rejects unsupported canonical reporting period", () => {
  assert.equal(
    canonicalGameId(
      {
        ...PERIOD,
        season_type: "POST"
      },
      {
        home_team: "LAR",
        away_team: "KC"
      }
    ),
    null
  );
});

test("accepts matching games with different provider IDs", () => {
  const result = assertValid();

  assert.equal(result.games.length, 2);
  assert.equal(result.identities.length, 2);
});

test("preserves existing operational game identifiers", () => {
  const result = assertValid();

  assert.deepEqual(
    result.games
      .map(game => game.game_id)
      .sort(),
    ["401873095", "401873096"]
  );
});

test("preserves Sleeper game identifiers", () => {
  const result = assertValid();

  assert.deepEqual(
    result.games
      .map(game => game.sleeper_game_id)
      .sort(),
    ["202611323", "202611332"]
  );
});

test("returns explicit legacy and canonical identity mapping", () => {
  const result = assertValid();

  const identity = result.identities.find(
    item =>
      item.sleeper_game_id === "202611332"
  );

  assert.deepEqual(identity, {
    canonical_game_id: "2026:REG:13:KC:LAR",
    operational_game_id: "401873096",
    sleeper_game_id: "202611332",
    legacy_game_id: "401873096"
  });
});

test("accepts equivalent kickoff timestamp representations", () => {
  const f = fixtures();

  f.previous.games[0].kickoff =
    "2026-12-03T19:15:00-06:00";

  assertValid(f);
});

test("accepts equivalent team abbreviations", () => {
  const f = fixtures();

  f.previous.games[0].home_team = "LA";

  assertValid(f);
});

test("preserves previously associated Sleeper identifier", () => {
  const f = fixtures();

  f.previous.games[0].sleeper_game_id =
    "202611332";

  assertValid(f);
});

test("does not assign legacy ID when operational ID is already Sleeper", () => {
  const f = fixtures();

  f.previous.games[0].game_id =
    "202611332";

  const result = assertValid(f);

  const identity = result.identities.find(
    item =>
      item.sleeper_game_id === "202611332"
  );

  assert.equal(
    identity.operational_game_id,
    "202611332"
  );

  assert.equal(
    identity.legacy_game_id,
    null
  );
});

test("uses updated Sleeper game state", () => {
  const result = assertValid();

  const game = result.games.find(
    item =>
      item.sleeper_game_id === "202611332"
  );

  assert.equal(game.game_state, "FINAL");
});

test("retains historical event references", () => {
  const f = fixtures();
  const result = assertValid(f);

  const operationalIds = new Set(
    result.games.map(game => game.game_id)
  );

  for (const event of f.previous.events) {
    assert.ok(
      operationalIds.has(event.game_id)
    );
  }

  assert.equal(f.previous.events.length, 3);
});

test("rejects missing previously scheduled game", () => {
  const f = fixtures();

  f.sleeper.games.pop();

  assertInvalid(
    f,
    "MISSING_PREVIOUS_GAME"
  );
});

test("rejects unexpected Sleeper matchup", () => {
  const f = fixtures();

  f.sleeper.games[0].away_team = "BUF";

  f.sleeper.games[0].canonical_game_id =
    "2026:REG:13:BUF:LAR";

  assertInvalid(
    f,
    "UNMAPPED_SLEEPER_GAME"
  );
});

test("rejects duplicate previous game identity", () => {
  const f = fixtures();

  f.previous.games.push({
    ...f.previous.games[0],
    game_id: "different-id"
  });

  assertInvalid(
    f,
    "DUPLICATE_PREVIOUS_GAME_IDENTITY"
  );
});

test("rejects duplicate previous game identifier", () => {
  const f = fixtures();

  f.previous.games[1].game_id =
    f.previous.games[0].game_id;

  assertInvalid(
    f,
    "DUPLICATE_PREVIOUS_GAME_IDENTITY"
  );
});

test("rejects duplicate Sleeper game identifier", () => {
  const f = fixtures();

  f.sleeper.games[1].sleeper_game_id =
    f.sleeper.games[0].sleeper_game_id;

  assertInvalid(
    f,
    "DUPLICATE_SLEEPER_GAME_IDENTITY"
  );
});

test("rejects duplicate Sleeper canonical identity", () => {
  const f = fixtures();

  f.sleeper.games.push({
    ...f.sleeper.games[0],
    sleeper_game_id: "different-id"
  });

  assertInvalid(
    f,
    "DUPLICATE_SLEEPER_GAME_IDENTITY"
  );
});

test("rejects invalid previous game identifier", () => {
  const f = fixtures();

  f.previous.games[0].game_id = "";

  assertInvalid(
    f,
    "INVALID_PREVIOUS_GAME_IDENTITY"
  );
});

test("rejects missing Sleeper game identifier", () => {
  const f = fixtures();

  delete f.sleeper.games[0].sleeper_game_id;

  assertInvalid(
    f,
    "INVALID_SLEEPER_GAME_IDENTITY"
  );
});

test("rejects inconsistent canonical game identity", () => {
  const f = fixtures();

  f.sleeper.games[0].canonical_game_id =
    "incorrect";

  assertInvalid(
    f,
    "INVALID_SLEEPER_GAME_IDENTITY"
  );
});

test("rejects changed kickoff pending verification", () => {
  const f = fixtures();

  f.sleeper.games[0].kickoff =
    "2026-12-04T02:15:00Z";

  assertInvalid(
    f,
    "IDENTITY_KICKOFF_MISMATCH"
  );
});
test("accepts verified later kickoff", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.sleeper.games[1].kickoff =
    "2026-12-06T21:25:00Z";

  const result = assertValid(f);

  const game = result.games.find(
    item =>
      item.sleeper_game_id === "202611323"
  );

  assert.equal(
    game.kickoff,
    "2026-12-06T21:25:00Z"
  );

  assert.equal(game.game_id, "401873095");
  assert.equal(game.sleeper_game_id, "202611323");
  assert.equal(result.games.length, 2);
});

test("accepts verified earlier kickoff", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.sleeper.games[1].kickoff =
    "2026-12-06T17:00:00Z";

  const result = assertValid(f);

  const game = result.games.find(
    item =>
      item.sleeper_game_id === "202611323"
  );

  assert.equal(
    game.kickoff,
    "2026-12-06T17:00:00Z"
  );

  assert.equal(game.game_id, "401873095");
});

test("accepts verified kickoff date change", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.sleeper.games[1].game_date =
    "2026-12-07";

  f.sleeper.games[1].kickoff =
    "2026-12-08T01:15:00Z";

  const result = assertValid(f);

  const game = result.games.find(
    item =>
      item.sleeper_game_id === "202611323"
  );

  assert.equal(game.game_date, "2026-12-07");

  assert.equal(
    game.kickoff,
    "2026-12-08T01:15:00Z"
  );

  assert.equal(game.game_id, "401873095");
});

test("preserves identity mapping during verified rescheduling", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.sleeper.games[1].kickoff =
    "2026-12-06T21:25:00Z";

  const result = assertValid(f);

  const identity = result.identities.find(
    item =>
      item.sleeper_game_id === "202611323"
  );

  assert.deepEqual(identity, {
    canonical_game_id: "2026:REG:13:SF:NYG",
    operational_game_id: "401873095",
    sleeper_game_id: "202611323",
    legacy_game_id: "401873095"
  });
});

test("preserves historical event references during rescheduling", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.sleeper.games[1].kickoff =
    "2026-12-06T21:25:00Z";

  const originalEvents = JSON.parse(
    JSON.stringify(f.previous.events)
  );

  const result = assertValid(f);

  const operationalIds = new Set(
    result.games.map(game => game.game_id)
  );

  for (const event of f.previous.events) {
    assert.ok(
      operationalIds.has(event.game_id)
    );
  }

  assert.deepEqual(
    f.previous.events,
    originalEvents
  );
});

test("rejects scheduled kickoff change without established Sleeper ID", () => {
  const f = fixtures();

  f.sleeper.games[1].kickoff =
    "2026-12-06T21:25:00Z";

  assertInvalid(
    f,
    "IDENTITY_KICKOFF_MISMATCH"
  );
});

test("rejects rescheduling with conflicting Sleeper ID", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "conflicting-id";

  f.sleeper.games[1].kickoff =
    "2026-12-06T21:25:00Z";

  assertInvalid(
    f,
    "CONFLICTING_SLEEPER_GAME_ID"
  );
});

test("rejects rescheduling when previous game has started", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.previous.games[1].game_state =
    "LIVE";

  f.sleeper.games[1].kickoff =
    "2026-12-06T21:25:00Z";

  assertInvalid(
    f,
    "IDENTITY_KICKOFF_MISMATCH"
  );
});

test("rejects rescheduling when current game has started", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.sleeper.games[1].game_state =
    "LIVE";

  f.sleeper.games[1].kickoff =
    "2026-12-06T21:25:00Z";

  assertInvalid(
    f,
    "IDENTITY_KICKOFF_MISMATCH"
  );
});

test("rejects invalid rescheduled kickoff with matching Sleeper ID", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.sleeper.games[1].kickoff =
    "invalid";

  assertInvalid(
    f,
    "IDENTITY_KICKOFF_MISMATCH"
  );
});

test("supports repeated collection after verified rescheduling", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.sleeper.games[1].kickoff =
    "2026-12-06T21:25:00Z";

  const first = assertValid(f);

  f.previous.games = JSON.parse(
    JSON.stringify(first.games)
  );

  const second = assertValid(f);

  assert.deepEqual(first, second);
});

test("does not modify inputs during verified rescheduling", () => {
  const f = fixtures();

  f.previous.games[1].sleeper_game_id =
    "202611323";

  f.sleeper.games[1].kickoff =
    "2026-12-06T21:25:00Z";

  const original = JSON.parse(
    JSON.stringify(f)
  );

  assertValid(f);

  assert.deepEqual(f, original);
});
test("rejects invalid kickoff timestamp", () => {
  const f = fixtures();

  f.previous.games[0].kickoff = "invalid";

  assertInvalid(
    f,
    "IDENTITY_KICKOFF_MISMATCH"
  );
});

test("rejects reporting week transition", () => {
  const f = fixtures();

  f.previous.week = 12;

  assertInvalid(
    f,
    "IDENTITY_PERIOD_MISMATCH"
  );
});

test("rejects reporting season mismatch", () => {
  const f = fixtures();

  f.previous.season = 2025;

  assertInvalid(
    f,
    "IDENTITY_PERIOD_MISMATCH"
  );
});

test("rejects conflicting previously associated Sleeper ID", () => {
  const f = fixtures();

  f.previous.games[0].sleeper_game_id =
    "conflicting-id";

  assertInvalid(
    f,
    "CONFLICTING_SLEEPER_GAME_ID"
  );
});

test("rejects missing previous snapshot", () => {
  const f = fixtures();

  f.previous = null;

  assertInvalid(
    f,
    "INVALID_PREVIOUS_SCHEDULE"
  );
});

test("rejects empty previous game schedule", () => {
  const f = fixtures();

  f.previous.games = [];

  assertInvalid(
    f,
    "INVALID_PREVIOUS_SCHEDULE"
  );
});

test("rejects missing Sleeper schedule", () => {
  const f = fixtures();

  f.sleeper = null;

  assertInvalid(
    f,
    "INVALID_SLEEPER_REFERENCE"
  );
});

test("rejects unexpected schedule source", () => {
  const f = fixtures();

  f.sleeper.source = "Unknown";

  assertInvalid(
    f,
    "INVALID_SLEEPER_REFERENCE"
  );
});

test("rejects empty Sleeper game schedule", () => {
  const f = fixtures();

  f.sleeper.games = [];

  assertInvalid(
    f,
    "INVALID_SLEEPER_REFERENCE"
  );
});

test("does not modify original schedule or historical events", () => {
  const f = fixtures();

  const original = JSON.parse(
    JSON.stringify(f)
  );

  assertValid(f);

  assert.deepEqual(f, original);
});

test("returns deterministic identity ordering", () => {
  const f = fixtures();

  const first = assertValid(f);

  f.previous.games.reverse();
  f.sleeper.games.reverse();

  const second = assertValid(f);

  assert.deepEqual(first, second);
});

test("supports repeated compatibility migration", () => {
  const f = fixtures();

  const first = assertValid(f);

  f.previous.games = first.games;

  const second = assertValid(f);

  assert.deepEqual(first, second);
});

test("does not retain errors between evaluations", () => {
  const f = fixtures();

  f.sleeper.games.pop();

  assertInvalid(
    f,
    "MISSING_PREVIOUS_GAME"
  );

  assertValid();
});
