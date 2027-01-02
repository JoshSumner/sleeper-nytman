/*
 * Trade targets (TRADE-TARGETS.1)
 * Pure helpers for Sell Now and Buy Now: which players are worth a call, why,
 * in what order, and which recent trades compare best.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2026-12-26):
 *   Sell: a building team's players who score like starters and are fading: rated
 *   3 or lower for age next season.
 *   Buy, building team: players and 1sts with future value who help little today.
 *   Young backs count while they are in their prime next season; tight ends only
 *   when elite, as in Trade Suggestions.
 *   Buy, win now team: fading scorers on teams not set on winning now.
 *   Long injuries (2027-01-01, INJURY-TRADES.1), while the league can trade this season:
 *   a building team is shown hurt players who are still in their prime next season, a team
 *   that wins now its own hurt starters, whose points it has to replace.
 *   A team's goal is the one in Trade Suggestions; Both gets all three.
 *   Unknown is never zero: without an age or a value a player is not listed.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;
  const injuries = () => node ? require("./long_injuries.js") : root.SCCLongInjuries;

  const FADED = 3;            // owner's age rating, 0 to 5: no longer in his prime
  const PAST = 1;             // long past it
  const SELL_WORTH = 40;      // market points; less is a throw-in
  const BUY_WORTH = 80;
  const IDEAS = 3;            // trades per league
  const RECENT = 3;           // comparable trades shown
  const FEW_PIECES = 3;       // pieces for one player that still compare easily
  const STARTS = 1;           // points a week a lineup loses without a starter

  // Fading: rated 3 or lower next season. The rest are still in their prime then.
  const fading = player => Array.isArray(player.ratings) && player.ratings[1] !== null && player.ratings[1] <= FADED;
  const rising = player => Array.isArray(player.ratings) && player.ratings[1] > FADED;

  /*
   * One league. goal: my team's. teams: [{rosterId, mine, goal, players, picks}].
   * player: as in Team Outlook ({id, position, points a game, value in market
   * points, ratings, elite, out, injury, taxi}); picks: {key, id, name, season, round, points}.
   * starts: how many of each position a team starts. seasons: the drafts whose
   * 1sts count. slots: the starting spots. player.long: out for long; player.hurt: that,
   * in his prime next season and worth a trade; both only while the league can trade this
   * season. team.next: it goes by next season.
   * Returns [{kind: "sell" | "replace" | "hurt" | "build" | "win", id, rosterId, player or
   * pick, scoring, market, starters, loss}], scoring and market being ranks at his position,
   * loss the points a week my lineup misses without him (kind replace), null when unknown.
   */
  function targets({ goal, teams, starts, seasons, slots = [] }) {
    const everyone = teams.flatMap(team => team.players), ranks = new Map(), found = [];
    // Rank in this league, 1 = best; null when unknown.
    const rank = (player, key) => {
      if (!(player[key] > 0)) return null;
      const name = `${player.position}:${key}`;
      if (!ranks.has(name)) ranks.set(name, everyone.filter(other => other.position === player.position && other[key] > 0).map(other => other[key]));
      return 1 + ranks.get(name).filter(value => value > player[key]).length;
    };
    // What my lineup loses while he is out.
    const loss = (team, player) => {
      if (player.points === null) return null;
      const { bestLineup } = lineups(), active = team.players.filter(other => !other.taxi && !other.out && other.points !== null);
      return bestLineup(slots, [...active, player]).total - bestLineup(slots, active).total;
    };
    for (const team of teams) {
      for (const player of team.players) {
        if (player.taxi && team.mine || !(player.value >= SELL_WORTH)) continue;
        const scoring = rank(player, "points"), market = rank(player, "value"), starters = starts[player.position] * teams.length;
        const add = (kind, more) => found.push({ kind, id: player.id, rosterId: team.rosterId, player, scoring, market, starters, ...more });
        const scorer = scoring !== null && scoring <= starters;
        if (team.mine) {
          if (goal !== "build" && !team.next && player.long) {
            // Under three games: unknown, and worth asking about only when others want him.
            const points = loss(team, player);
            if (points === null ? player.hurt : points >= STARTS) {
              add("replace", { loss: points });
              continue;
            }
          }
          if (goal !== "now" && scorer && fading(player)) add("sell");
          continue;
        }
        if (goal !== "now" && team.goal !== "build" && player.hurt) {
          add("hurt");
          continue;
        }
        if (goal !== "now" && rising(player) && (player.position !== "TE" || player.elite) && player.value >= BUY_WORTH && (player.out || scoring === null || behind(scoring, market))) add("build");
        if (goal !== "build" && team.goal !== "now" && scorer && fading(player) && !player.out) add("win");
      }
      if (team.mine || goal === "now") continue;
      for (const season of seasons) {
        // One row per draft: his best 1st stands for the team.
        const [pick] = team.picks.filter(entry => entry.round === 1 && Number(entry.season) === season && entry.points >= BUY_WORTH).sort((a, b) => b.points - a.points);
        if (pick) found.push({ kind: "build", id: `${season} 1st`, rosterId: team.rosterId, pick, scoring: null, market: null, starters: null });
      }
    }
    return found;
  }

  // Scoring well below what the market pays: half again as deep, and six places.
  const behind = (scoring, market) => scoring > market * 1.5 + 6;

  // The team a player helps most today, for when no trade is fair.
  // teams: [{active: [{id, eligible, points}]}]; piece: {id, eligible, points}.
  function bestFit(slots, piece, teams) {
    const { bestLineup } = lineups();
    return teams.map(team => ({ team, gain: bestLineup(slots, [...team.active, piece]).total - bestLineup(slots, team.active).total }))
      .filter(row => row.gain > 0).sort((a, b) => b.gain - a.gain)[0] || null;
  }

  // Rows by player, each with his leagues. entries: [{id, name, value, league,
  // leagueId, closed, ideas: [{idea: {score}}]}], one per league, or one per team
  // that has such a pick: those become one league with its best trades. Fair
  // trades in open leagues first, then in closed ones, then without; within each, who
  // just went on injured reserve (fresh), then the most valuable.
  const order = entry => (entry.ideas.length ? 0 : 2) + (entry.closed ? 1 : 0);
  function rows(entries) {
    const byId = new Map();
    for (const entry of entries) {
      if (!byId.has(entry.id)) byId.set(entry.id, []);
      const list = byId.get(entry.id), at = list.findIndex(other => other.leagueId === entry.leagueId);
      if (at < 0) list.push(entry);
      else list[at] = { ...(entry.ideas[0]?.idea.score > (list[at].ideas[0]?.idea.score ?? -Infinity) ? entry : list[at]),
        ideas: [...list[at].ideas, ...entry.ideas].sort((a, b) => b.idea.score - a.idea.score).slice(0, IDEAS) };
    }
    return [...byId].map(([id, list]) => {
      const leagues = list.sort((a, b) => order(a) - order(b) || String(a.league).localeCompare(String(b.league)));
      return { id, name: leagues[0].name, fresh: leagues.some(entry => entry.fresh), value: Math.max(...leagues.map(entry => entry.value)), first: Math.min(order(leagues[0]), 2),
        trades: leagues.reduce((total, entry) => total + entry.ideas.length, 0), leagues };
    }).sort((a, b) => a.first - b.first || Number(b.fresh) - Number(a.fresh) || b.value - a.value || a.name.localeCompare(b.name));
  }

  // Why he is listed, in a sentence or two. season: this one. facts: of a long injury, from
  // SCCLongInjuries.facts(). before: his price before it, when known.
  function reason({ kind, player, pick, scoring, market, facts }, season, before = null) {
    if (pick) return "Future value that costs you nothing in the standings.";
    if (kind === "hurt" || kind === "replace") return `${injuries().words(facts)}${before === null ? "" : ` Value before: ${Math.round(before)}.`}`;
    const at = player.position;
    if (kind === "build") {
      const points = scoring === null ? "under three games this season" : `scoring ${at}${scoring}`;
      return `Worth ${at}${market}, ${points}.${player.out ? ` Hurt now (${player.injury || "Out"}).` : ""}`;
    }
    const [now] = player.ratings;
    return `Scoring ${at}${scoring}.${now > FADED ? ` Leaves his prime in ${season + 1}.` : now <= PAST ? " Past his prime." : ` Leaving his prime: rated ${now} of 5 for age.`}`;
  }

  // trades: from SCCMarketValues.tradesFor, newest first. The easiest to compare
  // first: he alone for a few pieces, everything priced.
  function comparable(trades) {
    const easy = trade => trade.mine.assets.length === 1 && trade.other.assets.length <= FEW_PIECES && !trade.other.partial;
    return [...trades.filter(easy), ...trades.filter(trade => !easy(trade))].slice(0, RECENT);
  }

  const api = { IDEAS, FADED, SELL_WORTH, BUY_WORTH, RECENT, targets, bestFit, rows, reason, comparable };
  if (node) module.exports = api;
  else root.SCCTradeTargets = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
