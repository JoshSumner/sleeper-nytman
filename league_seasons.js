"use strict";

/*
 * League seasons (YEAR.2): Sleeper makes a new league, with a new id, each time a
 * league is renewed, and links it to the one before with previous_league_id. Here
 * the two become one league again. Pure; loads before app.js.
 *
 * A loaded league is {league, rosters, myRoster, playoff, ...}. A renewed one also
 * has previous: the same team in the season that is on screen. Rosters, picks and
 * trades are the new league's; records, places and results are the previous one's.
 */
(function (root) {
  const idOf = league => String(league?.league_id ?? "");
  const beforeOf = league => {
    const id = String(league?.previous_league_id ?? "");
    return id === "0" ? "" : id;
  };

  // The league already belongs to a season after the one on screen.
  function isAhead(league, season) {
    return Number(league?.season) > Number(season);
  }

  /*
   * One entry per league, the newest: [{league, old}]. old is this season's league
   * when it was renewed. A league that is still being played keeps its place even
   * if a new one exists already. Leagues new next season come last.
   */
  function join(current, next) {
    const list = Array.isArray(current) ? current : [], ids = new Set(list.map(idOf)), renewed = new Map(), added = [];
    for (const league of Array.isArray(next) ? next : []) {
      const before = beforeOf(league);
      if (before && ids.has(before) && !renewed.has(before)) renewed.set(before, league);
      else added.push(league);
    }
    return [
      ...list.map(old => {
        const league = old?.status === "complete" ? renewed.get(idOf(old)) : null;
        return league ? { league, old } : { league: old, old: null };
      }),
      ...added.map(league => ({ league, old: null }))
    ];
  }

  // The version of a loaded league that belongs to the season on screen, or null
  // for a league that only starts next season.
  function inSeason(item, season) {
    return isAhead(item?.league, season) ? item.previous ?? null : item;
  }

  // Choices saved per league id ({id: choice}) move on to the league's new id.
  // Null when nothing changes.
  function moveChoices(saved, leagues) {
    const moved = { ...saved };
    let changed = false;
    for (const league of leagues || []) {
      const id = idOf(league), before = beforeOf(league);
      if (!id || !before || !Object.hasOwn(moved, before)) continue;
      if (!Object.hasOwn(moved, id)) moved[id] = moved[before];
      delete moved[before];
      changed = true;
    }
    return changed ? moved : null;
  }

  /*
   * For the local previews: shows the leagues of a season that has been played as
   * they are right after renewal: nothing drafted, no games. Drafts move a year on, so
   * that their day is still to come. The returned function
   * takes every answer of Sleeper's API with its address.
   */
  function asRenewed(season) {
    const ids = new Set(), year = String(season);
    const fresh = league => ({ ...league, status: "pre_draft", settings: { ...league.settings, last_scored_leg: 0, leg: 1 } });
    return (url, data) => {
      const path = String(url).split("?")[0];
      if (path.endsWith(`/leagues/nfl/${year}`) && Array.isArray(data)) {
        data.forEach(league => ids.add(idOf(league)));
        return data.map(fresh);
      }
      const [, id, part = ""] = path.match(/\/league\/(\w+)(?:\/(.+))?$/) || [];
      if (!ids.has(id)) return data;
      if (!part) return fresh(data);
      if (!Array.isArray(data)) return data;
      if (part === "rosters") return data.map(roster => ({ ...roster, settings: { wins: 0, losses: 0, ties: 0, fpts: 0 } }));
      if (part === "drafts") return data.map(draft => String(draft.season) === year ? { ...draft, status: "pre_draft", draft_order: null, slot_to_roster_id: null, ...(draft.start_time && { start_time: draft.start_time + 364 * 86400000 }) } : draft);
      return part.endsWith("_bracket") || part.startsWith("matchups/") ? [] : data;
    };
  }

  const api = { isAhead, join, inSeason, moveChoices, asRenewed };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SCCLeagueSeasons = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
