
/*
 * Monday Night Miracles
 * Core matchup calculations.
 *
 * Read-only. No Sleeper roster changes.
 */

(function (root) {
  "use strict";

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

    const wins = Number(settings.wins);
    const losses = Number(settings.losses);
    const ties = Number(settings.ties ?? 0);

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
    const mine = Number(myPoints);
    const theirs = Number(opponentPoints);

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
    timeZone = "America/New_York"
  }) {
    if (
      !matchup ||
      typeof getPlayer !== "function" ||
      typeof getGame !== "function"
    ) {
      return [];
    }

    const result = [];

    for (const id of matchup.starters || []) {
      if (!id || id === "0") continue;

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
        points:
          matchup.players_points?.[id] ?? null
      });
    }

    return result;
  }

  function buildMatchup({
    league,
    mine,
    records,
    myRoster,
    getRoster,
    getPlayer,
    getGame
  }) {
    if (isChopped(league)) {
      return null;
    }

    const opponent = findOpponent(mine, records);

    if (!opponent) return null;

    const myMonday = mondayStarters({
      matchup: mine,
      getPlayer,
      getGame
    });

    const opponentMonday = mondayStarters({
      matchup: opponent,
      getPlayer,
      getGame
    });

    // Only include matchups with Monday players.
    if (
      !myMonday.length &&
      !opponentMonday.length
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

      myRosterId: mine.roster_id,
      opponentRosterId: opponent.roster_id,

      myRecord: getRecord(myRoster),
      opponentRecord: getRecord(opponentRoster),

      myPoints: Number(mine.points),
      opponentPoints: Number(opponent.points),

      pointsNeeded: pointsToWin(
        mine.points,
        opponent.points
      ),

      myMonday,
      opponentMonday
    };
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
          if (player?.id == null) continue;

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
        Math.abs(b.net) - Math.abs(a.net) ||
        a.name.localeCompare(b.name)
      );
  }

  
  const api = {
    isChopped,
    findOpponent,
    getRecord,
    pointsToWin,
    mondayStarters,
    buildMatchup,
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
