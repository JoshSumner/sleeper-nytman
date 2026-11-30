
/*
 * Sleeper Auto-Sub recommendation optimizer.
 *
 * Read-only. Produces suggestions, not assignments.
 * Scores use generic PPR projections.
 */

(function (root) {
  "use strict";

  const RISK_WEIGHTS = {
    questionable: 1,
    doubtful: 2
  };

  function normalizeStatus(value) {
    return String(value || "")
      .trim()
      .toLowerCase();
  }

  function optimizePairings({
    starters,
    bench,
    maxSubs,
    getProjection,
    isEligible,
    evaluateTiming
  }) {
    if (
      !Array.isArray(starters) ||
      !Array.isArray(bench) ||
      !Number.isInteger(maxSubs) ||
      maxSubs < 1 ||
      typeof getProjection !== "function" ||
      typeof isEligible !== "function" ||
      typeof evaluateTiming !== "function"
    ) {
      return [];
    }

    const options = [];

    for (const starter of starters) {
      const status = normalizeStatus(
        starter.player?.injury
      );

      const riskWeight = RISK_WEIGHTS[status];

      if (!riskWeight) continue;

      for (const sub of bench) {
        const subStatus = normalizeStatus(
          sub.player?.injury
        );

        // Only accept explicitly clear statuses.
        if (
          subStatus !== "-" &&
          subStatus !== "healthy"
        ) {
          continue;
        }

        if (!isEligible(starter, sub)) {
          continue;
        }

        const timing = evaluateTiming(
          starter, sub
        );

        if (!timing?.eligible) {
          continue;
        }

        const projection = Number(
          getProjection(sub.id)
        );

        if (
          !Number.isFinite(projection) ||
          projection < 0
        ) {
          continue;
        }

        options.push({
          starterId: starter.id,
          starterName: starter.player.name,
          starterStatus: status,
          starterSlot: starter.slot,

          substituteId: sub.id,
          substituteName: sub.player.name,

          projectedPPR: projection,
          deadline: timing.deadline,

          score: riskWeight * projection
        });
      }
    }

    // Find the best set of non-overlapping pairings.
    // Each starter and substitute can appear once.
    let best = [];
    let bestScore = -Infinity;

    function search(
      index,
      selected,
      usedStarters,
      usedSubs,
      score
    ) {
      if (
        index >= options.length ||
        selected.length >= maxSubs
      ) {
        if (score > bestScore) {
          bestScore = score;
          best = [...selected];
        }
        return;
      }

      // Skip this option.
      search(
        index + 1,
        selected,
        usedStarters,
        usedSubs,
        score
      );

      const option = options[index];

      if (
        usedStarters.has(option.starterId) ||
        usedSubs.has(option.substituteId)
      ) {
        return;
      }

      usedStarters.add(option.starterId);
      usedSubs.add(option.substituteId);
      selected.push(option);

      search(
        index + 1,
        selected,
        usedStarters,
        usedSubs,
        score + option.score
      );

      selected.pop();
      usedStarters.delete(option.starterId);
      usedSubs.delete(option.substituteId);
    }

    search(
      0,
      [],
      new Set(),
      new Set(),
      0
    );

    return best.sort(
      (a, b) => b.score - a.score
    );
  }

  const api = { optimizePairings };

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
