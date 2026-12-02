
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

  const api = {
    generateLineupSwaps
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
