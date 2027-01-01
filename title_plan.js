/*
 * Title plan (TITLE-PROFILE.2)
 * Pure helpers for "Build my plan": up to three fair trades with different managers
 * that raise my team's chance to reach the championship game most, when to make each,
 * and what would lower it. The chance is the one of title_chance.js, the search and
 * all trade rules are those of trade_partners.js.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2026-12-31):
 *   A plan may ask for a running back at any time, also for the season after. Trade
 *   Suggestions and Best Deals keep the "last piece" rule.
 *   Every goal says what it means, with its season.
 * Other rules: a trade must raise the chance for the goal by two points (17% to 19%) or
 *   more, as much as one point of the chance to win it all, and may not cost more in the other season than it brings in this one.
 *   Players who come in the plan are not sent on, so every trade also works alone.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const load = (file, name) => node ? require(file) : root[name];
  const chance = () => load("./title_chance.js", "SCCTitleChance"), partners = () => load("./trade_partners.js", "SCCTradePartners"), lineups = () => load("./best_ball.js", "SCCBestBall");

  const MOVES = 3;
  const LEAST = .02;          // of the chance: two points
  const OTHER = .25;          // how much the other season counts when trades are compared
  const PIECE = .002;         // a trade with fewer pieces is easier to agree on
  const STARS = 10;           // of my players tried in "what would lower your chance"
  const NEAR = .1;            // an example's price, up or down
  const YEARS = { points: 0, expected: 1, expectedAfter: 2 };   // seasons from the last one
  const LINEUP = .75;         // see judge(): found most in the owner's 20 leagues
  const SEASON = .03;         // of a trade's value: less than this is no reason to hurry or wait

  const sum = list => list.reduce((total, n) => total + n, 0);
  const isPick = piece => piece.position === "PICK";

  const meaning = (goal, season) => ({
    now: `Win now raises your chance to reach the ${season} championship game. It may cost some of your chance for ${season + 1}.`,
    build: `Build raises your chance to reach the ${season + 1} championship game, with picks and players in their prime. It may cost some of your chance for ${season}.`,
    both: `Both looks for the best average of ${season} and ${season + 1}.`
  })[goal];

  // What a change of both chances is worth for a goal, and whether it is worth it.
  const gainOf = (goal, { next, after }) => goal === "now" ? next : goal === "build" ? after : (next + after) / 2;
  const otherOf = (goal, { next, after }) => goal === "now" ? after : goal === "build" ? next : 0;
  function worth(goal, change) {
    const gain = gainOf(goal, change), other = otherOf(goal, change);
    return gain >= LEAST - 1e-9 && other >= -gain ? gain + OTHER * other : null;
  }

  // ---- The league, with its chances ----

  // Only players who could start in one of the seasons, even after two have left.
  function starters(players, slots) {
    const { canFill } = lineups(), { expected } = chance(), kept = new Set();
    for (const years of [0, 1, 2]) {
      const seen = new Map();
      for (const player of players.filter(entry => entry.points !== null).map(entry => [entry, expected(entry, years)]).sort((a, b) => b[1] - a[1]).map(([entry]) => entry)) {
        const key = player.eligible.join(), before = seen.get(key) || 0;
        seen.set(key, before + 1);
        if (before < slots.filter(slot => canFill(player.eligible, slot)).length + 2) kept.add(player);
      }
    }
    return [...kept];
  }

  // teams: [{rosterId, players, picks}] as for title_chance.js.
  // base: today's league, when these are its teams after trades.
  function begin({ teams, slots, drafted = false, base = null }) {
    const { expected } = chance();
    const list = teams.map(team => ({
      rosterId: team.rosterId, picks: team.picks || 0, value: sum(team.players.map(player => player.value || 0)),
      // Points of the three seasons, once for the whole search.
      players: starters(team.players, slots).map(player => ({ id: player.id, eligible: player.eligible, by: [0, 1, 2].map(years => expected(player, years)) })),
      all: new Map(team.players.map(player => [player.id, player]))
    }));
    return finish({ slots, drafted, base, teams: list });
  }

  const best = (players, slots, years) => lineups().bestLineup(slots, players.map(player => ({ id: player.id, eligible: player.eligible, points: player.by[years] }))).total;
  // Only the lineups the weights need: last season's points count once rookies are drafted.
  const measure = (team, { slots, drafted }) => ({ value: team.value, picks: team.picks, expectedAfter: best(team.players, slots, 2),
    ...(drafted ? { points: best(team.players, slots, 0) } : { expected: best(team.players, slots, 1) }) });

  // Today's chances are those of Title Profile. Trades count from there, by the weights
  // tested on real trades. base: today's parts, strengths and what a point of each counts.
  function finish(state) {
    const { both, slopes, traded, finals } = chance(), parts = state.teams.map(team => team.parts ||= measure(team, state));
    let { base } = state, next, after;
    if (!base) {
      [next, after] = both(parts, state.drafted);
      base = { parts, next, after, per: slopes(parts, state.drafted) };
    } else {
      next = traded(base.parts, parts, base.next, base.per.next);
      after = traded(base.parts, parts, base.after, base.per.after);
    }
    const [soon, later] = [next, after].map(finals);
    return { ...state, base, strengths: { next, after }, chances: new Map(state.teams.map((team, i) => [team.rosterId, { next: soon[i], after: later[i] }])) };
  }

  // One team after a trade. entry: player as in the league's lists, by id.
  function moved(team, out, into, find) {
    const gone = new Set(out.map(piece => piece.id)), come = into.filter(piece => !isPick(piece)).map(piece => find(piece.id)).filter(Boolean);
    const all = new Map([...team.all].filter(([id]) => !gone.has(id)));
    for (const { player } of come) all.set(player.id, player);
    return { rosterId: team.rosterId, all,
      players: team.players.filter(player => !gone.has(player.id)).concat(come.map(entry => entry.start).filter(Boolean)),
      value: team.value + sum(come.map(({ player }) => player.value || 0)) - sum(out.filter(piece => !isPick(piece)).map(piece => team.all.get(piece.id)?.value || 0)),
      picks: team.picks + sum(into.filter(isPick).map(piece => piece.points)) - sum(out.filter(isPick).map(piece => piece.points)) };
  }

  function finder(state) {
    const known = new Map();
    for (const team of state.teams) {
      const start = new Map(team.players.map(player => [player.id, player]));
      for (const [id, player] of team.all) known.set(id, { player, start: start.get(id) || (player.points === null ? null
        : { id, eligible: player.eligible, by: [0, 1, 2].map(years => chance().expected(player, years)) }) });
    }
    return id => known.get(id);
  }

  // The league after a trade: I send sends to a team and get gets.
  function trade(state, me, them, sends, gets, find = finder(state)) {
    return finish({ ...state, teams: state.teams.map(team => team.rosterId === me ? moved(team, sends, gets, find) : team.rosterId === them ? moved(team, gets, sends, find) : team) });
  }

  // A trade that is part of the plan: the same, worked out from all players again.
  function commit(state, me, them, sends, gets) {
    const { teams, slots, drafted, base } = trade(state, me, them, sends, gets);
    return begin({ slots, drafted, base, teams: teams.map(({ rosterId, picks, all }) => ({ rosterId, picks, players: [...all.values()] })) });
  }

  const changeFor = (before, after, me) => ({ next: after.chances.get(me).next - before.chances.get(me).next, after: after.chances.get(me).after - before.chances.get(me).after });

  // What a set of pieces adds to my lineup when it comes, or takes away when it leaves,
  // by the parts of features(). Kept for all managers of one step.
  const lines = new WeakMap();
  function lineOf(state, me, find) {
    const team = state.teams.find(row => row.rosterId === me), keys = Object.keys(YEARS).filter(key => key in state.base.per.next || key in state.base.per.after);
    if (!lines.has(state)) lines.set(state, new Map());
    const known = lines.get(state), all = players => Object.fromEntries(keys.map(key => [key, best(players, state.slots, YEARS[key])])), now = team.parts;
    return (set, leaves) => {
      const pieces = set.filter(piece => !isPick(piece)), id = `${leaves ? "-" : "+"}${pieces.map(piece => piece.id).join()}`;
      if (!known.has(id)) {
        const gone = new Set(pieces.map(piece => piece.id)), then = all(leaves ? team.players.filter(player => !gone.has(player.id)) : team.players.concat(pieces.map(piece => find(piece.id)?.start).filter(Boolean)));
        known.set(id, Object.fromEntries(keys.map(key => [key, Math.abs(then[key] - now[key])])));
      }
      return known.get(id);
    };
  }

  // How the search of trade_partners.js judges my side. deep: every trade is worked
  // out, not only the most promising ones.
  function judge(state, { me, them, goal, deep = false }) {
    const find = finder(state), at = state.teams.findIndex(row => row.rosterId === me), team = state.teams[at];
    // About how much the chance changes per point of each part. Only for the order in
    // which trades are worked out exactly.
    const slope = season => { const rise = chance().rise(state.strengths[season], at); return Object.fromEntries(Object.entries(state.base.per[season]).map(([key, n]) => [key, rise * n])); };
    const next = slope("next"), after = slope("after");
    /*
     * The first guess at the points: mostly what each side does to my lineup as it is
     * now, which misses that the one can start in the place of the other, and partly
     * the players' own points, which forget that he may sit on my bench.
     */
    const total = (set, field) => sum(set.map(piece => isPick(piece) ? 0 : field(piece))), line = lineOf(state, me, find);
    const facts = (set, leaves) => ({ ...Object.fromEntries(Object.entries(line(set, leaves)).map(([key, points]) => [key, LINEUP * points + (1 - LINEUP) * total(set, piece => find(piece.id)?.start?.by[YEARS[key]] || 0)])),
      value: total(set, piece => piece.points), picks: sum(set.filter(isPick).map(piece => piece.points)) });
    const worthOf = change => {
      const effect = slopes => sum(Object.entries(slopes).map(([key, n]) => n * change(key)));
      return gainOf(goal, { next: goal === "build" ? 0 : effect(next), after: goal === "now" ? 0 : effect(after) }) / LEAST;
    };
    const seen = new Map(), factsOf = (bundle, leaves) => seen.get(bundle) || seen.set(bundle, facts(bundle.set, leaves)).get(bundle);
    return {
      looks: deep ? Infinity : undefined,
      quick(send, get) {
        const out = factsOf(send, true), into = factsOf(get, false);
        return worthOf(key => into[key] - out[key]);
      },
      // By my own lineup of the goal's seasons, which most trades fail. The other team and
      // the curve of the chance change the result by far less than half.
      near(sends, gets) {
        const gone = new Set(sends.map(piece => piece.id)), then = team.players.filter(player => !gone.has(player.id)).concat(gets.map(piece => isPick(piece) ? null : find(piece.id)?.start).filter(Boolean));
        const plain = (set, test) => sum(set.filter(test).map(piece => piece.points)), other = piece => !isPick(piece);
        return worthOf(key => key === "picks" ? plain(gets, isPick) - plain(sends, isPick) : key === "value" ? plain(gets, other) - plain(sends, other) : best(then, state.slots, YEARS[key]) - team.parts[key]) >= 1 / 2;
      },
      exact(sends, gets) {
        const change = changeFor(state, trade(state, me, them, sends, gets, find), me), score = worth(goal, change);
        return score === null ? null : { ...change, score: score - PIECE * (sends.length + gets.length) };
      }
    };
  }

  // The league's best trade with one manager, or null. mine and theirs: the teams of
  // trade_partners.js. deep: see judge().
  function search(state, { me, mine, theirs, goal, theirGoal, config, slots, deep }) {
    const [idea] = partners().between({ slots, mine, theirs, goal, theirGoal, config, judge: judge(state, { me, them: theirs.rosterId, goal, deep }) });
    return idea || null;
  }

  // My team for the next search: what I sent is gone, what came stays.
  function after(mine, { sends, gets }) {
    const gone = new Set(sends.map(piece => piece.key)), left = new Set(sends.map(piece => piece.id));
    return { ...mine, pieces: [...mine.pieces.filter(piece => !gone.has(piece.key)), ...gets.map(piece => ({ ...piece, keep: true }))],
      active: [...mine.active.filter(player => !left.has(player.id)), ...gets.filter(piece => !isPick(piece) && Number.isFinite(piece.next ?? piece.average))
        .map(piece => ({ id: piece.id, eligible: piece.eligible, points: mine.next ? piece.next : piece.average }))] };
  }

  // ---- When ----

  /*
   * When to make a trade, by what usually gains or loses value from today on.
   * seasonOf(piece): a season of market_calendar.js, or null. Getting what gains or
   * sending what loses is better soon; the other way round it pays to wait. By the
   * average of the past years, against the value of the whole trade.
   */
  function timing({ sends, gets }, seasonOf) {
    const facts = [...sends.map(piece => [piece, -1]), ...gets.map(piece => [piece, 1])].map(([piece, side]) => ({ piece, side, season: seasonOf(piece) })).filter(fact => fact.season)
      .map(fact => ({ ...fact, sign: fact.side * (fact.season.up ? 1 : -1) }));
    const usual = ({ years }) => Math.abs(sum(years) / years.length) / 100, size = side => sum(side.map(piece => piece.points));
    const net = sum(facts.map(({ piece, sign, season }) => sign * piece.points * usual(season)));
    if (!net || Math.abs(net) < SEASON * Math.max(size(sends), size(gets))) return { when: "any", reason: null };
    const [reason] = facts.filter(({ sign }) => sign * net > 0).sort((a, b) => b.piece.points - a.piece.points);
    return { when: net > 0 ? "now" : "later", reason };
  }

  // Trades in the order to make them, each in a group: "now", "soon" (the next 30
  // days) or "later", by how long to wait. Without one that is urgent the best of the
  // others comes now.
  function schedule(moves, seasonOf, date = new Date()) {
    const wait = ({ reason: { season: { to: [month, day] } } }) => (31 * (month - date.getMonth() - 1) + day - date.getDate() + 372) % 372;
    const timed = moves.map(move => ({ ...move, ...timing(move, seasonOf) })), any = timed.filter(move => move.when === "any");
    const urgent = timed.filter(move => move.when === "now");
    const now = urgent.length ? urgent : any.slice(0, 1);
    return [...now.map(move => ({ ...move, group: "now" })), ...any.filter(move => !now.includes(move)).map(move => ({ ...move, group: "soon" })),
      ...timed.filter(move => move.when === "later").sort((a, b) => wait(a) - wait(b)).map(move => ({ ...move, group: "later" }))];
  }

  // The chances after each trade in this order: [{next, after}], today's first, and
  // what each adds to my lineup. mine and slots: as for search().
  function path(state, me, moves, { mine, slots }) {
    const steps = [state.chances.get(me)], total = team => lineups().bestLineup(slots, team.active).total, added = [];
    for (const move of moves) {
      state = commit(state, me, move.them, move.sends, move.gets);
      steps.push(state.chances.get(me));
      const later = after(mine, move);
      added.push(total(later) - total(mine));
      mine = later;
    }
    return { steps, lineups: added };
  }

  // ---- What would lower the chance ----

  /*
   * Fair trades that would cost the goal two points or more, the worst first: my best
   * players sold for picks of the same value, and my best 1sts spent on an older
   * player of the same value. pieces: mine. others: [{rosterId, pieces}].
   */
  function warnings(state, { me, goal, pieces, others }) {
    const { VETERAN } = chance(), find = finder(state), found = [];
    const add = (kind, them, sends, gets) => {
      const change = changeFor(state, trade(state, me, them, sends, gets, find), me);
      if (gainOf(goal, change) <= -LEAST + 1e-9) found.push({ kind, sends, gets, ...change, cost: gainOf(goal, change) });
    };
    const valued = pieces.filter(piece => piece.points > 0 && Number.isFinite(piece.value)).sort((a, b) => b.points - a.points);
    for (const piece of valued.filter(entry => !isPick(entry)).slice(0, STARS)) add("sell", others[0].rosterId, [piece], [{ key: "picks", id: "picks", position: "PICK", name: "picks", points: piece.points }]);
    for (const pick of valued.filter(isPick).slice(0, 2)) {
      const old = others.flatMap(team => team.pieces.map(piece => ({ team, piece }))).filter(({ piece }) => !isPick(piece) && piece.age >= VETERAN[piece.position] && Math.abs(piece.points / pick.points - 1) <= NEAR)
        .sort((a, b) => Math.abs(a.piece.points - pick.points) - Math.abs(b.piece.points - pick.points))[0];
      if (old) add("spend", old.team.rosterId, [pick], [old.piece]);
    }
    found.sort((a, b) => a.cost - b.cost);
    // One example per position, and a pick spent badly whenever there is one.
    const seen = new Set(), shown = found.filter(({ kind, sends }) => { const key = kind === "sell" ? sends[0].position : kind; return !seen.has(key) && seen.add(key); });
    const spend = shown.find(({ kind }) => kind === "spend"), sells = shown.filter(({ kind }) => kind === "sell");
    return [...sells.slice(0, spend ? 2 : 3), ...(spend ? [spend] : [])];
  }

  const api = { MOVES, LEAST, meaning, gainOf, worth, begin, trade, commit, judge, search, after, timing, schedule, path, warnings };
  if (node) module.exports = api;
  else root.SCCTitlePlan = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
