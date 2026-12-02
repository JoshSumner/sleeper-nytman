
/*
 * Sleeper Auto-Sub optimizer
 * Read-only recommendations, not assignments.
 *
 * Uses generic PPR projections.
 * Risk weights are priorities, not probabilities.
 */

(function (root) {
  "use strict";

  const RISK_WEIGHTS = {
    questionable: 1,
    doubtful: 2
  };

  function status(value) {
    return String(value ?? "").trim().toLowerCase();
  }

  // Classify kickoff windows using Central Time.
  function classifyKickoff(kickoff) {
    if (kickoff == null || kickoff === "") {
      return { window: "unknown", weight: 0 };
    }

    const date = new Date(kickoff);

    if (!Number.isFinite(date.getTime())) {
      return { window: "unknown", weight: 0 };
    }

    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Chicago",
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
      })
        .formatToParts(date)
        .map(p => [p.type, p.value])
    );

    const day = parts.weekday;
    const minutes =
      Number(parts.hour) * 60 +
      Number(parts.minute);

    if (day === "Thu") {
      return { window: "thursday", weight: 0.5 };
    }

    if (day === "Mon" && minutes >= 17 * 60) {
      return { window: "monday-night", weight: 2.5 };
    }

    if (day === "Sun") {
      if (minutes < 11 * 60) {
        return { window: "sunday-morning", weight: 2.5 };
      }

      if (minutes >= 18 * 60) {
        return { window: "sunday-night", weight: 2.5 };
      }

      if (minutes >= 14 * 60 + 30) {
        return { window: "sunday-afternoon", weight: 2 };
      }

      return { window: "sunday-noon", weight: 1 };
    }

    return { window: "other", weight: 1.5 };
  }


  
  function optimizePairings({
    starters,
    bench,
    maxSubs,
    getProjection,
    isEligible,
    evaluateTiming,
    getKickoff
  }) {

    if (
      !Array.isArray(starters) ||
      !Array.isArray(bench) ||
      !Number.isInteger(maxSubs) ||
      maxSubs < 1 ||
      maxSubs > 3 ||
      typeof getProjection !== "function" ||
      typeof isEligible !== "function" ||
      typeof evaluateTiming !== "function"
    ) {
      return [];
    }

    // Group legal pairings by starter.
    const groups = [];

    const seenStarters = new Set();
    const seenBench = new Set();

    const uniqueBench = bench.filter(sub => {
      if (sub?.id == null) return false;
      const id = String(sub.id);
      if (seenBench.has(id)) return false;
      seenBench.add(id);
      return true;
    });

    for (const starter of starters) {
      if (starter?.id == null || !starter.player) {
        continue;
      }

      const starterId = String(starter.id);

      if (seenStarters.has(starterId)) continue;
      seenStarters.add(starterId);

      
      const starterStatus = status(starter.player.injury);

      // Auto-Subs are intended for uncertain availability.
      // Healthy starters and known unavailable players
      // do not require Auto-Sub recommendations.
      if (
        !["questionable", "doubtful"].includes(
          starterStatus
        )
      ) {
        continue;
      }

      
      const weight = RISK_WEIGHTS[starterStatus];

      if (!weight) continue;

      // Prioritize protection for inconvenient game windows.
      // Preserve compatibility with existing optimizer tests.
      const kickoffPriority =
        typeof getKickoff === "function"
          ? classifyKickoff(getKickoff(starter.player))
          : { window: "unknown", weight: 1 };

      if (kickoffPriority.weight <= 0) continue;

      const options = [];


      for (const sub of uniqueBench) {
        if (!sub.player) continue;

        const subId = String(sub.id);

        if (subId === starterId) continue;

        
        const subStatus = status(sub.player.injury);

        // Accept Command Center's no-injury designation.
        // Continue rejecting uncertain or injured substitutes.
        if (
          subStatus !== "-" &&
          subStatus !== "\u2014" &&
          subStatus !== "healthy"
        ) {
          continue;
        }


        if (!isEligible(starter, sub)) continue;

        const timing = evaluateTiming(starter, sub);

        if (
          !timing?.eligible ||
          !Number.isFinite(timing.deadline)
        ) {
          continue;
        }

        const rawProjection = getProjection(sub.id);

        if (
          rawProjection === null ||
          rawProjection === undefined ||
          rawProjection === ""
        ) {
          continue;
        }

        const projection = Number(rawProjection);

        if (
          !Number.isFinite(projection) ||
          projection < 0
        ) {
          continue;
        }

        
        // Earlier substitutes provide additional protection
        // against losing replacement options before kickoff.
        const substitutePlaysEarlier =
          timing.substitutePlaysEarlier === true;

        const opportunityWeight =
          substitutePlaysEarlier ? 1.25 : 1;

        options.push({
          starterId,
          starterName: starter.player.name,
          starterStatus,
          starterSlot: starter.slot,
          substituteId: subId,
          substituteName: sub.player.name,
          projectedPPR: projection,
          
          deadline: timing.deadline,
          
          kickoffWindow: kickoffPriority.window,
          kickoffWeight: kickoffPriority.weight,
          substitutePlaysEarlier,
          opportunityWeight,
          score:
            weight *
            kickoffPriority.weight *
            opportunityWeight *
            projection


        });
      }

      options.sort((a, b) =>
        b.score - a.score ||
        String(a.substituteId)
          .localeCompare(String(b.substituteId))
      );

      if (options.length) {
        groups.push({ starterId, options });
      }
    }

    // Choose up to three pairings.
    // Starter groups are visited in ascending order,
    // so the same starter cannot be chosen twice.
    // Complexity is bounded by combinations of
    // at most three starter/substitute pairings.
    let best = [];
    let bestScore = -Infinity;
    let bestKey = "";

    function consider(selected, score) {
      const key = selected
        .map(p => `${p.starterId}:${p.substituteId}`)
        .join("|");

      if (
        score > bestScore ||
        (
          score === bestScore &&
          (
            selected.length > best.length ||
            (
              selected.length === best.length &&
              key < bestKey
            )
          )
        )
      ) {
        best = [...selected];
        bestScore = score;
        bestKey = key;
      }
    }

    function search(
      startIndex,
      selected,
      usedSubs,
      score
    ) {
      consider(selected, score);

      if (selected.length >= maxSubs) return;

      for (
        let i = startIndex;
        i < groups.length;
        i++
      ) {
        for (const option of groups[i].options) {
          if (usedSubs.has(option.substituteId)) {
            continue;
          }

          usedSubs.add(option.substituteId);
          selected.push(option);

          search(
            i + 1,
            selected,
            usedSubs,
            score + option.score
          );

          selected.pop();
          usedSubs.delete(option.substituteId);
        }
      }
    }

    search(0, [], new Set(), 0);

    return best.sort((a, b) =>
      b.score - a.score ||
      String(a.starterId)
        .localeCompare(String(b.starterId))
    );
  }

  
const api = {
  optimizePairings,
  classifyKickoff
};


  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  if (root) {
    root.NFLAutoSubOptimizer = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
