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

  const BestBall = typeof module === "object" && module.exports
    ? require("./best_ball") : root.SCCBestBall;

  // Games that count toward the Players and Matchups tabs.
  const GAME_STATUSES = ["championship", "consolation"];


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

  function userFor(rosterId, rosters, users) {
    const roster = (rosters || []).find(r => String(r?.roster_id) === String(rosterId));
    return (users || []).find(u => roster?.owner_id != null && String(u?.user_id) === String(roster.owner_id)) || null;
  }

  // Sleeper username as shown in the app (display_name), without the @.
  function username(rosterId, rosters, users) {
    const user = userFor(rosterId, rosters, users);
    return user?.display_name || user?.username || null;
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

  function lineup(league, mine, opponent, getPlayer, timing, projection) {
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
      const state = timing(String(id));
      return {
        id: String(id),
        name: player?.name || `Player ${id}`,
        position: player?.position || "",
        team: player?.team || "",
        points: finite(row.players_points?.[id]),
        projection: state === "upcoming" ? finite(projection(String(id))) : null,
        state
      };
    }
    return Array.from({ length: Math.max(slots.length, a?.length || 0, b?.length || 0) }, (_, i) => ({
      slot: String(slots[i] || "—"), mine: entry(mine, a, i), opponent: entry(opponent, b, i)
    }));
  }

  // BESTBALL.1: best ball rosters have no set lineup. Points are the best
  // lineup so far; the lineup shown is the likely one, using projections for
  // players yet to play. Null projections leave the projected total unknown.
  function bestBallSide(league, row, getPlayer, timing, projection) {
    const team = BestBall.roster(league, row, getPlayer);
    const actual = BestBall.resolveRow(row, team);
    if (!team) return { actual, likely: actual, projected: { points: null, estimate: false, missing: [] }, waiting: [] };
    const waiting = [];
    const missing = [];
    const players = team.players.map(p => {
      const state = timing(p.id);
      if (!p.out && (state === "upcoming" || state === "live" || state === "locked")) waiting.push(p.id);
      if (state !== "upcoming") return p;
      if (p.out) return { ...p, points: 0 };
      const projected = finite(projection(p.id));
      if (projected == null) missing.push(p.id);
      return { ...p, points: projected };
    });
    const best = BestBall.bestLineup(team.slots, players);
    return {
      actual,
      likely: { ...row, points: actual.points, starters: best.ids },
      projected: { points: missing.length ? null : best.total, estimate: best.ids.some(id => timing(id) === "upcoming"), missing },
      waiting
    };
  }

  // Starter game states for the status dots: done, playing, yet to play.
  // Players with no NFL game this week count as done; unknown stays unknown.
  function progress(row, timing) {
    const out = { done: 0, live: 0, upcoming: 0, unknown: 0 };
    for (const id of starterIds(row)) {
      const state = timing(id);
      if (state === "final" || state === "bye" || state === "no_game") out.done++;
      else if (state === "live" || state === "locked") out.live++;
      else if (state === "upcoming") out.upcoming++;
      else out.unknown++;
    }
    return out;
  }

  // Short playoff badge for league rows in the Players tab.
  function gameBadge(game) {
    if (!game) return null;
    if (game.status === "consolation") {
      return /toilet/i.test(game.shortLabel || "")
        ? { text: "TOILET", label: "Toilet bowl", status: "consolation" }
        : { text: "CONS", label: "Consolation", status: "consolation" };
    }
    const place = String(game.roundName || "").match(/^(\d+)(st|nd|rd|th)-place/i);
    if (place) return { text: `${place[1]}${place[2].toUpperCase()}`, label: game.roundName, status: Number(place[1]) === 3 ? "third" : "championship" };
    return { text: "CHAMP", label: `Championship bracket · ${game.roundName}`, status: "championship" };
  }

  /*
   * One playoff game for one league, or null when there is no game this week
   * (bye, eliminated, regular season) or the data cannot support one.
   * Throws when the bracket names an opponent whose row is missing, so the
   * caller can report the league as unavailable instead of guessing.
   */
  function buildGame({ league, rosters, users, records, myRosterId, status, getPlayer, timing, projection }) {
    if (!hasGame(status)) return null;
    let mine = rowFor(records, myRosterId);
    let opponent = rowFor(records, status.opponentRosterId);
    if (!mine) throw new Error("Your matchup row is missing.");
    if (!opponent) throw new Error("Opponent matchup row is missing.");
    const timingFn = typeof timing === "function" ? timing : () => "unknown";
    const projectionFn = typeof projection === "function" ? projection : () => null;
    const getPlayerFn = typeof getPlayer === "function" ? getPlayer : () => null;
    const bestBall = Boolean(BestBall?.isBestBall(league));
    const sides = bestBall
      ? [mine, opponent].map(row => bestBallSide(league, row, getPlayerFn, timingFn, projectionFn)) : null;
    if (sides) [mine, opponent] = sides.map(s => s.likely);
    const myPoints = finite(mine.points);
    const opponentPoints = finite(opponent.points);
    const myProjected = sides ? sides[0].projected : projectedTotal(mine, timingFn, projectionFn);
    const opponentProjected = sides ? sides[1].projected : projectedTotal(opponent, timingFn, projectionFn);
    const rosterOf = id => (rosters || []).find(r => String(r?.roster_id) === String(id));
    const margin = myPoints != null && opponentPoints != null ? Math.round((myPoints - opponentPoints) * 100) / 100 : null;
    const projectedMargin = myProjected.points != null && opponentProjected.points != null
      ? Math.round((myProjected.points - opponentProjected.points) * 100) / 100
      : null;
    const all = [...starterIds(mine), ...starterIds(opponent)];
    // In best ball anyone still to play can change the result, not just starters.
    const states = [...all, ...(sides ? sides.flatMap(s => s.waiting) : [])].map(id => timingFn(id));
    const pregame = all.length > 0 && states.every(s => s === "upcoming" || s === "bye" || s === "no_game");
    const final = all.length > 0 && states.every(s => s === "final" || s === "bye" || s === "no_game");
    return {
      leagueId: String(league?.league_id),
      leagueName: league?.name || "Unnamed league",
      status: status.status,
      shortLabel: status.shortLabel,
      roundName: status.roundName || status.label,
      titleAlive: status.titleAlive !== false && status.status === "championship",
      place: status.place ?? null,
      playingFor: status.playingFor ?? null,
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
      bestBall,
      myStarters: starterIds(mine),
      opponentStarters: starterIds(opponent),
      myPlayersPoints: mine.players_points || {},
      opponentPlayersPoints: opponent.players_points || {},
      opponentUsername: username(status.opponentRosterId, rosters, users),
      myProgress: progress(mine, timingFn),
      opponentProgress: progress(opponent, timingFn),
      lineup: lineup(league, mine, opponent, getPlayerFn, timingFn, projectionFn)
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
   * Every starter in the games, grouped by player, in the shape
   * NFL_PlayerExposure.render expects (as on GameDay). Each playoff game
   * counts once; the playoff boxes decide which games are included.
   */
  function exposurePlayers(games, getPlayer, ppr) {
    const players = new Map();
    const getPlayerFn = typeof getPlayer === "function" ? getPlayer : () => null;
    const pprFn = typeof ppr === "function" ? ppr : () => null;
    for (const game of games || []) {
      if (!game) continue;
      const badge = gameBadge(game);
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
              bench: [],
              opponents: [],
              ppr: finite(pprFn(id))
            });
          }
          players.get(id)[side].push({
            id: game.leagueId,
            name: game.leagueName,
            points: finite(pointsMap?.[id]),
            badge,
            opponent: side === "opponents" && game.opponentUsername ? `@${game.opponentUsername}` : ""
          });
        }
      }
    }
    return [...players.values()];
  }

  /*
   * UX.1: alternative orders for the Players list. "first" and "last" sort
   * by name (a trailing Jr./Sr./II-V is not a last name); "points" puts the
   * highest full-PPR score first and players without points yet last.
   * Ties fall back to the full name, then the id, so the order is stable.
   */
  const NAME_SUFFIX = /^(?:jr|sr|ii|iii|iv|v)\.?$/i;
  function nameParts(name) {
    const words = String(name || "").trim().split(/\s+/).filter(Boolean);
    while (words.length > 2 && NAME_SUFFIX.test(words[words.length - 1])) words.pop();
    if (words.length > 1 && NAME_SUFFIX.test(words[words.length - 1])) words.pop();
    return { first: words[0] || "", last: words.length > 1 ? words.slice(1).join(" ") : (words[0] || "") };
  }

  function sortPlayers(players, mode) {
    const list = [...(players || [])];
    const byName = (a, b) => String(a.name || "").localeCompare(String(b.name || "")) ||
      String(a.id).localeCompare(String(b.id));
    if (mode === "first") return list.sort(byName);
    if (mode === "last") {
      return list.sort((a, b) => {
        const x = nameParts(a.name), y = nameParts(b.name);
        return x.last.localeCompare(y.last) || x.first.localeCompare(y.first) || byName(a, b);
      });
    }
    if (mode === "points") {
      const points = p => finite(p.ppr);
      return list.sort((a, b) => {
        const x = points(a), y = points(b);
        if (x == null && y == null) return byName(a, b);
        if (x == null) return 1;
        if (y == null) return -1;
        return y - x || byName(a, b);
      });
    }
    return list;
  }

  const api = {
    sortPlayers,
    nameParts,
    GAME_STATUSES,
    hasGame,
    rowFor,
    teamName,
    projectedTotal,
    buildGame,
    outlook,
    summarize,
    compareGames,
    progress,
    gameBadge,
    username,
    exposurePlayers
  };

  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCPlayoffHub = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
