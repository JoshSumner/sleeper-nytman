/*
 * Trade calculator (TRADE.1)
 * Pure helpers for the Trade view on the Players tab: what each side is worth,
 * the verdict, pieces that would even it out, what a roster can send, and what
 * the trade does to a starting lineup.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2026-12-24):
 *   A piece counts for its points above waiver level, and nothing below it
 *   (WAIVER-LEVEL.1, 2026-12-25). So sides simply add up: a side with more
 *   pieces already pays for the roster spots they take.
 *   Nothing is added for a star: the shown values are already raised at the top
 *   (TOP-VALUES.1, 2026-12-25, instead of 13% more for the only top-24 asset).
 *   Within 10% is fair, within 25% leans, more is lopsided, measured on full
 *   values, so that a few points between two small pieces stay a small gap.
 *   An asset without a value is never counted as zero.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const picks = () => node ? require("./portfolio_picks.js") : root.SCCPortfolioPicks;
  const market = () => node ? require("./player_market_values.js") : root.SCCMarketValues;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;

  const FAIR = .10;
  const LOPSIDED = .25;
  const PICK_SEASONS = 3;        // Sleeper lets picks three drafts out be traded
  const PAIR_POOL = 120;         // two-piece ideas come from the most valuable of the pool

  // Null when the values file predates the calculator.
  function settings(data, period) {
    return Number.isFinite(period?.spotCost) && period.spotCost >= 0 ? { level: market().waiverLevel(data) } : null;
  }

  const sum = list => list.reduce((total, n) => total + n, 0);

  // items: [{value}]. value null = not traded often enough to price.
  // How the total comes about: prices - spots + boost. price: what the pieces cost
  // in real trades. spots: the roster spot each one takes, never more than its own
  // price. boost: how much the values are raised, the higher the more.
  function side(items, config) {
    const known = items.filter(item => Number.isFinite(item.value));
    const total = sum(known.map(item => market().above(item.value, config.level)));
    const price = sum(known.map(item => item.value)), spots = sum(known.map(item => Math.min(item.value, config.level)));
    return {
      total, price, spots, boost: total - price + spots,
      priced: known.length, missing: items.length - known.length
    };
  }

  // The two totals as base - extra + boost, for the screen. Roster spots that both
  // sides use cancel out, so only the side with more pieces has extra spots.
  function breakdown(sides) {
    const net = side => {
      const other = sides[1 - side];
      return sides[side].priced > other.priced ? Math.max(0, sides[side].spots - other.spots) : 0;
    };
    return sides.map(({ total, boost, priced }, side) => ({
      total, boost, extra: net(side), base: total - boost + net(side), more: Math.max(0, priced - sides[1 - side].priced)
    }));
  }

  // sends: what each of the two teams gives up. favors: the team that comes out
  // ahead, which is the one sending less.
  function evaluate(sends, config) {
    const sides = sends.map(items => side(items, config));
    const [a, b] = sides;
    const diff = Math.abs(a.total - b.total);
    const largest = Math.max(a.total, b.total) + config.level * Math.max(1, Math.min(sends[0].length, sends[1].length));
    const pct = largest ? diff / largest : 0;
    const level = !sends[0].length || !sends[1].length ? "empty"
      : a.missing || b.missing ? "incomplete"
      : pct <= FAIR ? "fair" : pct <= LOPSIDED ? "leans" : "lopsided";
    return { sides, diff, pct, level, favors: diff && level !== "empty" && level !== "incomplete" ? (a.total < b.total ? 0 : 1) : null };
  }

  // Ways for the side that is short to bring the trade within the fair range:
  // add one more piece, or swap one of its pieces for another. Only when no
  // single move works: add two pieces.
  function suggestions(sends, pool, config, { swaps = 2, adds = 2 } = {}) {
    const now = evaluate(sends, config);
    if (now.favors === null || now.level === "fair") return null;
    const short = now.favors;    // sends less, so has to send more
    const used = new Set(sends.flat().map(item => item.key));
    const free = pool.filter(item => Number.isFinite(item.value) && !used.has(item.key));
    const found = { add: [], swap: [], pair: [] };
    const attempt = (kind, next, add, drop, also = null) => {
      const after = evaluate(short ? [sends[0], next] : [next, sends[1]], config);
      if (after.level === "fair") found[kind].push({ kind, add, also, drop, next, pct: after.pct, diff: after.diff });
    };
    for (const item of free) attempt("add", [...sends[short], item], item, null);
    if (swaps) {
      for (const old of sends[short]) {
        for (const item of free) attempt("swap", sends[short].map(x => x === old ? item : x), item, old);
      }
    }
    // Closest first; a smaller piece wins a tie.
    const best = (list, count) => list.sort((p, q) => p.pct - q.pct || p.add.value - q.add.value).slice(0, count);
    let moves = [...best(found.add, adds), ...best(found.swap, swaps)];
    if (!moves.length) {
      const top = [...free].sort((a, b) => b.value - a.value).slice(0, PAIR_POOL);
      for (const [i, first] of top.entries()) {
        for (const second of top.slice(i + 1)) attempt("pair", [...sends[short], first, second], first, null, second);
      }
      moves = best(found.pair, adds);
    }
    return { short, gap: now.diff, moves };
  }

  // The market's pick id for a future pick: tiered in rounds 1 and 2.
  // An unknown draft slot is priced as a middle pick.
  function pickAsset(pick, teams, byId) {
    const round = Math.min(Number(pick.round), 5);
    const base = `${pick.season} R${round}`;
    if (round > 2) return { id: base, tier: null };
    const middle = pick.slot == null ? null : (pick.slot + (pick.slotMax ?? pick.slot)) / 2;
    const tier = middle == null || !teams ? "mid" : middle <= teams / 3 ? "early" : middle <= 2 * teams / 3 ? "mid" : "late";
    const id = `${base} ${tier}`;
    return { id: byId?.has(id) ? id : base, tier };
  }

  // The picks one roster owns, with the same slot estimates as Portfolio
  // Summary for the next two drafts.
  function rosterPicks({ league, rosters, winners, previous, order, traded, drafts, rosterId, usernames }) {
    const module = picks();
    const rows = module.pickRows({ league, rosters, winners, previous, order, traded, drafts, myRosterId: rosterId, usernames });
    const listed = module.pickRows({ league, rosters, winners, previous, order, traded: [], drafts, myRosterId: rosterId, usernames });
    const first = Math.min(...[...rows, ...listed].map(row => Number(row.season)));
    const rounds = Number(league?.settings?.draft_rounds);
    if (!Number.isFinite(first)) return rows;
    const later = module.ownedPicks({
      rosters, traded, rounds, myRosterId: rosterId,
      seasons: Array.from({ length: PICK_SEASONS - 2 }, (_, i) => first + 2 + i)
    }).map(pick => ({
      season: pick.season, round: pick.round, originalRosterId: pick.originalRosterId, slot: null, slotMax: null,
      from: pick.own ? null : usernames?.get(pick.originalRosterId) || `Team ${pick.originalRosterId}`, text: "", estimated: false
    }));
    return [...rows, ...later];
  }

  // What a trade does to one team's best lineup. points(id) is points per game,
  // or null when the player has not played: counted as not starting, and named.
  // out(id): players who can't start whichever team they are on. Without it,
  // everyone on the reserve list is left out, as on the taxi squad.
  function lineupImpact({ league, roster, sends, gets, player, out = null }) {
    const module = lineups();
    const slots = module.lineupSlots(league);
    const before = [...new Set((roster?.players || []).map(String))];
    if (!slots.length || !before.length) return null;
    const away = new Set((roster.taxi || []).concat(out ? [] : roster.reserve || []).map(String));
    const plays = id => !out?.(id);
    // Players on a roster spot, for counting cuts; injured reserve is free.
    const stashed = new Set((roster.taxi || []).concat(roster.reserve || []).map(String)), held = before.filter(id => !stashed.has(id));
    const active = before.filter(id => !away.has(id) && plays(id));
    const after = active.filter(id => !sends.includes(id)).concat(gets.filter(plays));
    const unknown = new Set();
    const lineup = ids => module.bestLineup(slots, ids.map(id => {
      const info = player(id);
      if (!Number.isFinite(info.points)) unknown.add(id);
      return { id, eligible: info.eligible, points: Number.isFinite(info.points) ? info.points : null };
    }));
    const was = lineup(active), now = lineup(after);
    const spots = (league.roster_positions || []).filter(slot => !["IR", "TAXI"].includes(String(slot).toUpperCase())).length;
    return {
      before: was.total, after: now.total,
      starts: now.ids.filter(id => id !== "0" && !was.ids.includes(id)),
      benched: was.ids.filter(id => id !== "0" && !now.ids.includes(id)),
      cuts: spots ? Math.max(0, held.length - held.filter(id => sends.includes(id)).length + gets.length - Math.max(spots, held.length)) : 0,
      unknown: [...unknown].filter(id => sends.includes(id) || gets.includes(id))
    };
  }

  const api = { FAIR, LOPSIDED, settings, side, breakdown, evaluate, suggestions, pickAsset, rosterPicks, lineupImpact };
  if (node) module.exports = api;
  else root.SCCTrade = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
