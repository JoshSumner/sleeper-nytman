
/*
 * NFL Practice Participation Adapter
 * Standalone, browser-compatible, Node-testable.
 */

(function (root) {
  "use strict";

  const matching =
    typeof module !== "undefined" && module.exports
      ? require("./nfl_injury_matching.js")
      : root.NFLInjuryMatching;

  const DAYS = [
    ["wednesday", "Wed"],
    ["thursday", "Thu"],
    ["friday", "Fri"]
  ];

  const LABELS = {
    DNP: "DNP",
    LP: "Limited",
    FP: "Full",
    UNK: "Unknown",
    NR: "Not Available",
    PENDING: "Pending"
  };

  const RANKS = {
    DNP: 0,
    LP: 1,
    FP: 2
  };

  function buildPracticeCard(sleeper, data) {
    const match = matching.matchInjuryPlayer(
      sleeper,
      data?.teams
    );

    if (!match) return null;

    const record = match.player;
    const practice = record.practice || {};

    const days = DAYS.map(([key, label]) => {
      const entry = practice[key];
      const rawStatus = entry?.status;

      const status =
        ["DNP", "LP", "FP", "UNK"].includes(rawStatus)
          ? rawStatus
          : rawStatus == null
            ? "NR"
            : "UNK";

      return {
        day: label,
        key,
        status,
        label: LABELS[status],
        estimated: entry?.estimated === true,
        raw_status: entry?.raw_status ?? null
      };
    });

    const known = days.filter(
      day => Object.hasOwn(RANKS, day.status)
    );

    let trend = "Insufficient data";
    let trendType = "neutral";
    let explanation =
      "Not enough confirmed practice information " +
      "is available to determine a trend.";

    if (known.length >= 2) {
      const first = known[0];
      const last = known[known.length - 1];

      const change =
        RANKS[last.status] - RANKS[first.status];

      if (change > 0) {
        trend = "Improving participation";
        trendType = "improving";
      } else if (change < 0) {
        trend = "Declining participation";
        trendType = "declining";
      } else {
        trend = "Unchanged participation";
        trendType = "steady";
      }

      explanation =
        `${first.day}: ${first.label}; ` +
        `${last.day}: ${last.label}. ` +
        "Practice participation does not guarantee " +
        "game availability.";
    }

    return {
      player: record.player,
      team: match.team,
      injury: record.injury || "Not specified",
      game_status: record.game_status ?? null,
      days,
      trend,
      trendType,
      explanation,
      season: data.season,
      week: data.week,
      season_type: data.season_type,
      freshness: match.freshness ?? null,
      source_url: match.source_url ?? null,
      snapshot: true
    };
  }

  const api = { buildPracticeCard };

  if (typeof module !== "undefined" &&
      module.exports) {
    module.exports = api;
  }

  if (root) {
    root.NFLPracticeAdapter = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
