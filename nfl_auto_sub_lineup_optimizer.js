
/*
 * NFL Auto-Sub Lineup Optimizer
 *
 * Evaluates legal lineup position changes
 * while preserving the original starting players.
 */

(function (root) {
  "use strict";

  function isAtRisk(player) {
    const injury = String(player?.injury || "")
      .trim()
      .toLowerCase();

    return ["questionable", "doubtful"]
      .includes(injury);
  }

  function generateLineupSwaps({
    starters,
    isEligible,
    canMove
  }) {
    if (
      !Array.isArray(starters) ||
      typeof isEligible !== "function" ||
      typeof canMove !== "function"
    ) {
      return [];
    }

    const results = [];

    for (let i = 0; i < starters.length; i++) {
      const first = starters[i];

      if (
        !first?.player ||
        first.id == null ||
        String(first.id) === "0" ||
        !first.slot ||
        first.slot === "UNKNOWN"
      ) {
        continue;
      }

      for (
        let j = i + 1;
        j < starters.length;
        j++
      ) {
        const second = starters[j];

        if (
          !second?.player ||
          second.id == null ||
          String(second.id) === "0" ||
          !second.slot ||
          second.slot === "UNKNOWN"
        ) {
          continue;
        }

        if (
          String(first.id) === String(second.id)
        ) {
          continue;
        }

        // At least one player must need protection.
        if (
          !isAtRisk(first.player) &&
          !isAtRisk(second.player)
        ) {
          continue;
        }

        // Swapping identical slot types adds no value.
        if (first.slot === second.slot) continue;

        // Both players must be movable.
        if (
          !canMove(first) ||
          !canMove(second)
        ) {
          continue;
        }

        // Both players must qualify for their new slots.
        if (
          !isEligible(first.player, second.slot) ||
          !isEligible(second.player, first.slot)
        ) {
          continue;
        }

        const lineup = starters.map(
          starter => ({ ...starter })
        );

        lineup[i] = {
          ...second,
          slot: first.slot
        };

        lineup[j] = {
          ...first,
          slot: second.slot
        };

        results.push({
          lineup,

          moves: [
            {
              playerId: String(first.id),
              playerName: first.player.name,
              fromSlot: first.slot,
              toSlot: second.slot,
              fromIndex: i,
              toIndex: j
            },
            {
              playerId: String(second.id),
              playerName: second.player.name,
              fromSlot: second.slot,
              toSlot: first.slot,
              fromIndex: j,
              toIndex: i
            }
          ]
        });
      }
    }

    return results;
  }

  // Generate combined lineup alternatives using
  // multiple non-conflicting legal swaps.
  function generateCombinedLineups({
    starters,
    isEligible,
    canMove,
    maxSwaps = 3
  }) {
    if (
      !Array.isArray(starters) ||
      typeof isEligible !== "function" ||
      typeof canMove !== "function" ||
      !Number.isInteger(maxSwaps) ||
      maxSwaps < 1 ||
      maxSwaps > 3
    ) {
      return [];
    }

    const swaps = generateLineupSwaps({
      starters,
      isEligible,
      canMove
    });

    const results = [];
    const seen = new Set();

    function lineupKey(lineup) {
      return JSON.stringify(
        lineup.map(s => String(s.id))
      );
    }

    seen.add(lineupKey(starters));

    function search(
      startIndex,
      lineup,
      moves,
      usedIndexes,
      swapCount
    ) {
      if (swapCount >= maxSwaps) return;

      for (
        let i = startIndex;
        i < swaps.length;
        i++
      ) {
        const swap = swaps[i];

        const indexes = swap.moves.map(
          move => move.fromIndex
        );

        if (
          indexes.some(index =>
            usedIndexes.has(index)
          )
        ) {
          continue;
        }

        const nextLineup = lineup.map(
          starter => ({ ...starter })
        );

        for (const index of indexes) {
          nextLineup[index] = {
            ...swap.lineup[index]
          };
        }

        const nextMoves = [
          ...moves,
          ...swap.moves
        ];

        const key = lineupKey(nextLineup);

        if (seen.has(key)) continue;

        seen.add(key);

        results.push({
          lineup: nextLineup,
          moves: nextMoves,
          swapCount: swapCount + 1
        });

        search(
          i + 1,
          nextLineup,
          nextMoves,
          new Set([
            ...usedIndexes,
            ...indexes
          ]),
          swapCount + 1
        );
      }
    }

    search(
      0,
      starters,
      [],
      new Set(),
      0
    );

    return results;
  }


  
  // Select a meaningful lineup improvement.
  // Avoid unnecessary movements for marginal gains.
  function selectBestLineup({
    original,
    alternatives,
    minPPRGain = 2,
    minPriorityGain = 0.10
  }) {
    if (
      !original ||
      !Array.isArray(alternatives) ||
      !Number.isFinite(original.score) ||
      !Number.isFinite(original.projectedPPR) ||
      !Number.isFinite(minPPRGain) ||
      minPPRGain < 0 ||
      !Number.isFinite(minPriorityGain) ||
      minPriorityGain < 0
    ) {
      return null;
    }

    const qualified = alternatives.filter(candidate => {
      if (
        !Number.isFinite(candidate?.score) ||
        !Number.isFinite(candidate?.projectedPPR) ||
        !Array.isArray(candidate.moves) ||
        candidate.moves.length === 0
      ) {
        return false;
      }

      const pprGain =
        candidate.projectedPPR -
        original.projectedPPR;

      const scoreGain =
        candidate.score - original.score;

      const requiredScoreGain =
        Math.max(0, original.score) *
        minPriorityGain;

      return (
        pprGain >= minPPRGain &&
        scoreGain > 0 &&
        scoreGain >= requiredScoreGain
      );
    });

    qualified.sort((a, b) =>
      b.score - a.score ||
      a.moves.length - b.moves.length ||
      b.projectedPPR - a.projectedPPR
    );

    const best = qualified[0];

    if (!best) {
      return {
        ...original,
        moves: [],
        lineupChanged: false,
        pprGain: 0,
        scoreGain: 0
      };
    }

    return {
      ...best,
      lineupChanged: true,
      pprGain:
        best.projectedPPR -
        original.projectedPPR,
      scoreGain:
        best.score - original.score
    };
  }


  
  const api = {
    generateLineupSwaps,
    generateCombinedLineups,
    selectBestLineup
  };



  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  root.NFLAutoSubLineupOptimizer = api;

})(typeof globalThis !== "undefined"
  ? globalThis : null);
