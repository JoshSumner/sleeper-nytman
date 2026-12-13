
/*
 * Monday Night Miracles
 * Conservative offensive scoring calculator.
 *
 * Does not claim completeness when unsupported
 * scoring rules are configured.
 */

(function (root) {
  "use strict";

  const STAT_RULES = {
    rec: "rec",
    rec_yd: "rec_yd",
    rec_td: "rec_td",
    rec_fd: "rec_fd",
    rec_2pt: "rec_2pt",
    rush_yd: "rush_yd",
    rush_td: "rush_td",
    rush_fd: "rush_fd",
    rush_2pt: "rush_2pt",
    pass_yd: "pass_yd",
    pass_td: "pass_td",
    pass_fd: "pass_fd",
    pass_att: "pass_att",
    pass_cmp: "pass_cmp",
    pass_inc: "pass_inc",
    pass_sack: "pass_sack",
    pass_cmp_40p: "pass_cmp_40p",
    pass_int: "pass_int",
    pass_2pt: "pass_2pt",
    pass_int_td: "pass_int_td",
    fum_lost: "fum_lost",
   
fum_rec: "fum_rec",
fum_rec_td: "fum_rec_td",
st_td: "st_td"

  };

  const BONUS_RULES = {
    bonus_rec_yd_100: ["rec_yd", 100],
    bonus_rec_yd_200: ["rec_yd", 200],
    bonus_rush_yd_100: ["rush_yd", 100],
    bonus_rush_yd_200: ["rush_yd", 200],
    bonus_pass_yd_300: ["pass_yd", 300],
    bonus_pass_yd_400: ["pass_yd", 400]
  };

const UNPROJECTED_BONUS_RULES = new Set([
  "rec_td_40p",
  "rush_td_40p",
  "pass_td_40p",
  "pass_td_50p",
  "rush_td_50p"
]);

  function isNonApplicableStat(stat, position) {
    const pos = String(position || "").toUpperCase();

    const passingStats = new Set([
      "pass_yd",
      "pass_td",
      "pass_fd",
      "pass_att",
      "pass_cmp",
      "pass_inc",
      "pass_sack",
      "pass_cmp_40p",
      "pass_int",
      "pass_int_td",
      "pass_2pt"
    ]);

    const receivingStats = new Set([
      "rec",
      "rec_yd",
      "rec_td",
      "rec_fd",
      "rec_2pt"
    ]);

    if (
      ["RB", "WR", "TE"].includes(pos) &&
      passingStats.has(stat)
    ) {
      return true;
    }

    if (
      pos === "QB" &&
      receivingStats.has(stat)
    ) {
      return true;
    }

    if (
      ["QB", "RB", "WR", "TE"].includes(pos) &&
      ["fum_rec", "fum_rec_td"].includes(stat)
    ) {
      return true;
    }

    return false;
  }

  // Identify scoring rules restricted to other positions.
  
function isIrrelevantPositionRule(rule, position) {
  const pos = String(position || "").toUpperCase();

  if (!["QB", "RB", "WR", "TE"].includes(pos)) {
    return false;
  }

  // Tight-end-only reception bonus.
  if (rule === "bonus_rec_te") {
    return pos !== "TE";
  }

  // Running-back-only reception adjustment.
  if (rule === "bonus_rec_rb") {
    return pos !== "RB";
  }

  // Rules for positions outside the offensive skill-player projection
  // model must not make a QB/RB/WR/TE projection look incomplete.
  // Their own scores are still validated separately; these rules are
  // ignored only while scoring an offensive skill player.
  const nonSkillPrefixes = [
    "fgm_", "fgmiss_", "idp_", "pts_allow_", "yds_allow_"
  ];
  if (nonSkillPrefixes.some(prefix => rule.startsWith(prefix))) {
    return true;
  }

  const nonSkillRules = new Set([
    "xpm", "xpmiss", "sack", "int", "safe", "blk_kick",
    "ff", "def_td", "def_fum_td", "def_kr_td",
    "fum_rec", "fum_rec_td", "def_st_td", "def_st_ff", "def_st_fum_rec"
  ]);
  if (nonSkillRules.has(rule) || rule.startsWith("def_st_")) {
    return true;
  }

  // Pick-six penalties are quarterback-related.
  // Exclude from non-QB baseline projections.
  if (rule === "pass_int_td") {
    return pos !== "QB";
  }

  return false;
}


  function scorePlayer(stats, settings, options = {}) {
    
    const position = options.position;
    const mode = options.mode === "actual"
      ? "actual"
      : "projection";

    if (
      !stats ||
      typeof stats !== "object" ||
      !settings ||
      typeof settings !== "object"
    ) {
      return {
        complete: false,
        points: null,
        missing: ["Invalid scoring inputs"]
      };
    }

   
    let points = 0;
    const missing = [];
    const excludedEvents = [];

    // Identify inconsistent receiving-first-down projections.
    const receptions = stats.rec;
    const receivingFirstDowns = stats.rec_fd;

    
    const excludeReceivingFirstDowns =
      mode === "projection" &&
      Number(settings.rec_fd ?? 0) !== 0 &&
      Number.isFinite(receptions) &&
      Number.isFinite(receivingFirstDowns) &&
      receivingFirstDowns > receptions + 0.001;


    if (excludeReceivingFirstDowns) {
      excludedEvents.push(
        "rec_fd: inconsistent projection"
      );
    }



    for (const [rule, stat] of
      Object.entries(STAT_RULES)) {

      const weight = Number(settings[rule] ?? 0);

      if (!Number.isFinite(weight)) {
        missing.push(rule);
        continue;
      }

      
      if (weight === 0) continue;

      // Do not count inconsistent receiving-first-down projections.
      if (
        rule === "rec_fd" &&
        excludeReceivingFirstDowns
      ) {
        continue;
      }

      if (isNonApplicableStat(stat, position)) {
        continue;
      }

      const raw = stats[stat];


      
if (raw == null || raw === "") {
 
        // Actual stats omit zero-valued scoring events.
        if (mode === "actual") {
          continue;
        }

  
  // Tight ends may rush, but Sleeper sometimes
  // provides no rushing projection.
  if (
    position === "TE" &&
    [
      "rush_yd",
      "rush_td",
      "rush_fd",
      "rush_2pt"
    ].includes(stat)
  ) {
    excludedEvents.push(
      `${stat}: unprojected`
    );
    continue;
  }

  // Rare scoring events not represented in projections.
  // Exclude from baseline estimates, not actual scoring.
  

if (
  stat === "fum_rec_td" ||
  stat === "st_td"
) {
  excludedEvents.push(stat);
  continue;
}



  missing.push(stat);
  continue;
}


      const value = Number(raw);

      if (!Number.isFinite(value)) {
        missing.push(stat);
        continue;
      }

      points += value * weight;

    }

    // Position-specific reception bonuses.
    const positionBonusRule =
      position === "TE"
        ? "bonus_rec_te"
        : position === "RB"
        ? "bonus_rec_rb"
        : null;

    if (positionBonusRule) {
      const bonusWeight =
        Number(settings[positionBonusRule] ?? 0);

      if (!Number.isFinite(bonusWeight)) {
        missing.push(positionBonusRule);
      } else if (bonusWeight !== 0) {
        const receptions = stats.rec;

        if (!Number.isFinite(receptions)) {
          missing.push("rec");
        } else {
          points += receptions * bonusWeight;
        }
      }
    }


    for (const [rule, [stat, threshold]] of
      Object.entries(BONUS_RULES)) {

      const bonus = Number(settings[rule] ?? 0);

      if (!Number.isFinite(bonus)) {
        missing.push(rule);
        continue;
      }

      if (bonus === 0) continue;

     
      const raw = stats[stat];

      if (raw == null || raw === "") {
        if (mode === "actual") {
          continue;
        }

        missing.push(stat);
        continue;
      }

      const value = Number(raw);

      if (!Number.isFinite(value)) {
        missing.push(stat);
        continue;
      }


      if (value >= threshold) {
        points += bonus;
      }
    }

    // Detect other configured rules.
    
    const supported = new Set([
      ...Object.keys(STAT_RULES),
      ...Object.keys(BONUS_RULES),
      "bonus_rec_te",
      "bonus_rec_rb"
    ]);


    
    for (const [rule, value] of
      Object.entries(settings)) {

      
if (
  !supported.has(rule) &&
  Number(value) !== 0 &&
  !isIrrelevantPositionRule(rule, position)
) {
 
if (UNPROJECTED_BONUS_RULES.has(rule)) {
  if (mode === "projection") {
    excludedEvents.push(rule);
  } else {
    const raw = stats[rule];

    if (raw == null || raw === "") {
      // No recorded long-touchdown event.
      continue;
    }

    const count = Number(raw);

    if (!Number.isFinite(count)) {
      missing.push(rule);
    } else {
      points += count * Number(value);
    }
  }
} else {
  missing.push(`Unsupported: ${rule}`);
}

}

    }


    
return {
  complete:
    missing.length === 0 &&
    excludedEvents.length === 0,
  points: missing.length === 0
    ? Number(points.toFixed(4))
    : null,
  missing: [...new Set(missing)],
  excludedEvents: [...new Set(excludedEvents)],
  estimateType:
    missing.length > 0
      ? "unavailable"
      : excludedEvents.length > 0
      ? "baseline"
      : "complete"
};

  }

  const api = { scorePlayer };

  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  root.MondayNightScoring = api;

})(typeof globalThis !== "undefined"
  ? globalThis : null);
