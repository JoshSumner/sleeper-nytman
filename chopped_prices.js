"use strict";

/*
 * Prices in a Chopped league (CHOPPED.3), pure: what a player will likely cost, what he is
 * worth to me, and how a rival bids.
 *
 * - The price is the winning bid to expect, as a share of the budget. It was fitted on
 *   75,000 auctions of 427 leagues of 18 teams, 2025 and 2026: by what the player adds to
 *   the lineups of the teams left, their money, the week, his position and what else is on
 *   offer. Each season's prices were tested on the other one: a guess is off by 5 to 6% of
 *   the budget, and the higher bid would have won about 3 of 4 times.
 * - Worth: 10% of the budget is worth 2.5 points a week, in every week up to 14. Teams that
 *   paid no more than that reached the final more often than equal ones that paid more.
 */
(function (root) {
  const SPARE = { QB: 15, RB: 8, WR: 9, TE: 7 };     // points a week anybody can find
  const WEIGHTS = [.08805, -.00759, .08336, -.00795, .02727, -.03147, -.09604, .14499, .03855, .05797, .14442, -.05962, .03119, -.02781, -.05854, .00133, .06171, .19367, -.2885];
  // From the guess to the bid that wins 1 of 4, 2 of 4 and 3 of 4 times, by size of the guess (square roots).
  const SIZES = [.1, .2, .32, .45];
  const SPREAD = { low: [-.0554, -.1051, -.111, -.097, -.0489], middle: [-.0124, -.0335, -.0154, .006, .0368], high: [.0457, .0557, .082, .0954, .1161] };
  const WORTH = 2.5, GOOD = { QB: 20, RB: 14, WR: 14, TE: 12 }, THIN = 5;

  const average = list => list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : 0;
  const falling = list => [...list].sort((a, b) => b - a);
  const usefulTo = (offer, teams) => average(falling(teams.map(team => offer.add[team] ?? 0)).slice(0, 3));

  // What he is expected to score a week from now on. projection: this week's, 0 without one.
  // average: points a game so far, null without games. bye: his team is off this week.
  function value({ projection, average: sofar, bye }) {
    if (bye || !projection) return (sofar ?? 0) * (bye ? 1 : .6);
    return sofar === null ? projection : .6 * projection + .4 * sofar;
  }

  // offer: {position, value, add: {team: points a week he adds there}}. money: {team: share of
  // the budget left}. better: how many more useful players are on offer.
  function price(offer, money, { week, better, superflex }) {
    const teams = Object.keys(money), left = teams.map(team => Math.max(0, money[team])), rich = falling(left);
    const adds = falling(teams.map(team => offer.add[team] ?? 0)), want = falling(teams.map((team, i) => left[i] * Math.min(1, (offer.add[team] ?? 0) / 8)));
    const extra = (offer.value - SPARE[offer.position]) / 5, top = average(adds.slice(0, 3)), is = position => Number(offer.position === position);
    const facts = [extra, Math.max(0, extra) ** 2, week / 10, Math.log(average(rich.slice(0, 3)) + .004), Math.log(average(rich) + .004), Math.sqrt(top), top / 5, average(adds) / 5,
      want[0] ?? 0, want[1] ?? 0, want[2] ?? 0, Math.min(better, 6) / 3, Number(better === 0), is("QB"), is("TE"), is("RB"), Number(Boolean(is("QB") && superflex)), Math.log(teams.length), 1];
    const guess = facts.reduce((sum, fact, i) => sum + fact * WEIGHTS[i], 0), size = SIZES.filter(limit => guess >= limit).length;
    const bid = part => Math.max(0, guess + SPREAD[part][size]) ** 2;
    return { low: bid("low"), middle: bid("middle"), high: bid("high") };
  }

  /*
   * Offers in order of use to the teams left, each with its prices and what to do, in the
   * league's money. mine: my team. all: true when money left over is worth nothing any more.
   * advice: "worth" (bid `bid`, which usually wins), "limit" (not above `bid`) or "dear".
   */
  function offers(list, money, mine, { week, budget, minimum = 0, superflex = false, all = false }) {
    const teams = Object.keys(money), have = Math.floor(Math.max(0, money[mine]) * budget + 1e-6), whole = share => Math.max(minimum, Math.round(share * budget));
    const ranked = list.map(offer => ({ offer, use: usefulTo(offer, teams) })).filter(({ use }) => use > 0).sort((a, b) => b.use - a.use);
    return ranked.map(({ offer }, better) => {
      const found = price(offer, money, { week, better, superflex }), add = offer.add[mine] ?? 0;
      const worth = all ? have : Math.min(have, Math.round(add / WORTH * .1 * budget)), low = whole(found.middle);
      let high = Math.max(low, whole(found.high));
      // 4 of 10 bids end in 0 or 5; one more dollar beats them.
      if (budget >= 500 && high > 0 && high % 5 === 0) high++;
      const advice = worth < minimum ? "dear" : high <= worth ? "worth" : low <= worth ? "limit" : "dear";
      return { ...offer, mine: add, low, high, worth, advice, bid: advice === "worth" ? high : worth, rivals: teams.filter(team => team !== String(mine) && (offer.add[team] ?? 0) >= 2).length };
    });
  }

  // Positions where a good player would add 5 points a week or more, most first.
  // total: points of the best lineup with this player more, or without one for null.
  function thin(total) {
    const now = total(null);
    return Object.entries(GOOD).map(([position, points]) => [position, total({ position, points }) - now]).filter(([, more]) => more >= THIN).sort((a, b) => b[1] - a[1]).map(([position]) => position);
  }

  // How a team has bid in this league before `week`; bids under 1% of the budget don't
  // count. played: chopped.js's season(). round: share of bids ending in 0, from 6 bids on.
  function habit(played, team, { week, budget }) {
    const bids = played.auctions.filter(auction => auction.week >= 2 && auction.week < week).map(auction => auction.bids.find(bid => bid.team === team)?.amount).filter(amount => amount > 0 && amount >= budget / 100);
    return { weeks: Math.max(0, week - 2), bids: bids.length, most: Math.max(0, ...bids), round: bids.length >= 6 ? bids.filter(amount => amount % 10 === 0).length / bids.length : null };
  }

  const api = { value, price, offers, thin, habit };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCChoppedPrices = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
