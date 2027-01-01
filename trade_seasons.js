"use strict";

/*
 * Trade seasons (TRADE-RECORD.3): what all trades of a year did for a team, and which kinds
 * of trades worked. Pure. A single trade rarely moves a team's own 1st; a year of them can.
 *
 * season() plays one league season again without any trade I made in it: my old players are
 * back, the new ones are where they came from, and a rookie is with the team that owned his
 * pick before. Trades of startup picks stay, and so do trades after the regular season,
 * which cannot change it. A season belongs to the goal most of its trades had, the latest
 * one when it is even. Win now is measured in wins, Build in the spot of my own next 1st.
 * A team that reached the playoffs counts as Win now: there the playoffs decide that spot,
 * and not how little it scored.
 *
 * patterns() sorts graded trades by the position of the best piece on each side.
 */
(function (root) {
  const node = typeof module === "object" && module.exports;
  const record = () => node ? require("./trade_record.js") : root.SCCTradeRecord;

  // Another number here when a rule changes: saved seasons are then worked out again.
  const RULES = 2, POSITIONS = ["QB", "RB", "WR", "TE", "PICK", "K", "DEF"];

  // player id -> {from: the team that had him before my trades, to: the last team in them}.
  // A traded pick of this season's rookie draft is the rookie once he is drafted.
  function movesOf({ season, trades, until }) {
    const { dayOf, draftsOf, madeOf, pickKey } = record(), { over } = draftsOf(season), made = madeOf(season), moves = new Map();
    const move = (key, from, to) => { const old = moves.get(key); moves.set(key, { from: old ? old.from : from, to }); };
    for (const trade of trades) {
      if (dayOf(trade.created) > until) break;
      for (const [id, to] of Object.entries(trade.adds || {})) if (trade.drops?.[id] != null) move(String(id), trade.drops[id], to);
      for (const pick of trade.draft_picks || []) {
        const rookie = made.get(pickKey(pick));
        if (rookie && rookie.on <= until && trade.created <= over) move(rookie.id, pick.previous_owner_id, pick.owner_id);
      }
    }
    return [...moves].filter(([, { from, to }]) => from !== to);
  }

  /*
   * One league season. chain, roster and today as in SCCTradeRecord.grade.
   * Returns null without a trade that could change its regular season, or before its first
   * week is over, else
   *   {leagueId, year, deals, win, running, games, won, without, finish, own, sold, final}
   * deals: those trades, newest first: {id, time, date, sides: what both got}.
   * own: {season, at, was, sure} of my next 1st, or null while nobody knows or when it is sold.
   */
  function season({ chain, roster, today, left = false }) {
    const { dayOf, weekEnd, without, draftsOf, spotsOf, goalOn, keptFirst, ownFirst, piecesOf, sentBy, finishOf } = record();
    const first = chain[0], { replay } = first, year = Number(first.league.season);
    if (!replay?.last || roster == null) return null;
    const regular = replay.playoffs - 1, end = Math.min(regular, replay.last);
    const trades = first.trades.filter(trade => trade.roster_ids.includes(roster) && without(trade, first) !== "startup" && dayOf(trade.created) <= weekEnd(year, regular)).sort((a, b) => a.created - b.created);
    if (!trades.length) return null;

    const change = { wins: {}, points: {}, max: {} }, add = (kind, id, value) => { change[kind][id] = (change[kind][id] || 0) + value; };
    let won = 0, other = 0, games = 0;
    for (let week = 1; week <= end; week++) {
      const rows = replay.rowsOf(week);
      if (!replay.teamOf(week, roster)?.players) continue;
      const has = (team, id) => Boolean(replay.teamOf(week, team)?.players?.includes(id)), real = replay.scores(week), then = { ...real };
      // A player whom nobody has by now has no points to replay.
      const moves = movesOf({ season: first, trades, until: weekEnd(year, week) }).filter(([id]) => rows.some(row => row.players?.includes(id)));
      for (const team of new Set(moves.flatMap(([, { from, to }]) => [from, to]))) {
        const gone = new Set(moves.filter(([id, { to }]) => to === team && has(team, id)).map(([id]) => id));
        // To me everybody comes back; to another team only who is still where I sent him, or with me.
        const back = moves.filter(([id, { from, to }]) => from === team && !has(team, id) && (team === roster || has(to, id))).map(([id]) => id);
        const result = replay.week(week, team, gone, back);
        if (!result) continue;
        then[team] = result.without;
        add("points", team, result.without - result.points);
        add("max", team, -result.max);
      }
      const now = replay.wins(week, real), instead = replay.wins(week, then);
      for (const id in now) add("wins", id, instead[id] - now[id]);
      won += now[roster];
      other += instead[roster];
      games += replay.gamesAWeek;
    }
    if (!games) return null;

    const goals = trades.map(trade => goalOn({ trade, season: first, roster, them: trade.roster_ids.length === 2 ? trade.roster_ids.find(id => id !== roster) : null,
      sides: { me: piecesOf(trade, roster), them: sentBy(trade, roster) }, date: dayOf(trade.created), year })).filter(Boolean).map(goal => goal.rank <= goal.teams / 2 ? 1 : -1);
    const running = year === today.season && !today.over, playoffs = !running && (first.bracket || []).some(game => [game.t1, game.t2].includes(roster));
    const win = playoffs || goals.reduce((sum, goal) => sum + goal, 0) + (goals.at(-1) || 0) / 2 >= 0;
    const { drafted, place } = spotsOf({ chain, today }), kept = keptFirst({ season: first, roster, year });
    const own = win || !kept ? null : ownFirst({ season: first, roster, year, last: today.on, today, place, book: { spot: () => 0 }, change });
    return {
      leagueId: first.id, year, win, running, games, won, without: other, finish: finishOf(first, roster), sold: !win && !kept,
      deals: trades.map(trade => ({ id: String(trade.transaction_id), time: trade.created, date: dayOf(trade.created), sides: { me: piecesOf(trade, roster), them: sentBy(trade, roster) } })).reverse(),
      own: own && { season: own.season, at: own.at, was: own.was, sure: own.sure },
      // The record of a season that is over stays; my 1st moves until it is drafted.
      final: left || year < today.season && (win || year < today.season - 1 || Boolean(drafted({ season: String(year + 1), round: 1, roster_id: roster })))
    };
  }

  // How much better: wins, or spots earlier in the draft.
  const gain = one => one.win ? one.won - one.without : one.own.was - one.own.at;

  /*
   * What the screen lists: {win, build}, each {list: newest season first, and in
   * a year the one with the newest trade, total}; of the
   * seasons to build, sold: how many without my own 1st; open: how many are
   * still running, so that it has no spot yet.
   */
  function groups(seasons) {
    const sorted = list => ({ list: list.sort((a, b) => b.year - a.year || b.deals[0].time - a.deals[0].time), total: list.reduce((sum, one) => sum + gain(one), 0) });
    const build = seasons.filter(one => !one.win);
    return { win: sorted(seasons.filter(one => one.win)), build: { ...sorted(build.filter(one => one.own)), sold: build.filter(one => one.sold).length, open: build.filter(one => one.running && !one.sold).length } };
  }

  // What a trade added to my record until its last date, or null before the first week.
  function winsOf(entry) {
    const tally = record().latest(entry).record;
    return tally?.games ? tally.won - tally.without : null;
  }

  /*
   * Trades with a later grade by the best piece of a side ("me": what I got, "them": what I
   * gave), by its value on the trade date: [{position, entries: the trades, newest first, good:
   * share with a B or better now, wins: added on average, or null before the first week}].
   */
  function patterns(entries, side, positionOf) {
    const { latest, EVEN, LETTERS } = record(), rows = new Map(POSITIONS.map(position => [position, []]));
    for (const entry of entries) {
      if (entry.why || !entry.columns.at(-1)) continue;
      const best = entry.sides[side].reduce((top, piece) => piece.at[0].value > top.at[0].value ? piece : top);
      rows.get(best.pick ? "PICK" : positionOf(best.id))?.push(entry);
    }
    return [...rows].filter(([, list]) => list.length).map(([position, list]) => {
      const played = list.map(winsOf).filter(wins => wins !== null), grade = entry => LETTERS.indexOf(latest(entry).letter);
      return { position, entries: list.sort((a, b) => b.time - a.time), good: list.filter(entry => grade(entry) >= EVEN).length / list.length,
        wins: played.length ? played.reduce((sum, wins) => sum + wins, 0) / played.length : null };
    });
  }

  const api = { RULES, POSITIONS, season, gain, groups, winsOf, patterns };
  if (node) module.exports = api;
  else root.SCCTradeSeasons = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
