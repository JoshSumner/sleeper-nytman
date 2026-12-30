"use strict";

// Position ranks for the Players tab (built as RANKINGS.1, later "Player
// Performance", now the Season view). Every ranked QB, RB, WR and TE, whether or not
// the account has the player. Pure functions so Node tests can run them;
// app.js passes the filtered leagues, the directory and the season ranks.
(function (root) {
  const POSITIONS = ["QB", "RB", "WR", "TE"];
  const SORTS = ["rank", "first", "last"];
  // Sleeper gives players without a game a filler rank (999 and multiples).
  const FILLER_RANK = 999;
  const NO_DEADLINE = 99;
  const NAME_SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;

  const isPosition = value => value === "All" || POSITIONS.includes(value);
  const isSort = value => SORTS.includes(value);

  // The position a player is listed at: Sleeper's own when it is one we list or
  // a kicker or defense, or else the first listed position he can be played at.
  // So a two-way player (DB, WR) is a WR and a fullback (FB, RB) an RB.
  function listPosition(player) {
    const own = String(player?.position || "").toUpperCase();
    if (POSITIONS.includes(own)) return own;
    const eligible = player?.eligible || player?.fantasy_positions;
    return (Array.isArray(eligible) ? eligible : []).map(value => String(value).toUpperCase())
      .find(value => POSITIONS.includes(value)) || own;
  }

  // Sleeper ranks a two-way player among defensive backs. His rank at his
  // listed position: one more than the players there with more points.
  function rankAmong(points, others) {
    return 1 + others.filter(other => other > points).length;
  }

  function realRank(rank, games) {
    const value = Number(rank);
    return Number.isInteger(value) && value >= 1 && value < FILLER_RANK && Number(games) > 0 ? value : null;
  }

  // One season of Sleeper stats, {player id: row}, kept as {id: [rank, ppg]}.
  // sleeperPositionOf: the position Sleeper's rank is for, when it differs.
  function compactSeason(data, positionOf, sleeperPositionOf = positionOf) {
    const result = {}, points = {};
    const pointsAt = position => points[position] ||= Object.entries(data)
      .filter(([id, row]) => Number(row?.gp) > 0 && row.pts_ppr != null && positionOf(id) === position).map(([, row]) => Number(row.pts_ppr));
    for (const [id, row] of Object.entries(data && typeof data === "object" ? data : {})) {
      if (!row || typeof row !== "object" || !POSITIONS.includes(positionOf(id))) continue;
      const position = positionOf(id), total = Number(row.pts_ppr);
      const known = row.pts_ppr != null && Number.isFinite(total);
      const rank = sleeperPositionOf(id) === position ? realRank(row.pos_rank_ppr, row.gp)
        : known ? realRank(rankAmong(total, pointsAt(position)), row.gp) : null;
      if (rank === null) continue;
      result[id] = [rank, known ? Math.round(total / Number(row.gp) * 10) / 10 : null];
    }
    return result;
  }

  // Where players were drafted at their position in redraft leagues, from
  // Sleeper's average pick: {player id: rank}. Full PPR; quarterbacks from
  // superflex drafts, because the others take too few of them. Later than 18
  // rounds of 12 teams Sleeper's order is chance, so those have no rank.
  const LAST_PICK = 216;
  function draftRanks(projections, positionOf) {
    const picks = Object.fromEntries(POSITIONS.map(position => [position, []]));
    for (const [id, row] of Object.entries(projections && typeof projections === "object" ? projections : {})) {
      const position = positionOf(id), pick = row?.[position === "QB" ? "adp_2qb" : "adp_ppr"];
      if (picks[position] && typeof pick === "number" && pick > 0 && pick <= LAST_PICK) picks[position].push([id, pick]);
    }
    return Object.fromEntries(Object.values(picks).flatMap(list =>
      list.map(([id, pick]) => [id, 1 + list.filter(([, other]) => other < pick).length])));
  }

  function validSeason(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const rows = Object.values(value);
    return rows.length > 0 && rows.every(row => Array.isArray(row) && Number.isInteger(row[0]) && row[0] >= 1);
  }

  function splitName(player) {
    const words = String(player?.name || "").trim().split(/\s+/).filter(Boolean);
    const first = String(player?.first || "").trim() || (words.length > 1 ? words[0] : "");
    const last = String(player?.last || "").trim() || (words.length > 1 ? words.slice(1).join(" ") : words[0] || "");
    return { first, last };
  }

  function sortLast(last) {
    const words = String(last).split(/\s+/).filter(Boolean);
    if (words.length > 1 && NAME_SUFFIX.test(words[words.length - 1])) words.pop();
    return words.join(" ");
  }

  // ranks: Map id -> {position, value, ppg}; ppg is null without a game.
  // rosteredIds: everyone on a roster in the loaded leagues, so a player who
  // missed the season is still listed (after the ranked players).
  function listPlayers({ ranks, rosteredIds, info }) {
    const result = [], seen = new Set();
    const add = (id, rank) => {
      const key = String(id);
      if (seen.has(key)) return;
      const player = info(key);
      const position = String(player?.position || "").toUpperCase();
      if (!player || !POSITIONS.includes(position)) return;
      seen.add(key);
      result.push({ ...player, id: key, position, ...splitName(player), rank });
    };
    for (const [id, row] of ranks || []) {
      if (!POSITIONS.includes(row?.position)) continue;
      const rank = realRank(row.value, row.ppg == null ? 0 : 1);
      if (rank !== null) add(id, rank);
    }
    for (const id of rosteredIds || []) add(id, null);
    return result;
  }

  function sortPlayers(players, mode) {
    const text = (a, b) => a.localeCompare(b, "en", { sensitivity: "base" });
    const byLast = (a, b) => text(sortLast(a.last), sortLast(b.last)) || text(a.first, b.first) || a.id.localeCompare(b.id);
    const byFirst = (a, b) => text(a.first, b.first) || byLast(a, b);
    const byRank = (a, b) => (a.rank ?? Infinity) === (b.rank ?? Infinity)
      ? POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || byLast(a, b)
      : (a.rank ?? Infinity) - (b.rank ?? Infinity);
    return [...players].sort(mode === "first" ? byFirst : mode === "last" ? byLast : byRank);
  }

  // Can this league still trade? settings.trade_deadline is the last NFL week
  // with trades (inclusive); 99 means no deadline; disable_trades turns trades
  // off. A finished league trades again once it is renewed, whatever its
  // deadline was. Anything else missing or odd is unknown, never "open".
  function tradeStatus(league, week) {
    const settings = league?.settings || {};
    if (Number(settings.disable_trades) === 1) return { state: "closed", label: "Trades are off in this league" };
    if (league?.status === "complete") return { state: "closed", over: true, label: "Season over. Trading opens when the league is renewed" };
    const deadline = settings.trade_deadline == null || settings.trade_deadline === "" ? NaN : Number(settings.trade_deadline);
    if (!Number.isInteger(deadline) || deadline < 1) return { state: "unknown", label: "Trade deadline unknown" };
    if (deadline >= NO_DEADLINE) return { state: "open", label: "Trades open, no deadline" };
    if (!Number.isInteger(week)) return { state: "unknown", label: "Trade deadline unknown" };
    return week > deadline
      ? { state: "closed", label: `Trade deadline passed (week ${deadline})` }
      : { state: "open", label: `Trades open through week ${deadline}` };
  }

  // Leagues where another manager has the player: leagues that can still trade
  // first, then lowest in the standings; leagues without a record (Chopped)
  // last. freeAgent counts drafted leagues where nobody has him.
  // stakeOf(item, roster): what that team plays for in the playoffs, or "".
  // teamRecord(item, roster): {record, rank} or null. weekOf(league): its week.
  function otherManagers(items, id, teamRecord, weekOf = () => null, stakeOf = () => "") {
    const key = String(id), managers = [];
    let freeAgent = 0;
    for (const item of items || []) {
      if (!item?.myRoster || !Array.isArray(item.rosters)) continue;
      const has = roster => (roster?.players || []).some(value => String(value) === key);
      if (has(item.myRoster)) continue;
      const roster = item.rosters.find(has);
      if (!roster) {
        const drafted = !["pre_draft", "drafting"].includes(String(item.league?.status || "")) &&
          item.rosters.some(value => value?.players?.length);
        if (drafted) freeAgent++;
        continue;
      }
      const record = teamRecord(item, roster);
      const mine = teamRecord(item, item.myRoster);
      managers.push({
        leagueId: String(item.league.league_id),
        leagueName: item.league.name || "Unnamed league",
        ownerId: roster.owner_id == null ? null : String(roster.owner_id),
        rosterId: Number(roster.roster_id),
        record: record?.record ?? null,
        rank: record?.rank ?? null,
        stake: stakeOf(item, roster),
        mine: { record: mine?.record ?? null, rank: mine?.rank ?? null, stake: stakeOf(item, item.myRoster) },
        trade: tradeStatus(item.league, weekOf(item.league))
      });
    }
    const open = manager => Number(manager.trade.state === "open");
    managers.sort((a, b) => open(b) - open(a) || Number(a.record === null) - Number(b.record === null) ||
      (b.rank ?? 0) - (a.rank ?? 0) || a.leagueName.localeCompare(b.leagueName));
    return { managers, freeAgent, tradable: managers.filter(open).length };
  }

  // Same rule as the Player Exposure search: name, position or NFL team.
  function matches(player, query) {
    const text = String(query || "").trim().toLowerCase();
    return !text || `${player.name} ${player.position} ${player.team}`.toLowerCase().includes(text);
  }

  function tier(rank) {
    return rank == null ? "none" : rank <= 12 ? "top" : rank <= 24 ? "second" : rank <= 36 ? "third" : "deep";
  }

  // Age by position (owner's table, 2026-12-25): 5 is best, 0 is worst. One digit
  // per age from 20 to 40; younger counts as 20 and older as 40.
  const AGE_RATINGS = {
    QB: "555555555544433321110",
    RB: "555544321110000000000",
    WR: "555555444322110000000",
    TE: "444555544433322110000"
  };
  // The record and place colors, worst to best.
  const AGE_COLORS = ["bottom", "low", "middle", "good", "strong", "elite"].map(name => `portfolio-rank-${name}`);

  // Null when the age is unknown or the position has no table. 25.9 is still 25.
  function ageRating(position, age) {
    const years = age == null || age === "" ? NaN : Math.floor(Number(age)), ratings = AGE_RATINGS[position];
    return ratings && years > 0 ? Number(ratings[Math.min(40, Math.max(20, years)) - 20]) : null;
  }

  const ageColor = (position, age) => AGE_COLORS[ageRating(position, age)] || "";

  const api = { ageRating, ageColor, POSITIONS, SORTS, isPosition, isSort, listPosition, rankAmong, realRank, compactSeason, draftRanks, validSeason, listPlayers, sortPlayers, tradeStatus, otherManagers, matches, tier };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCPlayerRankings = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
