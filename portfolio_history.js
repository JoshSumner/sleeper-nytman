/*
 * Portfolio league detail (PORTFOLIO.1)
 * Pure helpers for the expandable league rows in Portfolio Summary:
 * the current roster grouped by position, and the franchise history
 * (one row per season, newest first).
 *
 * Read-only. No Sleeper roster changes.
 *
 * Final place rules (owner decision, 2026-12-16):
 *   1st-6th come from the championship bracket (Sleeper winners_bracket).
 *   A placement game carries p (1 final, 3 third-place, 5 fifth-place):
 *   its winner finishes p and its loser p + 1.
 *   Every team that never reached the bracket is ordered by Max PF
 *   (roster settings ppts), highest first, after the bracket teams, so the
 *   lowest Max PF finishes last.
 *   A bracket team without a placement game (brackets that do not play
 *   for every place) is ordered after the placed teams by the round it
 *   was eliminated in, latest first, then Max PF.
 * Unknown is never a place: a missing bracket or Max PF gives null.
 */

(function (root) {
  "use strict";

  const POSITION_ORDER = ["QB", "RB", "WR", "TE", "K", "DEF"];
  const POSITION_LABELS = {
    QB: "Quarterbacks",
    RB: "Running Backs",
    WR: "Wide Receivers",
    TE: "Tight Ends",
    K: "Kickers",
    DEF: "Defenses"
  };
  const MAX_SEASONS = 20;

  function finite(value) {
    if (value == null || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function rosterId(value) {
    const n = finite(value);
    return Number.isInteger(n) && n > 0 ? n : null;
  }

  // Sleeper splits points into a whole part and a hundredths part.
  function maxPf(roster) {
    const settings = roster?.settings || {};
    const whole = finite(settings.ppts);
    if (whole == null) return null;
    const decimal = finite(settings.ppts_decimal ?? 0);
    return decimal == null ? null : whole + decimal / 100;
  }

  function record(roster) {
    const s = roster?.settings || {};
    const wins = finite(s.wins);
    const losses = finite(s.losses);
    const ties = finite(s.ties ?? 0);
    if (wins == null || losses == null || ties == null) return null;
    return `${wins}-${losses}` + (ties ? `-${ties}` : "");
  }

  function findUserRoster(rosters, userId) {
    if (!Array.isArray(rosters) || userId == null) return null;
    const id = String(userId);
    return rosters.find(r => String(r?.owner_id ?? "") === id) ||
      rosters.find(r => Array.isArray(r?.co_owners) &&
        r.co_owners.some(owner => String(owner) === id)) || null;
  }

  function bracketTeams(winners) {
    const teams = new Set();
    for (const match of Array.isArray(winners) ? winners : []) {
      for (const key of ["t1", "t2"]) {
        const id = rosterId(match?.[key]);
        if (id != null) teams.add(id);
      }
    }
    return teams;
  }

  /*
   * Returns a Map of roster id -> final place, or null when the
   * championship bracket is unavailable or unfinished.
   */
  function finalPlaces(rosters, winners) {
    if (!Array.isArray(rosters) || !rosters.length) return null;
    if (!Array.isArray(winners) || !winners.length) return null;
    const bracket = bracketTeams(winners);
    if (!bracket.size) return null;

    const places = new Map();
    const lastRound = new Map();
    for (const match of winners) {
      const round = finite(match?.r) ?? 0;
      for (const key of ["t1", "t2"]) {
        const id = rosterId(match?.[key]);
        if (id != null) lastRound.set(id, Math.max(lastRound.get(id) ?? 0, round));
      }
      const p = finite(match?.p);
      if (!Number.isInteger(p) || p < 1) continue;
      const winner = rosterId(match.w);
      const loser = rosterId(match.l);
      // An unplayed placement game means the season is not final.
      if (winner == null || loser == null) return null;
      places.set(winner, p);
      places.set(loser, p + 1);
    }
    // Without the final there is no champion to anchor the order.
    if (![...places.values()].includes(1)) return null;

    const byMaxPf = (a, b) => (maxPf(b) ?? -Infinity) - (maxPf(a) ?? -Infinity);
    const ids = new Map(rosters.map(r => [rosterId(r?.roster_id), r]));
    let next = Math.max(0, ...places.values()) + 1;

    const unplacedBracket = [...bracket]
      .filter(id => !places.has(id) && ids.has(id))
      .map(id => ids.get(id))
      .sort((a, b) =>
        (lastRound.get(rosterId(b.roster_id)) ?? 0) -
          (lastRound.get(rosterId(a.roster_id)) ?? 0) ||
        byMaxPf(a, b));
    for (const roster of unplacedBracket) places.set(rosterId(roster.roster_id), next++);

    const rest = rosters.filter(r => {
      const id = rosterId(r?.roster_id);
      return id != null && !bracket.has(id);
    });
    // Max PF is required for every non-bracket team; otherwise their
    // order is unknown and none of them gets a place.
    if (rest.every(r => maxPf(r) != null)) {
      for (const roster of [...rest].sort(byMaxPf)) {
        places.set(rosterId(roster.roster_id), next++);
      }
    }
    return places;
  }

  function tierFor(place, inBracket) {
    if (place === 1) return "gold";
    if (place === 2) return "silver";
    if (place === 3) return "bronze";
    if (place == null) return "unknown";
    return inBracket ? "playoff" : "missed";
  }

  /*
   * One finished (or in-progress) season for the user.
   * Returns null when the user had no team that season.
   */
  function seasonResult({ league, rosters, winners, userId, live = false, livePlace = null }) {
    const mine = findUserRoster(rosters, userId);
    if (!mine) return null;
    const teams = Array.isArray(rosters) ? rosters.length : 0;
    const id = rosterId(mine.roster_id);
    const inBracket = id != null && bracketTeams(winners).has(id);
    let place = null;
    if (!live) {
      const places = finalPlaces(rosters, winners);
      place = places?.get(id) ?? null;
    }
    const barPlace = live ? livePlace : place;
    const pct = Number.isInteger(barPlace) && barPlace >= 1 && teams >= barPlace
      ? Math.round((teams - barPlace + 1) / teams * 100)
      : (live ? 50 : 0);
    return {
      leagueId: String(league?.league_id ?? ""),
      season: String(league?.season ?? ""),
      teams,
      place,
      inBracket,
      live,
      record: record(mine),
      tier: live ? "live" : tierFor(place, inBracket),
      pct
    };
  }

  function ordinal(n) {
    if (!Number.isInteger(n) || n < 1) return "—";
    const suffix = n % 100 >= 11 && n % 100 <= 13
      ? "th" : ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] || "th";
    return `${n}${suffix}`;
  }

  function seasonLabel(row) {
    if (row.live) return "Live";
    return ordinal(row.place);
  }

  function seasonDescription(row) {
    const parts = [];
    if (row.live) parts.push("season in progress");
    else if (row.place == null) parts.push("final place unavailable");
    else parts.push(`${ordinal(row.place)} of ${row.teams}`);
    if (row.record) parts.push(`record ${row.record}`);
    if (row.tier === "gold") parts.push("champion");
    else if (row.tier === "silver") parts.push("runner-up");
    else if (row.tier === "bronze") parts.push("third place");
    else if (!row.live && row.place != null) {
      parts.push(row.inBracket ? "made the playoffs" : "missed the playoffs");
    } else if (row.live && row.inBracket) parts.push("in the playoffs");
    return `${row.season}: ${parts.join(", ")}`;
  }

  function summarize(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const titles = list.filter(r => !r.live && r.place === 1).length;
    const trips = list.filter(r => r.inBracket).length;
    const bits = [];
    bits.push(`${titles} ${titles === 1 ? "title" : "titles"}`);
    bits.push(`${trips} playoff ${trips === 1 ? "trip" : "trips"}`);
    return { titles, trips, text: bits.join(" · ") };
  }

  function sortSeasons(rows) {
    return [...rows].sort((a, b) => Number(b.season) - Number(a.season));
  }

  /*
   * Groups roster players by position and sorts each group by positional
   * rank (unranked last, then by name). players: [{id, name, position,
   * team, age, rank, ppg, tag}].
   */
  function rosterGroups(players) {
    const groups = new Map();
    for (const player of Array.isArray(players) ? players : []) {
      const pos = String(player?.position || "").toUpperCase() || "—";
      if (!groups.has(pos)) groups.set(pos, []);
      groups.get(pos).push(player);
    }
    const order = pos => {
      const index = POSITION_ORDER.indexOf(pos);
      return index === -1 ? POSITION_ORDER.length : index;
    };
    return [...groups.entries()]
      .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
      .map(([position, list]) => ({
        position,
        label: POSITION_LABELS[position] || position,
        players: list.sort((a, b) =>
          (Number.isInteger(a.rank) ? a.rank : Infinity) -
            (Number.isInteger(b.rank) ? b.rank : Infinity) ||
          String(a.name).localeCompare(String(b.name)))
      }));
  }

  const api = {
    MAX_SEASONS,
    POSITION_LABELS,
    maxPf,
    record,
    findUserRoster,
    bracketTeams,
    finalPlaces,
    tierFor,
    seasonResult,
    seasonLabel,
    seasonDescription,
    summarize,
    sortSeasons,
    rosterGroups,
    ordinal
  };

  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCPortfolioHistory = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
