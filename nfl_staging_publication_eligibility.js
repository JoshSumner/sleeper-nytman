"use strict";

/*
 * NFL staging snapshot publication eligibility.
 *
 * Protects the last known good production snapshot.
 *
 * This module does not publish files, modify snapshots
 * or approve individual practice observations.
 */

const {
  validateStagingSnapshot
} = require("./nfl_staging_snapshot_validation.js");

const {
  normalizePeriod,
  checkReportPeriod
} = require("./nfl_report_period.js");

function evaluatePublicationEligibility(
  candidate,
  published,
  options = {}
) {
  const errors = [];

  function addError(code, path, message) {
    errors.push({
      code,
      path,
      message
    });
  }

  function result() {
    return {
      eligible: false,
      decision: errors.length
        ? "BLOCK"
        : "CONTINUE_VALIDATION",
      error_count: errors.length,
      errors
    };
  }

  const candidateValidation =
    validateStagingSnapshot(candidate);

  if (!candidateValidation.valid) {
    for (const error of candidateValidation.errors) {
      addError(
        error.code,
        `candidate.${error.path}`,
        error.message
      );
    }

    return result();
  }

  const candidatePeriod =
    normalizePeriod(candidate);

  if (!candidatePeriod) {
    addError(
      "INVALID_CANDIDATE_PERIOD",
      "candidate",
      "Candidate reporting period is invalid"
    );
  }

  const expectedPeriod =
    normalizePeriod(options.expectedPeriod);

  if (!expectedPeriod) {
    addError(
      "EXPECTED_PERIOD_UNAVAILABLE",
      "options.expectedPeriod",
      "An independently established reporting period is required"
    );
  } else if (
    candidatePeriod &&
    !checkReportPeriod(
      candidatePeriod,
      expectedPeriod
    ).allowed
  ) {
    addError(
      "CANDIDATE_PERIOD_MISMATCH",
      "candidate",
      "Candidate does not match the expected reporting period"
    );
  }

  const candidateTimestamp =
    Date.parse(candidate.generated_at);

  const now = options.now === undefined
    ? Date.now()
    : options.now instanceof Date
      ? options.now.getTime()
      : options.now;

  if (
    typeof now !== "number" ||
    !Number.isFinite(now)
  ) {
    addError(
      "INVALID_EVALUATION_TIME",
      "options.now",
      "Evaluation time must be a valid timestamp"
    );
  } else if (candidateTimestamp > now + 5 * 60 * 1000) {
    addError(
      "FUTURE_CANDIDATE_TIMESTAMP",
      "candidate.generated_at",
      "Candidate generation timestamp exceeds the five-minute clock tolerance"
    );
  } else if (now - candidateTimestamp > 2 * 60 * 60 * 1000) {
    addError(
      "STALE_CANDIDATE_SNAPSHOT",
      "candidate.generated_at",
      "Candidate snapshot exceeds the maximum age of two hours"
    );
  }

  if (published == null) {
    addError(
      "PUBLISHED_SNAPSHOT_UNAVAILABLE",
      "published",
      "Initial publication requires separate approval"
    );

    return result();
  }

  const publishedValidation =
    validateStagingSnapshot(published);

  if (!publishedValidation.valid) {
    for (const error of publishedValidation.errors) {
      addError(
        error.code,
        `published.${error.path}`,
        error.message
      );
    }

    return result();
  }

  const publishedPeriod =
    normalizePeriod(published);

  if (!publishedPeriod) {
    addError(
      "INVALID_PUBLISHED_PERIOD",
      "published",
      "Published reporting period is invalid"
    );
  }

  const publishedTimestamp =
    Date.parse(published.generated_at);

  if (
    typeof now === "number" &&
    Number.isFinite(now) &&
    publishedTimestamp > now + 5 * 60 * 1000
  ) {
    addError(
      "FUTURE_PUBLISHED_TIMESTAMP",
      "published.generated_at",
      "Published generation timestamp exceeds the five-minute clock tolerance"
    );
  }

  if (candidateTimestamp < publishedTimestamp) {
    addError(
      "OLDER_CANDIDATE_SNAPSHOT",
      "candidate.generated_at",
      "Candidate is older than the published snapshot"
    );
  } else if (
    candidateTimestamp === publishedTimestamp
  ) {
    addError(
      "UNCHANGED_CANDIDATE_TIMESTAMP",
      "candidate.generated_at",
      "Candidate must have a newer generation timestamp"
    );
  }

  if (
    candidatePeriod &&
    publishedPeriod &&
    !checkReportPeriod(
      candidatePeriod,
      publishedPeriod
    ).allowed
  ) {
    addError(
      "REPORTING_PERIOD_TRANSITION_REQUIRED",
      "candidate",
      "Reporting period changes require separate transition validation"
    );
  }

  if (errors.length === 0) {
    const {
      evaluatePublicationCoverage
    } = require("./nfl_staging_publication_coverage.js");

    const coverage =
      evaluatePublicationCoverage(
        candidate,
        published
      );

    if (!coverage.valid) {
      for (const error of coverage.errors) {
        addError(
          error.code,
          error.path,
          error.message
        );
      }
    }
  }

  if (errors.length === 0) {
    const {
      evaluatePublicationChanges
    } = require("./nfl_staging_publication_changes.js");

    const changes =
      evaluatePublicationChanges(
        candidate,
        published
      );

    if (!changes.valid) {
      for (const error of changes.errors) {
        addError(
          error.code,
          error.path,
          error.message
        );
      }
    } else if (changes.changed === false) {
      return {
        eligible: false,
        decision: "SKIP",
        error_count: 0,
        errors: []
      };
    }
  }

  return result();
}

module.exports = {
  evaluatePublicationEligibility
};
