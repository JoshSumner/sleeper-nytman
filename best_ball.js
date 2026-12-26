/*
 * Best ball lineups (BESTBALL.1)
 * Pure helpers shared by Monday Night Miracles and Playoffs? Playoffs!!!
 *
 * Until a week is finalized, Sleeper's /matchups rows for best ball leagues
 * carry a placeholder lineup: `starters` and `points` are not the lineup the
 * Sleeper app shows. The real score is the best legal lineup from
 * `players_points`, so it is worked out here.
 */

(function (root) {
  "use strict";

  const GROUPS = {
    FLEX: ["RB", "WR", "TE"], WRT: ["RB", "WR", "TE"],
    SUPER_FLEX: ["QB", "RB", "WR", "TE"], SUPERFLEX: ["QB", "RB", "WR", "TE"], WRTQ: ["QB", "RB", "WR", "TE"],
    REC_FLEX: ["WR", "TE"], WRRB_FLEX: ["RB", "WR"],
    IDP_FLEX: ["DL", "LB", "DB"]
  };
  const POSITIONS = new Set(["QB", "RB", "WR", "TE", "K", "DEF", "DL", "LB", "DB"]);
  const NOT_PLAYING = new Set(["out", "ir", "pup", "sus", "suspended", "nfi", "na", "cov", "dnr"]);

  const cents = v => Math.round(v * 100) / 100;

  function finite(value) {
    if (value == null || (typeof value === "string" && value.trim() === "") || typeof value === "boolean") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function isBestBall(league) {
    return Number(league?.settings?.best_ball) === 1;
  }

  function lineupSlots(league) {
    return Array.isArray(league?.roster_positions)
      ? league.roster_positions.map(p => String(p).toUpperCase()).filter(p => !["BN", "IR", "TAXI"].includes(p))
      : [];
  }

  function canFill(eligible, slot) {
    return (GROUPS[slot] || [slot]).some(p => eligible.includes(p));
  }

  function eligibility(player) {
    const list = Array.isArray(player?.eligible) && player.eligible.length ? player.eligible : [player?.position];
    return list.filter(Boolean).map(p => String(p).toUpperCase());
  }

  function isOut(player) {
    return NOT_PLAYING.has(String(player?.injury || "").trim().toLowerCase());
  }

  // Highest-scoring legal lineup. Adding players from the highest score down,
  // and letting earlier ones change slots to make room, is optimal here
  // because a player scores the same in every slot.
  // players: [{id, eligible, points}]; players without points are skipped.
  function bestLineup(slots, players) {
    const filled = slots.map(() => null);
    const order = slots.map((_, i) => i).sort((a, b) =>
      (GROUPS[slots[a]]?.length || 1) - (GROUPS[slots[b]]?.length || 1) || a - b);
    function seat(player, tried) {
      for (const i of order) {
        if (tried.has(i) || !canFill(player.eligible, slots[i])) continue;
        tried.add(i);
        if (!filled[i] || seat(filled[i], tried)) {
          filled[i] = player;
          return true;
        }
      }
      return false;
    }
    // With every slot taken, nobody who scores less gets in.
    let open = slots.length;
    for (const p of players.filter(p => finite(p.points) !== null).sort((a, b) => b.points - a.points)) {
      if (!open) break;
      if (seat(p, new Set())) open--;
    }
    // Matching slots read best to worst, as in Sleeper.
    for (const slot of new Set(slots)) {
      const at = slots.map((s, i) => s === slot ? i : -1).filter(i => i >= 0);
      const sorted = at.map(i => filled[i]).sort((a, b) => (b?.points ?? -Infinity) - (a?.points ?? -Infinity));
      at.forEach((i, n) => { filled[i] = sorted[n]; });
    }
    return {
      total: cents(filled.reduce((n, p) => n + (p ? Number(p.points) : 0), 0)),
      ids: filled.map(p => p ? p.id : "0")
    };
  }

  // One team's players with their score so far, or null when Sleeper's row or
  // the lineup rules cannot support a trustworthy total.
  function roster(league, row, getPlayer) {
    const slots = lineupSlots(league);
    if (!slots.length || slots.some(s => !GROUPS[s] && !POSITIONS.has(s))) return null;
    if (!Array.isArray(row?.players) || !row.players.length || !row.players_points || typeof row.players_points !== "object") return null;
    const players = [...new Set(row.players.filter(id => id != null && String(id) !== "0").map(String))].map(id => {
      const player = getPlayer(id);
      const points = finite(row.players_points[id]);
      // Anyone with points played, whatever the injury tag says now.
      return { id, eligible: eligibility(player), out: isOut(player) && !points, points };
    });
    return { slots, players };
  }

  // Sleeper's row with the real best lineup and total in place of the
  // placeholder. Unknown stays unknown: no total rather than a wrong one.
  function resolveRow(row, team) {
    if (!team) return { ...row, points: null, starters: null };
    const best = bestLineup(team.slots, team.players);
    return { ...row, points: best.total, starters: best.ids };
  }

  /*
   * What one player must beat to count. Without this player the team scores
   * `without`; once their score passes `bar`, every further point adds to it.
   * Allows for others changing slots to make room. Null when no slot fits.
   */
  function barFor(team, id) {
    const player = team?.players.find(p => p.id === String(id));
    if (!player || !team.slots.some(s => canFill(player.eligible, s))) return null;
    const others = team.players.filter(p => p !== player);
    const without = bestLineup(team.slots, others).total;
    const sure = 1e6;
    const rest = bestLineup(team.slots, [...others, { ...player, points: sure }]).total - sure;
    const bar = cents(without - rest);
    return { bar, without, adds: player.points === null ? null : cents(Math.max(0, player.points - bar)) };
  }

  const api = { isBestBall, isOut, lineupSlots, canFill, bestLineup, roster, resolveRow, barFor };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SCCBestBall = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
