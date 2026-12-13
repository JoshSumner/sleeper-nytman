/*
 * League-scored weekly projections for lineup recommendations.
 * Uses Sleeper's projected component statistics and the league's scoring rules.
 *
 * Result statuses:
 *   complete    - every configured rule was scored from projected components.
 *   baseline    - scored from projected components; only rare events that
 *                 Sleeper does not project were left out (for example a
 *                 tight end's rushing, 40+ yard touchdown bonuses, special
 *                 teams touchdowns), or the league's first-down scoring was
 *                 replaced by the documented first-down rule below. A baseline
 *                 score is a labeled estimate (estimated: true).
 *   incomplete  - a core projected stat or an unrecognized scoring rule is
 *                 missing. points is null; never zero and never generic PPR.
 *   unavailable - projection components or league settings were not supplied.
 *   unsupported - the position is not scored by this module (K, DEF, IDP).
 */
(function (root) {
  "use strict";

  const SUPPORTED_POSITIONS = new Set(["QB", "RB", "WR", "TE"]);

  // Owner-approved rule for leagues that score first downs: ignore the
  // first-down rules and score one point per reception (full PPR).
  const FIRST_DOWN_RULES = ["rec_fd", "rush_fd", "pass_fd"];
  const FIRST_DOWN_LEAGUE_RECEPTION_VALUE = 1;

  // Wide receivers often have no rushing projection. As with tight ends in
  // the shared calculator, this is a rare unprojected event, not a zero.
  const RUSHING_RULES = { rush_yd: "rush_yd", rush_td: "rush_td", rush_fd: "rush_fd", rush_2pt: "rush_2pt" };

  function hasValue(value) {
    return value != null && value !== "" && Number.isFinite(Number(value));
  }

  function scoreLeagueProjection(stats, scoringSettings, position) {
    const pos = String(position || "").toUpperCase();
    if (!stats || typeof stats !== "object" || Array.isArray(stats)) {
      return { status: "unavailable", points: null, estimated: false, reason: "Player projection components unavailable." };
    }
    if (!scoringSettings || typeof scoringSettings !== "object" || Array.isArray(scoringSettings) || !Object.keys(scoringSettings).length) {
      return { status: "unavailable", points: null, estimated: false, reason: "League scoring settings unavailable." };
    }
    if (!SUPPORTED_POSITIONS.has(pos)) {
      return { status: "unsupported", points: null, estimated: false, reason: `League-specific projection scoring is not yet supported for ${pos || "this position"}.` };
    }

    const calculator = root.MondayNightScoring;
    if (typeof calculator?.scorePlayer !== "function") {
      return { status: "unavailable", points: null, estimated: false, reason: "Scoring calculator unavailable." };
    }

    // Work on copies; never mutate the league's settings or the projection.
    const settings = { ...scoringSettings };
    const projected = { ...stats };
    const adjustments = [];

    // 1. First-down leagues: ignore first downs, score 1 point per reception.
    if (FIRST_DOWN_RULES.some(rule => Number(settings[rule] ?? 0) !== 0)) {
      for (const rule of FIRST_DOWN_RULES) settings[rule] = 0;
      settings.rec = FIRST_DOWN_LEAGUE_RECEPTION_VALUE;
      adjustments.push("first-down scoring replaced by 1 point per reception");
    }

    // 2. Pass incompletions are derived from projected attempts and
    //    completions when Sleeper omits them. Exact, so not an estimate.
    if (Number(settings.pass_inc ?? 0) !== 0 && !hasValue(projected.pass_inc) &&
        hasValue(projected.pass_att) && hasValue(projected.pass_cmp) &&
        Number(projected.pass_att) >= Number(projected.pass_cmp)) {
      projected.pass_inc = Number(projected.pass_att) - Number(projected.pass_cmp);
    }

    // 3. Wide receivers with no projected rushing: exclude those rules and
    //    report them rather than treating the omission as zero or as missing.
    const extraExcluded = [];
    if (pos === "WR") {
      for (const [rule, stat] of Object.entries(RUSHING_RULES)) {
        if (Number(settings[rule] ?? 0) !== 0 && !hasValue(projected[stat])) {
          settings[rule] = 0;
          extraExcluded.push(`${stat}: unprojected`);
        }
      }
    }

    const result = calculator.scorePlayer(projected, settings, {
      position: pos,
      mode: "projection"
    });

    const missing = result?.missing || [];
    const excludedEvents = [...new Set([...(result?.excludedEvents || []), ...extraExcluded])];

    if (!result || missing.length || !Number.isFinite(result.points)) {
      return {
        status: "incomplete",
        points: null,
        estimated: false,
        reason: missing.length
          ? `Unsupported or missing scoring components: ${missing.join(", ")}.`
          : "League-specific projection is incomplete.",
        missing,
        excludedEvents,
        adjustments
      };
    }

    const estimated = excludedEvents.length > 0 || adjustments.length > 0;
    return {
      status: estimated ? "baseline" : "complete",
      points: result.points,
      estimated,
      reason: estimated
        ? "Estimated from projected components; rare unprojected events or first-down scoring were not included."
        : null,
      missing: [],
      excludedEvents,
      adjustments
    };
  }

  const api = {
    scoreLeagueProjection,
    SUPPORTED_POSITIONS: [...SUPPORTED_POSITIONS],
    FIRST_DOWN_LEAGUE_RECEPTION_VALUE
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.NFLLeagueProjections = api;
})(typeof globalThis !== "undefined" ? globalThis : null);
