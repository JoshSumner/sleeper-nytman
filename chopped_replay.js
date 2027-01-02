"use strict";

/*
 * Rehearsal of a finished week of Chopped leagues (CHOPPED.2), on this computer only:
 * ?season=chopped&week=7. Sleeper keeps who was on which team in every week and every bid,
 * so its answers can be turned back to the Tuesday of that week, before its waivers.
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
    // The moves of a week the rehearsal knows: of the last one, those up to its chop.
    const until = (rows, leg) => {
      if (leg !== week - 1) return leg < week ? rows : [];
      const end = Math.max(...rows.filter(row => row.type === "chopped" && row.status === "complete").map(row => row.status_updated));
      return Number.isFinite(end) ? rows.filter(row => row.status_updated <= end) : rows;
    };

    // Who was on a team when the week began: its team of the week before.
    async function rosters(base, id, now) {
      const [teams, ...weeks] = await Promise.all([get(`${base}/matchups/${Math.max(1, week - 1)}`), ...Array.from({ length: week - 1 }, (_, i) => get(`${base}/transactions/${i + 1}`))]);
      const played = season(weeks.flatMap((rows, i) => slim(until(rows, i + 1))));
      return now.map(roster => {
        const out = Number(roster.settings?.eliminated) || 0, budget = budgets.get(id), gone = out > 0 && out < week;
        const row = gone ? null : teams.find(team => team.roster_id === roster.roster_id);
        return { ...roster, reserve: null, players: row?.players || [], starters: row?.starters || [],
          settings: { ...roster.settings, eliminated: gone ? out : null, waiver_budget_used: budget - (left(played, roster.roster_id, { budget, last: week - 1 }).at(-1) ?? budget) } };
      });
    }

    // Points and games as they were: the weeks before this one, added up.
    async function soFar(path, rows) {
      const weeks = await Promise.all(Array.from({ length: week - 1 }, (_, i) => get(`${path}/${i + 1}?season_type=regular`))), sums = new Map();
      for (const row of weeks.flat()) {
        const id = String(row.player_id), sum = sums.get(id) || sums.set(id, { pts_ppr: 0, gp: 0 }).get(id);
        for (const key of ["pts_ppr", "gp"]) sum[key] += Number(row.stats?.[key]) || 0;
      }
      return rows.map(row => ({ ...row, stats: { ...row.stats, pts_ppr: 0, gp: 0, ...sums.get(String(row.player_id)) } }));
    }

    return (url, data) => {
      const path = String(url).split("?")[0];
      if (path.endsWith(`/stats/nfl/regular/${year}`) || path.endsWith(`/stats/nfl/${year}`)) return isList(data) ? soFar(path, data) : data;
      if (path.endsWith(`/leagues/nfl/${year}`) && isList(data)) return data.map(league => ours(league) ? then(league) : league);
      const [, base, id, part = ""] = path.match(/^(.*\/league\/(\w+))(?:\/(.+))?$/) || [];
      if (!id) return data;
      if (!part) return ours(data) ? then(data) : data;
      if (!budgets.has(id) || !isList(data)) return data;
      if (part === "rosters") return rosters(base, id, data);
      const [, asked] = part.match(/^transactions\/(\d+)$/) || [];
      if (!asked) return data;
      return until(data, Number(asked));
    };
  }

  const api = { asOfWeek };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCChoppedReplay = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
