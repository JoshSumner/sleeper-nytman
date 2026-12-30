"use strict";

/*
 * Commissioner rules (COMMISSIONER.1): next year's draft order and the payouts of a
 * dynasty league. Pure; the settings are in commissioner_leagues.js.
 *
 * Draft order: Max PF of the regular season, lowest first. The places in "last"
 * (3rd, 2nd, 1st) pick at the end. While playoff games are open, every way they can
 * end is worked out, so a team has all the picks it can still get.
 * Unknown is never a pick: a missing Max PF or bracket gives no order.
 */
(function (root) {
  const LAST = [3, 2, 1];
  const MAX_OPEN_GAMES = 10;
  const PLACES = [["first", 1], ["second", 2], ["third", 3]];

  const number = value => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
  const idOf = value => number(value) > 0 ? Number(value) : null;

  // Sleeper splits points into a whole part and hundredths.
  function points(roster, field) {
    const whole = number(roster?.settings?.[field]);
    return whole == null ? null : whole + (number(roster.settings[`${field}_decimal`]) ?? 0) / 100;
  }

  // Best ball leagues can come without Max PF: there the best lineup always starts.
  const maxPf = (roster, bestBall) => points(roster, "ppts") ?? (bestBall ? points(roster, "fpts") : null);

  /*
   * Every way the bracket can end: [Map roster id -> final place], or null when the
   * teams of an open game are not known yet.
   */
  function outcomes(winners) {
    if (!Array.isArray(winners) || !winners.length) return null;
    const games = [...winners].sort((a, b) => a.r - b.r || a.m - b.m), found = [];
    if (!games.some(game => Number(game.p) === 1)) return null;
    if (games.filter(game => !idOf(game.w)).length > MAX_OPEN_GAMES) return null;
    const team = (game, slot, results) => {
      const from = game[`${slot}_from`], source = from && results.get(Number(from.w ?? from.l));
      return idOf(game[slot]) ?? (source ? (from.w != null ? source.w : source.l) : null);
    };
    const play = (index, results, places) => {
      if (index === games.length) return Boolean(found.push(places));
      const game = games[index], a = team(game, "t1", results), b = team(game, "t2", results), won = idOf(game.w);
      if (!a || !b || (won && won !== a && won !== b)) return false;
      return (won ? [won] : [a, b]).every(w => {
        const l = w === a ? b : a, place = number(game.p), next = new Map(places);
        if (place >= 1) next.set(w, place).set(l, place + 1);
        return play(index + 1, new Map(results).set(Number(game.m), { w, l }), next);
      });
    };
    return play(0, new Map(), new Map()) ? found : null;
  }

  // Map roster id -> [picks] for one way to end. Teams level on Max PF share theirs.
  function order(teams, places, last) {
    const end = last.map(place => teams.find(team => places.get(team.id) === place)).filter(Boolean);
    const rest = teams.filter(team => !end.includes(team)).sort((a, b) => a.maxPf - b.maxPf);
    const picks = new Map();
    rest.forEach(team => picks.set(team.id, rest.flatMap((other, i) => other.maxPf === team.maxPf ? [i + 1] : [])));
    end.forEach((team, i) => picks.set(team.id, [rest.length + i + 1]));
    return picks;
  }

  const setup = (settings, name) => {
    const own = settings.leagues[name] || {};
    return { prizes: { ...settings.usual, ...own.prizes }, last: own.last || LAST, jackpot: own.jackpot || null, bonus: own.bonus === true };
  };

  // The teams that start in round two of the title bracket: the top two seeds of six.
  function byes(winners) {
    const first = new Set(winners.filter(game => Number(game.r) === 1).flatMap(game => [idOf(game.t1), idOf(game.t2)]));
    const title = winners.filter(game => Number(game.r) === 2 && (game.p == null || Number(game.p) === 1));
    return title.flatMap(game => ["t1", "t2"].filter(slot => !game[`${slot}_from`]).map(slot => idOf(game[slot]))).filter(id => id && !first.has(id));
  }

  /*
   * One league: {status, open, rows, prizes, last}.
   * status  "season" regular season still on, "unknown" not enough data,
   *         "open" playoff games left, "final"
   * rows    {id, ownerId, maxPf, picks, places, points}, in draft order. places are the
   *         prize places the team can still get (0 = none); points: scored the most
   * prizes  {key, amount, teams, final, tied, lost}. teams: who has it or can still win
   *         it; lost: nobody can this season (the jackpot, which also has
   *         its name and next season's amount)
   * bonus   {pick, teams} of the consolation winner's extra pick, or null
   * champion: owner id of last season's champion; losers: the consolation bracket.
   * Only leagues with a jackpot or bonus pick need them.
   */
  function league({ league, rosters, winners, losers, champion, week, settings }) {
    const { prizes, last, jackpot, bonus } = setup(settings, league.name), bestBall = Number(league.settings?.best_ball) === 1;
    const teams = (rosters || []).map(roster => ({
      id: idOf(roster.roster_id), ownerId: String(roster.owner_id ?? ""), maxPf: maxPf(roster, bestBall), scored: points(roster, "fpts")
    }));
    const start = number(league.settings?.playoff_week_start);
    const over = start > 0 && number(week) != null && week >= start;
    const complete = teams.length > 0 && teams.every(team => team.id && team.maxPf != null);
    const ways = over && complete ? outcomes(winners) : null;
    const orders = ways?.map(places => order(teams, places, last));
    const unique = list => [...new Set(list)].sort((a, b) => a - b);
    const most = over && teams.length && teams.every(team => team.scored != null) ? Math.max(...teams.map(team => team.scored)) : null;

    const rows = teams.map(team => ({
      id: team.id, ownerId: team.ownerId, maxPf: team.maxPf,
      picks: orders ? unique(orders.flatMap(picks => picks.get(team.id))) : [],
      places: ways ? unique(ways.map(places => places.get(team.id) <= 3 ? places.get(team.id) : 0)) : [],
      points: prizes.points > 0 && most != null && team.scored === most
    })).sort((a, b) => (a.picks[0] ?? 0) - (b.picks[0] ?? 0) || (a.picks.at(-1) ?? 0) - (b.picks.at(-1) ?? 0) ||
      (a.maxPf ?? Infinity) - (b.maxPf ?? Infinity));

    const list = PLACES.map(([key, place]) => {
      const can = rows.filter(row => row.places.includes(place)).map(row => row.id);
      return { key, amount: prizes[key], teams: can, final: can.length === 1, tied: false };
    });
    const top = rows.filter(row => row.points).map(row => row.id), seeds = ways && prizes.bye > 0 ? byes(winners) : [];
    if (prizes.bye > 0) for (const i of [0, 1]) {
      const team = seeds.length === 2 ? [seeds[i]] : [];
      list.push({ key: "bye", amount: prizes.bye, teams: team, final: team.length === 1, tied: false });
    }
    for (const row of rows) row.bye = seeds.length === 2 && seeds.includes(row.id);
    list.push({ key: "points", amount: prizes.points, teams: top, final: top.length === 1, tied: top.length > 1 });
    if (jackpot) {
      const again = rows.find(row => champion && row.ownerId === String(champion));
      list.push({ key: "jackpot", name: jackpot.name || "Jackpot", tied: false,
        amount: jackpot.yearly * (Number(league.season) - jackpot.since + 1), next: jackpot.yearly * (Number(league.season) - jackpot.since + 2),
        teams: again?.places.includes(1) ? [again.id] : [], final: again?.places.join() === "1",
        lost: Boolean(champion && ways && !again?.places.includes(1)) });
    }
    const extra = over && bonus ? outcomes(losers) : null;
    return {
      season: Number(league.season),
      bonus: bonus ? { pick: teams.length + 1, teams: extra ? unique(extra.map(places => [...places].find(([, place]) => place === 1)[0])) : [] } : null,
      status: !over ? "season" : !ways ? "unknown" : ways.length > 1 ? "open" : "final",
      open: ways ? winners.filter(game => !idOf(game.w)).length : 0,
      rows, prizes: list.filter(prize => prize.amount > 0), last, ownRule: last !== LAST
    };
  }

  /*
   * What everyone gets over all leagues: {people, decided, total}. people:
   * [{ownerId, amount, prizes: [{key, amount, league}]}], most money first.
   * results: [{name, result}]. Only decided prizes count.
   */
  function payouts(results) {
    const people = new Map();
    let decided = 0, total = 0;
    for (const { name, result } of results) {
      for (const prize of result.prizes) {
        // A jackpot that nobody can win this season is not paid out.
        if (!prize.lost) total += prize.amount;
        const row = prize.final ? result.rows.find(team => team.id === prize.teams[0]) : null;
        if (!row) continue;
        decided += prize.amount;
        // A team without a manager is nobody else's.
        const key = row.ownerId || `${name}:${row.id}`;
        const person = people.get(key) || people.set(key, { ownerId: row.ownerId, rosterId: row.id, amount: 0, prizes: [] }).get(key);
        person.amount += prize.amount;
        person.prizes.push({ key: prize.key, amount: prize.amount, league: name });
      }
    }
    return { people: [...people.values()].sort((a, b) => b.amount - a.amount), decided, total };
  }

  // Names in the settings that no loaded league has: renamed or misspelled.
  const unmatched = (settings, names) => Object.keys(settings.leagues).filter(name => !names.includes(name));

  const api = { LAST, outcomes, byes, setup, order, league, payouts, unmatched, maxPf };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCCommissioner = api;
})(globalThis);
