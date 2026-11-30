
/*
 * Sleeper Auto-Sub kickoff timing.
 *
 * Read-only. Does not create or modify pairings.
 * All timestamps are Unix milliseconds.
 */

(function (root) {
  "use strict";

  function evaluateTiming({
    starterKickoff,
    substituteKickoff,
    settings,
    now
  }) {
    const starter = Number(starterKickoff);
    const substitute = Number(substituteKickoff);
    const current = Number(now);

    const invalidTime = value =>
      !Number.isFinite(value) || value <= 0;

    if (
      invalidTime(starter) ||
      invalidTime(substitute) ||
      invalidTime(current)
    ) {
      return {
        eligible: false,
        reason: "MISSING_KICKOFF"
      };
    }

    const maxSubs = Number(settings?.max_subs);
    const timeRule =
      Number(settings?.sub_start_time_eligibility);
    const activeRule =
      Number(settings?.sub_lock_if_starter_active);

    if (
      !Number.isInteger(maxSubs) ||
      maxSubs < 1 ||
      ![0, 1].includes(timeRule) ||
      ![0, 1].includes(activeRule)
    ) {
      return {
        eligible: false,
        reason: "INVALID_LEAGUE_SETTINGS"
      };
    }

    const deadline = Math.min(
      starter,
      substitute
    );

    if (current >= deadline) {
      return {
        eligible: false,
        reason: "PAIRING_LOCKED",
        deadline
      };
    }

    if (
      timeRule === 1 &&
      substitute < starter
    ) {
      return {
        eligible: false,
        reason: "EARLIER_SUB_NOT_ALLOWED",
        deadline
      };
    }

    return {
      eligible: true,
      reason: "ELIGIBLE",
      deadline,
      starterActiveLockEnabled: activeRule === 1,
      substitutePlaysEarlier: substitute < starter
    };
  }

  const api = { evaluateTiming };

  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  if (root) {
    root.NFLAutoSubTiming = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
