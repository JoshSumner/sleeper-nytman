"use strict";

/*
 * Trade replay (TRADE-RECORD.2): plays the finished weeks of one league season again,
 * with some players gone from a team and others back. Pure.
 *
 * Who could have played comes from player_week_status*.json. An open spot goes to the
 * best player by his points a game up to that week, never by what he then scored, so the
 * replay knows no more than the manager did. A real starter keeps his spot. In a best
 * ball league Sleeper takes the best scores, and so does the replay.
 *
 * season({league, rosters, bracket, weeks, letters, before, eligible, last}):
 *   weeks     week -> the matchup rows of the league: {roster_id, matchup_id, points,
 *             players, starters, players_points}
 *   letters   player id -> one letter a week (collect_week_status.py)
 *   before    player id -> points a game last season, from 3 games on
 *   eligible  player id -> positions
 *   last      the last finished week
 */
(function (root) {
  const node = typeof module === "object" && module.exports;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;
  const BENCH = ["BN", "IR", "TAXI"], EMPTY = "0", LAST_LEG = 17, FORM = 3;
  const sum = list => list.reduce((total, value) => total + value, 0);
  // A starter is always chosen before a bench player.
  const STARTS = 1000;

  function season({ league, rosters = [], bracket = [], weeks = {}, letters = {}, before = {}, eligible, last }) {
    const settings = league.settings || {}, bestBall = Number(settings.best_ball) === 1, median = Number(settings.league_average_match) === 1;
    const slots = (league.roster_positions || []).filter(slot => !BENCH.includes(slot));
    const playoffs = Number(settings.playoff_week_start) || 15, kind = Number(settings.playoff_round_type) || 0;
    const end = Math.min(lastLeg(league, bracket), last), rowsOf = week => weeks[week] || [];
    const teams = new Map();                 // week -> Map roster id -> row
    const teamOf = (week, id) => {
      if (!teams.has(week)) teams.set(week, new Map(rowsOf(week).map(row => [row.roster_id, row])));
      return teams.get(week).get(id);
    };

    const letter = (id, week) => letters[id]?.[week - 1];
    const able = (id, week) => ["A", "Q"].includes(letter(id, week));
    // Questionable and then without a point: he did not play.
    const healthy = (id, week, row) => able(id, week) && !(letter(id, week) === "Q" && !row.players_points?.[id]);

    // Points a game in this league before a week; last season's with fewer than 3 games.
    let form = null;
    function average(id, week) {
      if (!form) {
        form = new Map();
        for (let w = 1; w <= end; w++) for (const row of rowsOf(w)) for (const player of row.players || []) {
          if (!able(player, w)) continue;
          if (!form.has(player)) form.set(player, []);
          form.get(player)[w] = row.players_points?.[player] || 0;
        }
      }
      const games = (form.get(id) || []).slice(0, week).filter(points => points != null), old = before[id];
      return games.length >= FORM || games.length && old === undefined ? sum(games) / games.length : old ?? 0;
    }

    // What a player scored that week, on whatever team.
    function pointsOf(id, week, row) {
      const own = row.players_points?.[id];
      if (own != null) return own;
      for (const other of rowsOf(week)) if (other.players_points?.[id] != null) return other.players_points[id];
      return 0;
    }

    const plain = new Map();                 // "week|roster" -> {line, most} as it was
    function play(week, row, gone, extra, most) {
      const starters = new Set(row.starters.filter(id => id && id !== EMPTY)), here = new Set(row.players);
      const line = [];
      for (const id of row.players) {
        if (gone.has(id)) continue;
        const started = starters.has(id);
        if (!started && !able(id, week) && !pointsOf(id, week, row)) continue;
        line.push({ id, eligible: eligible(id), points: bestBall ? pointsOf(id, week, row) : (started ? STARTS : 0) + average(id, week) });
      }
      for (const id of extra) if (!here.has(id) && able(id, week)) line.push({ id, eligible: eligible(id), points: bestBall ? pointsOf(id, week, row) : STARTS + average(id, week) });
      const scored = sum(lineups().bestLineup(slots, line).ids.filter(id => id !== EMPTY).map(id => pointsOf(id, week, row)));
      if (!most) return { line: scored };
      const all = [...row.players.filter(id => !gone.has(id)), ...extra.filter(id => !here.has(id))];
      return { line: scored, most: lineups().bestLineup(slots, all.map(id => ({ id, eligible: eligible(id), points: pointsOf(id, week, row) }))).total };
    }

    // One team's week without the players in gone, and with those in extra:
    // {points, without, max: how much its best possible score changes}, or null.
    function week(number, roster, gone = new Set(), extra = [], most = true) {
      const row = teamOf(number, roster);
      if (!row?.players || !row.starters) return null;
      const points = row.points || 0;
      if (!gone.size && !extra.length) return { points, without: points, max: 0 };
      const key = `${number}|${roster}`;
      if (!plain.has(key)) plain.set(key, play(number, row, new Set(), [], true));
      const real = plain.get(key), other = play(number, row, gone, extra, most);
      return { points, without: points - (real.line - other.line), max: most ? real.most - other.most : 0 };
    }

    // The best lineup of these players, by their average.
    const strength = (players, number) => lineups().bestLineup(slots, players.map(id => ({ id, eligible: eligible(id), points: average(id, number) }))).total;

    const scores = number => Object.fromEntries(rowsOf(number).map(row => [row.roster_id, row.points || 0]));

    // roster id -> wins of a week with these scores; a tie is half a win. With median
    // games the better half of the league has one more.
    function wins(number, points) {
      const rows = rowsOf(number), result = {};
      for (const row of rows) {
        const rival = row.matchup_id == null ? null : rows.find(other => other !== row && other.matchup_id === row.matchup_id);
        result[row.roster_id] = !rival ? 0 : points[row.roster_id] > points[rival.roster_id] ? 1 : points[row.roster_id] === points[rival.roster_id] ? .5 : 0;
      }
      if (median) {
        const order = rows.map(row => row.roster_id).sort((a, b) => points[b] - points[a]);
        order.forEach((id, place) => { if (place < order.length / 2) result[id]++; });
      }
      return result;
    }

    // The playoff games that decide a place of 1 to 3, with their weeks.
    function games(roster) {
      const rounds = Math.max(0, ...bracket.map(game => game.r));
      const weeksOf = round => kind === 2 ? [playoffs + 2 * round - 2, playoffs + 2 * round - 1]
        : kind === 1 && round === rounds ? [playoffs + round - 1, playoffs + round] : [playoffs + round - 1];
      return bracket.filter(game => [game.t1, game.t2].includes(roster) && (game.p == null || game.p === 1 || game.p === 3))
        .map(game => ({ weeks: weeksOf(game.r), rival: game.t1 === roster ? game.t2 : game.t1, won: game.w === roster, done: game.w != null }));
    }

    // "1st", "2nd", "3rd" or "".
    function finish(roster) {
      const final = bracket.find(game => game.p === 1), third = bracket.find(game => game.p === 3);
      return roster == null ? "" : final?.w === roster ? "1st" : final?.l === roster ? "2nd" : third?.w === roster ? "3rd" : "";
    }

    /*
     * The draft spot of a team, by the regular season: teams outside the playoffs draft
     * first, the lowest Max PF on top. change: {wins, points, max}, each roster id -> how
     * much to add. Null without Max PF.
     */
    function spot(roster, change = {}) {
      if (!rosters.length || !rosters[0].settings?.ppts) return null;
      const more = (kind, id) => change[kind]?.[id] || 0;
      const table = rosters.map(team => {
        const id = team.roster_id, s = team.settings || {};
        return { id, wins: (s.wins || 0) + (s.ties || 0) / 2 + more("wins", id), points: (s.fpts || 0) + (s.fpts_decimal || 0) / 100 + more("points", id),
          max: (s.ppts || 0) + (s.ppts_decimal || 0) / 100 + more("max", id) };
      }).sort((a, b) => b.wins - a.wins || b.points - a.points);
      const inside = Number(settings.playoff_teams) || 6;
      const order = [...table.slice(0, inside), ...table.slice(inside).sort((a, b) => b.max - a.max)];
      const place = order.findIndex(team => team.id === roster);
      return place < 0 ? null : table.length - place;
    }

    return { league, rosters, year: Number(league.season), last: end, playoffs, gamesAWeek: median ? 2 : 1, slots, rowsOf, teamOf, letter, able, healthy, average, week, strength, wins, scores, games, finish, spot };
  }

  // The last week that counts: 17, or the end of the playoffs if that is later.
  function lastLeg(league, bracket = []) {
    const settings = league.settings || {}, rounds = Math.max(0, ...(bracket || []).map(game => game.r)), kind = Number(settings.playoff_round_type) || 0;
    const end = (Number(settings.playoff_week_start) || 15) + (kind === 2 ? 2 * rounds : kind === 1 ? rounds + 1 : rounds) - 1;
    return Math.min(18, Math.max(LAST_LEG, end));
  }

  const api = { season, lastLeg };
  if (node) module.exports = api;
  else root.SCCTradeReplay = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
