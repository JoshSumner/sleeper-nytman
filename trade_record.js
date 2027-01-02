"use strict";

/*
 * Trade Grades (TRADE-RECORD.2): how a trade turned out. Pure.
 *
 * Every trade between two teams gets a letter for the day it was made and for later:
 * one year on, and today or two years on, when the grade is final. Today's grade starts WAIT
 * days after the trade: before, one big game would decide it. An even trade is a B;
 * each step up or down is one letter (owner's rules, 2026-12-31):
 *   value   DAY more than they got, on the trade date; LATER from then on. At most MOST_VALUE.
 *   points  WEEKLY more a week from starts, without hindsight. At most MOST_POINTS. While
 *           a team builds, the gain of its own next 1st counts as value instead.
 *   title   a title, 2nd or 3rd, when someone who came in the trade started in the playoffs
 *   goal    on the trade date only. Win now: a better lineup. Build: a worse one, while
 *           the own next 1st is still there
 * Starts, injured games, wins and the record are information and never change a grade.
 *
 * A league season (see tradesOf and grade) is
 *   {id, league, rosters, bracket, traded, drafts, trades, replay}
 *   drafts   [{season, rounds, status, start, last, slots: {slot: roster}, picks: [{round, slot, player, by}]}]
 *   replay   SCCTradeReplay.season(...), or null while its weeks are not needed
 */
(function (root) {
  const node = typeof module === "object" && module.exports;
  const market = () => node ? require("./player_market_values.js") : root.SCCMarketValues;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;
  const picks = () => node ? require("./portfolio_picks.js") : root.SCCPortfolioPicks;

  // Another number here when a rule changes: saved results are then worked out again.
  const RULES = 4;
  const LETTERS = ["F", "D", "C−", "C", "C+", "B−", "B", "B+", "A−", "A", "A+"], EVEN = 6;
  const DAY = .07, LATER = .12, LEAST = 15, MOST_VALUE = 5, WEEKLY = 4, MOST_POINTS = 3, LINEUP = 2;
  // What a roster spot costs, as on the other screens, but fixed: an old grade must not
  // change because the market does tonight.
  const LEVEL = 105;
  const DAYS = 86400000, WAIT = 42, OLD_GAP = 46, FIRST_DAY = "2022-04-01", SHORT_DRAFT = 6;
  const HURT = ["I", "U", "O"], AWAY = ["R", "N"];
  // One clock for everybody, so that a grade does not depend on where it is read.
  const clock = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });

  const dayOf = time => clock.format(new Date(time));
  const plus = (day, count) => new Date(Date.parse(day) + count * DAYS).toISOString().slice(0, 10);
  const later = (day, years) => `${Number(day.slice(0, 4)) + years}${day.slice(4)}`.replace("-02-29", "-02-28");
  const least = (a, b) => a < b ? a : b;
  const limit = (value, most) => Math.max(-most, Math.min(most, value)) || 0;   // never "-0"
  const pickKey = pick => `${pick.season}|${pick.round}|${pick.roster_id}`;
  const letterOf = steps => LETTERS[Math.max(0, Math.min(LETTERS.length - 1, EVEN + steps))];

  // The Thursday after Labor Day, and the Monday of a week.
  function kickoff(year) {
    const first = new Date(Date.UTC(year, 8, 1)).getUTCDay();
    return `${year}-09-${String((8 - first) % 7 + 4).padStart(2, "0")}`;
  }
  const weekEnd = (year, week) => plus(kickoff(year), 7 * (week - 1) + 4);

  /*
   * Values of any day. newer: player_value_history.jsonl; older: player_value_history_2022.jsonl,
   * two days a month, so the nearest one within OLD_GAP days counts. curve: the value of
   * every rookie pick (rookie_draft_history.json), which shares a round's price among its spots.
   */
  function prices(newer, older, curve) {
    const from = newer[0].date, saved = new Map(), rounds = new Map(), seen = new Map();
    const gap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b));
    for (const day of [...older, ...newer]) for (const id in day.values) if (!seen.has(id)) seen.set(id, day.date);

    function books(on) {
      if (!saved.has(on)) {
        let list;
        if (on >= from) {
          let low = 0, high = newer.length - 1;
          while (low < high) { const middle = Math.ceil((low + high) / 2); if (newer[middle].date <= on) low = middle; else high = middle - 1; }
          list = [newer[low]];
        } else list = older.filter(day => gap(day.date, on) <= OLD_GAP * DAYS).sort((a, b) => gap(a.date, on) - gap(b.date, on));
        saved.set(on, list);
      }
      return saved.get(on);
    }

    function of(id, on) {
      for (const day of books(on)) if (day.values[id] != null) return day.values[id];
      return null;
    }

    // A pick of a round, wherever it falls. Rounds 4 and 5 are often without a price.
    function round(season, number, on) {
      const key = `${season}|${number}|${on}`;
      if (!rounds.has(key)) {
        let value = number >= 4 ? 0 : null;
        for (const day of books(on)) {
          const list = ["", " early", " mid", " late"].map(part => day.values[`${season} R${number}${part}`]).filter(price => price != null);
          if (!list.length) continue;
          value = list.reduce((a, b) => a + b) / list.length;
          break;
        }
        rounds.set(key, value);
      }
      return rounds.get(key);
    }

    function spot(season, number, slot, on) {
      const base = round(season, number, on);
      if (base === null || number > 4) return base;
      const part = curve.slice((number - 1) * 12, number * 12);
      return Math.round(part[Math.min(11, slot - 1)] * base * 12 / part.reduce((a, b) => a + b));
    }

    // He had a price once, so no price on a later day means that he is worth nothing.
    return { from, of, round, spot, known: (id, on) => seen.has(id) && seen.get(id) <= on };
  }

  // The rookie draft of a league season: the first short one. Trades made before the
  // startup draft was over sent startup picks, which Sleeper writes like rookie picks.
  function draftsOf(season) {
    const list = season.drafts || [], long = list.filter(draft => draft.rounds > SHORT_DRAFT);
    const short = list.filter(draft => draft.rounds <= SHORT_DRAFT).sort((a, b) => a.start - b.start), rookie = short.find(draft => draft.status === "complete") || null;
    return {
      startup: long.some(draft => draft.status !== "complete") ? Infinity : Math.max(0, ...long.map(draft => draft.last || draft.start)),
      rookie, over: rookie ? rookie.last || rookie.start : 0, open: !rookie && short.length > 0
    };
  }

  // pick -> the player who was drafted with it, for a league and its later seasons.
  const made = new WeakMap();
  function madeOf(season) {
    if (!made.has(season)) {
      const { rookie } = draftsOf(season), result = new Map();
      for (const pick of rookie?.picks || []) {
        const owner = rookie.slots?.[pick.slot];
        if (owner) result.set(`${rookie.season}|${pick.round}|${owner}`, { id: String(pick.player), by: pick.by, slot: pick.slot, on: dayOf(rookie.last || rookie.start) });
      }
      made.set(season, result);
    }
    return made.get(season);
  }

  const mine = (season, me) => season.rosters.find(team => String(team.owner_id) === String(me) || (team.co_owners || []).map(String).includes(String(me)))?.roster_id ?? null;

  const piecesOf = (trade, roster) => [
    ...Object.entries(trade.adds || {}).filter(([, to]) => to === roster).map(([id]) => ({ id: String(id) })),
    ...(trade.draft_picks || []).filter(pick => pick.owner_id === roster).map(pick => ({ pick: { season: String(pick.season), round: pick.round, roster_id: pick.roster_id } }))
  ];

  // What a team gave away.
  const sentBy = (trade, roster) => [
    ...Object.entries(trade.drops || {}).filter(([, from]) => from === roster).map(([id]) => ({ id: String(id) })),
    ...(trade.draft_picks || []).filter(pick => pick.previous_owner_id === roster).map(pick => ({ pick: { season: String(pick.season), round: pick.round, roster_id: pick.roster_id } }))
  ];

  // {me, them} without values: what both teams got.
  function sidesOf(trade, roster) {
    const other = trade.roster_ids.find(id => id !== roster);
    return { me: piecesOf(trade, roster), them: piecesOf(trade, other) };
  }

  // Why a trade gets no grade, as far as the trade itself shows, or "".
  function without(trade, season) {
    if (trade.roster_ids.length !== 2) return "teams";
    const own = (trade.draft_picks || []).some(pick => String(pick.season) === String(season.league.season));
    if (own) {
      const { startup, over, open } = draftsOf(season);
      if (trade.created < startup) return "startup";
      if (!open && trade.created > over) return "late";
    }
    return trade.roster_ids.some(id => !piecesOf(trade, id).length) ? "money" : "";
  }

  /*
   * Where picks fall, seen from a league season and its later ones (chain, before and today
   * as in grade): drafted, in the order, or by the results of the season before. Before
   * that regular season is over nobody knows.
   */
  function spotsOf({ chain, before = null, today }) {
    const seasons = before ? [before, ...chain] : chain, isToday = on => on === today.on;
    const drafted = pick => { for (const season of chain) { const found = madeOf(season).get(pickKey(pick)); if (found) return found; } return null; };
    function place(pick, on) {
      const shown = isToday(on) && !drafted(pick) && today.spots?.get(pickKey(pick));
      if (shown) return shown;
      const now = isToday(on) && today.over && Number(pick.season) === today.season + 1, season = seasons.find(one => Number(one.league.season) === Number(pick.season) - 1);
      if (on < `${pick.season}-01-05` && !now) {
        // While the playoffs are on, by the standings: who will win was not known that day.
        const played = Number(pick.season) - 1, start = Number(season?.league.settings?.playoff_week_start) || 15, slot = on > weekEnd(played, start - 1) && season?.replay?.spot(pick.roster_id);
        return slot ? { slot, sure: false } : null;
      }
      const done = drafted(pick);
      if (done) return { slot: done.slot, sure: true };
      if (!season) return null;
      const range = picks().placeRanges({ league: season.league, rosters: season.rosters, winners: season.bracket }).get(pick.roster_id);
      return range ? { slot: season.rosters.length - Math.round((range.min + range.max) / 2) + 1, sure: false } : null;
    }
    return { drafted, place };
  }

  const WHY = {
    startup: "Startup draft", late: "Picks of a draft after the rookie draft", teams: "Three or more teams", money: "Only budget money on one side",
    price: "No market value", quarterback: "Quarterback in a league that starts one"
  };

  /*
   * One trade. chain: its league season and the later ones, in order; before: the season
   * before it, or null. roster: my team. prices: see above. position(id): of a player.
   * today: {on: date, season: played now or last, over: its regular season is over, spots:
   * Map "season|round|roster" -> {slot, sure} of the picks as the app shows them, or null}.
   * left: the league went on without me, so nothing counts after its last season.
   * Returns {why} and what was traded without a grade, else the record the screen draws.
   * final: the result never changes again. next: the day of the first grade after the trade
   * date, while that is still to come; a date without a grade is null in columns.
   */
  function grade({ trade, chain, before = null, roster, prices: book, position, today, left = false }) {
    const first = chain[0], date = dayOf(trade.created), year = Number(first.league.season);
    const about = { id: String(trade.transaction_id), leagueId: first.id, time: trade.created, date, year };
    const none = (why, final = true) => ({ ...about, why, final, sides: { me: piecesOf(trade, roster), them: sentBy(trade, roster) } }), why = without(trade, first);
    if (why) return none(why);
    const them = trade.roster_ids.find(id => id !== roster), newest = chain.at(-1), lastYear = Number(newest.league.season);
    // ---- the dates ----
    const end = later(date, 2), gone = left ? `${lastYear + 1}-01-05` : null;
    let last = least(end, today.on), final = end <= today.on;
    if (gone && gone < last) { last = gone > date ? gone : date; final = true; }
    const due = plus(date, WAIT), early = last < due, next = early && !final ? due : null;
    const middle = later(date, 1).slice(0, 7) < last.slice(0, 7) ? later(date, 1) : null, dates = [date, middle, early ? null : last], isToday = on => on === today.on;
    const after = chain.flatMap(season => season.trades).filter(other => other.created > trade.created).sort((a, b) => a.created - b.created);
    const { drafted, place } = spotsOf({ chain, before, today });
    const kicks = id => ["K", "DEF"].includes(position(id));

    const pickValue = (pick, on) => { const spot = place(pick, on); return spot ? book.spot(pick.season, pick.round, spot.slot, on) : book.round(pick.season, pick.round, on); };

    // A piece on a later day: still there, drafted, traded again (that day's value) or dropped.
    function follow(piece, side, on) {
      let id = piece.id, since = trade.created, chosen = null;
      if (piece.pick) {
        const sent = after.find(other => other.draft_picks?.some(pick => pickKey(pick) === pickKey(piece.pick) && pick.previous_owner_id === side)), day = sent && dayOf(sent.created);
        if (sent && day <= on) return { value: pickValue(piece.pick, day), again: day, spot: place(piece.pick, day) };
        const done = drafted(piece.pick);
        if (!done || done.on > on) return { value: pickValue(piece.pick, on), spot: place(piece.pick, on) };
        id = done.id;
        chosen = done;
        since = Date.parse(done.on);
      }
      const known = { id, ...(chosen ? { slot: chosen.slot } : {}) };
      const sent = after.find(other => other.created >= since && other.drops?.[id] === side), day = sent && dayOf(sent.created);
      if (sent && day <= on) return { value: book.of(id, day) ?? 0, ...known, again: day };
      const season = chain.find(one => on <= `${Number(one.league.season) + 1}-02-15`) || newest, played = Number(season.league.season);
      let here = null;
      if (isToday(on)) here = season.rosters.find(team => team.roster_id === side)?.players;
      else if (on >= kickoff(played) && season.replay) {
        for (let week = season.replay.last; week >= 1 && !here; week--) if (weekEnd(played, week) <= on && season.replay.rowsOf(week).length) here = season.replay.teamOf(week, side)?.players || [];
      }
      if (here && !here.includes(id)) return { value: 0, ...known, dropped: true };
      const nothing = on >= book.from || kicks(id) || book.known(id, on) || chosen && on >= plus(chosen.on, 30);
      return { value: book.of(id, on) ?? (nothing ? 0 : null), ...known };
    }

    const sides = sidesOf(trade, roster), teams = { me: roster, them };
    for (const side of ["me", "them"]) for (const piece of sides[side]) {
      piece.at = dates.map((on, i) => on === null ? null : i ? follow(piece, teams[side], on)
        : piece.pick ? { value: pickValue(piece.pick, date), spot: place(piece.pick, date) } : { id: piece.id, value: book.of(piece.id, date) ?? (kicks(piece.id) ? 0 : null) });
      piece.use = dates.map(() => ({ games: 0, healthy: 0, out: 0, starts: 0, points: 0, wins: 0 }));
      piece.playoffs = {};
    }
    const all = [...sides.me, ...sides.them];
    if (all.some(piece => piece.at.some(at => at && at.value === null))) return none("price", final || all.some(piece => piece.at[0].value === null));
    if (all.some(piece => piece.at.some(at => at?.id && position(at.id) === "QB")) && !twoQuarterbacks(first.league)) return none("quarterback");

    // ---- the weeks ----
    const idOn = (piece, on) => { if (piece.id) return piece.id; const done = drafted(piece.pick); return done && done.on <= on ? done.id : null; };
    const tally = () => dates.map(() => ({ won: 0, without: 0, games: 0 })), record = tally(), knockout = tally(), used = dates.map(() => ({}));
    const change = { wins: {}, points: {}, max: {} }, atOnce = { games: 0, wins: 0 };
    for (const season of chain) {
      const { replay } = season, played = Number(season.league.season);
      if (!replay) continue;
      const scores = {};
      for (let week = 1; week <= replay.last; week++) {
        const on = weekEnd(played, week), rows = replay.rowsOf(week);
        if (season === first && on < date || on > last || !rows.length) continue;
        const mineRow = replay.teamOf(week, roster), theirRow = replay.teamOf(week, them);
        if (!mineRow?.players || !theirRow?.players) continue;
        const phases = middle && on <= middle ? [1, 2] : [2];
        const mineNow = sides.me.map(piece => idOn(piece, on)).filter(id => id && mineRow.players.includes(id));
        const theirsNow = sides.them.map(piece => idOn(piece, on)).filter(id => id && theirRow.players.includes(id));
        // To me they all come back, also from a third team; nobody has points for one without a team.
        const back = sides.them.map(piece => idOn(piece, on)).filter(id => id && !mineRow.players.includes(id) && rows.some(row => row.players?.includes(id)));
        const a = replay.week(week, roster, new Set(mineNow), back), b = replay.week(week, them, new Set(theirsNow), mineNow);
        if (!a || !b) continue;
        const real = replay.scores(week), other = { ...real, [roster]: a.without, [them]: b.without };
        scores[week] = { real, other, alone: {} };
        for (const phase of phases) ((used[phase][played] ??= { me: 0, them: 0, weeks: 0 }).weeks++);
        const regular = week < replay.playoffs, won = regular ? replay.wins(week, real) : null;
        if (regular) {
          const then = replay.wins(week, other);
          for (const phase of phases) { record[phase].games += replay.gamesAWeek; record[phase].won += won[roster]; record[phase].without += then[roster]; }
          // Only the draft after the first season counts for a team that builds.
          if (season === first) {
            atOnce.games += replay.gamesAWeek;
            atOnce.wins += won[roster] - then[roster];
            for (const id in won) change.wins[id] = (change.wins[id] || 0) + then[id] - won[id];
            for (const [id, team] of [[roster, a], [them, b]]) {
              change.points[id] = (change.points[id] || 0) + team.without - team.points;
              change.max[id] = (change.max[id] || 0) - team.max;
            }
          }
        }
        for (const [side, id, row, here] of [["me", roster, mineRow, mineNow], ["them", them, theirRow, theirsNow]]) for (const piece of sides[side]) {
          const player = idOn(piece, on);
          if (!player || !here.includes(player)) continue;
          const letter = replay.letter(player, week), fit = replay.healthy(player, week, row);
          if (letter === "B" || !fit && !letter) continue;
          const hurt = !fit && (HURT.includes(letter) || letter === "Q"), away = !fit && AWAY.includes(letter), started = row.starters.includes(player), points = started ? row.players_points?.[player] || 0 : 0;
          let wins = 0;
          if (started) {
            const alone = replay.week(week, id, new Set([player]), [], false).without;
            if (regular) wins = won[id] - replay.wins(week, { ...real, [id]: alone })[id];
            else { scores[week].alone[`${id}|${player}`] = alone; piece.playoffs[played] = (piece.playoffs[played] || 0) + 1; }
          }
          for (const phase of phases) {
            const use = piece.use[phase];
            use.games++;
            if (hurt) use.out++;
            else if (!away) use.healthy++;
            if (started && !hurt) use.starts++;
            use.points += points;
            use.wins += wins;
            used[phase][played][side] += points;
          }
        }
      }
      for (const [side, id] of [["me", roster], ["them", them]]) for (const game of replay.games(id)) {
        if (!game.done || !game.rival || !game.weeks.every(week => scores[week])) continue;
        const total = (kind, team) => game.weeks.reduce((sum, week) => sum + (scores[week][kind][team] || 0), 0);
        if (total("real", id) > total("real", game.rival) !== game.won) continue;
        const phases = middle && weekEnd(played, game.weeks.at(-1)) <= middle ? [1, 2] : [2];
        if (side === "me") for (const phase of phases) {
          knockout[phase].games++;
          knockout[phase].won += game.won ? 1 : 0;
          knockout[phase].without += total("other", roster) > total("other", game.rival) ? 1 : 0;
        }
        for (const piece of sides[side]) {
          const player = piece.id || idOn(piece, weekEnd(played, game.weeks[0])), key = `${id}|${player}`;
          if (!player || !game.weeks.some(week => scores[week].alone[key] != null)) continue;
          const alone = game.weeks.reduce((sum, week) => sum + (scores[week].alone[key] ?? scores[week].real[id]), 0);
          const wins = (game.won ? 1 : 0) - (alone > total("real", game.rival) ? 1 : 0);
          for (const phase of phases) piece.use[phase].wins += wins;
        }
      }
    }

    // ---- what the team was after that day ----
    const goal = goalOn({ trade, season: first, roster, them, sides, date, year });
    const win = !goal || goal.rank <= goal.teams / 2;
    const mineFirst = ownFirst({ season: first, roster, year, last: today.on, today, place, book, change }), own = win || mineFirst?.on > last ? null : mineFirst;

    // ---- the letters ----
    const pieces = Math.max(1, Math.min(sides.me.length, sides.them.length)), total = (side, i) => sides[side].reduce((sum, piece) => sum + market().above(piece.at[i].value, LEVEL), 0);
    const valueSteps = (a, b, size) => {
      const gain = a - b, share = Math.abs(gain) / (Math.max(a, b) + LEVEL * pieces);
      return limit(Math.sign(gain) * Math.min(Math.round(share / size), Math.floor(Math.abs(gain) / LEAST)), MOST_VALUE);
    };
    const columns = dates.map((on, i) => {
      if (on === null) return null;
      const column = { on, me: total("me", i), them: total("them", i), steps: {} };
      if (!i) {
        column.steps.value = valueSteps(column.me, column.them, DAY);
        column.steps.goal = !goal ? 0 : win ? (goal.lineup >= LINEUP ? 1 : 0) : goal.lineup <= -LINEUP && goal.own ? 1 : 0;
      } else {
        if (own && on >= own.on) { column.own = own; column.me += own.worth; }
        const years = Object.entries(used[i]).filter(([played]) => win || Number(played) !== year).map(([, entry]) => entry);
        const sum = key => years.reduce((count, entry) => count + entry[key], 0), weeks = sum("weeks");
        column.points = weeks ? [Math.round(sum("me")), Math.round(sum("them"))] : null;
        column.places = chain.filter(season => isToday(on) || `${Number(season.league.season) + 1}-01-01` <= on).map(season => [finishOf(season, roster), String(season.league.season)])
          .filter(([place, played]) => place && sides.me.some(piece => piece.playoffs[played]));
        column.steps.value = valueSteps(column.me, column.them, LATER);
        column.steps.points = weeks ? limit(Math.trunc((sum("me") - sum("them")) / weeks / WEEKLY), MOST_POINTS) : 0;
        column.steps.title = column.places.length ? 1 : 0;
        column.record = record[i];
        column.knockout = knockout[i];
      }
      column.total = Object.values(column.steps).reduce((a, b) => a + b, 0);
      column.letter = letterOf(column.total);
      return column;
    });
    for (const piece of all) for (const at of piece.at) if (at) at.points = market().above(at.value, LEVEL);
    // inSeason: what it did in the season it was made in, for the list of that season.
    return { ...about, final, next, goal: goal && { ...goal, win }, columns, sides, inSeason: { wins: atOnce.games ? atOnce.wins : null, spots: mineFirst ? mineFirst.was - mineFirst.at : null } };
  }

  function finishOf(season, roster) {
    const final = (season.bracket || []).find(game => game.p === 1), third = (season.bracket || []).find(game => game.p === 3);
    return final?.w === roster ? "1st" : final?.l === roster ? "2nd" : third?.w === roster ? "3rd" : "";
  }

  // Two spots a quarterback can start in, as in the leagues behind the values.
  const twoQuarterbacks = league => (league.roster_positions || []).filter(slot => lineups().canFill(["QB"], slot)).length >= 2;

  // The rank of my lineup in the league before the trade, and how many points a week the
  // trade gave it that day, by points a game so far.
  function goalOn({ trade, season, roster, them, sides, date, year }) {
    const { replay } = season;
    if (!replay) return null;
    const week = date >= kickoff(year) ? Number(trade.leg) || 1 : 1;
    let rows = replay.rowsOf(Math.min(replay.last, week));
    // Before the first week of a new season only the rosters are there.
    if (!rows.length) rows = season.rosters;
    if (!rows.length) return null;
    const names = side => sides[side].filter(piece => piece.id).map(piece => piece.id), line = ids => replay.strength([...ids], week);
    const swap = (ids, out, back) => { const next = new Set(ids); out.forEach(id => next.delete(id)); back.forEach(id => next.add(id)); return next; };
    const teams = rows.map(row => {
      const before = row.roster_id === roster ? swap(row.players || [], names("me"), names("them")) : row.roster_id === them ? swap(row.players || [], names("them"), names("me")) : new Set(row.players || []);
      return { id: row.roster_id, players: before, points: line(before) };
    }).sort((a, b) => b.points - a.points);
    const team = teams.find(one => one.id === roster);
    if (!team) return null;
    return { rank: teams.indexOf(team) + 1, teams: teams.length, lineup: line(swap(team.players, names("them"), names("me"))) - team.points,
      own: !sold(season, year, roster) };
  }

  // Whether another team has my own 1st of the next draft, by the trades of that season.
  const sold = (season, year, roster) => (season.traded || []).some(pick => String(pick.season) === String(year + 1) && pick.round === 1 && pick.roster_id === roster && pick.owner_id !== roster);

  // Whether my own next 1st was still mine when the regular season ended. Sold later, its
  // better spot was part of the price.
  function keptFirst({ season, roster, year }) {
    const key = pickKey({ season: year + 1, round: 1, roster_id: roster }), end = weekEnd(year, (Number(season.league.settings?.playoff_week_start) || 15) - 1);
    const sale = season.trades.filter(trade => dayOf(trade.created) > end).sort((a, b) => a.created - b.created).flatMap(trade => trade.draft_picks || []).find(pick => pickKey(pick) === key);
    return sale ? sale.previous_owner_id === roster : !sold(season, year, roster);
  }

  // My own 1st of the next draft, as it is and without these trades (change: see replay.spot),
  // or null when I did not have it or that season is not over.
  function ownFirst({ season, roster, year, last, today, place, book, change }) {
    if (!Object.keys(change.wins).length) return null;
    if (!keptFirst({ season, roster, year }) || year === today.season && !today.over) return null;
    const pick = { season: String(year + 1), round: 1, roster_id: roster };
    const on = least(`${year + 1}-01-05`, today.on), real = season.replay.spot(roster), other = season.replay.spot(roster, change);
    if (on > last || real === null) return null;
    const now = place(pick, on), at = now?.slot ?? real, was = Math.max(1, Math.min(season.rosters.length, at + other - real));
    return { season: pick.season, on, at, was, sure: Boolean(now?.sure), worth: book.spot(pick.season, 1, at, on) - book.spot(pick.season, 1, was, on) };
  }

  const latest = record => record.columns.at(-1) || record.columns[0];
  // 1 better than on the trade date, -1 worse, 0 the same; null without a later grade.
  const trend = record => record.columns.at(-1) ? Math.sign(latest(record).total - record.columns[0].total) : null;

  const api = { RULES, LETTERS, EVEN, LEVEL, FIRST_DAY, WHY, pickKey, dayOf, kickoff, weekEnd, letterOf, prices, mine, sidesOf, piecesOf, sentBy, without, draftsOf, madeOf, spotsOf, goalOn, keptFirst, ownFirst, finishOf, grade, latest, trend };
  if (node) module.exports = api;
  else root.SCCTradeRecord = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
