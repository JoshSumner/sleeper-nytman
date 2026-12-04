"use strict";

/*
 * Preserve operational game identifiers during the
 * migration from ESPN to Sleeper.
 *
 * Uses existing snapshot data, not ESPN API requests.
 *
 * Does not modify inputs or authorize publication.
 */

const {
  normalizeTeam
} = require("./nfl_sleeper_schedule_validation.js");

function validId(value) {
  return typeof value === "string" &&
    value.length > 0 &&
    value === value.trim();
}

function validPeriod(value) {
  return value &&
    Number.isInteger(value.season) &&
    value.season >= 2021 &&
    Number.isInteger(value.week) &&
    value.week >= 1 &&
    value.week <= 18 &&
    value.season_type === "REG";
}

function samePeriod(left, right) {
  return left.season === right.season &&
    left.week === right.week &&
    left.season_type === right.season_type;
}

function canonicalGameId(period, game) {
  if (!validPeriod(period) || !game) {
    return null;
  }

  const home = normalizeTeam(game.home_team);
  const away = normalizeTeam(game.away_team);

  if (!home || !away || home === away) {
    return null;
  }

  return [
    period.season,
    period.season_type,
    period.week,
    away,
    home
  ].join(":");
}

function buildGameIdentityCompatibility(
  previousSnapshot,
  sleeperSchedule
) {
  const errors = [];

  function addError(code, path, message) {
    errors.push({
      code,
      path,
      message
    });
  }

  function result(games = null, identities = null) {
    return {
      valid: errors.length === 0,
      error_count: errors.length,
      errors,
      games:
        errors.length === 0
          ? games
          : null,
      identities:
        errors.length === 0
          ? identities
          : null
    };
  }

  if (
    !validPeriod(sleeperSchedule) ||
    sleeperSchedule.source !== "Sleeper" ||
    !Array.isArray(sleeperSchedule.games) ||
    sleeperSchedule.games.length === 0
  ) {
    addError(
      "INVALID_SLEEPER_REFERENCE",
      "sleeperSchedule",
      "Expected a validated Sleeper schedule"
    );

    return result();
  }

  if (
    !validPeriod(previousSnapshot) ||
    !Array.isArray(previousSnapshot.games) ||
    previousSnapshot.games.length === 0
  ) {
    addError(
      "INVALID_PREVIOUS_SCHEDULE",
      "previousSnapshot",
      "Expected an existing snapshot schedule"
    );

    return result();
  }

  if (
    !samePeriod(
      previousSnapshot,
      sleeperSchedule
    )
  ) {
    addError(
      "IDENTITY_PERIOD_MISMATCH",
      "previousSnapshot",
      "Reporting period transition requires separate validation"
    );

    return result();
  }

  const previousByIdentity = new Map();
  const previousIds = new Set();

  for (const [index, game] of
    previousSnapshot.games.entries()
  ) {
    const path = `previousSnapshot.games[${index}]`;

    const identity = canonicalGameId(
      previousSnapshot,
      game
    );

    if (!identity || !validId(game.game_id)) {
      addError(
        "INVALID_PREVIOUS_GAME_IDENTITY",
        path,
        "Previous game identity is invalid"
      );

      continue;
    }

    if (
      previousByIdentity.has(identity) ||
      previousIds.has(game.game_id)
    ) {
      addError(
        "DUPLICATE_PREVIOUS_GAME_IDENTITY",
        path,
        "Previous game identity is duplicated"
      );

      continue;
    }

    previousByIdentity.set(identity, game);
    previousIds.add(game.game_id);
  }

  const seenSleeperIds = new Set();
  const seenIdentities = new Set();
  const operationalIds = new Set();

  const games = [];
  const identities = [];

  for (const [index, game] of
    sleeperSchedule.games.entries()
  ) {
    const path = `sleeperSchedule.games[${index}]`;

    const identity = canonicalGameId(
      sleeperSchedule,
      game
    );

    if (
      !identity ||
      !validId(game.sleeper_game_id) ||
      game.canonical_game_id !== identity
    ) {
      addError(
        "INVALID_SLEEPER_GAME_IDENTITY",
        path,
        "Sleeper game identity is invalid"
      );

      continue;
    }

    if (
      seenSleeperIds.has(game.sleeper_game_id) ||
      seenIdentities.has(identity)
    ) {
      addError(
        "DUPLICATE_SLEEPER_GAME_IDENTITY",
        path,
        "Sleeper game identity is duplicated"
      );

      continue;
    }

    seenSleeperIds.add(game.sleeper_game_id);
    seenIdentities.add(identity);

    const previous =
      previousByIdentity.get(identity);

    if (!previous) {
      addError(
        "UNMAPPED_SLEEPER_GAME",
        path,
        "Sleeper game has no matching previous game"
      );

      continue;
    }

    const previousKickoff =
      Date.parse(previous.kickoff);

    const previousKickoff =
      Date.parse(previous.kickoff);

    const sleeperKickoff =
      Date.parse(game.kickoff);

    if (
      !Number.isFinite(previousKickoff) ||
      !Number.isFinite(sleeperKickoff)
    ) {
      addError(
        "IDENTITY_KICKOFF_MISMATCH",
        path,
        "Kickoff timestamps must be valid"
      );

      continue;
    }

    if (
      previous.sleeper_game_id !== undefined &&
      previous.sleeper_game_id !==
        game.sleeper_game_id
    ) {
      addError(
        "CONFLICTING_SLEEPER_GAME_ID",
        path,
        "Previously associated Sleeper ID has changed"
      );

      continue;
    }

    if (previousKickoff !== sleeperKickoff) {
      const verifiedRescheduling =
        validId(previous.sleeper_game_id) &&
        previous.sleeper_game_id ===
          game.sleeper_game_id &&
        previous.game_state === "SCHEDULED" &&
        game.game_state === "SCHEDULED";

      if (!verifiedRescheduling) {
        addError(
          "IDENTITY_KICKOFF_MISMATCH",
          path,
          "Kickoff change requires separate verification"
        );

        continue;
      }
    }
    if (previousKickoff !== sleeperKickoff) {
      const verifiedRescheduling =
        validId(previous.sleeper_game_id) &&
        previous.sleeper_game_id ===
          game.sleeper_game_id &&
        previous.game_state === "SCHEDULED" &&
        game.game_state === "SCHEDULED";

      if (!verifiedRescheduling) {
        addError(
          "IDENTITY_KICKOFF_MISMATCH",
          path,
          "Kickoff change requires separate verification"
        );

        continue;
      }
    }

    const operationalId = previous.game_id;

    if (operationalIds.has(operationalId)) {
      addError(
        "DUPLICATE_OPERATIONAL_GAME_ID",
        path,
        "Operational game identifier is duplicated"
      );

      continue;
    }

    operationalIds.add(operationalId);

    games.push({
      ...game,
      game_id: operationalId
    });

    identities.push({
      canonical_game_id: identity,
      operational_game_id: operationalId,
      sleeper_game_id: game.sleeper_game_id,
      legacy_game_id:
        operationalId !== game.sleeper_game_id
          ? operationalId
          : null
    });
  }

  for (const identity of
    previousByIdentity.keys()
  ) {
    if (!seenIdentities.has(identity)) {
      addError(
        "MISSING_PREVIOUS_GAME",
        "sleeperSchedule.games",
        `Previously scheduled game missing: ${identity}`
      );
    }
  }

  games.sort(
    (left, right) =>
      left.canonical_game_id.localeCompare(
        right.canonical_game_id
      )
  );

  identities.sort(
    (left, right) =>
      left.canonical_game_id.localeCompare(
        right.canonical_game_id
      )
  );

  return result(games, identities);
}

module.exports = {
  canonicalGameId,
  buildGameIdentityCompatibility
};
