"use strict";

// UX.1: the Players tab picture. The head of the player who is both among
// the best at his position this season and on many of the account's rosters.
//   Qualify: top 12 at his position (full-PPR season rank) and on at least
//   20% of the loaded leagues' rosters.
//   Score:   share of rosters x (13 - position rank) / 12.
//   Ties:    more points per game, then more rosters, then player id.
// Nobody qualifies: the most-owned top-24 player; still nobody: null (the
// tab keeps its helmet). Kickers and defenses are never picked.
(function (root) {
  const POSITIONS = new Set(["QB", "RB", "WR", "TE"]);
  const TOP_RANK = 12;
  const FALLBACK_RANK = 24;
  const MIN_SHARE = 0.2;

  function rankOf(ranks, id) {
    const value = ranks && typeof ranks.get === "function" ? ranks.get(String(id)) : ranks?.[String(id)];
    if (!value || !POSITIONS.has(String(value.position || "").toUpperCase())) return null;
    const rank = Number(value.value);
    return Number.isInteger(rank) && rank >= 1 ? { position: String(value.position).toUpperCase(), rank, ppg: Number.isFinite(value.ppg) ? value.ppg : null } : null;
  }

  function ownership(rosters) {
    const counts = new Map();
    let leagues = 0;
    for (const players of Array.isArray(rosters) ? rosters : []) {
      if (!Array.isArray(players)) continue;
      leagues += 1;
      for (const id of new Set(players.map(String))) {
        if (!id || id === "0") continue;
        counts.set(id, (counts.get(id) || 0) + 1);
      }
    }
    return { counts, leagues };
  }

  // rosters: one array of player ids per loaded league (my roster, every
  // spot). ranks: Map of player id -> {position, value, ppg}.
  function choose(rosters, ranks) {
    const { counts, leagues } = ownership(rosters);
    if (!leagues) return null;
    const candidates = [];
    for (const [id, owned] of counts) {
      const info = rankOf(ranks, id);
      if (!info) continue;
      const share = owned / leagues;
      candidates.push({ id, owned, leagues, share, ...info, score: share * (TOP_RANK + 1 - info.rank) / TOP_RANK });
    }
    const tie = (a, b) => (b.ppg ?? -1) - (a.ppg ?? -1) || b.owned - a.owned || a.id.localeCompare(b.id);
    const qualified = candidates.filter(c => c.rank <= TOP_RANK && c.share >= MIN_SHARE)
      .sort((a, b) => b.score - a.score || tie(a, b));
    if (qualified.length) return { ...qualified[0], reason: "top" };
    const fallback = candidates.filter(c => c.rank <= FALLBACK_RANK)
      .sort((a, b) => b.owned - a.owned || a.rank - b.rank || tie(a, b));
    return fallback.length ? { ...fallback[0], reason: "most-owned" } : null;
  }

  const api = { choose, ownership, TOP_RANK, FALLBACK_RANK, MIN_SHARE };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCPlayersIcon = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
