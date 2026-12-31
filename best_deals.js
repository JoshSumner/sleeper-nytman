/*
 * Best Deals (BEST-DEALS.1)
 * Pure helpers: which trades favor my team most while they still help the other
 * one, and what a leaguemate's completed trades show.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2026-12-31):
 *   A deal favors my team by 10% to 25% of market value, and still helps the other
 *   team by its goal. All rules of Trade Suggestions on positions and ages stay.
 *   Records go back to last season in shared leagues, and cover this season in a
 *   manager's other leagues.
 *   Players a manager seems to like count too, one part among several: in market
 *   tiers 2 to 8, with high shares compared to others. One of the three deals sends
 *   such a player when there is one; asking for one is harder.
 *   Players whose value may rise count more when I get them (#249). For them a fair
 *   trade that helps me and does little for the other team counts too.
 *   Facts about trades, not about people. Too few trades are never judged.
 *
 * What counts for the order, from 2,184 trades of 2026 (2026-12-31):
 *   How often a manager trades repeats from one league to another (0.75), so it
 *   counts. A team that gets one piece for several paid about 17% extra, so such
 *   deals count more. Which positions a manager bought before did not repeat: it
 *   is shown, and never counts.
 *   What usually gains or loses value at this time of year counts a little
 *   (market_calendar.js).
 *
 * members: who sees the section, as code(username). This hides it and protects
 * nothing: everything here runs in the browser, and the file is public.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const market = () => node ? require("./player_market_values.js") : root.SCCMarketValues;

  const EDGE = { min: .10, max: .25 };
  const DEALS = 3;            // per manager
  const JUDGE = 5;            // trades with known values before an average is shown
  const SPLIT = 1.2, SPLIT_HABIT = 1.3, NEED = 1.2, LIKES = 1.25, KEEPS = .6, RISES = 1.2, TIMING = 1.1;
  const SMALL = { mine: .25, theirs: -.5, points: 3 };  // for a player who may rise: my gain may be small, and theirs nothing or a little less, but their lineup keeps most of its points
  const RISE = { age: 25, gap: .1, from: 40, to: 500 };  // years; places above his price, as a share of the position; points tested
  const LIKED = { from: 2, to: 8, least: 3, chance: .08 };  // market tiers, leagues, chance
  const HABIT = 2;            // times a manager gave several pieces for one
  const PRIOR = 2;            // league seasons of average trading added to everyone
  const OLD_PRICE = 21;       // days a saved value still counts for a trade
  const DAY = 86400000;

  // A short code instead of the name, so the public file names nobody.
  function code(username) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (const letter of String(username || "").trim().toLowerCase()) {
      const n = letter.codePointAt(0);
      a = Math.imul(a ^ n, 2654435761);
      b = Math.imul(b ^ n, 1597334677);
    }
    a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909);
    b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const members = new Set(["1371lro65dk", "oi1wm6e7jn"]);
  const allowed = username => Boolean(String(username || "").trim()) && members.has(code(username));

  /*
   * Completed trades of one league and week, small enough to keep:
   * {id, time, by (who offered), teams: [owner], gets: [[asset id] per team], more}.
   * more: money, a third team or a startup pick was in it, so it counts as a trade but
   * has no price. startup: the season of a new league's startup draft.
   * A pick is "2027 R1". Null for an answer that is no list.
   */
  function compact(rows, owners, startup = null) {
    if (!Array.isArray(rows)) return null;
    return rows.filter(row => row?.type === "trade" && row.status === "complete" && Array.isArray(row.roster_ids)).map(row => {
      const teams = row.roster_ids.map(Number), gets = teams.map(() => []);
      const add = (id, asset) => gets[teams.indexOf(Number(id))]?.push(asset);
      for (const [player, id] of Object.entries(row.adds || {})) add(id, String(player));
      for (const pick of row.draft_picks || []) add(pick.owner_id, `${pick.season} R${pick.round}`);
      return { id: String(row.transaction_id), time: Number(row.status_updated || row.created), by: String(row.creator || ""),
        teams: teams.map(id => String(owners.get(id) || "")), gets, ...(teams.length !== 2 || row.waiver_budget?.length || startup && (row.draft_picks || []).some(pick => Number(pick.season) === Number(startup)) ? { more: 1 } : {}) };
    });
  }

  // A league without an earlier season: its own picks are those of the startup draft.
  const startupOf = league => String(league?.previous_league_id || "0") === "0" ? Number(league.season) : null;

  // The saved day that prices a trade: the last one before it, if not too old.
  function dayOf(days, time) {
    let found = null;
    for (const day of days) {
      if (Date.parse(day.date) > time) break;
      found = day;
    }
    return found && time - Date.parse(found.date) <= OLD_PRICE * DAY ? found : null;
  }

  // Points of an asset that day, null when unknown. Nobody can tell now where a
  // pick was expected to fall, so a 1st or 2nd is priced as a middle one.
  function priceOf(day, id, level) {
    const value = day.values[/ R[12]$/.test(id) ? `${id} mid` : id] ?? day.values[id];
    return Number.isFinite(value) ? market().above(value, level) : null;
  }

  // Share of the larger side a team won (+) or lost (-). Null when anything in it
  // has no price: unknown is not zero.
  function won(trade, team, days, level) {
    const day = trade.more ? null : dayOf(days, trade.time);
    if (!day || trade.gets.some(list => !list.length)) return null;
    const [got, gave] = [trade.gets[team], trade.gets[1 - team]].map(list => list.reduce((sum, id) => {
      const price = priceOf(day, id, level);
      return sum === null || price === null ? null : sum + price;
    }, 0));
    return got === null || gave === null || !Math.max(got, gave) ? null : (got - gave) / Math.max(got, gave);
  }

  /*
   * What one manager's trades show. leagues: [{owners: [owner], trades, shared}], one
   * per league season; a trade seen twice counts once. position(id): of a player.
   * me: my owner id. Averages stay null below JUDGE trades with known values.
   */
  function profile(owner, leagues, { days = [], level = 0, position = () => "", me = "" } = {}) {
    const mine = leagues.filter(league => league.owners.includes(owner)), seen = new Set();
    const result = { trades: 0, shared: 0, seasons: mine.filter(league => league.shared).length, others: mine.filter(league => !league.shared).length,
      withMe: 0, last: 0, priced: 0, average: null, accepted: 0, costly: 0, oneForMore: 0, moreForOne: 0, got: {}, gave: {} };
    let sum = 0;
    for (const league of mine) for (const trade of league.trades) {
      const team = trade.teams.indexOf(owner);
      if (team < 0 || seen.has(trade.id)) continue;
      seen.add(trade.id);
      result.trades++;
      if (league.shared) result.shared++;
      if (me && trade.teams.includes(me)) result.withMe++;
      result.last = Math.max(result.last, trade.time);
      if (trade.more) continue;
      const got = trade.gets[team], gave = trade.gets[1 - team];
      if (got.length === 1 && gave.length > 1) result.oneForMore++;
      if (gave.length === 1 && got.length > 1) result.moreForOne++;
      for (const [list, counts] of [[got, result.got], [gave, result.gave]]) for (const id of list) {
        const kind = / R1$/.test(id) ? "1st" : / R\d+$/.test(id) ? "" : position(id);
        if (kind) counts[kind] = (counts[kind] || 0) + 1;
      }
      const share = won(trade, team, days, level);
      if (share === null) continue;
      result.priced++;
      sum += share;
      // The other team made the offer.
      if (trade.by && trade.by === trade.teams[1 - team]) {
        result.accepted++;
        if (share < -EDGE.min) result.costly++;
      }
    }
    if (result.priced >= JUDGE) result.average = sum / result.priced;
    return result;
  }

  // Trades a team makes per league season, over all shared leagues.
  function usual(leagues) {
    const shared = leagues.filter(league => league.shared), seasons = shared.reduce((sum, league) => sum + league.owners.length, 0);
    return seasons ? shared.reduce((sum, league) => sum + league.trades.reduce((n, trade) => n + trade.teams.length, 0), 0) / seasons : 0;
  }

  // 1 = trades as often as others, within 0.5 and 1.5; few seasons stay near 1.
  function activity({ shared, seasons }, average) {
    if (!(average > 0)) return 1;
    return Math.min(1.5, Math.max(.5, (shared + PRIOR * average) / (seasons + PRIOR) / average));
  }
  const often = rate => rate >= 1.25 ? "often" : rate <= .75 ? "rarely" : "about average";

  // What a deal is worth asking for: the value I gain, more when they get one
  // piece for two, and when it brings what their team is thin at or a player they like.
  // Also when it gets me a player whose value may rise. Less when it asks for a player they like: they will want to keep him.
  const split = idea => idea.sends.length === 1 && idea.gets.length > 1;
  const fills = (idea, thin) => Boolean(thin) && idea.sends.some(piece => piece.position === thin);
  const brings = (idea, liked) => idea.sends.filter(piece => liked.has(piece.id));
  const asks = (idea, liked) => idea.gets.filter(piece => liked.has(piece.id));
  const gains = (idea, rise) => idea.gets.filter(piece => rise.has(piece.id));
  // 1 when the time of year speaks for the deal, -1 against it. season(piece): 1 for
  // what usually gains from now on, -1 for what usually loses (market_calendar.js).
  const timing = (idea, season) => Math.sign(idea.gets.reduce((sum, piece) => sum + season(piece), 0) - idea.sends.reduce((sum, piece) => sum + season(piece), 0));
  const rate = (idea, { thin = null, habit = false, liked = new Set(), rise = new Map(), season = () => 0 } = {}) =>
    idea.value * (split(idea) ? habit ? SPLIT_HABIT : SPLIT : 1) * (fills(idea, thin) ? NEED : 1) * (brings(idea, liked).length ? LIKES : 1) * (asks(idea, liked).length ? KEEPS : 1) *
    (gains(idea, rise).length ? RISES : 1) * TIMING ** timing(idea, season);

  // Two lists of trades with one team as one: best first, no piece twice.
  function merge(ideas, worth) {
    const used = new Set();
    return ideas.map(idea => ({ ...idea, score: worth(idea) })).sort((a, b) => b.score - a.score).filter(idea => {
      const keys = [...idea.sends, ...idea.gets].map(piece => piece.key);
      if (keys.some(key => used.has(key))) return false;
      keys.forEach(key => used.add(key));
      return true;
    });
  }

  /*
   * One row per manager over all leagues, best first.
   * found: [{owner, thin, ideas, ...}], one per team with deals. profiles: owner ->
   * {activity, oneForMore, liked: Set of ids}. Rows: {owner, score, deals: [{...entry, idea}]}.
   */
  function rows(found, profiles = new Map(), rise = new Map(), season = () => 0) {
    const byOwner = new Map();
    for (const entry of found) {
      if (!byOwner.has(entry.owner)) byOwner.set(entry.owner, []);
      const known = profiles.get(entry.owner), habit = (known?.oneForMore || 0) >= HABIT;
      for (const idea of merge(entry.ideas, idea => rate(idea, { thin: entry.thin, habit, liked: known?.liked, rise, season }))) byOwner.get(entry.owner).push({ ...entry, idea, score: idea.score });
    }
    return [...byOwner].filter(([, deals]) => deals.length).map(([owner, deals]) => {
      // Leagues that can trade now come first.
      deals.sort((a, b) => Number(Boolean(a.closed)) - Number(Boolean(b.closed)) || b.score - a.score);
      // The last place goes to a player they like, when the best deals have none.
      const shown = deals.slice(0, DEALS), liked = profiles.get(owner)?.liked, sends = deal => liked && brings(deal.idea, liked).length;
      if (!shown.some(sends)) {
        const deal = deals.find(sends);
        if (deal) shown.splice(DEALS - 1, 1, deal);
      }
      return { owner, closed: Boolean(deals[0].closed), deals: shown, all: deals.length, score: deals[0].score * (profiles.get(owner)?.activity ?? 1) };
    }).sort((a, b) => Number(a.closed) - Number(b.closed) || b.score - a.score || a.owner.localeCompare(b.owner));
  }

  /*
   * What a manager has. leagues: [rosters], one per dynasty league; those without a
   * team of theirs don't count. usual: in how many of them an average team would
   * have one certain player. Two results add up (combine).
   */
  function holdings(leagues, owner) {
    const result = { leagues: 0, usual: 0, counts: {} };
    for (const list of leagues) {
      const teams = list.filter(roster => String(roster?.owner_id) === owner);
      if (!teams.length) continue;
      result.leagues++;
      result.usual += teams.length / list.length;
      for (const id of new Set(teams.flatMap(roster => (roster.players || []).map(String)))) result.counts[id] = (result.counts[id] || 0) + 1;
    }
    return result;
  }
  const combine = (a, b) => ({ leagues: a.leagues + b.leagues, usual: a.usual + b.usual,
    counts: Object.fromEntries([...new Set([...Object.keys(a.counts), ...Object.keys(b.counts)])].map(id => [id, (a.counts[id] || 0) + (b.counts[id] || 0)])) });

  /*
   * Players a manager seems to like: in market tiers 2 to 8 and in clearly more of
   * their leagues than usual (owner, 2026-12-31). Tier 1 is wanted by everybody, and
   * below 8 many shares are only stashes. Everybody in these tiers is on a team in
   * every league. Returns [{id, count, usual}], the least likely to be chance first.
   */
  const favorites = ({ usual, counts }, tier) => Object.entries(counts)
    .filter(([id, count]) => count >= LIKED.least && tier(id) >= LIKED.from && tier(id) <= LIKED.to)
    .map(([id, count]) => ({ id, count, usual, chance: atLeast(count, usual) })).filter(({ chance }) => chance <= LIKED.chance)
    .sort((a, b) => a.chance - b.chance || a.id.localeCompare(b.id));

  // How likely at least `count` is when `mean` is usual (Poisson).
  function atLeast(count, mean) {
    let term = Math.exp(-mean), below = 0;
    for (let n = 0; n < count; n++) {
      below += term;
      term *= mean / (n + 1);
    }
    return Math.max(0, 1 - below);
  }

  /*
   * Players whose value may rise (#249): 25 or younger and scoring clearly above
   * their price. Of many signs in the value history only this one held in every period
   * tested: gained 20% or more in six weeks 27% (all players 18%) in fall 2025, 25%
   * (21%) in fall 2026, and 35% (24%) from December 2025. Snaps, touches, a strong
   * finish and injuries alone said nothing that lasted.
   * players: every one with a market value, {id, position, age, value, points
   * (as shown), average (points a game, null when unknown)}. Returns Map id -> {id, scoring, price}, ranks at his position.
   */
  function rising(players) {
    const found = new Map();
    for (const position of new Set(players.map(player => player.position))) {
      const group = players.filter(player => player.position === position);
      const ranks = key => new Map([...group].sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1)).map((player, i) => [player.id, i + 1]));
      const price = ranks("value"), scoring = ranks("average");
      for (const { id, age, average, points } of group) {
        if (!(points >= RISE.from && points <= RISE.to)) continue;
        if (!(age > 0) || Math.floor(age) > RISE.age || !Number.isFinite(average)) continue;
        if (price.get(id) - scoring.get(id) >= RISE.gap * group.length) found.set(id, { id, scoring: scoring.get(id), price: price.get(id) });
      }
    }
    return found;
  }

  const api = { EDGE, SMALL, DEALS, JUDGE, HABIT, code, members, allowed, compact, startupOf, dayOf, won, profile, usual, activity, often, split, fills, brings, asks, gains, timing, rate, merge, rows, holdings, combine, favorites, atLeast, rising, RISE, LIKED };
  if (node) module.exports = api;
  else root.SCCBestDeals = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
