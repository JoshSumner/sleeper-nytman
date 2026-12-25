"use strict";

(function () {

/*
 * Command Center Sleeper weekly schedule adapter.
 *
 * Reconciles the full-season schedule with weekly
 * game details and preserves optional enrichment.
 *
 * Regular season only.
 *
 * Does not fetch data, modify inputs, migrate legacy
 * game IDs or authorize publication.
 */

const {
  normalizeTeam,
  validateSleeperSchedule
} = typeof module === "object" && module.exports
  ? require("./nfl_sleeper_schedule_validation.js")
  : globalThis.NFL_SleeperScheduleValidation;

const easternDateFormatter = new Intl.DateTimeFormat(
  "en-US",
  {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }
);

function easternDate(timestamp) {
  const parts = Object.fromEntries(
    easternDateFormatter
      .formatToParts(new Date(timestamp))
      .map(part => [part.type, part.value])
  );

  return `${parts.year}-${parts.month}-${parts.day}`;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function optionalString(value) {
  return typeof value === "string" &&
    value.trim()
    ? value.trim()
    : null;
}

function optionalNumber(value) {
  return typeof value === "number" &&
    Number.isFinite(value)
    ? value
    : null;
}

function optionalObject(value) {
  return value &&
    typeof value === "object" &&
    !Array.isArray(value)
    ? clone(value)
    : null;
}

function normalizeGameState(game) {
  const metadata = game.metadata;

  for (const field of [
    "canceled",
    "has_started",
    "is_in_progress",
    "is_over"
  ]) {
    if (typeof metadata[field] !== "boolean") {
      return null;
    }
  }

  if (metadata.canceled) {
    return null;
  }

  if (
    game.status === "complete" &&
    metadata.is_over === true &&
    metadata.has_started === true &&
    metadata.is_in_progress === false &&
    ["closed", "complete"].includes(metadata.status)
  ) {
    return "FINAL";
  }

  if (
    game.status === "pre_game" &&
    metadata.has_started === false &&
    metadata.is_in_progress === false &&
    metadata.is_over === false &&
    ["scheduled", "created"].includes(metadata.status)
  ) {
    return "SCHEDULED";
  }

  if (
    ["in_game", "in_progress", "live"].includes(game.status) &&
    metadata.has_started === true &&
    metadata.is_in_progress === true &&
    metadata.is_over === false &&
    // Sleeper sends "in_game" for a few seconds at a time (seen 2026-12-25).
    ["inprogress", "in_progress", "in_game", "live", "halftime"]
      .includes(metadata.status)
  ) {
    return "LIVE";
  }

  return null;
}

function buildEnrichment(game) {
  const metadata = game.metadata;

  return {
    sleeper_game_id: game.game_id,

    provider_game_id:
      optionalString(game.provider_id),

    broadcast: {
      channel:
        optionalString(metadata.channel),

      event_name:
        optionalString(metadata.event_name)
    },

    venue: {
      stadium_details:
        optionalObject(metadata.stadium_details),

      latitude:
        optionalString(metadata.geo_lat),

      longitude:
        optionalString(metadata.geo_long)
    },

    weather: {
      description:
        optionalString(metadata.forecast_description),

      temperature_high:
        optionalNumber(metadata.forecast_temp_high),

      temperature_low:
        optionalNumber(metadata.forecast_temp_low),

      wind_speed:
        optionalNumber(metadata.forecast_wind_speed)
    },

    // Point spread by team code; negative means favored.
    spread:
      optionalObject(metadata.spread),

    team_records: {
      home:
        optionalString(metadata.home_record),

      away:
        optionalString(metadata.away_record)
    },

    game_progress: {
      quarter:
        optionalString(metadata.quarter),

      quarter_number:
        optionalNumber(metadata.quarter_num),

      time_remaining:
        optionalString(metadata.time_remaining),

      home_score:
        optionalNumber(metadata.home_score),

      away_score:
        optionalNumber(metadata.away_score),

      is_overtime:
        typeof metadata.is_overtime === "boolean"
          ? metadata.is_overtime
          : null
    },

    source_metadata: {
      updated_at:
        optionalNumber(game.updated_at),

      last_updated:
        optionalNumber(game.last_updated),

      sportradar_game_id:
        optionalString(metadata.sportradar_game_id),

      genius_id:
        optionalString(metadata.genius_id),

      fantasydata_id:
        optionalNumber(metadata.fantasydata_id)
    }
  };
}

function adaptSleeperWeeklySchedule(
  seasonSchedule,
  weeklyScores,
  expectedPeriod,
  options = {}
) {
  const errors = [];
  const reconciledStatuses = [];

  function addError(code, path, message) {
    errors.push({
      code,
      path,
      message
    });
  }

  function result(
    schedule = null,
    enrichment = null,
    diagnostics = null
  ) {
    return {
      valid: errors.length === 0,
      error_count: errors.length,
      errors,

      schedule:
        errors.length === 0
          ? schedule
          : null,

      enrichment:
        errors.length === 0
          ? enrichment
          : null,

      diagnostics:
        errors.length === 0
          ? diagnostics
          : null
    };
  }

  if (
    !expectedPeriod ||
    !Number.isInteger(expectedPeriod.season) ||
    expectedPeriod.season < 2021 ||
    expectedPeriod.season > 9998 ||
    !Number.isInteger(expectedPeriod.week) ||
    expectedPeriod.week < 1 ||
    expectedPeriod.week > 18 ||
    expectedPeriod.season_type !== "REG"
  ) {
    addError(
      "INVALID_EXPECTED_PERIOD",
      "expectedPeriod",
      "Expected a supported regular-season reporting period"
    );

    return result();
  }

  const validatedSeason =
    validateSleeperSchedule(
      seasonSchedule,
      expectedPeriod.season
    );

  if (!validatedSeason.valid) {
    for (const error of validatedSeason.errors) {
      addError(
        error.code,
        `seasonSchedule.${error.path}`,
        error.message
      );
    }

    return result();
  }

  if (!Array.isArray(weeklyScores)) {
    addError(
      "INVALID_WEEKLY_SCORES",
      "weeklyScores",
      "Weekly scores response must be an array"
    );

    return result();
  }

  const expectedWeek =
    validatedSeason.weekly_schedule[
      expectedPeriod.week
    ];

  const expectedGames = new Map(
    expectedWeek.games.map(game => [
      game.game_id,
      game
    ])
  );

  const seenIds = new Set();
  const games = [];
  const enrichment = [];

  if (
    weeklyScores.length !==
    expectedWeek.game_count
  ) {
    addError(
      "WEEKLY_GAME_COUNT_MISMATCH",
      "weeklyScores",
      `Expected ${expectedWeek.game_count} games; ` +
        `received ${weeklyScores.length}`
    );
  }

  for (const [index, game] of
    weeklyScores.entries()
  ) {
    const path = `weeklyScores[${index}]`;

    if (
      !game ||
      typeof game !== "object" ||
      Array.isArray(game) ||
      !game.metadata ||
      typeof game.metadata !== "object" ||
      Array.isArray(game.metadata)
    ) {
      addError(
        "INVALID_WEEKLY_GAME",
        path,
        "Game and metadata must be objects"
      );

      continue;
    }

    const metadata = game.metadata;

    if (
      typeof game.game_id !== "string" ||
      !game.game_id.trim()
    ) {
      addError(
        "INVALID_WEEKLY_GAME_ID",
        `${path}.game_id`,
        "Missing Sleeper game identifier"
      );

      continue;
    }

    if (seenIds.has(game.game_id)) {
      addError(
        "DUPLICATE_WEEKLY_GAME_ID",
        `${path}.game_id`,
        `Duplicate game: ${game.game_id}`
      );

      continue;
    }

    seenIds.add(game.game_id);

    const expected =
      expectedGames.get(game.game_id);

    if (!expected) {
      addError(
        "UNEXPECTED_WEEKLY_GAME",
        `${path}.game_id`,
        "Game not found in validated weekly schedule"
      );

      continue;
    }

    if (
      game.season !== String(expectedPeriod.season) ||
      game.week !== expectedPeriod.week ||
      game.season_type !== "regular" ||
      game.sport !== "nfl" ||
      metadata.season !== expectedPeriod.season ||
      metadata.week !== expectedPeriod.week ||
      metadata.season_type !== 1
    ) {
      addError(
        "WEEKLY_PERIOD_MISMATCH",
        path,
        "Game reporting period does not match expected period"
      );
    }

    if (metadata.game_key !== game.game_id) {
      addError(
        "WEEKLY_GAME_KEY_MISMATCH",
        `${path}.metadata.game_key`,
        "Metadata game key does not match Sleeper game ID"
      );
    }

    const home =
      normalizeTeam(metadata.home_team);

    const away =
      normalizeTeam(metadata.away_team);

    if (
      home !== expected.home ||
      away !== expected.away
    ) {
      addError(
        "WEEKLY_MATCHUP_MISMATCH",
        path,
        "Home or away team differs from season schedule"
      );
    }

    if (
      game.date !== expected.date ||
      metadata.day !== expected.date
    ) {
      addError(
        "WEEKLY_GAME_DATE_MISMATCH",
        `${path}.date`,
        "Game date differs from season schedule"
      );
    }

    const kickoff = game.start_time;

    const validKickoff =
      Number.isSafeInteger(kickoff) &&
      kickoff > 0 &&
      Number.isFinite(
        new Date(kickoff).getTime()
      );

    if (!validKickoff) {
      addError(
        "INVALID_WEEKLY_KICKOFF",
        `${path}.start_time`,
        "Expected valid Unix milliseconds"
      );
    } else {
      const iso = metadata.date_time;

      if (
        typeof iso !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(iso) ||
        Date.parse(iso) !== kickoff
      ) {
        addError(
          "KICKOFF_TIMESTAMP_MISMATCH",
          `${path}.metadata.date_time`,
          "Kickoff timestamp representations disagree"
        );
      }

      if (easternDate(kickoff) !== expected.date) {
        addError(
          "KICKOFF_DATE_MISMATCH",
          `${path}.start_time`,
          "Eastern kickoff date differs from season schedule"
        );
      }
    }

    const gameState =
      normalizeGameState(game);

    if (!gameState) {
      addError(
        "UNVERIFIED_WEEKLY_GAME_STATE",
        `${path}.status`,
        "Canceled, unknown or inconsistent game state"
      );
    }

    if (game.status !== expected.status) {
      // Browser-only recovery: weekly scores carry independently checked state
      // flags. Never downgrade a started game to scheduled or accept unknown
      // statuses. Collection/publication callers retain strict equality.
      const seasonState = ({pre_game:"SCHEDULED",in_game:"LIVE",in_progress:"LIVE",live:"LIVE",complete:"FINAL"})[expected.status];
      const forward = (seasonState === "SCHEDULED" && gameState === "LIVE") ||
        (seasonState === "LIVE" && gameState === "FINAL");
      const sameLive = seasonState === "LIVE" && gameState === "LIVE";
      if (options.allowBrowserStatusLag === true && validKickoff &&
          Number.isFinite(options.now) && options.now >= kickoff && (forward || sameLive)) {
        reconciledStatuses.push({game_id:game.game_id,season_status:expected.status,weekly_status:game.status});
      } else addError(
        "CROSS_ENDPOINT_STATUS_MISMATCH",
        `${path}.status`,
        "Season schedule and weekly game status disagree"
      );
    }

    if (
      !home ||
      !away ||
      !validKickoff ||
      !gameState
    ) {
      continue;
    }

    games.push({
      canonical_game_id: [
        expectedPeriod.season,
        expectedPeriod.season_type,
        expectedPeriod.week,
        away,
        home
      ].join(":"),

      sleeper_game_id: game.game_id,

      home_team: home,
      away_team: away,

      game_date: expected.date,

      kickoff:
        new Date(kickoff).toISOString(),

      game_state: gameState,

      canceled: false
    });

    enrichment.push(
      buildEnrichment(game)
    );
  }

  for (const gameId of expectedGames.keys()) {
    if (!seenIds.has(gameId)) {
      addError(
        "MISSING_WEEKLY_GAME",
        "weeklyScores",
        `Missing expected game: ${gameId}`
      );
    }
  }

  if (errors.length) {
    return result();
  }

  games.sort(
    (left, right) =>
      left.sleeper_game_id.localeCompare(
        right.sleeper_game_id
      )
  );

  enrichment.sort(
    (left, right) =>
      left.sleeper_game_id.localeCompare(
        right.sleeper_game_id
      )
  );

  return result(
    {
      source: "Sleeper",

      season: expectedPeriod.season,
      week: expectedPeriod.week,
      season_type: expectedPeriod.season_type,

      game_count: games.length,

      active_teams:
        [...expectedWeek.active_teams],

      teams_without_games:
        [...expectedWeek.bye_teams],

      games
    },

    {
      season: expectedPeriod.season,
      week: expectedPeriod.week,
      season_type: expectedPeriod.season_type,

      games: enrichment
    },

    {
      raw_season_schedule:
        clone(seasonSchedule),

      raw_weekly_scores:
        clone(weeklyScores),
      ...(reconciledStatuses.length ? {reconciled_statuses:reconciledStatuses} : {})
    }
  );
}

// Problems that a second look a moment later often solves: the two endpoints
// disagree, or a game's own state flags do.
const PASSING_ERRORS = new Set(["CROSS_ENDPOINT_STATUS_MISMATCH", "UNVERIFIED_WEEKLY_GAME_STATE"]);

// Refetch both endpoints, at most three times, on those problems or when a
// request fails. A retry never accepts more than the first try, except that
// after the last one the browser may accept a coherent, forward weekly state.
async function loadBrowserWeeklySchedule(fetchSeason, fetchWeekly, period, {
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  now = () => Date.now()
} = {}) {
  let season, weekly, result;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      [season, weekly] = await Promise.all([fetchSeason(), fetchWeekly()]);
      result = adaptSleeperWeeklySchedule(season, weekly, period);
      if (result.valid || !result.errors.length ||
          !result.errors.every(e => PASSING_ERRORS.has(e.code))) return result;
    } catch (error) {
      if (attempt === 2) throw error;
    }
    if (attempt < 2) await sleep(1000 * (attempt + 1));
  }
  return adaptSleeperWeeklySchedule(season, weekly, period, {
    allowBrowserStatusLag:true, now:now()
  });
}

const api = {
  adaptSleeperWeeklySchedule,
  loadBrowserWeeklySchedule
};

if (typeof module === "object" && module.exports) {
  module.exports = api;
} else {
  globalThis.NFL_SleeperWeeklySchedule = api;
}
})();
