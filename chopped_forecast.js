"use strict";

/*
 * The locked part (CHOPPED.4), pure: how likely each team is to make a real bid (5% of the
 * budget or more) at the next waivers, and how high its highest will be. The numbers it
 * needs come from chopped_locked.json; without them there is nothing to work out.
 * What a team will spend in total is not said: that depends on which bids win, and a guess
 * was hardly better than always the same number.
 */
(function (root) {
  const REAL = .05, FIRST = 4, sum = list => list.reduce((total, value) => total + value, 0);
  const dot = (weights, facts) => sum([...facts, 1].map((fact, i) => fact * weights[i]));

  // teams: [{id, points: projected best lineup, money: share of the budget left, past:
  // [{most: highest bid, money: left before it}] of weeks 2 to the last one, as shares}].
  // offers: [{price: share, add: {id: points a week}}]. Null before week 4 and in the final.
  function week(numbers, teams, offers, week) {
    if (week < FIRST || teams.length < 3) return null;
    const middle = sum(teams.map(team => team.points)) / teams.length;
    return new Map(teams.map(team => {
      const add = offer => Math.max(0, offer.add[team.id] ?? 0), root = value => Math.sqrt(Math.max(0, value)), n = team.past.length;
      const wants = offers.map(offer => offer.price * Math.min(1, add(offer) / 5)).sort((a, b) => b - a);
      const facts = [root(team.money), week / 10, Math.log(teams.length), (team.points - middle) / middle * 5, root(Math.max(0, ...offers.map(add))), root(wants[0] ?? 0), root(wants[1] ?? 0), root(team.money) * root(wants[0] ?? 0),
        (team.past.filter(({ most }) => most >= REAL).length + .6) / (n + 2), (sum(team.past.map(({ most, money }) => root(most / Math.max(.02, money)))) + .5) / (n + 2), n ? root(team.past.at(-1).most) : .2];
      const { high } = numbers, score = dot(high.w, facts), size = high.cut.filter(limit => score >= limit).length, bid = list => Math.min(Math.max(0, team.money), Math.max(0, score + list[size]) ** 2);
      // Under 2% of the budget nobody makes a real bid.
      const poor = team.money < .02;
      return [team.id, { chance: team.money < REAL ? 0 : 1 / (1 + Math.exp(-dot(numbers.bid, facts))), high: poor ? Math.max(0, team.money) : bid(high.half), most: poor ? Math.max(0, team.money) : bid(high.most), score: poor ? -1 : score }];
    }));
  }

  // Who will bid most on this player: ids, likeliest first.
  function names(numbers, found, offer, count = 3) {
    const pull = id => found.get(id).score + numbers.names * Math.sqrt(Math.min(1, Math.max(0, offer.add[id] ?? 0) / 8) * offer.price);
    return [...found.keys()].filter(id => found.get(id).score >= 0 && (offer.add[id] ?? 0) > 0).sort((a, b) => pull(b) - pull(a)).slice(0, count);
  }

  const api = { REAL, FIRST, week, names };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCChoppedForecast = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
