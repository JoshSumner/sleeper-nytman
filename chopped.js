"use strict";

/*
 * Chopped leagues (CHOPPED.1), pure: every waiver bid of a season, week by week, and what
 * a team paid, lost and has left.
 *
 * - A bid counts for the week it was made for: bids after the chop of week 5 count for
 *   week 6, whatever week Sleeper files them under.
 * - Sleeper files a late chop under the next week, which then has two. The later one ends
 *   that week.
 * - Claims of one run of the waivers (less than 20 minutes apart) for the same player are
 *   one auction. A team with several claims for him counts once, with its highest bid.
 * - Only bids that lost to a higher one are losing bids. A claim that failed for another
 *   reason, such as a full roster, is listed on its own and never as a rival's bid.
 * - What is left comes from Sleeper's own number. The weeks come from the bids and from
 *   money sent in trades; a commissioner can change the budget, so the two can differ.
 */
(function (root) {
  const FIRST = 2025;                 // Sleeper's first season with Chopped leagues
  const WEEKS = 17, RUN = 20 * 60000, SIZE = 18;
  // What a team of the final two had left before the games of each week, from week 1:
  // the middle one of 427 leagues of 18 teams without trades, 2025 and 2026. The study is
  // in DEVELOPMENT_LOG.md, CHOPPED.1.
  const TYPICAL = [1, 1, .975, .889, .775, .64, .51, .4, .309, .22, .16, .1, .069, .041, .02, .009];

  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const LOST = /claimed by another/i, WHY = [[/too many players/i, "roster"], [/over the budget/i, "budget"]];

  // The moves of one week as Sleeper sends them, made small enough to keep. In order of time:
  // {at, leg, bid: {player, team, amount, won, why}}, {at, leg, out: {team: [players]}} or
  // {at, leg, money: [[from, to, amount]]}.
  function slim(rows) {
    if (!Array.isArray(rows)) throw new Error("No list of moves");
    const moves = [];
    for (const row of rows) {
      const base = { at: number(row?.status_updated || row?.created), leg: number(row?.leg) };
      if (row?.type === "waiver" && ["complete", "failed"].includes(row.status)) {
        const [player, team] = Object.entries(row.adds || {})[0] || [];
        if (!player) continue;
        const note = String(row.metadata?.notes || ""), won = row.status === "complete";
        moves.push({ ...base, bid: { player, team: Number(team), amount: number(row.settings?.waiver_bid), won, ...(!won && !LOST.test(note) && { why: WHY.find(([words]) => words.test(note))?.[1] || "other" }) } });
      } else if (row?.type === "chopped" && row.status === "complete") {
        const out = Object.fromEntries((row.roster_ids || []).map(team => [team, []]));
        for (const [player, team] of Object.entries(row.drops || {})) (out[team] ||= []).push(player);
        moves.push({ ...base, out });
      } else if (row?.type === "trade" && row.status === "complete" && row.waiver_budget?.length) {
        moves.push({ ...base, money: row.waiver_budget.map(part => [Number(part.sender), Number(part.receiver), number(part.amount)]) });
      }
    }
    return moves.sort((a, b) => a.at - b.at);
  }

  // moves: all weeks in one list. dropped: when a player's team was last chopped. minimum: the lowest bid the league allows.
  function season(moves, { minimum = 0 } = {}) {
    const all = [...moves].sort((a, b) => a.at - b.at), chops = new Map(), dropped = new Map();
    for (const move of all) if (move.out) {
      chops.set(move.leg, move.at);
      for (const player of Object.values(move.out).flat()) dropped.set(player, move.at);
    }
    const weeksOut = [...chops].sort((a, b) => a[0] - b[0]);
    // The week after the last chop before it, and not later than the next one.
    const weekOf = move => {
      const last = weeksOut.findLast(([, at]) => at <= move.at)?.[0] ?? 0, next = weeksOut.find(([, at]) => at > move.at)?.[0] ?? WEEKS;
      return Math.min(WEEKS, Math.max(last + 1, Math.min(move.leg, next)));
    };

    const groups = new Map(), money = [];
    let run = 0, before = -Infinity;
    for (const move of all) {
      if (move.money) money.push({ week: weekOf(move), parts: move.money });
      if (!move.bid) continue;
      if (move.at - before > RUN) run++;
      before = move.at;
      const { player, team, amount, won, why } = move.bid, key = `${run}|${player}`;
      const group = groups.get(key) || groups.set(key, { player, week: weekOf(move), at: move.at, winner: null, bids: new Map(), failed: new Map() }).get(key);
      const list = why ? group.failed : group.bids, old = list.get(team);
      if (won) { group.winner = team; group.bids.set(team, { team, amount }); }
      else if (team !== group.winner && (!old || amount > old.amount)) list.set(team, { team, amount, ...(why && { why }) });
    }
    const auctions = [];
    for (const { player, week, at, winner, bids, failed } of groups.values()) {
      if (winner === null) continue;
      const first = bids.get(winner), others = [...bids.values()].filter(bid => bid.team !== winner).sort((a, b) => b.amount - a.amount);
      const needed = Math.max(minimum, others[0]?.amount ?? 0);
      auctions.push({ player, week, at, paid: first.amount, over: Math.max(0, first.amount - needed), bids: [first, ...others],
        failed: [...failed.values()].filter(bid => !bids.has(bid.team)).sort((a, b) => b.amount - a.amount) });
    }
    auctions.sort((a, b) => a.week - b.week || b.paid - a.paid || b.bids.length - a.bids.length);
    return { auctions, money, chops, dropped };
  }

  const ofWeek = (played, week) => played.auctions.filter(auction => auction.week === week);
  const lastWeek = played => played.auctions.reduce((week, auction) => Math.max(week, auction.week), 0);

  // What a team had left before the games of weeks 1 to last, in the league's money.
  function left(played, team, { budget, last = WEEKS }) {
    const spent = Array(WEEKS + 1).fill(0);
    for (const { week, paid, bids } of played.auctions) if (bids[0].team === team) spent[week] += paid;
    for (const { week, parts } of played.money) for (const [from, to, amount] of parts) spent[week] += (from === team ? amount : 0) - (to === team ? amount : 0);
    let rest = budget;
    return Array.from({ length: last }, (_, i) => rest -= spent[i + 1]);
  }

  // A season of one team in numbers. used: what Sleeper says it has spent.
  function summary(played, team, { budget, used }) {
    const mine = played.auctions.filter(auction => auction.bids.some(bid => bid.team === team)), won = mine.filter(auction => auction.bids[0].team === team);
    const lost = mine.filter(auction => auction.bids[0].team !== team).map(auction => ({ ...auction, mine: auction.bids.find(bid => bid.team === team).amount }));
    const failed = played.auctions.flatMap(auction => auction.failed).filter(bid => bid.team === team).length;
    const paid = won.reduce((sum, auction) => sum + auction.paid, 0), known = budget - left(played, team, { budget }).at(-1);
    return { won, paid, over: won.reduce((sum, auction) => sum + auction.over, 0), lost: lost.length,
      // Less than a fifth of the price was missing.
      near: lost.filter(auction => auction.paid > 0 && auction.mine > .8 * auction.paid).length, failed, left: budget - used, unknown: used - known };
  }

  // The typical finalist only for leagues like those of the study.
  const typical = teams => teams === SIZE ? TYPICAL : null;

  const api = { FIRST, WEEKS, TYPICAL, slim, season, ofWeek, lastWeek, left, summary, typical };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCChopped = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
