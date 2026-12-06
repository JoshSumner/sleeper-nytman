"use strict";

/*
 * NFL staging publication coverage safeguards.
 *
 * Protects previously published practice event identities
 * and team calendar coverage within the same reporting period.
 *
 * Does not modify snapshots or authorize publication.
 */

const {
  validateStagingSnapshot
} = require("./nfl_staging_snapshot_validation.js");

const { isExcludedPracticeEvent } = require("./build_nfl_injury_staging.js");

function eventKey(event) {
  return JSON.stringify([
    event.team,
    String(event.game_id),
    String(event.player).trim().toLowerCase(),
    event.practice_date
  ]);
}

function evaluatePublicationCoverage(
  candidate,
  published
) {
  const errors = [];

  const metrics = {
    published_events: 0,
    candidate_events: 0,
    retained_events: 0,
    added_events: 0,
    missing_events: 0,
    published_calendars: 0,
    candidate_calendars: 0,
    missing_calendars: 0
  };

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
      errors,
      metrics
    };
  }

  for (const [label, snapshot] of [
    ["candidate", candidate],
    ["published", published]
  ]) {
    const validation =
      validateStagingSnapshot(snapshot);

    if (!validation.valid) {
      for (const error of validation.errors) {
        addError(
          error.code,
          `${label}.${error.path}`,
          error.message
        );
      }
    }
  }

  if (errors.length) {
    return result();
  }

  if (
    candidate.season !== published.season ||
    candidate.week !== published.week ||
    candidate.season_type !== published.season_type
  ) {
    addError(
      "COVERAGE_PERIOD_MISMATCH",
      "candidate",
      "Coverage comparison requires matching reporting periods"
    );

    return result();
  }

  metrics.published_events =
    published.events.length;

  metrics.candidate_events =
    candidate.events.length;

  metrics.published_calendars =
    Object.keys(published.team_calendars).length;

  metrics.candidate_calendars =
    Object.keys(candidate.team_calendars).length;

  function buildEventIndex(snapshot, label) {
    const index = new Map();

    snapshot.events.forEach((event, position) => {
      const path =
        `${label}.events[${position}]`;

      const validTeam =
        typeof event.team === "string" &&
        event.team.trim().length > 0;

      const validGame =
        (
          typeof event.game_id === "string" &&
          event.game_id.trim().length > 0
        ) ||
        (
          Number.isSafeInteger(event.game_id) &&
          event.game_id > 0
        );

      const validPlayer =
        typeof event.player === "string" &&
        event.player.trim().length > 0;

      const validDate =
        typeof event.practice_date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(
          event.practice_date
        ) &&
        Number.isFinite(
          Date.parse(event.practice_date)
        ) &&
        new Date(event.practice_date)
          .toISOString()
          .slice(0, 10) === event.practice_date;

      if (
        !validTeam ||
        !validGame ||
        !validPlayer ||
        !validDate
      ) {
        addError(
          "INVALID_COVERAGE_EVENT_IDENTITY",
          path,
          "Practice event requires a valid team, game ID, player and practice date"
        );

        return;
      }

      const key = eventKey(event);

      if (index.has(key)) {
        addError(
          "DUPLICATE_COVERAGE_EVENT",
          path,
          `Duplicate practice event identity: ${key}`
        );

        return;
      }

      index.set(key, event);
    });

    return index;
  }

  const publishedIndex =
    buildEventIndex(published, "published");

  const candidateIndex =
    buildEventIndex(candidate, "candidate");

  for (const key of publishedIndex.keys()) {
    if (candidateIndex.has(key)) {
      metrics.retained_events++;
    } else if (!isExcludedPracticeEvent(publishedIndex.get(key))) {
      metrics.missing_events++;

      addError(
        "MISSING_PUBLISHED_EVENT",
        "candidate.events",
        `Previously published practice event is missing: ${key}`
      );
    }
  }

  for (const key of candidateIndex.keys()) {
    if (!publishedIndex.has(key)) {
      metrics.added_events++;
    }
  }

  if (
    metrics.published_calendars === 0
  ) {
    addError(
      "EMPTY_PUBLISHED_CALENDARS",
      "published.team_calendars",
      "Published snapshot has no reporting calendars"
    );
  }

  if (
    metrics.candidate_calendars === 0
  ) {
    addError(
      "EMPTY_CANDIDATE_CALENDARS",
      "candidate.team_calendars",
      "Candidate snapshot has no reporting calendars"
    );
  }

  for (const team of Object.keys(
    published.team_calendars
  )) {
    if (
      !Object.prototype.hasOwnProperty.call(
        candidate.team_calendars,
        team
      )
    ) {
      metrics.missing_calendars++;

      addError(
        "MISSING_PUBLISHED_TEAM_CALENDAR",
        `candidate.team_calendars.${team}`,
        `Previously published reporting calendar is missing for ${team}`
      );
    }
  }

  const publishedInactiveTeams =
    new Set(published.teams_without_games);

  const candidateInactiveTeams =
    new Set(candidate.teams_without_games);

  for (const team of publishedInactiveTeams) {
    if (!candidateInactiveTeams.has(team)) {
      addError(
        "MISSING_PUBLISHED_INACTIVE_TEAM",
        "candidate.teams_without_games",
        `Previously published inactive team is missing: ${team}`
      );
    }
  }

  for (const team of candidateInactiveTeams) {
    if (!publishedInactiveTeams.has(team)) {
      addError(
        "UNEXPECTED_INACTIVE_TEAM",
        "candidate.teams_without_games",
        `Candidate introduces an unexpected inactive team: ${team}`
      );
    }
  }

  return result();
}

module.exports = {
  evaluatePublicationCoverage
};
