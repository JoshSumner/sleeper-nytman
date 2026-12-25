/*
 * Trade calculator (TRADE.1)
 * Pure helpers for the Trade view on the Players tab: what each side is worth,
 * the verdict, pieces that would even it out, what a roster can send, and what
 * the trade does to a starting lineup.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2026-12-24):
 *   Only the side with more pieces pays for roster spots: one roster-spot cost
 *   for each piece it has more than the other side, taken off its smallest
 *   pieces (never under a fifth of a piece). Equal counts pay nothing (owner,
 *   2026-12-25). Picks count as pieces: a test on real trades fits far worse
 *   when they do not. The cost comes from the nightly market fit.
 *   When only one side has a top-24 asset, that asset counts 13% more.
 *   Within 10% is fair, within 25% leans, more is lopsided.
 *   An asset without a value is never counted as zero.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const picks = () => node ? require("./portfolio_picks.js") : root.SCCPortfolioPicks;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;

  const FLOOR = .2;              // the same floor the market fit uses
  const FAIR = .10;
  const LOPSIDED = .25;
  const PICK_SEASONS = 3;        // Sleeper lets picks three drafts out be traded
  const PAIR_POOL = 120;         // two-piece ideas come from the most valuable of the pool

  // Null when the values file predates the calculator.
  function settings(data, period) {
    const spotCost = period?.spotCost, eliteBonus = data?.trade?.eliteBonus, eliteRank = data?.trade?.eliteRank;
    return [spotCost, eliteBonus, eliteRank].every(n => Number.isFinite(n) && n >= 0)
      ? { spotCost, eliteBonus, eliteRank } : null;
  }

  const sum = list => list.reduce((total, n) => total + n, 0);

  // items: [{value, overall}]. value null = not traded often enough to price.
  // against: how many pieces the other side has; an empty side counts as one.
  function side(items, config, against = 1) {
    const values = items.map(item => item.value).filter(Number.isFinite).sort((a, b) => b - a);
    const raw = sum(values);
    const extra = Math.max(0, Math.min(values.length - 1, items.length - Math.max(1, against)));
    const charge = Math.round(sum(values.slice(values.length - extra).map(v => Math.min(config.spotCost, (1 - FLOOR) * v))));
    const elite = sum(items.filter(item => Number.isFinite(item.value) && item.overall <= config.eliteRank).map(item => item.value));
    return {
      raw, charge, extra,
      elite, bonus: 0, total: raw - charge,
      priced: values.length, missing: items.length - values.length
    };
  }

  // sends: what each of the two teams gives up. favors: the team that comes out
  // ahead, which is the one sending less.
  function evaluate(sends, config) {
    const sides = sends.map((items, i) => side(items, config, sends[1 - i].length));
    for (const [i, own] of sides.entries()) {
      if (own.elite && !sides[1 - i].elite) {
        own.bonus = Math.round(config.eliteBonus * own.elite);
        own.total += own.bonus;
      }
    }
    const [a, b] = sides;
    const diff = Math.abs(a.total - b.total), largest = Math.max(a.total, b.total);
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
      if (after.level === "fair") found[kind].push({ kind, add, also, drop, next, pct: after.pct });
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
  function rosterPicks({ league, rosters, winners, traded, drafts, rosterId, usernames }) {
    const module = picks();
    const rows = module.pickRows({ league, rosters, winners, traded, drafts, myRosterId: rosterId, usernames });
    const listed = module.pickRows({ league, rosters, winners, traded: [], drafts, myRosterId: rosterId, usernames });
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
  function lineupImpact({ league, roster, sends, gets, player }) {
    const module = lineups();
    const slots = module.lineupSlots(league);
    const before = [...new Set((roster?.players || []).map(String))];
    if (!slots.length || !before.length) return null;
    const away = new Set((roster.taxi || []).concat(roster.reserve || []).map(String));
    const active = before.filter(id => !away.has(id));
    const after = active.filter(id => !sends.includes(id)).concat(gets);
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
      cuts: spots ? Math.max(0, after.length - Math.max(spots, active.length)) : 0,
      unknown: [...unknown].filter(id => sends.includes(id) || gets.includes(id))
    };
  }

  const api = { FAIR, LOPSIDED, FLOOR, settings, side, evaluate, suggestions, pickAsset, rosterPicks, lineupImpact };
  if (node) module.exports = api;
  else root.SCCTrade = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
