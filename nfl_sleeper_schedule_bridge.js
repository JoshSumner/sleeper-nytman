"use strict";

/*
 * JSON bridge for the Sleeper schedule adapter.
 *
 * Reads a collection payload from standard input
 * and writes a structured result to standard output.
 *
 * Does not fetch data, modify files or authorize
 * publication.
 */

const fs = require("node:fs");

const {
  adaptSleeperWeeklySchedule
} = require("./nfl_sleeper_weekly_schedule.js");

function failure(code, path, message) {
  return {
    valid: false,
    error_count: 1,
    errors: [
      {
        code,
        path,
        message
      }
    ],
    schedule: null,
    enrichment: null,
    diagnostics: null,
    collection: null
  };
}

function processSchedulePayload(payload) {
  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    return failure(
      "INVALID_BRIDGE_PAYLOAD",
      "payload",
      "Expected a schedule collection object"
    );
  }

  if (payload.source !== "Sleeper") {
    return failure(
      "INVALID_BRIDGE_SOURCE",
      "payload.source",
      "Expected Sleeper schedule data"
    );
  }

  if (
    !payload.collection ||
    typeof payload.collection !== "object" ||
    Array.isArray(payload.collection)
  ) {
    return failure(
      "INVALID_COLLECTION_METADATA",
      "payload.collection",
      "Expected collection metadata"
    );
  }

  const result = adaptSleeperWeeklySchedule(
    payload.season_schedule,
    payload.weekly_scores,
    payload.expected_period
  );

  if (
    result.valid &&
    Object.hasOwn(payload, "previous_snapshot")
  ) {
    const {
      buildGameIdentityCompatibility
    } = require("./nfl_game_identity_compatibility.js");

    const compatibility =
      buildGameIdentityCompatibility(
        payload.previous_snapshot,
        result.schedule
      );

    if (!compatibility.valid) {
      return {
        valid: false,
        error_count: compatibility.error_count,
        errors: compatibility.errors,
        schedule: null,
        enrichment: null,
        diagnostics: null,
        collection: null,
        identities: null
      };
    }

    return {
      ...result,

      schedule: {
        ...result.schedule,
        games: compatibility.games
      },

      identities: compatibility.identities,

      collection: JSON.parse(
        JSON.stringify(payload.collection)
      )
    };
  }

  return {
    ...result,

    collection:
      result.valid
        ? JSON.parse(
            JSON.stringify(payload.collection)
          )
        : null
  };
}

function main() {
  let result;

  try {
    const input = fs.readFileSync(
      0,
      "utf8"
    );

    let payload;

    try {
      payload = JSON.parse(input);
    } catch (error) {
      result = failure(
        "INVALID_BRIDGE_JSON",
        "stdin",
        "Unable to parse schedule collection JSON"
      );

      process.stdout.write(
        JSON.stringify(result) + "\n"
      );

      process.exitCode = 1;

      return;
    }

    result = processSchedulePayload(
      payload
    );

  } catch (error) {
    result = failure(
      "BRIDGE_EXECUTION_ERROR",
      "bridge",
      error instanceof Error
        ? error.message
        : String(error)
    );
  }

  process.stdout.write(
    JSON.stringify(result) + "\n"
  );

  process.exitCode =
    result.valid ? 0 : 1;
}

if (require.main === module) {
  main();
}

module.exports = {
  processSchedulePayload
};
