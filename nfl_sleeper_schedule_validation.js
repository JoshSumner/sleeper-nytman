"use strict";

(function () {

/*
 * Sleeper NFL regular-season schedule validation.
 *
 * Validates full-season schedule completeness before
 * deriving weekly matchups and bye teams.
 *
 * Supports the current 32-team, 17-game, 18-week format.
 *
 * Does not fetch data, modify snapshots or authorize
 * publication.
 */

const NFL_TEAMS = Object.freeze([
  "ARI", "ATL", "BAL", "BUF",
  "CAR", "CHI", "CIN", "CLE",
  "DAL", "DEN", "DET", "GB",
  "HOU", "IND", "JAX", "KC",
  "LAC", "LAR", "LV", "MIA",
  "MIN", "NE", "NO", "NYG",
  "NYJ", "PHI", "PIT", "SEA",
  "SF", "TB", "TEN", "WAS"
]);

const TEAM_ALIASES = Object.freeze({
  LA: "LAR",
  JAC: "JAX",
  WSH: "WAS"
});

function normalizeTeam(value) {
  if (typeof value !== "string") {
    return null;
  }

  const team = value.trim().toUpperCase();

  const normalized = Object.hasOwn(
    TEAM_ALIASES,
    team
  )
    ? TEAM_ALIASES[team]
    : team;

  return NFL_TEAMS.includes(normalized)
    ? normalized
    : null;
}

function validGameDate(value, season) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const timestamp = Date.parse(
    `${value}T00:00:00.000Z`
  );

  if (!Number.isFinite(timestamp)) {
    return false;
  }

  if (
    new Date(timestamp)
      .toISOString()
      .slice(0, 10) !== value
  ) {
    return false;
  }

  const earliest = `${season}-09-01`;
  const latest = `${season + 1}-01-31`;

  return value >= earliest && value <= latest;
}

function validateSleeperSchedule(
  schedule,
  season
) {
  const errors = [];

  function addError(code, path, message) {
    errors.push({
      code,
      path,
      message
    });
  }

  function result(weeklySchedule = null) {
    return {
      valid: errors.length === 0,
      error_count: errors.length,
      errors,
      season,
      game_count: Array.isArray(schedule)
        ? schedule.length
        : 0,
      weekly_schedule:
        errors.length === 0
          ? weeklySchedule
          : null
    };
  }

  if (
    !Number.isInteger(season) ||
    season < 2021 ||
    season > 9998
  ) {
    addError(
      "INVALID_SCHEDULE_SEASON",
      "season",
      "Expected a season using the current NFL schedule format"
    );

    return result();
  }

  if (!Array.isArray(schedule)) {
    addError(
      "INVALID_SLEEPER_SCHEDULE",
      "schedule",
      "Sleeper schedule must be an array"
    );

    return result();
  }

  if (schedule.length !== 272) {
    addError(
      "INVALID_SEASON_GAME_COUNT",
      "schedule",
      `Expected 272 games; received ${schedule.length}`
    );
  }

  const gameIds = new Set();

  const teamGameCounts = new Map(
    NFL_TEAMS.map(team => [team, 0])
  );

  const weeks = new Map(
    Array.from(
      { length: 18 },
      (_, index) => [
        index + 1,
        {
          games: [],
          teams: new Set()
        }
      ]
    )
  );

  for (const [index, game] of schedule.entries()) {
    const path = `schedule[${index}]`;

    if (
      !game ||
      typeof game !== "object" ||
      Array.isArray(game)
    ) {
      addError(
        "INVALID_SCHEDULE_GAME",
        path,
        "Game must be an object"
      );

      continue;
    }

    const home = normalizeTeam(game.home);
    const away = normalizeTeam(game.away);

    const gameId =
      typeof game.game_id === "string"
        ? game.game_id.trim()
        : "";

    const validWeek =
      Number.isInteger(game.week) &&
      weeks.has(game.week);

    const validDate = validGameDate(
      game.date,
      season
    );

    if (!gameId) {
      addError(
        "INVALID_GAME_ID",
        `${path}.game_id`,
        "Game ID must be a nonempty string"
      );
    } else if (gameIds.has(gameId)) {
      addError(
        "DUPLICATE_GAME_ID",
        `${path}.game_id`,
        `Duplicate game ID: ${gameId}`
      );
    } else {
      gameIds.add(gameId);
    }

    if (!validWeek) {
      addError(
        "INVALID_GAME_WEEK",
        `${path}.week`,
        "Regular-season week must be between 1 and 18"
      );
    }

    if (!home) {
      addError(
        "UNKNOWN_HOME_TEAM",
        `${path}.home`,
        "Unrecognized NFL home team"
      );
    }

    if (!away) {
      addError(
        "UNKNOWN_AWAY_TEAM",
        `${path}.away`,
        "Unrecognized NFL away team"
      );
    }

    if (home && away && home === away) {
      addError(
        "IDENTICAL_GAME_TEAMS",
        path,
        "Home and away teams cannot be identical"
      );
    }

    if (!validDate) {
      addError(
        "INVALID_GAME_DATE",
        `${path}.date`,
        "Game date is invalid or outside the expected season"
      );
    }

    if (
      typeof game.status !== "string" ||
      !game.status.trim()
    ) {
      addError(
        "INVALID_GAME_STATUS",
        `${path}.status`,
        "Game status must be a nonempty string"
      );
    }

    if (
      !validWeek ||
      !home ||
      !away ||
      home === away
    ) {
      continue;
    }

    const weekly = weeks.get(game.week);

    for (const team of [home, away]) {
      if (weekly.teams.has(team)) {
        addError(
          "DUPLICATE_WEEKLY_TEAM",
          path,
          `${team} appears multiple times in week ${game.week}`
        );
      }

      weekly.teams.add(team);

      teamGameCounts.set(
        team,
        teamGameCounts.get(team) + 1
      );
    }

    weekly.games.push({
      game_id: gameId,
      week: game.week,
      home,
      away,
      date: game.date,
      status: game.status
    });
  }

  for (const team of NFL_TEAMS) {
    const gameCount = teamGameCounts.get(team);

    if (gameCount !== 17) {
      addError(
        "INVALID_TEAM_GAME_COUNT",
        `teams.${team}`,
        `${team} must have 17 games; received ${gameCount}`
      );
    }

    const byeWeeks = [...weeks.entries()]
      .filter(
        ([, weekly]) => !weekly.teams.has(team)
      )
      .map(([week]) => week);

    if (byeWeeks.length !== 1) {
      addError(
        "INVALID_TEAM_BYE_COUNT",
        `teams.${team}`,
        `${team} must have exactly one bye week`
      );
    }
  }

  const weeklySchedule = {};

  for (const [week, weekly] of weeks) {
    if (weekly.games.length === 0) {
      addError(
        "MISSING_SCHEDULE_WEEK",
        `weeks.${week}`,
        `No games available for week ${week}`
      );
    }

    const byeTeams = NFL_TEAMS.filter(
      team => !weekly.teams.has(team)
    );

    weeklySchedule[week] = {
      week,
      game_count: weekly.games.length,
      active_teams: [...weekly.teams].sort(),
      bye_teams: byeTeams,
      games: weekly.games.sort(
        (left, right) =>
          left.game_id.localeCompare(right.game_id)
      )
    };
  }

  return result(weeklySchedule);
}

const api = {
  NFL_TEAMS,
  normalizeTeam,
  validateSleeperSchedule
};

if (typeof module === "object" && module.exports) {
  module.exports = api;
} else {
  globalThis.NFL_SleeperScheduleValidation = api;
}
})();
