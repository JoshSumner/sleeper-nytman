
/*
 * Sleeper Auto-Sub recommendation eligibility.
 *
 * Read-only. Does not modify rosters or lineups.
 */

(function (root) {
  "use strict";


const SLOT_ELIGIBILITY = {
  QB: ["QB"],
  RB: ["RB"],
  WR: ["WR"],
  TE: ["TE"],
  K: ["K"],
  DEF: ["DEF"],

  FLEX: ["RB", "WR", "TE"],
  WRT: ["RB", "WR", "TE"],

  SUPER_FLEX: ["QB", "RB", "WR", "TE"],
  SUPERFLEX: ["QB", "RB", "WR", "TE"],
  WRTQ: ["QB", "RB", "WR", "TE"],

  REC_FLEX: ["WR", "TE"],
  WRRB_FLEX: ["WR", "RB"],

  IDP_FLEX: ["DL", "LB", "DB"]
};


function eligibleForSlot(positions, slot) {
  const target = String(slot || "")
    .toUpperCase();

  const eligible = (
    Array.isArray(positions)
      ? positions
      : [positions]
  )
    .map(p => String(p || "").toUpperCase())
    .filter(Boolean);

  if (!eligible.length) return false;

  // Direct eligibility, including specialized slots.
  if (eligible.includes(target)) return true;

  const allowed = SLOT_ELIGIBILITY[target];

  if (!allowed) return false;

  return allowed.some(
    position => eligible.includes(position)
  );
}

  function getRosterCandidates(
    roster,
    rosterPositions,
    playerLookup
  ) {
    if (
      !roster ||
      !Array.isArray(roster.starters) ||
      !Array.isArray(roster.players) ||
      !Array.isArray(rosterPositions) ||
      typeof playerLookup !== "function"
    ) {
      return null;
    }

    const startingSlots = rosterPositions.filter(
      slot => slot !== "BN"
    );

    const starters = roster.starters.map(
      (id, index) => ({
        id,
        slot: startingSlots[index] || "UNKNOWN",
        player: playerLookup(id)
      })
    );

    const excluded = new Set([
      ...roster.starters,
      ...(roster.reserve || []),
      ...(roster.taxi || [])
    ]);

    const bench = roster.players
      .filter(id => !excluded.has(id))
      .map(id => ({
        id,
        player: playerLookup(id)
      }));

    return { starters, bench };
  }

  function findEligibleReplacements(
    starter,
    bench
  ) {
    if (!starter || !Array.isArray(bench)) {
      return [];
    }

    return bench.filter(candidate =>
      candidate.player &&
      
eligibleForSlot(
  candidate.player.eligible?.length
    ? candidate.player.eligible
    : candidate.player.position,
  starter.slot
)

    );
  }

  const api = {
    eligibleForSlot,
    getRosterCandidates,
    findEligibleReplacements
  };

  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  if (root) {
    root.NFLAutoSubRecommendations = api;
  }

})(typeof globalThis !== "undefined"
  ? globalThis : null);
