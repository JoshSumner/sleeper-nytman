/*
 * Team Outlook (TEAM-OUTLOOK.1, rating formula TEAM-OUTLOOK.2)
 * Pure helpers: one 0-100 score for every team in a dynasty league, the parts
 * behind it, a label, and ranks by position and for draft picks.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2026-12-25):
 *   Every part compares a team with its own league: 50 is the average and one
 *   standard deviation is 20 points, kept within 0 and 100.
 *   "Now" means today; full strength is given beside it.
 *   Unknown is never zero: a player with under three games has no points per
 *   game, is left out of the lineup, and is named when he is valuable.
 *   Market values come from superflex leagues, so other leagues get no score.
 * Owner rules (2026-12-26), the rating formula:
 *   Lineup is the average starting spot: points 55, market value 30, the group's
 *   place among leaguemates 15. A superflex spot is a quarterback spot; another
 *   position fills it only when no quarterback is left. A position's own spots
 *   come first, flex gets the best of the rest.
 *   A player who is out counts for the share of games he is likely to play, and
 *   the next man up covers the rest.
 *   Depth is what the bench adds over free agents when a starter is missing.
 *   Prime is the share of the lineup rated 4 or 5 this year and the next two.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;

  const POSITIONS = ["QB", "RB", "WR", "TE"];
  const WEIGHTS = { lineup: .4, value: .3, depth: .15, prime: .15 };
  const SPOT = { points: .55, value: .3, league: .15 };
  const GROUPS = [...POSITIONS, "FLEX"];
  const GOOD_AGE = 4;          // of the owner's 0 to 5: in his prime
  const YEARS = 3;             // seasons Prime looks at, this one included
  const NOTICE = 5;            // points a group's score must lose to injuries to say so
  const BACKUPS = { QB: 1, RB: 2, WR: 2, TE: 1 };   // normal depth; more is a surplus
  const EXTRA_VALUE = 40;      // market points; less is a throw-in
  const TOP_TIER = 4;
  const LABELS = { contending: "Contending", allIn: "All in", rising: "On the rise", rebuilding: "Rebuilding", middle: "In the middle" };
  const MIN_GAMES = 3;
  const MIN_TEAMS = 4;
  const VALUABLE = 150;        // points above waiver level: about a mid 1st-round pick

  const sum = list => list.reduce((total, n) => total + n, 0);

  const counting = new WeakMap();   // scoring settings -> rules that count
  // Points per game in this league's scoring, from Sleeper's season stats: each
  // counted stat times its setting, which is how Sleeper scores.
  function pointsPerGame(stats, scoring) {
    const games = Number(stats?.gp);
    if (!scoring || !(games >= MIN_GAMES)) return null;
    // A league has about 100 rules, most of them 0, and up to 400 players.
    if (!counting.has(scoring)) counting.set(scoring, Object.entries(scoring).map(([rule, weight]) => [rule, Number(weight)]).filter(([, weight]) => weight));
    const rules = counting.get(scoring);
    if (!rules.length) return null;
    let total = 0;
    for (const [rule, weight] of rules) {
      const count = stats[rule];
      if (typeof count === "number" && Number.isFinite(count)) total += count * weight;
    }
    return total / games;
  }

  // What a pick is worth. slots: {season, points}, the 48 slot prices of the next
  // draft, best first. A pick with an estimated slot has that slot's price, a
  // range the average of its slots; another league size goes by overall pick.
  // Without a slot or its price: generic, the price of the round.
  function pickPoints(pick, teams, slots, generic) {
    if (!slots || pick.slot == null || Number(pick.season) !== Number(slots.season)) return generic;
    const first = (pick.round - 1) * teams + pick.slot - 1, last = first + (pick.slotMax ?? pick.slot) - pick.slot;
    const prices = slots.points.slice(first, last + 1);
    return first >= 0 && prices.length === last - first + 1 ? sum(prices) / prices.length : generic;
  }

  // Share of his points per game a player keeps the next season, by his age now:
  // [oldest age, share]. From 1,802 player seasons, 2016 to 2026 (12 points a
  // game or more at QB, 8 at RB and WR, 6 at TE); under three games the next
  // season counts as 0. "" is for an unknown age.
  const KEEP = {
    QB: [[23, .92], [36, .81], [Infinity, .65]],
    RB: [[23, .91], [26, .80], [28, .68], [Infinity, .58]],
    WR: [[22, .99], [26, .88], [29, .79], [Infinity, .67]],
    TE: [[28, .84], [32, .73], [Infinity, .63]]
  };
  const KEEP_UNKNOWN = .8;

  // Points per game expected next season; null stays null.
  function nextSeason(points, position, age) {
    if (points === null || !KEEP[position]) return points;
    const years = age == null || age === "" ? NaN : Number(age);
    return points * (years > 0 ? KEEP[position].find(([oldest]) => Math.floor(years) <= oldest)[1] : KEEP_UNKNOWN);
  }

  // Starting spots a QB, RB, WR or TE can fill.
  function slotsOf(league) {
    const { lineupSlots, canFill } = lineups();
    return lineupSlots(league).filter(slot => canFill(POSITIONS, slot));
  }

  // Two spots a quarterback can start in, as in the leagues behind the values.
  const isSuperflex = slots => slots.filter(slot => lineups().canFill(["QB"], slot)).length >= 2;

  function parts(values) {
    const mean = sum(values) / values.length;
    const spread = Math.sqrt(sum(values.map(n => (n - mean) ** 2)) / values.length);
    // Rounding noise between equal teams is not a difference.
    return values.map(n => spread > 1e-9 ? Math.min(100, Math.max(0, 50 + 20 * (n - mean) / spread)) : 50);
  }

  const ranks = values => values.map(n => 1 + values.filter(other => other > n + 1e-9).length);

  function labelOf({ lineup, full, value, score }, teams) {
    const top = rank => rank <= teams / 3, bottom = rank => rank > teams * 2 / 3;
    return top(lineup) || top(full) ? bottom(value) ? "allIn" : "contending"
      : top(value) ? "rising" : bottom(score) ? "rebuilding" : "middle";
  }

  // Share of his next games a player who is out is likely to play, by games
  // missed in a row. From 619 cases, 2023 to 2025, bye weeks not counted.
  // missed null: unknown, as for one game.
  const PLAYS = [.4, .4, .35, .25, .1];
  const LONG_TERM = new Set(["ir", "pup", "nfi", "na", "dnr"]);
  function playShare(injury, missed) {
    if (LONG_TERM.has(String(injury || "").trim().toLowerCase())) return PLAYS.at(-1);
    return PLAYS[Math.min(PLAYS.length, Math.max(1, missed || 1)) - 1];
  }

  // Games missed in a row up to now. weeks: newest first, each
  // {played: Set of player ids, teams: Set of NFL teams that played}. A week
  // his team did not play is a bye.
  function gamesMissed(id, nflTeam, weeks) {
    let missed = 0;
    for (const { played, teams } of weeks) {
      if (played.has(id)) break;
      if (teams.has(nflTeam)) missed++;
    }
    return missed;
  }

  // A player's place in a list as 0 to 100: the best is 100, the last starter of
  // the league about 50, twice as deep 0. sorted: best first; starters: how many
  // of them the league starts.
  function grade(n, sorted, starters) {
    if (!(n > 0) || !starters) return 0;
    let better = 0;
    while (better < sorted.length && sorted[better] > n) better++;
    return Math.max(0, 100 * (1 - better / (2 * starters)));
  }

  // QB (superflex included), RB, WR, TE or FLEX.
  const groupOf = slot => lineups().canFill(["QB"], slot) ? "QB" : POSITIONS.includes(slot) ? slot : "FLEX";

  /*
   * Players on the starting spots, by group: {QB: {spots, uses: [{player, share,
   * rated}], rated}}, rated being the average of the spots from 0 to 100. A
   * player who is out takes only his share of a spot; the next one gets the rest.
   * rate(player, group), shareOf(player).
   */
  function fill(slots, players, rate, shareOf) {
    const { canFill } = lineups(), left = new Map(players.map(p => [p, shareOf(p)])), groups = {};
    for (const group of GROUPS) {
      const spots = slots.filter(slot => groupOf(slot) === group).length;
      if (spots) groups[group] = { spots, uses: [], open: spots };
    }
    const take = (group, eligible, spots) => {
      let open = spots;
      const list = players.filter(p => left.get(p) > 1e-9 && eligible(p)).map(p => ({ player: p, rated: rate(p, group) }))
        .sort((a, b) => b.rated - a.rated || b.player.points - a.player.points || String(a.player.id).localeCompare(String(b.player.id)));
      for (const { player, rated } of list) {
        if (open < 1e-9) break;
        const share = Math.min(open, left.get(player));
        open -= share;
        left.set(player, left.get(player) - share);
        groups[group].uses.push({ player, share, rated });
      }
      groups[group].open -= spots - open;
    };
    for (const position of POSITIONS) if (groups[position]) take(position, p => canFill(p.eligible, position), groups[position].spots);
    // The spots with the fewest choices first.
    const width = slot => POSITIONS.filter(position => canFill([position], slot)).length;
    for (const slot of slots.filter(slot => groupOf(slot) === "FLEX").sort((a, b) => width(a) - width(b))) take("FLEX", p => canFill(p.eligible, slot), 1);
    // In a pinch: no quarterback left for a superflex spot.
    const superflex = slots.filter(slot => groupOf(slot) === "QB" && slot !== "QB");
    if (superflex.length && groups.QB.open > 1e-9) take("QB", p => canFill(p.eligible, superflex[0]), Math.min(superflex.length, groups.QB.open));
    for (const group of Object.values(groups)) group.rated = sum(group.uses.map(use => use.share * use.rated)) / group.spots;
    return groups;
  }

  /*
   * teams: [{rosterId, players, picks}]. picks: market points of the picks.
   * player: {id, name, position, eligible, points, value, tier, ratings, out,
   * share, taxi}; points null = under three games, value null = not traded often
   * enough, ratings = the owner's 0 to 5 for his age this season and later ones,
   * null when the age is unknown, share = of a game he counts for when out.
   * wire: the best free agent at each position, {id, position, eligible, points}.
   * Null when there is nothing to compare.
   */
  function evaluate({ league, teams, wire = [] }) {
    const { bestLineup } = lineups(), slots = slotsOf(league);
    const rosters = (teams || []).filter(team => team.players.length);
    if (!slots.length || rosters.length < MIN_TEAMS || !rosters.some(team => team.players.some(p => p.points !== null))) return null;
    const scored = isSuperflex(slots), count = rosters.length;
    // Superflex is a quarterback spot, except when a team has none left.
    const spots = slots.map(slot => groupOf(slot) === "QB" ? "QB" : slot);

    // How many of each position this league really starts, flex spots included.
    const activeOf = rosters.map(team => team.players.filter(p => !p.taxi && p.points !== null));
    const bests = activeOf.map(active => new Set(bestLineup(spots, active).ids));
    const demand = {}, starts = {}, pools = {};
    for (const position of POSITIONS) {
      demand[position] = sum(activeOf.map((active, i) => active.filter(p => p.position === position && bests[i].has(p.id)).length));
      starts[position] = Math.max(1, Math.round(demand[position] / count));
    }
    demand.FLEX = demand.RB + demand.WR + demand.TE;
    const everyone = rosters.flatMap(team => team.players);
    for (const group of GROUPS) {
      const list = everyone.filter(p => group === "FLEX" ? p.position !== "QB" : p.position === group);
      pools[group] = Object.fromEntries(["points", "value"].map(key => [key, list.map(p => p[key]).filter(n => n > 0).sort((a, b) => b - a)]));
    }
    // One-quarterback leagues have no usable market values: points only.
    const weight = scored ? SPOT : { points: SPOT.points + SPOT.value, value: 0, league: SPOT.league };
    // Points and market value, 0 to 100 together. Asked for often, so kept.
    const known = new Map();
    const rate = (p, group) => {
      const key = `${group}:${p.id}`;
      if (!known.has(key)) known.set(key, (weight.points * grade(p.points, pools[group].points, demand[group]) +
        weight.value * grade(p.value, pools[group].value, demand[group])) / (weight.points + weight.value));
      return known.get(key);
    };

    const fillsNow = activeOf.map(active => fill(slots, active, rate, p => p.out ? p.share ?? 0 : 1));
    const fillsFull = activeOf.map(active => fill(slots, active, rate, () => 1));
    const groups = GROUPS.filter(group => fillsNow[0][group]);
    // A group against the same group of every other team; a tie is half a win.
    const against = (n, others) => 100 * sum(others.map(other => Math.abs(n - other) < 1e-9 ? .5 : n > other ? 1 : 0)) / others.length;
    const groupScore = (fills, i, group, own = fills[i][group].rated) =>
      (weight.points + weight.value) * own + weight.league * against(own, fills.filter((_, other) => other !== i).map(other => other[group].rated));
    const average = scores => sum(groups.map(group => scores[group] * fillsNow[0][group].spots)) / slots.length;

    const rows = rosters.map((team, i) => {
      const active = activeOf[i], healthy = active.filter(p => !p.out);
      const scores = Object.fromEntries(groups.map(group => [group, groupScore(fillsNow, i, group)]));
      const full = Object.fromEntries(groups.map(group => [group, groupScore(fillsFull, i, group)]));
      const core = [...new Set(groups.flatMap(group => fillsFull[i][group].uses.map(use => use.player)))];

      // Today's starters by points. What the bench adds when one is missing, over
      // the best free agents.
      const ids = new Set(bestLineup(spots, healthy).ids), starters = healthy.filter(p => ids.has(p.id));
      const without = (list, p) => bestLineup(spots, list.filter(other => other !== p).concat(wire)).total;
      const cover = starters.map(p => without(healthy, p) - without(starters, p));

      const rated = core.filter(p => p.ratings);
      const prime = Array.from({ length: YEARS }, (_, year) => rated.filter(p => p.ratings[year] >= GOOD_AGE).length);

      const place = {};
      for (const group of groups) {
        // My injuries alone: leaguemates as they are today.
        const best = groupScore(fillsNow, i, group, fillsFull[i][group].rated);
        const own = core.filter(p => p.out && fillsFull[i][group].uses.some(use => use.player === p));
        const hurt = own.length ? own : group === "FLEX" ? core.filter(p => p.out && p.position !== "QB") : [];
        place[group] = { score: scores[group], healthy: best, uses: fillsNow[i][group].uses,
          hurt: hurt.length && Math.round(best) - Math.round(scores[group]) >= NOTICE ? hurt : [] };
      }
      const surplus = {};
      for (const position of POSITIONS) {
        const free = wire.find(p => p.position === position)?.points ?? 0;
        const extra = healthy.filter(p => p.position === position && !core.includes(p) && p.points > free)
          .sort((a, b) => rate(b, position) - rate(a, position)).slice(BACKUPS[position]).filter(p => p.value >= EXTRA_VALUE);
        if (scored && extra.length) surplus[position] = extra;
      }
      return {
        rosterId: team.rosterId, players: team.players, pickList: team.pickList || [], healthy, core, groups: place, surplus,
        prime, primeOf: rated.length, topTier: team.players.filter(p => p.tier <= TOP_TIER).length,
        raw: {
          lineup: average(scores), full: average(full),
          picks: team.picks || 0,
          value: sum(team.players.map(p => p.value || 0)) + (team.picks || 0),
          depth: cover.length ? sum(cover) / cover.length : 0,
          prime: rated.length ? sum(prime) / YEARS / rated.length : 0
        },
        noPoints: team.players.filter(p => !p.taxi && p.points === null && p.value >= VALUABLE).sort((a, b) => b.value - a.value).map(p => p.name)
      };
    });

    const result = rows.map(row => ({ ...row, parts: {}, ranks: {}, positions: {} }));
    for (const key of ["lineup", "full", "value", "picks", "depth", "prime"]) {
      const values = rows.map(row => row.raw[key]), scores = parts(values), places = ranks(values);
      result.forEach((row, i) => { row.parts[key] = scores[i]; row.ranks[key] = places[i]; });
    }
    for (const group of groups) {
      const places = ranks(rows.map(row => row.groups[group].score));
      result.forEach((row, i) => { row.groups[group].rank = places[i]; });
    }
    // A whole position, flex starters included, by points: for trades.
    for (const position of POSITIONS) {
      const places = ranks(rows.map(row => sum(row.healthy.filter(p => p.position === position)
        .map(p => p.points).sort((a, b) => b - a).slice(0, starts[position]))));
      result.forEach((row, i) => { row.positions[position] = places[i]; });
    }

    for (const row of result) {
      row.exact = scored ? sum(Object.entries(WEIGHTS).map(([key, weight]) => row.parts[key] * weight)) : null;
      row.score = scored ? Math.round(row.exact) : null;
    }
    // Teams showing the same score share a rank.
    const order = ranks(result.map(row => scored ? row.score : row.raw.lineup));
    result.forEach((row, i) => {
      row.rank = order[i];
      row.label = scored ? labelOf({ ...row.ranks, score: row.rank }, result.length) : null;
      // Built to win now, with most of the lineup past its prime in two years.
      row.shortWindow = ["contending", "allIn"].includes(row.label) && row.primeOf > 0 && row.prime.at(-1) < row.primeOf / 2;
    });
    result.sort((a, b) => a.rank - b.rank || (b.exact ?? 0) - (a.exact ?? 0) || b.raw.lineup - a.raw.lineup);
    // No rank for picks when nobody owns one with a price.
    return { slots, starts, groups, wire, scored, hasPicks: scored && result.some(row => row.raw.picks > 0), teams: result };
  }

  // Every team at one group of spots, best rank first: who is behind the score,
  // then everyone else worth knowing. The rest is only counted.
  // "PICK" lists picks the same way, most valuable first.
  const FLEX_BENCH = 4;
  function leagueAt(outlook, group) {
    const picks = group === "PICK";
    const best = (key, list) => [...list].sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1));
    return outlook.teams.map(team => {
      if (picks) {
        const list = best("points", team.pickList), counted = list.filter(pick => pick.points > 0);
        return { team, rank: team.ranks.picks, counted, others: [], more: list.length - counted.length };
      }
      const { rank, uses } = team.groups[group], counted = [...new Set(uses.map(use => use.player))];
      if (group === "FLEX") {
        // Everyone who starts at his own position is in another list.
        const elsewhere = new Set(Object.values(team.groups).flatMap(other => other.uses.map(use => use.player)));
        const bench = best("points", team.healthy.filter(p => p.position !== "QB" && !elsewhere.has(p) && p.value > 0));
        return { team, rank, counted, others: bench.slice(0, FLEX_BENCH), more: 0 };
      }
      const rest = best("points", team.players.filter(p => p.position === group && !counted.includes(p))), others = rest.filter(p => p.value > 0);
      return { team, rank, counted, others, more: rest.length - others.length };
    }).sort((a, b) => a.rank - b.rank || outlook.teams.indexOf(a.team) - outlook.teams.indexOf(b.team));
  }

  const api = { leagueAt, GROUPS, YEARS, TOP_TIER, playShare, gamesMissed, fill,  POSITIONS, WEIGHTS, LABELS, MIN_GAMES, MIN_TEAMS, pointsPerGame, nextSeason, pickPoints, slotsOf, isSuperflex, parts, ranks, labelOf, evaluate };
  if (node) module.exports = api;
  else root.SCCTeamOutlook = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
