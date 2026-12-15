/*
 * Playoff hub (PLAYOFF.2)
 * Pure helpers for the Players and Matchups tabs of Playoffs? Playoffs!!!
 *
 * Read-only. No Sleeper roster changes.
 *
 * Sleeper's /matchups/{week} rows keep a matchup_id during the playoffs, but
 * those pairings do not always match the bracket (checked on real week-15
 * leagues). The opponent therefore always comes from the bracket
 * (SCCPlayoffStatus.classify().opponentRosterId); each side's points come
 * from that roster's own matchup row.
 */

(function (root) {
  "use strict";

  // Games that count toward the Players and Matchups tabs.
  const GAME_STATUSES = ["championship", "consolation"];

  // Title-bracket games (including 3rd/5th-place games) count fully;
  // consolation and toilet-bowl games count at half.
  const WEIGHTS = { championship: 1, consolation: 0.5 };

  function finite(value) {
    if (value == null || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function isEmptySlot(id) {
    return id == null || id === "" || String(id) === "0";
  }

  // A playoff game is one the classifier tied to a bracket opponent.
  function hasGame(status) {
    return Boolean(
      status &&
      GAME_STATUSES.includes(status.status) &&
      status.opponentRosterId != null
    );
  }

  function rowFor(records, rosterId) {
    if (!Array.isArray(records) || rosterId == null) return null;
    const rows = records.filter(r => r && String(r.roster_id) === String(rosterId));
    return rows.length === 1 ? rows[0] : null;
  }

  function teamName(rosterId, rosters, users) {
    const roster = (rosters || []).find(r => String(r?.roster_id) === String(rosterId));
    const user = (users || []).find(u => roster?.owner_id != null && String(u?.user_id) === String(roster.owner_id));
    return user?.metadata?.team_name || user?.display_name || user?.username || `Roster ${rosterId}`;
  }

  function record(roster) {
    const s = roster?.settings;
    const ok = v => v != null && v !== "" && Number.isInteger(Number(v)) && Number(v) >= 0;
    if (!s || !ok(s.wins) || !ok(s.losses) || !ok(s.ties ?? 0)) return null;
    const ties = Number(s.ties || 0);
    return `${Number(s.wins)}-${Number(s.losses)}${ties ? "-" + ties : ""}`;
  }

  // Actual points for players whose game has started; league-scored
  // projections for players who have not played yet. Unknown is never zero:
  // a missing value makes the projected total incomplete (null).
  function projectedTotal(row, timing, projection) {
    if (!row || !Array.isArray(row.starters)) return { points: null, estimate: false, missing: [] };
    let total = 0;
    let estimate = false;
    const missing = [];
    for (const id of row.starters) {
      if (isEmptySlot(id)) continue;
      const state = timing(String(id));
      if (state === "upcoming") {
        const p = finite(projection(String(id)));
        if (p == null) missing.push(String(id));
        else { total += p; estimate = true; }
      } else if (state === "bye" || state === "no_game") {
        // A starter with no NFL game this week scores zero by rule.
        total += finite(row.players_points?.[id]) ?? 0;
      } else if (state === "unknown" || state == null) {
        missing.push(String(id));
      } else {
        const actual = finite(row.players_points?.[id]);
        if (actual == null) missing.push(String(id));
        else total += actual;
      }
    }
    return { points: missing.length ? null : Math.round(total * 100) / 100, estimate, missing };
  }

  function starterIds(row) {
    return Array.isArray(row?.starters) ? row.starters.filter(id => !isEmptySlot(id)).map(String) : [];
  }

  function lineup(league, mine, opponent, getPlayer, timing) {
    const slots = Array.isArray(league?.roster_positions)
      ? league.roster_positions.filter(p => !["BN", "IR", "TAXI"].includes(String(p).toUpperCase()))
      : [];
    const a = Array.isArray(mine?.starters) ? mine.starters : null;
    const b = Array.isArray(opponent?.starters) ? opponent.starters : null;
    function entry(row, ids, i) {
      if (!ids || i >= ids.length) return { id: null, name: "Unavailable", points: null, state: "unknown" };
      const id = ids[i];
      if (isEmptySlot(id)) return { id: null, name: "Empty slot", points: null, state: "empty" };
      const player = getPlayer(String(id));
      return {
        id: String(id),
        name: player?.name || `Player ${id}`,
        position: player?.position || "",
        team: player?.team || "",
        points: finite(row.players_points?.[id]),
        state: timing(String(id))
      };
    }
    return Array.from({ length: Math.max(slots.length, a?.length || 0, b?.length || 0) }, (_, i) => ({
      slot: String(slots[i] || "—"), mine: entry(mine, a, i), opponent: entry(opponent, b, i)
    }));
  }

  /*
   * One playoff game for one league, or null when there is no game this week
   * (bye, eliminated, regular season) or the data cannot support one.
   * Throws when the bracket names an opponent whose row is missing, so the
   * caller can report the league as unavailable instead of guessing.
   */
  function buildGame({ league, rosters, users, records, myRosterId, status, getPlayer, timing, projection }) {
    if (!hasGame(status)) return null;
    const mine = rowFor(records, myRosterId);
    const opponent = rowFor(records, status.opponentRosterId);
    if (!mine) throw new Error("Your matchup row is missing.");
    if (!opponent) throw new Error("Opponent matchup row is missing.");
    const timingFn = typeof timing === "function" ? timing : () => "unknown";
    const projectionFn = typeof projection === "function" ? projection : () => null;
    const getPlayerFn = typeof getPlayer === "function" ? getPlayer : () => null;
    const myPoints = finite(mine.points);
    const opponentPoints = finite(opponent.points);
    const myProjected = projectedTotal(mine, timingFn, projectionFn);
    const opponentProjected = projectedTotal(opponent, timingFn, projectionFn);
    const rosterOf = id => (rosters || []).find(r => String(r?.roster_id) === String(id));
    const margin = myPoints != null && opponentPoints != null ? Math.round((myPoints - opponentPoints) * 100) / 100 : null;
    const projectedMargin = myProjected.points != null && opponentProjected.points != null
      ? Math.round((myProjected.points - opponentProjected.points) * 100) / 100
      : null;
    const all = [...starterIds(mine), ...starterIds(opponent)];
    const states = all.map(id => timingFn(id));
    const pregame = all.length > 0 && states.every(s => s === "upcoming" || s === "bye" || s === "no_game");
    const final = all.length > 0 && states.every(s => s === "final" || s === "bye" || s === "no_game");
    return {
      leagueId: String(league?.league_id),
      leagueName: league?.name || "Unnamed league",
      status: status.status,
      shortLabel: status.shortLabel,
      roundName: status.roundName || status.label,
      titleAlive: status.titleAlive !== false && status.status === "championship",
      weight: WEIGHTS[status.status] || 0,
      myRosterId: String(myRosterId),
      opponentRosterId: String(status.opponentRosterId),
      mySeed: status.seed ?? null,
      opponentSeed: status.opponentSeed ?? null,
      myTeamName: teamName(myRosterId, rosters, users),
      opponentTeamName: teamName(status.opponentRosterId, rosters, users),
      myRecord: record(rosterOf(myRosterId)),
      opponentRecord: record(rosterOf(status.opponentRosterId)),
      myPoints,
      opponentPoints,
      margin,
      myProjected: myProjected.points,
      opponentProjected: opponentProjected.points,
      projectedMargin,
      projectionIsEstimate: myProjected.estimate || opponentProjected.estimate,
      pregame,
      final,
      myStarters: starterIds(mine),
      opponentStarters: starterIds(opponent),
      myPlayersPoints: mine.players_points || {},
      opponentPlayersPoints: opponent.players_points || {},
      lineup: lineup(league, mine, opponent, getPlayerFn, timingFn)
    };
  }

  // Outlook drives the overall summary: final result once every starter has
  // played, otherwise the projected margin (actual + league projections).
  function outlook(game) {
    if (!game) return "unknown";
    const value = game.final ? game.margin : game.projectedMargin;
    if (value == null) return "unknown";
    return value > 0 ? "ahead" : value < 0 ? "behind" : "tied";
  }

  function summarize(games) {
    const out = { games: 0, title: 0, consolation: 0, ahead: 0, behind: 0, tied: 0, unknown: 0, titleAhead: 0 };
    for (const game of games || []) {
      if (!game) continue;
      out.games++;
      if (game.status === "championship") out.title++;
      else out.consolation++;
      const o = outlook(game);
      out[o]++;
      if (o === "ahead" && game.status === "championship") out.titleAhead++;
    }
    return out;
  }

  // Title-bracket games first, then by closest projected (or final) margin.
  function compareGames(a, b) {
    const rank = g => (g.status === "championship" ? (g.titleAlive ? 0 : 1) : 2);
    const closeness = g => {
      const v = g.final ? g.margin : g.projectedMargin;
      return v == null ? Infinity : Math.abs(v);
    };
    return rank(a) - rank(b) || closeness(a) - closeness(b) ||
      String(a.leagueName).localeCompare(String(b.leagueName));
  }

  /*
   * Every starter in the games, grouped by player.
   * stakes = weighted starts for me minus weighted starts against me
   * (title bracket 1, consolation 0.5). involvement = weighted starts on
   * either side; the list is ordered by involvement, then by |stakes|.
   */
  function playersByStakes(games, getPlayer) {
    const players = new Map();
    const getPlayerFn = typeof getPlayer === "function" ? getPlayer : () => null;
    for (const game of games || []) {
      if (!game) continue;
      for (const [side, ids, pointsMap] of [
        ["mine", game.myStarters, game.myPlayersPoints],
        ["opponents", game.opponentStarters, game.opponentPlayersPoints]
      ]) {
        for (const id of ids || []) {
          if (!players.has(id)) {
            const info = getPlayerFn(id) || {};
            players.set(id, {
              id,
              name: info.name || `Player ${id}`,
              position: info.position || "",
              team: info.team || "",
              mine: [],
              opponents: [],
              stakes: 0,
              involvement: 0
            });
          }
          const p = players.get(id);
          p[side].push({
            id: game.leagueId,
            name: game.leagueName,
            roundName: game.roundName,
            status: game.status,
            weight: game.weight,
            points: finite(pointsMap?.[id]),
            opponent: game.opponentTeamName
          });
          p.involvement += game.weight;
          p.stakes += side === "mine" ? game.weight : -game.weight;
        }
      }
    }
    return [...players.values()].sort((a, b) =>
      b.involvement - a.involvement ||
      Math.abs(b.stakes) - Math.abs(a.stakes) ||
      b.stakes - a.stakes ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id)
    );
  }

  function formatStakes(value) {
    if (!Number.isFinite(value) || value === 0) return "0";
    const abs = Math.abs(value);
    const text = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
    return (value > 0 ? "+" : "−") + text;
  }

  const api = {
    GAME_STATUSES,
    WEIGHTS,
    hasGame,
    rowFor,
    teamName,
    projectedTotal,
    buildGame,
    outlook,
    summarize,
    compareGames,
    playersByStakes,
    formatStakes
  };

  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCPlayoffHub = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
