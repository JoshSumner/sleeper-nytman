"use strict";

// Player Market Values (MARKET.1). Pure functions so Node tests can run them.
// The numbers come from player_market_values.json and player_market_trades.json,
// written nightly by collect_market_trades.py.
(function (root) {
  const POSITIONS = ["QB", "RB", "WR", "TE", "PICK"];
  const VIEWS = ["everyone", "rookies", "trending", "volume", "board"];
  const PERIODS = [14, 28, 56];
  const DEFAULT_PERIOD = 28;
  const VOLUME_SHOWN = 50;
  const FEW_TRADES = 10;
  const LAST_TIER = 19;
  const STALE_DAYS = 4;
  // Green to red, the Portfolio record colors.
  const STOPS = [[34, 197, 94], [93, 214, 160], [163, 217, 119], [244, 196, 94], [251, 146, 60], [255, 69, 79]];

  const LEAST_FROM = 25;     // points; below this a change has no percentage

  const isPosition = value => value === "All" || POSITIONS.includes(value);
  const isView = value => VIEWS.includes(value);
  const isPeriod = value => PERIODS.includes(Number(value));

  function validValues(data) {
    return data?.schemaVersion === 1 && Number.isFinite(data.generatedAt) &&
      Array.isArray(data.assets) && data.assets.every(asset =>
        asset && typeof asset.id === "string" && typeof asset.name === "string" && POSITIONS.includes(asset.position)) &&
      Array.isArray(data.periods) && data.periods.length > 0 && data.periods.every(period =>
        PERIODS.includes(period?.days) && Array.isArray(period.rows) && period.rows.length > 0 && period.rows.every(row =>
          row && Number.isFinite(row.value) && row.value > 0 && Number.isInteger(row.tier) && Number.isInteger(row.trades) &&
          (row.trend === null || Number.isInteger(row.trend)) && [undefined, true, false].includes(row.clear)));
  }

  // The chosen period, or the nearest one the file has: a period with too few
  // trades is left out of the file.
  function pickPeriod(data, days) {
    return [...data.periods].sort((a, b) => Math.abs(a.days - days) - Math.abs(b.days - days) || b.days - a.days)[0];
  }

  // WAIVER-LEVEL.1: what a roster spot costs in real trades, which is about what
  // a good free agent is worth. Always from the 4-week period, the steadiest.
  // 0 for a file without it, which shows values as they are.
  function waiverLevel(data) {
    const cost = pickPeriod(data, DEFAULT_PERIOD).spotCost;
    return Number.isFinite(cost) && cost > 0 ? cost : 0;
  }

  // Points above waiver level. The screens show these; order, tiers and pick
  // results use the values themselves.
  // TOP-VALUES.1 (owner request): the higher the value, the more it is raised, so
  // the best player is near 1,000 and small pieces hardly move (30 stays 30, 400
  // is 446, 800 is 983). A fixed amount, not a share of today's best player, so
  // one player's rise never lowers everybody else.
  const LIFT = 3500;
  const above = (value, level) => {
    const points = Math.max(0, value - level);
    return Math.round(level ? points + points * points / LIFT : points);
  };

  // FUTURE-PICKS.1 (owner rule): nobody knows where a pick of the draft after next
  // will fall, so it is worth an average pick of the next draft's same round, or
  // its price in trades if that is higher. While a season has early, mid and late
  // 1sts its slots can be estimated, so its own picks keep their prices; the
  // year after gets the rule. `traded` keeps the price in trades.
  const averagePick = list => Math.round(list.reduce((sum, row) => sum + row.value, 0) / list.length);
  function futurePicks(rows) {
    const seasons = rows.map(row => /^(\d{4}) R1 (?:early|mid|late)$/.exec(row.id)?.[1]).filter(Boolean).map(Number);
    if (!seasons.length) return rows;
    const next = Math.min(...seasons), ranked = [...rows].sort((a, b) => b.value - a.value);
    return rows.map(row => {
      const [, season, round] = /^(\d{4}) (R[1-4])$/.exec(row.id) || [];
      if (Number(season) !== next + 1) return row;
      const same = rows.filter(other => other.id === `${next} ${round}` || other.id.startsWith(`${next} ${round} `));
      const value = same.length ? averagePick(same) : 0;
      if (value <= row.value) return row;
      // The tier of the last row worth at least as much.
      return { ...row, value, traded: row.value, tier: Math.min(row.tier, ranked.filter(other => other.value >= value).pop()?.tier ?? row.tier) };
    });
  }

  // Rows with name, position and position rank, highest value first. `points`,
  // `lowPoints` and `highPoints` are above waiver level. `change` is the trend in
  // points, null when unknown; `move` is the same when it is clear and 0 when it
  // could be chance. `changePercent` is left out when he started near waiver
  // level, where any gain is a huge percentage. `rankChange` is how many of
  // today's players at his position the change took him past. `tradedPoints`: what a
  // future pick goes for in trades when its value is set by futurePicks.
  function periodRows(data, period) {
    const assets = new Map(data.assets.map(asset => [asset.id, asset])), ranks = {}, level = waiverLevel(data), values = {};
    for (const row of period.rows) if (assets.has(row.id)) (values[assets.get(row.id).position] ||= []).push(row.value);
    return futurePicks(period.rows.filter(row => assets.has(row.id))).sort((a, b) => b.value - a.value).map((row, index) => {
      const asset = assets.get(row.id);
      ranks[asset.position] = (ranks[asset.position] || 0) + 1;
      const traded = row.traded ?? row.value;
      const earlier = row.trend === null ? null : traded / (1 + row.trend / 100);
      const from = earlier === null ? null : above(earlier, level), change = earlier === null ? null : above(traded, level) - from;
      // A file from before TREND.2 only has clear trends.
      const move = change === null ? null : row.clear ?? row.trend !== 0 ? change : 0;
      // Going up, his own value is above his earlier one and does not count.
      const ahead = value => (values[asset.position] || []).filter(other => other > value).length;
      return { ...asset, ...row, ...(row.traded ? { tradedPoints: above(traded, level) } : {}), points: above(row.value, level), lowPoints: above(row.low, level), highPoints: above(row.high, level), move, change,
        changePercent: change !== null && from >= LEAST_FROM ? Math.round(change / from * 100) : null,
        rankChange: change === null || asset.position === "PICK" ? null : ahead(earlier) - ahead(row.value) - (row.trend > 0 ? 1 : 0),
        overall: index + 1, positionRank: ranks[asset.position] };
    });
  }

  function validTrades(data) {
    return data?.schemaVersion === 1 && Array.isArray(data.trades) && data.trades.every(row =>
      Array.isArray(row) && Number.isFinite(row[0]) && Array.isArray(row[1]) && Array.isArray(row[2]));
  }

  function tierColor(tier) {
    const at = (Math.min(LAST_TIER, Math.max(1, tier)) - 1) / (LAST_TIER - 1) * (STOPS.length - 1);
    const low = Math.min(STOPS.length - 2, Math.floor(at));
    const mix = STOPS[low].map((value, i) => Math.round(value + (STOPS[low + 1][i] - value) * (at - low)));
    return `rgb(${mix.join(",")})`;
  }

  // Name, position or NFL team, as in Player Exposure; "pick" finds picks.
  function matches(row, query) {
    const text = String(query || "").trim().toLowerCase();
    return !text || `${row.name} ${row.position} ${row.team || ""}`.toLowerCase().includes(text);
  }

  function select(rows, { position = "All", view = "everyone", query = "" } = {}) {
    return rows.filter(row => (position === "All" || row.position === position) &&
      (view !== "rookies" || row.rookie === true) && (view !== "trending" || Boolean(row.move)) && matches(row, query));
  }

  function groupByTier(rows) {
    const groups = new Map();
    for (const row of rows) {
      if (!groups.has(row.tier)) groups.set(row.tier, []);
      groups.get(row.tier).push(row);
    }
    return [...groups].sort((a, b) => a[0] - b[0]).map(([tier, list]) => ({ tier, rows: list }));
  }

  function movers(rows) {
    return {
      up: rows.filter(row => row.move > 0).sort((a, b) => b.move - a.move),
      down: rows.filter(row => row.move < 0).sort((a, b) => a.move - b.move)
    };
  }

  // Most traded. Picks change hands far more often than any player, so they
  // are listed only with the Picks button.
  function byVolume(rows, position) {
    const list = rows.filter(row => position === "PICK" || row.position !== "PICK").sort((a, b) => b.trades - a.trades || b.value - a.value);
    return { rising: list.filter(row => row.busy), most: list.filter(row => !row.busy).slice(0, VOLUME_SHOWN) };
  }

  // Trades with this player or pick, newest first, his side first, each side's
  // most valuable piece on top. Someone below the value list has a null value,
  // comes last and is not part of the total.
  function tradesFor(data, id, rowsById, since = 0) {
    const side = ids => {
      const worth = key => rowsById.get(key)?.value ?? -1;
      const assets = [...ids].sort((a, b) => worth(b) - worth(a)).map(key => ({ id: key, name: rowsById.get(key)?.name || data.names?.[key] || key, value: rowsById.get(key)?.points ?? null }));
      return { assets, total: assets.reduce((sum, asset) => sum + (asset.value || 0), 0), partial: assets.some(asset => asset.value === null) };
    };
    return data.trades.filter(row => row[0] > since && (row[1].includes(id) || row[2].includes(id)))
      .sort((a, b) => b[0] - a[0])
      .map(([time, a, b]) => a.includes(id) ? { time, mine: side(a), other: side(b) } : { time, mine: side(b), other: side(a) });
  }

  function splitName(name) {
    const at = name.indexOf(" ");
    return at < 0 ? { first: "", last: name } : { first: name.slice(0, at), last: name.slice(at + 1) };
  }

  const isStale = (data, now) => now / 1000 - data.generatedAt > STALE_DAYS * 86400;

  const api = { POSITIONS, VIEWS, PERIODS, DEFAULT_PERIOD, FEW_TRADES, isPosition, isView, isPeriod, pickPeriod, waiverLevel, above, periodRows, byVolume, validValues, validTrades, tierColor, matches, select, groupByTier, movers, tradesFor, splitName, isStale };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCMarketValues = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
