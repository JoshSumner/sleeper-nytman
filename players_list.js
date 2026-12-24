"use strict";

// PLAYERS.1: the one Players list. It joins Player Exposure, Player
// Performance and Player Market Values: same players, same search, four views.
// TRADE.1 adds a fifth, Trade, which has its own screen (trade_view.js).
// Pure functions so Node tests can run them; app.js supplies the rows and
// draws them. Position ranks and market rules stay in their own modules.
(function (root) {
  const node = typeof module === "object" && module.exports;
  const ranking = node ? require("./player_rankings.js") : root.SCCPlayerRankings;
  const exposure = node ? require("./exposure_sort.js") : root.SCCExposureSort;

  const VIEWS = ["shares", "season", "market", "week", "trade"];
  const POSITIONS = ["All", "QB", "RB", "WR", "TE", "PICK"];
  const SCOPES = ["mine", "everyone"];
  // First sort = the default. Market has its own views (tiers, trending, volume, board).
  const SORTS = {
    shares: [["count", "Most shares"], ["starters", "Most starts"], ["last", "Last name"]],
    season: [["rank", "Position rank"], ["ppg", "Points per game"], ["first", "First name"], ["last", "Last name"]],
    market: [],
    week: [["points", "Points"], ["starters", "Most starts"], ["last", "Last name"]],
    trade: []
  };
  const ONLY = [
    ["starters", "My starters"], ["alerts", "Lineup alerts"], ["trades", "Trades open"],
    ["injured", "Injured"], ["rookies", "Rookies"]
  ];
  // What each section showed before: Exposure listed my players, the others everyone.
  const DEFAULT_SCOPE = { shares: "mine", season: "everyone", market: "everyone", week: "mine" };

  const isView = value => VIEWS.includes(value);
  const oneOf = (list, value, fallback) => list.includes(value) ? value : fallback;

  // The saved choices, with anything missing or unknown replaced by a default.
  function preferences(saved) {
    const value = saved && typeof saved === "object" ? saved : {};
    const view = oneOf(VIEWS, value.view, "shares");
    const position = oneOf(POSITIONS, value.position, "All");
    return {
      view,
      // Picks exist only in the market.
      position: position === "PICK" && view !== "market" ? "All" : position,
      scope: Object.fromEntries(Object.keys(DEFAULT_SCOPE).map(key => [key, oneOf(SCOPES, value.scope?.[key], DEFAULT_SCOPE[key])])),
      sort: Object.fromEntries(VIEWS.filter(key => SORTS[key].length).map(key =>
        [key, oneOf(SORTS[key].map(([id]) => id), value.sort?.[key], SORTS[key][0][0])])),
      trades: value.trades === true
    };
  }

  // A search looks through everyone, and nobody owns a pick here.
  function everyone({ scope, view, position, query }) {
    return scope[view] === "everyone" || position === "PICK" || Boolean(String(query || "").trim());
  }

  // Every listed player with my shares joined on. owned: exposure rows, which
  // carry the counts and league list. A player only on a past week's roster is
  // not in the ranking list, so owned players are added too.
  function joinPlayers(listed, owned) {
    const mine = new Map([...(owned || [])].map(player => [String(player.id), player]));
    const none = { owned: 0, starting: 0, bench: 0, reserve: 0, taxi: 0, leagues: [] };
    const rows = listed.map(player => {
      const share = mine.get(player.id);
      mine.delete(player.id);
      return { ...player, ...(share ? {
        owned: share.owned, starting: share.starting, bench: share.bench,
        reserve: share.reserve, taxi: share.taxi, leagues: share.leagues
      } : none) };
    });
    for (const player of mine.values()) {
      const position = String(player.position || "").toUpperCase();
      if (!ranking.POSITIONS.includes(position)) continue;
      const parts = exposure.nameParts(player.name);
      rows.push({ ...none, ...player, position, first: parts.last === parts.first ? "" : parts.first, last: parts.last, rank: null });
    }
    return rows;
  }

  function matching(rows, { query = "", only = {}, mine = false, position = "All" } = {}) {
    return rows.filter(row => (position === "All" || row.position === position) &&
      (!mine || row.owned > 0) && ranking.matches(row, query) &&
      (!only.starters || row.starting > 0) && (!only.alerts || row.alert) &&
      (!only.injured || row.hurt) && (!only.rookies || row.rookie));
  }

  // Most shares, then position, then season rank, then name.
  function byShares(rows) {
    return ranking.sortPlayers(rows, "rank").sort((a, b) => b.owned - a.owned ||
      ranking.POSITIONS.indexOf(a.position) - ranking.POSITIONS.indexOf(b.position));
  }

  function sortRows(rows, mode, { points = () => null } = {}) {
    if (["rank", "first", "last"].includes(mode)) return ranking.sortPlayers(rows, mode);
    if (mode === "ppg") return ranking.sortPlayers(rows, "rank").sort((a, b) => (b.ppg ?? -Infinity) - (a.ppg ?? -Infinity) || 0);
    return exposure.sortExposurePlayers(byShares(rows), mode, { points });
  }

  // Where my shares of a player are, for the bar: [kind, count], zeros left out.
  function shareParts(row) {
    return [["starting", row.starting], ["bench", row.bench], ["reserve", row.reserve], ["taxi", row.taxi]].filter(([, count]) => count > 0);
  }

  const percent = (count, total) => total > 0 ? Math.round(count / total * 100) : null;

  // Long names get smaller text and may wrap; they are never cut off.
  // The longest unbreakable word decides, so "Smith-Njigba" can break at its hyphen.
  function nameSize(last) {
    const longest = Math.max(0, ...String(last || "").split(/[\s-]+/).map(word => word.length));
    return longest > 11 ? "xlong" : longest > 9 || String(last || "").length > 12 ? "long" : "";
  }

  const api = { VIEWS, POSITIONS, SCOPES, SORTS, ONLY, isView, preferences, everyone, joinPlayers, matching, sortRows, shareParts, percent, nameSize };
  if (node) module.exports = api;
  else root.SCCPlayersList = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
