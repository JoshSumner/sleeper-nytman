"use strict";

/*
 * Command Center NFL schedule reporting-period transitions.
 *
 * Supports same-week compatibility, initial schedule
 * creation and consecutive regular-season week transitions.
 *
 * Does not modify historical snapshots, transfer practice
 * observations between weeks or authorize publication.
 */

const {
  canonicalGameId,
  buildGameIdentityCompatibility
} = require("./nfl_game_identity_compatibility.js");

function validPeriod(value) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Number.isInteger(value.season) &&
    value.season >= 2021 &&
    value.season <= 2100 &&
    Number.isInteger(value.week) &&
    value.week >= 1 &&
    value.week <= 18 &&
    value.season_type === "REG"
  );
}

function periodOf(value) {
  return {
    season: value.season,
    week: value.week,
    season_type: value.season_type
  };
}

function validId(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value === value.trim()
  );
}

function resolveSchedulePeriod(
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

  function failure() {
    return {
      valid: false,
      error_count: errors.length,
      errors,
      transition: null,
      schedule: null,
      identities: null
    };
  }

  function success(
    transition,
    games,
    identities
  ) {
    return {
      valid: true,
      error_count: 0,
      errors: [],

      transition: {
        type: transition,

        previous_period:
          previousSnapshot == null
            ? null
            : periodOf(previousSnapshot),

        current_period:
          periodOf(sleeperSchedule),

        preserve_existing_game_ids:
          transition === "SAME_PERIOD",

        initialize_new_game_ids:
          transition !== "SAME_PERIOD",

        carry_forward_practice_events:
          false,

        publication_authorized:
          false
      },

      schedule: {
        ...sleeperSchedule,
        games
      },

      identities
    };
  }

  if (
    !validPeriod(sleeperSchedule) ||
    sleeperSchedule.source !== "Sleeper" ||
    !Array.isArray(sleeperSchedule.games) ||
    sleeperSchedule.games.length === 0 ||
    sleeperSchedule.game_count !==
      sleeperSchedule.games.length
  ) {
    addError(
      "INVALID_TRANSITION_SCHEDULE",
      "sleeperSchedule",
      "Expected a validated Sleeper regular-season schedule"
    );

    return failure();
  }

  const seenIds = new Set();
  const seenCanonicalIds = new Set();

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
        "INVALID_TRANSITION_GAME_IDENTITY",
        path,
        "Invalid Sleeper game identity"
      );

      continue;
    }

    if (
      seenIds.has(game.sleeper_game_id) ||
      seenCanonicalIds.has(identity)
    ) {
      addError(
        "DUPLICATE_TRANSITION_GAME_IDENTITY",
        path,
        "Duplicate Sleeper game identity"
      );

      continue;
    }

    seenIds.add(game.sleeper_game_id);
    seenCanonicalIds.add(identity);
  }

  if (errors.length) {
    return failure();
  }

  let transition = "INITIAL_SCHEDULE";

  if (previousSnapshot != null) {
    if (
      !validPeriod(previousSnapshot) ||
      !Array.isArray(previousSnapshot.games) ||
      previousSnapshot.games.length === 0
    ) {
      addError(
        "INVALID_PREVIOUS_TRANSITION_PERIOD",
        "previousSnapshot",
        "Expected a supported previous snapshot period"
      );

      return failure();
    }

    if (
      previousSnapshot.season !==
      sleeperSchedule.season
    ) {
      addError(
        "SEASON_TRANSITION_REQUIRES_VALIDATION",
        "previousSnapshot.season",
        "NFL season transitions require separate validation"
      );

      return failure();
    }

    const weekDifference =
      sleeperSchedule.week -
      previousSnapshot.week;

    if (weekDifference < 0) {
      addError(
        "BACKWARD_REPORTING_PERIOD",
        "sleeperSchedule.week",
        "Cannot transition to an earlier reporting week"
      );

      return failure();
    }

    if (weekDifference > 1) {
      addError(
        "SKIPPED_REPORTING_PERIOD",
        "sleeperSchedule.week",
        "Skipped reporting weeks require separate verification"
      );

      return failure();
    }

    if (weekDifference === 0) {
      const compatibility =
        buildGameIdentityCompatibility(
          previousSnapshot,
          sleeperSchedule
        );

      if (!compatibility.valid) {
        errors.push(
          ...compatibility.errors
        );

        return failure();
      }

      return success(
        "SAME_PERIOD",
        compatibility.games,
        compatibility.identities
      );
    }

    transition = "NEXT_REPORTING_WEEK";
  }

  const games = sleeperSchedule.games.map(
    game => ({
      ...game,

      game_id: game.sleeper_game_id
    })
  );

  const identities = games.map(
    game => ({
      canonical_game_id:
        game.canonical_game_id,

      operational_game_id:
        game.game_id,

      sleeper_game_id:
        game.sleeper_game_id,

      legacy_game_id:
        null
    })
  );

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

  return success(
    transition,
    games,
    identities
  );
}

module.exports = {
  resolveSchedulePeriod
};
