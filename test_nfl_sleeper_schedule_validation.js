"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  NFL_TEAMS,
  normalizeTeam,
  validateSleeperSchedule
} = require("./nfl_sleeper_schedule_validation.js");

const SEASON = 2026;

function schedule() {
  const teams = [...NFL_TEAMS];
  const games = [];

  for (let week = 1; week <= 18; week++) {
    const date = new Date(
      Date.UTC(SEASON, 8, 13 + (week - 1) * 7)
    ).toISOString().slice(0, 10);

    for (let index = 0; index < 16; index++) {
      if (
        (week === 5 && index < 8) ||
        (week === 6 && index >= 8)
      ) {
        continue;
      }

      games.push({
        game_id: `${SEASON}-${week}-${index}`,
        week,
        home: teams[index * 2],
        away: teams[index * 2 + 1],
        date,
        status: "pre_game"
      });
    }
  }

  return games;
}

function assertValid(
  candidate = schedule(),
  season = SEASON
) {
  const result = validateSleeperSchedule(
    candidate,
    season
  );

  assert.equal(
    result.valid,
    true,
    JSON.stringify(result.errors)
  );

  assert.equal(result.error_count, 0);
  assert.deepEqual(result.errors, []);
  assert.equal(result.game_count, 272);
  assert.ok(result.weekly_schedule);

  return result;
}

function assertInvalid(
  candidate,
  expectedCode,
  season = SEASON
) {
  const result = validateSleeperSchedule(
    candidate,
    season
  );

  assert.equal(result.valid, false);
  assert.equal(result.weekly_schedule, null);
  assert.ok(result.error_count > 0);

  assert.equal(
    result.error_count,
    result.errors.length
  );

  assert.ok(
    result.errors.some(
      error => error.code === expectedCode
    ),
    `Expected ${expectedCode}: ` +
      JSON.stringify(result.errors)
  );

  return result;
}

test("accepts complete 272-game regular-season schedule", () => {
  assertValid();
});

test("returns all eighteen regular-season weeks", () => {
  const result = assertValid();

  assert.equal(
    Object.keys(result.weekly_schedule).length,
    18
  );
});

test("accounts for all thirty-two teams every week", () => {
  const result = assertValid();

  for (const weekly of Object.values(
    result.weekly_schedule
  )) {
    assert.equal(
      weekly.active_teams.length +
        weekly.bye_teams.length,
      32
    );

    assert.equal(
      weekly.active_teams.length,
      weekly.game_count * 2
    );

    assert.equal(
      new Set([
        ...weekly.active_teams,
        ...weekly.bye_teams
      ]).size,
      32
    );
  }
});

test("derives expected bye teams from complete season", () => {
  const result = assertValid();

  assert.deepEqual(
    result.weekly_schedule[5].bye_teams,
    NFL_TEAMS.slice(0, 16)
  );

  assert.deepEqual(
    result.weekly_schedule[6].bye_teams,
    NFL_TEAMS.slice(16)
  );
});

test("assigns exactly one bye week to every team", () => {
  const result = assertValid();

  for (const team of NFL_TEAMS) {
    const byeWeeks = Object.values(
      result.weekly_schedule
    ).filter(
      weekly => weekly.bye_teams.includes(team)
    );

    assert.equal(byeWeeks.length, 1);
  }
});

test("returns no bye teams for full sixteen-game week", () => {
  const result = assertValid();

  assert.equal(
    result.weekly_schedule[1].game_count,
    16
  );

  assert.deepEqual(
    result.weekly_schedule[1].bye_teams,
    []
  );
});

test("rejects schedule with missing game", () => {
  const candidate = schedule();

  candidate.pop();

  assertInvalid(
    candidate,
    "INVALID_SEASON_GAME_COUNT"
  );
});

test("rejects schedule with additional game", () => {
  const candidate = schedule();

  candidate.push({
    ...candidate[0],
    game_id: "additional-game"
  });

  assertInvalid(
    candidate,
    "INVALID_SEASON_GAME_COUNT"
  );
});

test("rejects duplicate game identifiers", () => {
  const candidate = schedule();

  candidate[1].game_id =
    candidate[0].game_id;

  assertInvalid(
    candidate,
    "DUPLICATE_GAME_ID"
  );
});

test("rejects missing game identifier", () => {
  const candidate = schedule();

  delete candidate[0].game_id;

  assertInvalid(
    candidate,
    "INVALID_GAME_ID"
  );
});

test("rejects blank game identifier", () => {
  const candidate = schedule();

  candidate[0].game_id = "   ";

  assertInvalid(
    candidate,
    "INVALID_GAME_ID"
  );
});

test("rejects unknown home team", () => {
  const candidate = schedule();

  candidate[0].home = "UNKNOWN";

  assertInvalid(
    candidate,
    "UNKNOWN_HOME_TEAM"
  );
});

test("rejects unknown away team", () => {
  const candidate = schedule();

  candidate[0].away = "UNKNOWN";

  assertInvalid(
    candidate,
    "UNKNOWN_AWAY_TEAM"
  );
});

test("rejects game with identical home and away teams", () => {
  const candidate = schedule();

  candidate[0].away =
    candidate[0].home;

  assertInvalid(
    candidate,
    "IDENTICAL_GAME_TEAMS"
  );
});

test("rejects duplicate weekly team appearances", () => {
  const candidate = schedule();

  candidate[1].home =
    candidate[0].home;

  assertInvalid(
    candidate,
    "DUPLICATE_WEEKLY_TEAM"
  );
});

test("rejects regular-season week zero", () => {
  const candidate = schedule();

  candidate[0].week = 0;

  assertInvalid(
    candidate,
    "INVALID_GAME_WEEK"
  );
});

test("rejects regular-season week nineteen", () => {
  const candidate = schedule();

  candidate[0].week = 19;

  assertInvalid(
    candidate,
    "INVALID_GAME_WEEK"
  );
});

test("rejects nonnumeric reporting week", () => {
  const candidate = schedule();

  candidate[0].week = "1";

  assertInvalid(
    candidate,
    "INVALID_GAME_WEEK"
  );
});

test("rejects missing reporting week", () => {
  const candidate = schedule().filter(
    game => game.week !== 13
  );

  assertInvalid(
    candidate,
    "MISSING_SCHEDULE_WEEK"
  );
});

test("rejects incorrect team game count", () => {
  const candidate = schedule();

  candidate.pop();

  assertInvalid(
    candidate,
    "INVALID_TEAM_GAME_COUNT"
  );
});

test("rejects incorrect team bye count", () => {
  const candidate = schedule();

  candidate.pop();

  assertInvalid(
    candidate,
    "INVALID_TEAM_BYE_COUNT"
  );
});

test("rejects missing game date", () => {
  const candidate = schedule();

  delete candidate[0].date;

  assertInvalid(
    candidate,
    "INVALID_GAME_DATE"
  );
});

test("rejects impossible calendar date", () => {
  const candidate = schedule();

  candidate[0].date = "2026-09-31";

  assertInvalid(
    candidate,
    "INVALID_GAME_DATE"
  );
});

test("rejects game date outside expected season", () => {
  const candidate = schedule();

  candidate[0].date = "2025-09-13";

  assertInvalid(
    candidate,
    "INVALID_GAME_DATE"
  );
});

test("accepts January games in following calendar year", () => {
  const candidate = schedule();

  const result = assertValid(candidate);

  assert.ok(
    result.weekly_schedule[18].games.every(
      game => game.date.startsWith("2027-01")
    )
  );
});

test("rejects missing game status", () => {
  const candidate = schedule();

  delete candidate[0].status;

  assertInvalid(
    candidate,
    "INVALID_GAME_STATUS"
  );
});

test("normalizes supported NFL team aliases", () => {
  assert.equal(normalizeTeam("LA"), "LAR");
  assert.equal(normalizeTeam("LAR"), "LAR");
  assert.equal(normalizeTeam("JAC"), "JAX");
  assert.equal(normalizeTeam("WSH"), "WAS");
});

test("normalizes lowercase teams and whitespace", () => {
  assert.equal(
    normalizeTeam(" sf "),
    "SF"
  );
});

test("rejects unknown or invalid team aliases", () => {
  for (const value of [
    "UNKNOWN",
    "",
    null,
    undefined,
    123,
    "constructor"
  ]) {
    assert.equal(
      normalizeTeam(value),
      null
    );
  }
});

test("accepts equivalent team aliases in full schedule", () => {
  const aliases = {
    LAR: "LA",
    JAX: "JAC",
    WAS: "WSH"
  };

  const candidate = schedule().map(game => ({
    ...game,
    home: aliases[game.home] || game.home,
    away: aliases[game.away] || game.away
  }));

  assertValid(candidate);
});

test("rejects nonarray schedule input", () => {
  for (const candidate of [
    null,
    undefined,
    {},
    "invalid"
  ]) {
    assertInvalid(
      candidate,
      "INVALID_SLEEPER_SCHEDULE"
    );
  }
});

test("rejects malformed game records", () => {
  const candidate = schedule();

  candidate[0] = null;

  assertInvalid(
    candidate,
    "INVALID_SCHEDULE_GAME"
  );
});

test("rejects unsupported season format", () => {
  assertInvalid(
    schedule(),
    "INVALID_SCHEDULE_SEASON",
    2020
  );
});

test("rejects invalid season argument", () => {
  assertInvalid(
    schedule(),
    "INVALID_SCHEDULE_SEASON",
    "2026"
  );
});

test("withholds weekly schedule when validation fails", () => {
  const candidate = schedule();

  candidate[0].game_id =
    candidate[1].game_id;

  const result = assertInvalid(
    candidate,
    "DUPLICATE_GAME_ID"
  );

  assert.equal(
    result.weekly_schedule,
    null
  );
});

test("returns deterministic weekly schedule ordering", () => {
  const candidate = schedule();

  const first = assertValid(candidate);
  const second = assertValid(
    [...candidate].reverse()
  );

  assert.deepEqual(
    first.weekly_schedule,
    second.weekly_schedule
  );
});

test("does not modify original Sleeper schedule", () => {
  const candidate = schedule();

  const original = JSON.parse(
    JSON.stringify(candidate)
  );

  assertValid(candidate);

  assert.deepEqual(candidate, original);
});

test("does not retain errors between evaluations", () => {
  const candidate = schedule();

  candidate.pop();

  assertInvalid(
    candidate,
    "INVALID_SEASON_GAME_COUNT"
  );

  assertValid();
});
