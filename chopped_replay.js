"use strict";

/*
 * Rehearsal of a finished week of Chopped leagues (CHOPPED.2), on this computer only:
 * ?season=chopped&week=7. Sleeper keeps who was on which team in every week and every bid,
 * so its answers can be turned back to after the waivers of that week, before its chop.
 * Only Chopped leagues are turned back; the rest of the page shows today's teams.
 */
(function (root) {
  const isList = Array.isArray;

  // get: loads an address of Sleeper's API as it is. The returned function takes every
  // answer with its address and gives back the one of that week.
  function asOfWeek(year, week, get, { slim, season, left } = root.SCCChopped) {
    const budgets = new Map();
    const then = league => {
      budgets.set(String(league.league_id), Number(league.settings?.waiver_budget) || 0);
      return { ...league, status: "in_season", settings: { ...league.settings, leg: week, last_scored_leg: week - 1 } };
    };
    const ours = league => String(league?.season) === String(year) && Number(league?.settings?.type) === 3 && league.status !== "pre_draft";
    const endOf = rows => Math.min(...rows.filter(row => row.type === "chopped" && row.status === "complete").map(row => row.status_updated));

    async function rosters(base, id, now) {
      const [teams, ...weeks] = await Promise.all([get(`${base}/matchups/${week}`), ...Array.from({ length: week }, (_, i) => get(`${base}/transactions/${i + 1}`))]);
      // The chopped team of that week has lost its players; the chop says who they were.
      const played = season(weeks.flatMap(slim)), lost = new Map(), end = endOf(weeks.at(-1));
      for (const move of weeks.at(-1)) if (move.type === "chopped" && move.status_updated >= end) for (const [player, team] of Object.entries(move.drops || {})) (lost.get(team) || lost.set(team, []).get(team)).push(player);
      return now.map(roster => {
        const out = Number(roster.settings?.eliminated) || 0, budget = budgets.get(id), gone = out > 0 && out < week;
        const row = teams.find(team => team.roster_id === roster.roster_id);
        return { ...roster, reserve: null, players: gone ? [] : [...new Set([...row?.players || [], ...lost.get(roster.roster_id) || []])], starters: gone ? [] : row?.starters || [],
          settings: { ...roster.settings, eliminated: gone ? out : null, waiver_budget_used: budget - left(played, roster.roster_id, { budget, last: gone ? out : week }).at(-1) } };
      });
    }

    return (url, data) => {
      const path = String(url).split("?")[0];
      if (path.endsWith(`/leagues/nfl/${year}`) && isList(data)) return data.map(league => ours(league) ? then(league) : league);
      const [, base, id, part = ""] = path.match(/^(.*\/league\/(\w+))(?:\/(.+))?$/) || [];
      if (!id) return data;
      if (!part) return ours(data) ? then(data) : data;
      if (!budgets.has(id) || !isList(data)) return data;
      if (part === "rosters") return rosters(base, id, data);
      const [, asked] = part.match(/^transactions\/(\d+)$/) || [];
      if (!asked) return data;
      return Number(asked) > week ? [] : Number(asked) < week ? data : data.filter(row => row.status_updated < endOf(data));
    };
  }

  const api = { asOfWeek };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCChoppedReplay = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
