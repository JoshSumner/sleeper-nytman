
/*
 * Monday Night Miracles
 * Core matchup calculations.
 *
 * Read-only. No Sleeper roster changes.
 */

(function (root) {
  "use strict";

  const BestBall = typeof module !== "undefined" && module.exports
    ? require("./best_ball") : root.SCCBestBall;

  function finitePoints(value) {
    return (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) && Number.isFinite(Number(value)) ? Number(value) : null;
  }

  function isChopped(league) {
    return Number(league?.settings?.type) === 3;
  }

  function findOpponent(mine, records) {
    if (
      !mine ||
      !Array.isArray(records) ||
      mine.matchup_id == null ||
      mine.roster_id == null
    ) {
      return null;
    }

    const matches = records.filter(record =>
      record?.matchup_id != null &&
      record?.roster_id != null &&
      String(record.matchup_id) ===
        String(mine.matchup_id) &&
      String(record.roster_id) !==
        String(mine.roster_id)
    );

    // Reject ambiguous or missing opponents.
    return matches.length === 1
      ? matches[0]
      : null;
  }

  function getRecord(roster) {
    const settings = roster?.settings || {};

    const wins = finitePoints(settings.wins);
    const losses = finitePoints(settings.losses);
    const ties = finitePoints(settings.ties ?? 0);

    if (
      !Number.isInteger(wins) ||
      !Number.isInteger(losses) ||
      !Number.isInteger(ties) ||
      wins < 0 ||
      losses < 0 ||
      ties < 0
    ) {
      return "—";
    }

    return ties > 0
      ? `${wins}-${losses}-${ties}`
      : `${wins}-${losses}`;
  }

  function pointsToWin(myPoints, opponentPoints) {
    const mine = finitePoints(myPoints);
    const theirs = finitePoints(opponentPoints);

    if (
      !Number.isFinite(mine) ||
      !Number.isFinite(theirs)
    ) {
      return null;
    }

    // Assumes scoring increments of 0.01.
    return Math.max(
      0,
      (Math.floor(
        (theirs - mine) * 100 + 1e-7
      ) + 1) / 100
    );
  }

  function mondayStarters({
    matchup,
    getPlayer,
    getGame,
    timeZone = "America/Chicago"
  }) {
    if (
      !matchup ||
      typeof getPlayer !== "function" ||
      typeof getGame !== "function"
    ) {
      return [];
    }

    const result = [];
    const seen = new Set();

    for (const id of matchup.starters || []) {
      if (!id || String(id) === "0" || seen.has(String(id))) continue;
      seen.add(String(id));

      const player = getPlayer(String(id));
      if (!player?.team) continue;

      const game = getGame(player.team);
      const kickoff = Date.parse(game?.date || "");

      if (!Number.isFinite(kickoff)) continue;

      const weekday = new Intl.DateTimeFormat(
        "en-US",
        { weekday: "short", timeZone }
      ).format(new Date(kickoff));

      if (weekday !== "Mon") continue;

      result.push({
        id: String(id),
        name: player.name || String(id),
        team: player.team,
        position: player.position,
        kickoff,
        gameState: game.state || "Unknown",
        opponent: game.opponent ?? null,
        home: typeof game.home === "boolean" ? game.home : null,
        gameId: game.id ?? null,
        progress: game.progress ?? null,
        points: finitePoints(matchup.players_points?.[id])
      });
    }

    return result;
  }

  // Match starters by configured slot index, never by natural position.
  function fullLineup(league, mine, opponent, getPlayer) {
    const slots = Array.isArray(league?.roster_positions) ? league.roster_positions.filter(p => !["BN", "IR", "TAXI"].includes(String(p).toUpperCase())) : [];
    const a = Array.isArray(mine?.starters) ? mine.starters : null;
    const b = Array.isArray(opponent?.starters) ? opponent.starters : null;
    function entry(matchup, ids, i) {
      if (!ids || i >= ids.length) return {name: "Unavailable", points: null};
      const id = ids[i];
      if (id == null || id === "" || String(id) === "0") return {name: "Empty slot", points: null};
      const player = getPlayer(String(id));
      return {name: player?.name || `Player ${id}`, points: finitePoints(matchup.players_points?.[id])};
    }
    return Array.from({length: Math.max(slots.length, a?.length || 0, b?.length || 0)}, (_, i) => ({
      slot: String(slots[i] || "—"), mine: entry(mine, a, i), opponent: entry(opponent, b, i)
    }));
  }

  function buildMatchup({
    league,
    mine,
    records,
    myRoster,
    getRoster,
    getPlayer,
    getGame,
    opponentRow
  }) {
    if (isChopped(league)) {
      return null;
    }

    // PLAYOFF.2: during the playoffs the caller passes the bracket opponent's
    // row, because Sleeper's matchup_id pairings can differ from the bracket.
    let opponent = opponentRow !== undefined
      ? opponentRow
      : findOpponent(mine, records);

    if (!opponent) return null;

    // BESTBALL.1: nobody sets a lineup, so any rostered Monday player may
    // count, and Sleeper's own total is a placeholder until the week is final.
    const teams = BestBall?.isBestBall(league)
      ? { mine: BestBall.roster(league, mine, getPlayer), opponent: BestBall.roster(league, opponent, getPlayer) }
      : null;

    const mondayFor = (matchup, side) => teams
      ? bestBallMonday(mondayStarters({ matchup: { ...matchup, starters: matchup.players }, getPlayer, getGame }), teams[side])
      : mondayStarters({ matchup, getPlayer, getGame });

    const myMonday = mondayFor(mine, "mine");
    const opponentMonday = mondayFor(opponent, "opponent");

    if (teams) {
      mine = BestBall.resolveRow(mine, teams.mine);
      opponent = BestBall.resolveRow(opponent, teams.opponent);
    }

    // Only include matchups with Monday players.
    if (
      !myMonday.some(p => !p.out) &&
      !opponentMonday.some(p => !p.out)
    ) {
      return null;
    }

    const opponentRoster =
      typeof getRoster === "function"
        ? getRoster(opponent.roster_id)
        : null;

    return {
      leagueId: String(league.league_id),
      leagueName: league.name,
      matchupId: mine.matchup_id,

      myRosterId: mine.roster_id,
      opponentRosterId: opponent.roster_id,

      myRecord: getRecord(myRoster),
      opponentRecord: getRecord(opponentRoster),

      myPoints: finitePoints(mine.points),
      opponentPoints: finitePoints(opponent.points),

      pointsNeeded: pointsToWin(
        mine.points,
        opponent.points
      ),

      fullLineup: fullLineup(league, mine, opponent, getPlayer),
      myMonday,
      opponentMonday,
      ...(teams ? { bestBall: teams } : {})
    };
  }

  // Best ball Monday players with what they must beat to count and what they
  // add so far. Players ruled out are kept, marked, and listed last.
  function bestBallMonday(players, team) {
    return players.map(p => {
      const entry = team?.players.find(x => x.id === p.id);
      const bar = team ? BestBall.barFor(team, p.id) : null;
      return {
        ...p,
        out: Boolean(entry?.out),
        bar: bar?.bar ?? null,
        without: bar?.without ?? null,
        adds: bar?.adds ?? null
      };
    }).sort((a, b) => a.out - b.out || (b.points ?? 0) - (a.points ?? 0));
  }

  function playersToWatch(matchups) {
    if (!Array.isArray(matchups)) return [];

    const players = new Map();

    for (const matchup of matchups) {
      if (!matchup) continue;

      const sides = [
        ["mine", matchup.myMonday],
        ["opponent", matchup.opponentMonday]
      ];

      for (const [side, starters] of sides) {
        if (!Array.isArray(starters)) continue;

        // Prevent duplicate IDs within one lineup.
        const seen = new Set();

        for (const player of starters) {
          if (player?.id == null || player.out) continue;

          const id = String(player.id);
          if (seen.has(id)) continue;
          seen.add(id);

          if (!players.has(id)) {
            players.set(id, {
              id,
              name: player.name || id,
              team: player.team || "",
              position: player.position || "",
              mine: 0,
              opponents: 0,
              appearances: []
            });
          }

          const entry = players.get(id);

          if (side === "mine") {
            entry.mine++;
          } else {
            entry.opponents++;
          }

          entry.appearances.push({
            leagueId: matchup.leagueId,
            leagueName: matchup.leagueName,
            side,
            matchup
          });
        }
      }
    }

    return [...players.values()]
      .map(player => ({
        ...player,
        net: player.mine - player.opponents,
        total: player.mine + player.opponents,
        mixed:
          player.mine > 0 &&
          player.opponents > 0
      }))
      .sort((a, b) =>
        b.total - a.total ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id)
      );
  }

  
  const api = {
    isChopped,
    findOpponent,
    getRecord,
    pointsToWin,
    mondayStarters,
    buildMatchup,
    fullLineup,
    playersToWatch
  };


  if (
    typeof module !== "undefined" &&
    module.exports
  ) {
    module.exports = api;
  }

  root.MondayNightMiracles = api;

})(typeof globalThis !== "undefined"
  ? globalThis : null);
