/*
 * Shared NFL staging snapshot validation.
 *
 * Supports browser and Node.js environments.
 * No network calls, DOM access or application dependencies.
 *
 * Structural validation does not establish publication
 * eligibility or verify individual practice observations.
 */
(function (root) {
  "use strict";

  function isObject(value) {
    return Boolean(
      value &&
      typeof value === "object" &&
      !Array.isArray(value)
    );
  }

  function validateStagingSnapshot(snapshot) {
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
        valid: errors.length === 0,
        error_count: errors.length,
        errors
      };
    }

    if (!isObject(snapshot)) {
      addError(
        "INVALID_SNAPSHOT",
        "$",
        "Snapshot must be an object"
      );

      return result();
    }

    if (snapshot.staging_only !== true) {
      addError(
        "INVALID_STAGING_FLAG",
        "staging_only",
        "Snapshot must be explicitly staging-only"
      );
    }

    if (snapshot.production_verified !== 0) {
      addError(
        "INVALID_PRODUCTION_VERIFIED",
        "production_verified",
        "Production verified count must be zero"
      );
    }

    if (!Number.isInteger(snapshot.season)) {
      addError(
        "INVALID_SEASON",
        "season",
        "Season must be an integer"
      );
    }

    if (!Number.isInteger(snapshot.week)) {
      addError(
        "INVALID_WEEK",
        "week",
        "Week must be an integer"
      );
    }

    if (
      !["REG", "PRE", "POST"].includes(
        snapshot.season_type
      )
    ) {
      addError(
        "INVALID_SEASON_TYPE",
        "season_type",
        "Season type must be REG, PRE or POST"
      );
    }

    if (
      !Number.isFinite(
        Date.parse(snapshot.generated_at)
      )
    ) {
      addError(
        "INVALID_GENERATED_AT",
        "generated_at",
        "Snapshot generation timestamp is invalid"
      );
    }

    if (!isObject(snapshot.team_calendars)) {
      addError(
        "INVALID_TEAM_CALENDARS",
        "team_calendars",
        "Team reporting calendars must be an object"
      );
    }

    if (!Array.isArray(snapshot.teams_without_games)) {
      addError(
        "INVALID_TEAMS_WITHOUT_GAMES",
        "teams_without_games",
        "Teams without games must be an array"
      );
    }

    if (!Array.isArray(snapshot.events)) {
      addError(
        "INVALID_EVENTS",
        "events",
        "Practice events must be an array"
      );
    } else {
      snapshot.events.forEach((event, index) => {
        const path = `events[${index}]`;

        if (!isObject(event)) {
          addError(
            "INVALID_EVENT",
            path,
            "Practice event must be an object"
          );

          return;
        }

        if (event.production_eligible !== false) {
          addError(
            "INVALID_PRODUCTION_ELIGIBILITY",
            `${path}.production_eligible`,
            "Practice event must be explicitly production-ineligible"
          );
        }
      });
    }

    return result();
  }

  const api = {
    validateStagingSnapshot
  };

  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  } else {
    root.NFLStagingSnapshotValidation = api;
  }

})(
  typeof globalThis !== "undefined"
    ? globalThis
    : this
);
