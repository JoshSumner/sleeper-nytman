"use strict";

/*
 * Command-line validation for deployable NFL staging snapshots.
 *
 * Uses the same structural validator as Command Center.
 *
 * Exit codes:
 *   0 = structurally valid snapshot
 *   1 = invalid snapshot
 *   2 = invalid arguments, unreadable file or invalid JSON
 *
 * Structural validation does not establish publication
 * eligibility or verify individual practice observations.
 */

const fs = require("node:fs");
const path = require("node:path");

const {
  validateStagingSnapshot
} = require("./nfl_staging_snapshot_validation.js");

function main(args) {
  if (args.length !== 1 || !args[0].trim()) {
    console.error(
      "Usage: node validate_nfl_staging_snapshot.js <snapshot.json>"
    );

    return 2;
  }

  const filename = path.resolve(args[0]);

  let contents;

  try {
    contents = fs.readFileSync(filename, "utf8");
  } catch (error) {
    console.error("SNAPSHOT FILE READ FAILED");
    console.error(`File: ${filename}`);
    console.error(error.message);

    return 2;
  }

  let snapshot;

  try {
    snapshot = JSON.parse(contents);
  } catch (error) {
    console.error("SNAPSHOT JSON PARSE FAILED");
    console.error(`File: ${filename}`);
    console.error(error.message);

    return 2;
  }

  const validation =
    validateStagingSnapshot(snapshot);

  if (!validation.valid) {
    console.error(
      "DEPLOYABLE SNAPSHOT VALIDATION FAILED"
    );

    console.error(`File: ${filename}`);

    console.error(
      `Validation errors: ${validation.error_count}`
    );

    for (const error of validation.errors) {
      console.error(
        `[${error.code}] ${error.path}: ${error.message}`
      );
    }

    return 1;
  }

  console.log(
    "DEPLOYABLE SNAPSHOT STRUCTURAL VALIDATION PASSED"
  );

  console.log(`File: ${filename}`);
  console.log(`Season: ${snapshot.season}`);
  console.log(`Week: ${snapshot.week}`);
  console.log(`Season type: ${snapshot.season_type}`);
  console.log(`Generated at: ${snapshot.generated_at}`);

  console.log(
    `Team calendars: ${
      Object.keys(snapshot.team_calendars).length
    }`
  );

  console.log(
    `Teams without games: ${
      snapshot.teams_without_games.length
    }`
  );

  console.log(
    `Practice events: ${snapshot.events.length}`
  );

  console.log(
    `Staging only: ${snapshot.staging_only}`
  );

  console.log(
    `Production verified: ${
      snapshot.production_verified
    }`
  );

  console.log(
    "Publication eligibility has not been evaluated."
  );

  return 0;
}

if (require.main === module) {
  process.exitCode = main(
    process.argv.slice(2)
  );
}

module.exports = {
  main
};
