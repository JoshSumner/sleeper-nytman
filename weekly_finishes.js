"use strict";

// WEEKLY-FINISHES.1: where a player finished at his position each week, what kind of
// weeks those were, and how that compares with a typical starter. Pure functions so Node
// tests can run them; player_card_view.js draws the result.
(function initializeWeeklyFinishes(root) {
  // Owner's kinds of weeks: the last finish that still counts as one, and its name.
  // Anything lower is a bench week.
  const KINDS = {
    QB: [[12, "QB1"], [24, "QB2"]],
    RB: [[12, "RB1"], [24, "RB2"]],
    WR: [[12, "WR1"], [24, "WR2"], [36, "WR3"]],
    TE: [[6, "Top 6"], [12, "7–12"]]
  };
  const GROUP = 12, GROUPS = 3;
  // Fewer players or weeks than this say nothing about a typical one.
  const MIN_GROUP = 6, MIN_WEEKS = 3;

  const kindNames = position => KINDS[position] ? [...KINDS[position].map(([, name]) => name), "Bench"] : [];

  // 0 is the best kind; one past the last kind is a bench week.
  function kindOf(position, finish) {
    const index = KINDS[position].findIndex(([last]) => finish <= last);
    return index < 0 ? KINDS[position].length : index;
  }

  // One finished week. entries: {id, position, points, games}. Only players who played are
  // ranked; one who played without a point has 0. Equal points share a finish.
  function rankWeek(entries) {
    const groups = new Map();
    for (const {id, position, points, games} of entries) {
      if (!KINDS[position] || !(games == null ? points != null : games >= 1)) continue;
      if (!groups.has(position)) groups.set(position, []);
      groups.get(position).push({id: String(id), points: points ?? 0});
    }
    const ranked = new Map();
    for (const [position, list] of groups) {
      list.sort((a, b) => b.points - a.points);
      const week = new Map();
      let finish = 0;
      list.forEach((item, i) => {
        if (!i || item.points !== list[i - 1].points) finish = i + 1;
        week.set(item.id, {finish, points: item.points});
      });
      ranked.set(position, week);
    }
    return ranked;
  }

  function sharesOf(position, games) {
    const counts = Array(KINDS[position].length + 1).fill(0);
    for (const game of games) counts[kindOf(position, game.finish)] += 1;
    return counts.map(count => count / games.length);
  }

  // weeks: rankWeek() of every finished week, in order. null without a game.
  function summary(weeks, id, position) {
    if (!KINDS[position]) return null;
    const players = new Map();
    for (const week of weeks) for (const [key, game] of week.get(position) || []) {
      if (!players.has(key)) players.set(key, []);
      players.get(key).push(game);
    }
    const own = players.get(String(id));
    if (!own) return null;
    const read = games => ({games: games.length, ppg: games.reduce((sum, game) => sum + game.points, 0) / games.length, shares: sharesOf(position, games)});
    const me = read(own), finishes = weeks.map(week => week.get(position)?.get(String(id)) ?? null);
    // Compared with players who played in at least half of the weeks.
    const enough = Math.ceil(weeks.length / 2);
    const regulars = [...players.values()].filter(games => games.length >= enough).map(read).sort((a, b) => b.ppg - a.ppg);
    const place = regulars.filter(other => other.ppg > me.ppg).length + 1;
    const number = Math.min(GROUPS, Math.ceil(place / GROUP)), group = regulars.slice((number - 1) * GROUP, number * GROUP);
    const typical = weeks.length < MIN_WEEKS || group.length < MIN_GROUP ? null : {
      name: `${position}${number}`, from: (number - 1) * GROUP + 1, to: (number - 1) * GROUP + group.length,
      shares: me.shares.map((_, i) => group.reduce((sum, other) => sum + other.shares[i], 0) / group.length)
    };
    return {
      position, finishes, games: me.games, shares: me.shares, typical,
      // Where his share of the best weeks stands; not for a few games, or none of them.
      best: typical && me.games >= enough && me.shares[0] > 0 ? regulars.filter(other => other.shares[0] > me.shares[0]).length + 1 : null
    };
  }

  const api = {KINDS, kindNames, kindOf, rankWeek, summary};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCWeeklyFinishes = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
