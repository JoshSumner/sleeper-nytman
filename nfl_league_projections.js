/*
 * League-scored weekly projections for lineup recommendations.
 * Uses Sleeper's projected component statistics and the exact league rules.
 * Unsupported or incomplete scoring remains unavailable; never fall back
 * to the generic PPR headline for a league-specific recommendation.
 */
(function (root) {
  "use strict";

  const SUPPORTED_POSITIONS = new Set(["QB", "RB", "WR", "TE"]);

  function scoreLeagueProjection(stats, scoringSettings, position) {
    const pos = String(position || "").toUpperCase();
    if (!stats || typeof stats !== "object" || Array.isArray(stats)) {
      return { status: "unavailable", points: null, reason: "Player projection components unavailable." };
    }
    if (!scoringSettings || typeof scoringSettings !== "object" || Array.isArray(scoringSettings) || !Object.keys(scoringSettings).length) {
      return { status: "unavailable", points: null, reason: "League scoring settings unavailable." };
    }
    if (!SUPPORTED_POSITIONS.has(pos)) {
      return { status: "unsupported", points: null, reason: `League-specific projection scoring is not yet supported for ${pos || "this position"}.` };
    }

    const calculator = root.MondayNightScoring;
    if (typeof calculator?.scorePlayer !== "function") {
      return { status: "unavailable", points: null, reason: "Scoring calculator unavailable." };
    }

    const result = calculator.scorePlayer(stats, scoringSettings, {
      position: pos,
      mode: "projection"
    });

    if (!result?.complete || !Number.isFinite(result.points)) {
      return {
        status: "incomplete",
        points: null,
        reason: result?.missing?.length
          ? `Unsupported or missing scoring components: ${result.missing.join(", " )}.`
          : result?.excludedEvents?.length
            ? `Projection omits configured scoring events: ${result.excludedEvents.join(", ")}.`
            : "League-specific projection is incomplete.",
        missing: result?.missing || [],
        excludedEvents: result?.excludedEvents || []
      };
    }

    return { status: "complete", points: result.points, reason: null, missing: [], excludedEvents: [] };
  }

  const api = { scoreLeagueProjection, SUPPORTED_POSITIONS: [...SUPPORTED_POSITIONS] };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NFLLeagueProjections = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
