
/*
 * Sleeper Auto-Sub schedule integration.
 * Read-only. No roster or lineup modifications.
 */

(function (root) {
  "use strict";

  function getKickoff(team, schedule) {
    if (
      !team ||
      !(schedule instanceof Map)
    ) {
      return null;
    }

    const game = schedule.get(
      String(team).toUpperCase()
    );

    if (!game || !game.date) {
      return null;
    }

    const raw = game.date;

    // Require a timezone-aware ISO date string.
    if (
      typeof raw !== "string" ||
      !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(raw)
    ) {
      return null;
    }

    const timestamp = Date.parse(raw);

    if (
      !Number.isFinite(timestamp) ||
      timestamp <= 0
    ) {
      return null;
    }

    return timestamp;
  }

  function evaluatePlayerPair({
    starter,
    substitute,
    schedule,
    settings,
    now
  }) {
    if (
      !root.NFLAutoSubTiming ||
      typeof root.NFLAutoSubTiming.evaluateTiming
        !== "function"
    ) {
      return {
        eligible: false,
        reason: "TIMING_MODULE_UNAVAILABLE"
      };
    }

    const starterKickoff = getKickoff(
      starter?.team,
      schedule
    );

    const substituteKickoff = getKickoff(
      substitute?.team,
      schedule
    );

    if (
      starterKickoff === null ||
      substituteKickoff === null
    ) {
      return {
        eligible: false,
        reason: "MISSING_SCHEDULE"
      };
    }

    // Require both games to be scheduled.
    // Live, Final, and unknown states are not
    // eligible for new Auto-Sub assignments.
    const starterGame = schedule.get(
      String(starter.team).toUpperCase()
    );

    const substituteGame = schedule.get(
      String(substitute.team).toUpperCase()
    );

    const starterState = String(
      starterGame?.state || ""
    ).trim().toLowerCase();

    const substituteState = String(
      substituteGame?.state || ""
    ).trim().toLowerCase();

    if (
      starterState !== "scheduled" ||
      substituteState !== "scheduled"
    ) {
      return {
        eligible: false,
        reason: "GAME_NOT_SCHEDULED",
        starterState,
        substituteState
      };
    }

    // The timing module checks the earliest kickoff.
    return root.NFLAutoSubTiming.evaluateTiming({
      starterKickoff,
      substituteKickoff,
      settings,
      now
    });
  }

  const api = {
    getKickoff,
    evaluatePlayerPair
  };

  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  if (root) {
    root.NFLAutoSubSchedule = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
