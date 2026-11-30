
/*
 * Auto-Sub NFL reporting-period validation.
 * Read-only and independent of app.js.
 */

(function (root) {
  "use strict";

  function validatePeriod({
    nflState,
    dashboardWeek,
    dataReady,
    schedule
  }) {
    const season = Number(nflState?.season);
    const week = Number(nflState?.week);
    const seasonType = String(
      nflState?.season_type || ""
    ).toLowerCase();

    if (
      !Number.isInteger(season) ||
      season < 2000 ||
      !Number.isInteger(week) ||
      week < 1 ||
      week > 22 ||
      !["regular", "pre", "post"].includes(seasonType)
    ) {
      return {
        valid: false,
        reason: "INVALID_NFL_STATE"
      };
    }

    if (
      !dataReady ||
      !Number.isInteger(Number(dashboardWeek)) ||
      Number(dashboardWeek) !== week
    ) {
      return {
        valid: false,
        reason: "DASHBOARD_WEEK_MISMATCH"
      };
    }

    if (
      !(schedule instanceof Map) ||
      schedule.size !== 32
    ) {
      return {
        valid: false,
        reason: "INCOMPLETE_SCHEDULE"
      };
    }

    return {
      valid: true,
      reason: "MATCH",
      season,
      week,
      seasonType
    };
  }

  const api = { validatePeriod };

  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  if (root) {
    root.NFLAutoSubPeriod = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
