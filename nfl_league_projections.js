/*
 * League-scored weekly projections for lineup recommendations.
 * Uses Sleeper's projected component statistics and the league's scoring rules.
 *
 * Result statuses:
 *   complete    - every scoring rule that can apply to an offensive skill
 *                 player was scored from projected components. Rules that
 *                 cannot apply (kicker misses, special-teams unit events) and
 *                 uncommon rules Sleeper does not project for the player
 *                 (receiver rushing, two-point conversions, fumbles lost,
 *                 return yardage, reception-length buckets, unreachable
 *                 yardage bonuses) are reported in ignoredEvents; they do not
 *                 make a score an estimate. This matches the projection
 *                 Sleeper itself displays. Uncommon rules that ARE projected
 *                 are scored with the league value (HOTFIX.3).
 *   baseline    - scored from projected components, but a material event that
 *                 Sleeper does not project was left out (for example 40+ yard
 *                 touchdown bonuses or an unprojected fumble total), or the
 *                 league's first-down scoring was replaced by the documented
 *                 first-down rule below. A baseline score is a labeled
 *                 estimate (estimated: true).
 *   incomplete  - a core projected stat (for example receiving yards for a
 *                 receiver, or rushing for a running back) is missing. points is null; never zero and never generic PPR.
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
  // Individual return yardage (kr_yd, pr_yd) is handled with other rules the
  // shared calculator does not support (step 8).
  const NOT_APPLICABLE_RULES = ["fgmiss", "st_td", "st_fum_rec", "st_ff", "def_kr_yd", "def_pr_yd"];

  // Rare per-event rules Sleeper often leaves unprojected for a player.
  const RARE_EVENT_RULES = ["rec_2pt", "rush_2pt", "pass_2pt", "fum_lost", "pass_int_td", "pass_cmp_40p", "pass_sack"];

  // Yardage threshold bonuses scored by the shared calculator, by the stat
  // they depend on.
  const THRESHOLD_BONUS_STATS = {
    bonus_rec_yd_100: "rec_yd", bonus_rec_yd_200: "rec_yd",
    bonus_rush_yd_100: "rush_yd", bonus_rush_yd_200: "rush_yd",
    bonus_pass_yd_300: "pass_yd", bonus_pass_yd_400: "pass_yd"
  };

  // Combined rushing + receiving yardage bonuses (not in the shared calculator).
  const COMBINED_YARDAGE_BONUSES = { bonus_rush_rec_yd_100: 100, bonus_rush_rec_yd_200: 200 };

  // Long-touchdown bonuses (e.g. rec_td_50p): unprojected means a labeled estimate.
  const LONG_TOUCHDOWN_RULE = /^(rec|rush|pass)_td_\d+p$/;

  function hasValue(value) {
    return value != null && value !== "" && Number.isFinite(Number(value));
  }

  // SPEED.1: one drawing asks for the same player and league many times. Results are kept
  // for as long as the projection and the league settings themselves; new ones are new
  // objects. Results are only read.
  const scored = new WeakMap();
  function scoreLeagueProjection(stats, scoringSettings, position) {
    if (!stats || typeof stats !== "object" || !scoringSettings || typeof scoringSettings !== "object" ||
      typeof root.MondayNightScoring?.scorePlayer !== "function") return calculateLeagueProjection(stats, scoringSettings, position);
    if (!scored.has(stats)) scored.set(stats, new WeakMap());
    const leagues = scored.get(stats);
    if (!leagues.has(scoringSettings)) leagues.set(scoringSettings, new Map());
    const results = leagues.get(scoringSettings);
    if (!results.has(position)) results.set(position, Object.freeze(calculateLeagueProjection(stats, scoringSettings, position)));
    return results.get(position);
  }

  function calculateLeagueProjection(stats, scoringSettings, position) {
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
      // Position first-down bonuses (e.g. bonus_fd_te) follow the same rule.
      for (const rule of Object.keys(settings)) if (/^bonus_fd_/.test(rule)) settings[rule] = 0;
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

    // 5. Rare per-event stats. Sleeper omits them for many players when it
    //    expects essentially none, and its displayed projection leaves them
    //    out. Score when projected; otherwise report in ignoredEvents.
    for (const rule of RARE_EVENT_RULES) {
      if (Number(settings[rule] ?? 0) !== 0 && !hasValue(projected[rule])) {
        settings[rule] = 0;
        ignoredEvents.push(`${rule}: unprojected`);
      }
    }

    // 6. Yardage threshold bonuses. A bonus whose yardage is not projected
    //    for this player (for example a passing bonus for a receiver) cannot
    //    be reached and is left out. Combined rushing + receiving bonuses are
    //    scored here from the projected totals.
    for (const [rule, stat] of Object.entries(THRESHOLD_BONUS_STATS)) {
      if (Number(settings[rule] ?? 0) !== 0 && !hasValue(projected[stat])) {
        settings[rule] = 0;
        ignoredEvents.push(`${rule}: ${stat} unprojected`);
      }
    }
    let extraPoints = 0;
    for (const [rule, threshold] of Object.entries(COMBINED_YARDAGE_BONUSES)) {
      const weight = Number(settings[rule] ?? 0);
      if (!Number.isFinite(weight) || weight === 0) continue;
      settings[rule] = 0;
      if (!hasValue(projected.rush_yd) && !hasValue(projected.rec_yd)) {
        ignoredEvents.push(`${rule}: yardage unprojected`);
        continue;
      }
      const yards = Number(projected.rush_yd ?? 0) + Number(projected.rec_yd ?? 0);
      if (yards >= threshold) extraPoints += weight;
    }

    // 7. Receivers with no projected rushing: leave those rules out and report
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

    // 8. Rules the shared calculator does not support (return yardage,
    //    reception-length buckets, 40+ yard plays, 50+ yard touchdowns and any
    //    other uncommon rule). Score the projected stat of the same name with
    //    the league value. When it is not projected: a long-touchdown bonus is
    //    a material unprojected event (labeled estimate, as for 40+ yard
    //    touchdowns); anything else is left out, as Sleeper's projection does.
    let result = calculator.scorePlayer(projected, settings, { position: pos, mode: "projection" });
    const unsupported = (result?.missing || [])
      .filter(entry => String(entry).startsWith("Unsupported: "))
      .map(entry => String(entry).slice("Unsupported: ".length).trim());
    if (unsupported.length) {
      for (const rule of unsupported) {
        const weight = Number(settings[rule]);
        settings[rule] = 0;
        if (!Number.isFinite(weight)) continue;
        if (hasValue(projected[rule])) extraPoints += weight * Number(projected[rule]);
        else if (LONG_TOUCHDOWN_RULE.test(rule)) estimatedEvents.push(`${rule}: unprojected`);
        else ignoredEvents.push(`${rule}: unprojected`);
      }
      result = calculator.scorePlayer(projected, settings, { position: pos, mode: "projection" });
    }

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
        ? Number((retry.points + fumblePoints + extraPoints).toFixed(4))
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
      points: Number((result.points + fumblePoints + extraPoints).toFixed(4)),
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
