
/*
 * NFL reporting-period guard.
 * No network calls or application dependencies.
 */
(function (root) {
  "use strict";

  function seasonType(value) {
    const text = String(value || "")
      .trim()
      .toLowerCase();

    if (["regular", "reg"].includes(text)) {
      return "regular";
    }

    if (["post", "postseason", "playoffs"].includes(text)) {
      return "post";
    }

    if (["pre", "preseason"].includes(text)) {
      return "pre";
    }

    return null;
  }

  function normalizePeriod(value) {
    if (!value || typeof value !== "object") {
      return null;
    }

    const season = Number(value.season);
    const week = Number(value.week);
    const type = seasonType(value.season_type);

    if (
      !Number.isInteger(season) ||
      season < 2000 ||
      season > 2100 ||
      !Number.isInteger(week) ||
      week < 1 ||
      week > 22 ||
      !type
    ) {
      return null;
    }

    return { season, week, season_type: type };
  }

  function checkReportPeriod(report, expected) {
    const actual = normalizePeriod(report);
    const target = normalizePeriod(expected);

    if (!target) {
      return {
        allowed: false,
        reason: "UNVERIFIED_PERIOD",
        actual,
        expected: null
      };
    }

    if (!actual) {
      return {
        allowed: false,
        reason: "UNVERIFIED_PERIOD",
        actual: null,
        expected: target
      };
    }

    const matches =
      actual.season === target.season &&
      actual.week === target.week &&
      actual.season_type === target.season_type;

    return {
      allowed: matches,
      reason: matches ? "MATCH" : "OUTDATED",
      actual,
      expected: target
    };
  }

  const api = {
    normalizePeriod,
    checkReportPeriod
  };

  if (typeof module !== "undefined" &&
      module.exports) {
    module.exports = api;
  }

  if (root) {
    root.NFLReportPeriod = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
