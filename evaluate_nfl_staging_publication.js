"use strict";

/*
 * Command-line NFL staging publication eligibility.
 *
 * Read-only evaluation of candidate and published snapshots.
 *
 * Exit codes:
 *   0 = SKIP: no meaningful changes
 *   1 = BLOCK: validation failure
 *   2 = invalid arguments, file or JSON error
 *   3 = CONTINUE_VALIDATION: additional safeguards required
 *
 * This utility does not authorize or perform publication.
 */

const fs = require("node:fs");

const {
  evaluatePublicationEligibility
} = require("./nfl_staging_publication_eligibility.js");

function main(args) {
  if (
    args.length !== 5 ||
    args.some(value => !value.trim())
  ) {
    console.error(
      "Usage: node evaluate_nfl_staging_publication.js " +
      "<candidate.json> <published.json> " +
      "<season> <week> <season_type>"
    );

    return 2;
  }

  const [
    candidateFile,
    publishedFile,
    season,
    week,
    seasonType
  ] = args;

  if (
    !/^\d{4}$/.test(season) ||
    !/^\d{1,2}$/.test(week) ||
    !["REG", "PRE", "POST"].includes(seasonType)
  ) {
    console.error(
      "INVALID EXPECTED REPORTING PERIOD"
    );

    return 2;
  }

  function readSnapshot(filename) {
    return JSON.parse(
      fs.readFileSync(filename, "utf8")
    );
  }

  let candidate;
  let published;

  try {
    candidate = readSnapshot(candidateFile);
  } catch (error) {
    console.error(
      "CANDIDATE SNAPSHOT READ FAILED"
    );

    console.error(`File: ${candidateFile}`);
    console.error(error.message);

    return 2;
  }

  try {
    published = readSnapshot(publishedFile);
  } catch (error) {
    console.error(
      "PUBLISHED SNAPSHOT READ FAILED"
    );

    console.error(`File: ${publishedFile}`);
    console.error(error.message);

    return 2;
  }

  const expectedPeriod = {
    season: Number(season),
    week: Number(week),
    season_type: seasonType
  };

  let result;

  try {
    result = evaluatePublicationEligibility(
      candidate,
      published,
      {
        expectedPeriod,
        now: Date.now()
      }
    );
  } catch (error) {
    console.error(
      "PUBLICATION ELIGIBILITY EVALUATION FAILED"
    );

    console.error(error.message);

    return 1;
  }

  console.log(
    "NFL STAGING PUBLICATION ELIGIBILITY"
  );

  console.log(`Candidate: ${candidateFile}`);
  console.log(`Published: ${publishedFile}`);

  console.log(
    `Expected season: ${expectedPeriod.season}`
  );

  console.log(
    `Expected week: ${expectedPeriod.week}`
  );

  console.log(
    `Expected season type: ${expectedPeriod.season_type}`
  );

  console.log(`Decision: ${result.decision}`);
  console.log(`Eligible: ${result.eligible}`);
  console.log(`Validation errors: ${result.error_count}`);

  for (const error of result.errors) {
    console.error(
      `[${error.code}] ${error.path}: ${error.message}`
    );
  }

  if (result.eligible !== false) {
    console.error(
      "UNEXPECTED PUBLICATION AUTHORIZATION"
    );

    return 1;
  }

  switch (result.decision) {
    case "SKIP":
      console.log(
        "No meaningful changes detected."
      );

      console.log(
        "Retain the existing published snapshot."
      );

      return 0;

    case "BLOCK":
      console.error(
        "Publication blocked by validation safeguards."
      );

      return 1;

    case "CONTINUE_VALIDATION":
      console.log(
        "Meaningful changes detected."
      );

      console.log(
        "Additional publication safeguards are required."
      );

      return 3;

    default:
      console.error(
        "UNRECOGNIZED PUBLICATION DECISION"
      );

      return 1;
  }
}

if (require.main === module) {
  process.exitCode = main(
    process.argv.slice(2)
  );
}

module.exports = {
  main
};
