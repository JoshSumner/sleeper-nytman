/*
 * League-scored weekly projections for lineup recommendations.
 * Uses Sleeper's projected component statistics and the league's scoring rules.
 *
 * Result statuses:
 *   complete    - every scoring rule that can apply to an offensive skill
 *                 player was scored from projected components. Rules that
 *                 cannot apply (kicker misses, special-teams unit events) and
 *                 receiver rushing and kick/punt return yardage that Sleeper
 *                 does not project are reported in ignoredEvents; they do not make a score an estimate. This
 *                 matches the projection Sleeper itself displays.
 *   baseline    - scored from projected components, but a material event that
 *                 Sleeper does not project was left out (for example 40+ yard
 *                 touchdown bonuses or an unprojected fumble total), or the
 *                 league's first-down scoring was replaced by the documented
 *                 first-down rule below. A baseline score is a labeled
 *                 estimate (estimated: true).
 *   incomplete  - a core projected stat or an unrecognized scoring rule is
 *                 missing. points is null; never zero and never generic PPR.
 *   unavailable - projection components or league settings were not supplied.
 *   unsupported - the position is not scored by this module (K, DEF, IDP).
 */
(function (root) {
  "use strict";

  const SUPPORTED_POSITIONS = new Set(["QB", "RB", "WR", "TE"]);
  const RECEIVER_POSITIONS = new Set(["WR", "TE"]);

  // Owner-approved rule for leagues that score first downs: ignore the
  // first-down rules and score one point per reception.
  const FIRST_DOWN_RULES = ["rec_fd", "rush_fd", "pass_fd"];
  const FIRST_DOWN_LEAGUE_RECEPTION_VALUE = 1;

  // Sleeper omits rushing projections for most receivers because it expects
  // essentially none; its own displayed projection leaves them out as well.
  const RECEIVER_RUSHING_RULES = {
    rush_yd: "rush_yd",
    rush_td: "rush_td",
    rush_fd: "rush_fd",
    rush_2pt: "rush_2pt"
  };

  // Rules that do not apply to a QB/RB/WR/TE projection: kicker misses and
  // special-teams unit events. Sleeper projects none of them for skill players.
  // Team-defense return yardage (def_kr_yd, def_pr_yd) is a DEF rule.
  const NOT_APPLICABLE_RULES = ["fgmiss", "st_td", "st_fum_rec", "st_ff", "def_kr_yd", "def_pr_yd"];

  // Individual kick and punt return yardage. Sleeper does not project it for
  // skill players and its displayed projection leaves it out, so an
  // unprojected value is reported in ignoredEvents, not treated as missing.
  // A projected value is scored. (Hotfix: these rules made every projection
  // in leagues that score return yards incomplete, which silenced points and
  // Thursday lineup suggestions there.)
  const RETURN_YARDAGE_RULES = ["kr_yd", "pr_yd"];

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
    const ignoredEvents = [];
    const estimatedEvents = [];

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

    // 3. Total fumbles ("fum") are projected by Sleeper and scored separately
    //    from fumbles lost. The shared calculator does not score this rule, so
    //    it is applied here from the projected total.
    let fumblePoints = 0;
    const fumbleWeight = Number(settings.fum ?? 0);
    if (Number.isFinite(fumbleWeight) && fumbleWeight !== 0) {
      if (hasValue(projected.fum)) fumblePoints = fumbleWeight * Number(projected.fum);
      else estimatedEvents.push("fum: unprojected");
      settings.fum = 0;
    }

    // 4. Kicker and special-teams rules do not apply to offensive players.
    for (const rule of NOT_APPLICABLE_RULES) {
      if (Number(settings[rule] ?? 0) !== 0) {
        settings[rule] = 0;
        ignoredEvents.push(`${rule}: not applicable`);
      }
    }

    // 5. Kick and punt return yardage: score projected values, otherwise
    //    leave the rule out as Sleeper's own projection does.
    let returnPoints = 0;
    for (const rule of RETURN_YARDAGE_RULES) {
      const weight = Number(settings[rule] ?? 0);
      if (!Number.isFinite(weight) || weight === 0) continue;
      if (hasValue(projected[rule])) returnPoints += weight * Number(projected[rule]);
      else ignoredEvents.push(`${rule}: unprojected`);
      settings[rule] = 0;
    }

    // 6. Receivers with no projected rushing: leave those rules out and report
    //    them rather than treating the omission as zero or as missing. Running
    //    backs and quarterbacks without rushing projections stay incomplete.
    if (RECEIVER_POSITIONS.has(pos)) {
      for (const [rule, stat] of Object.entries(RECEIVER_RUSHING_RULES)) {
        if (Number(settings[rule] ?? 0) !== 0 && !hasValue(projected[stat])) {
          settings[rule] = 0;
          ignoredEvents.push(`${stat}: unprojected`);
        }
      }
    }

    const result = calculator.scorePlayer(projected, settings, {
      position: pos,
      mode: "projection"
    });

    const missing = result?.missing || [];
    const excludedEvents = [...new Set([...(result?.excludedEvents || []), ...estimatedEvents])];

    // PLAYOFF-UI.1: score again without the rules that could not be scored,
    // for a clearly labelled matchup estimate only.
    function partialPoints() {
      if (!missing.length) return null;
      const reduced = { ...settings };
      for (const entry of missing) {
        const rule = String(entry).replace(/^Unsupported:\s*/, "").trim();
        if (rule) reduced[rule] = 0;
      }
      const retry = calculator.scorePlayer(projected, reduced, { position: pos, mode: "projection" });
      return retry && !(retry.missing || []).length && Number.isFinite(retry.points)
        ? Number((retry.points + fumblePoints + returnPoints).toFixed(4))
        : null;
    }

    if (!result || missing.length || !Number.isFinite(result.points)) {
      return {
        status: "incomplete",
        points: null,
        // PLAYOFF-UI.1: best-effort total from the components that could be
        // scored, for clearly labelled matchup estimates only. Never used by
        // lineup alerts or suggestions.
        partialPoints: partialPoints(),
        estimated: false,
        reason: missing.length
          ? `Unsupported or missing scoring components: ${missing.join(", ")}.`
          : "League-specific projection is incomplete.",
        missing,
        excludedEvents,
        ignoredEvents,
        adjustments
      };
    }

    const estimated = excludedEvents.length > 0 || adjustments.length > 0;
    return {
      status: estimated ? "baseline" : "complete",
      points: Number((result.points + fumblePoints + returnPoints).toFixed(4)),
      estimated,
      reason: estimated
        ? "Estimated from projected components; some unprojected events or first-down scoring were not included."
        : null,
      missing: [],
      excludedEvents,
      ignoredEvents,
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
