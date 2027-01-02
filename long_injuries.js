/*
 * Long injuries (INJURY-TRADES.1, #124)
 * Pure helpers: who is out for long, since when, and what his price did.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2027-01-01):
 *   A player counts from the moment Sleeper lists him on injured reserve. Nothing waits
 *   for a missed game: the NFL's rule already means at least four games out.
 *   A player who is only listed as out counts after three missed games in a row.
 *   He is news until he has missed two games on injured reserve.
 * Since 2022 players on injured reserve with at least four games left missed seven in the
 * middle, and 37% played again the same season. Of those only listed as out, 43% reached
 * four once they had missed three.
 */
(function (root) {
  "use strict";

  const DAY = 86400000;
  const RULE = 4;             // games a player on injured reserve has to miss
  const MISSED = 3;           // games in a row without injured reserve
  const COUNTED = 5;          // games in a row that are counted at most
  const NEWS = 1;             // finished weeks on injured reserve that are still news
  const STALE = 35;           // days a saved price may be older than the day asked for
  const RESERVE = new Set(["ir", "injured reserve"]);
  const NOT_HURT = new Set(["sus", "suspended", "na", "dnr", "cov"]);   // out, but not injured

  const status = injury => String(injury || "").trim().toLowerCase();
  const onReserve = injury => RESERVE.has(status(injury));
  // out: Sleeper says he can't play. missed: games in a row up to now.
  const isLong = ({ injury, out, missed }) => onReserve(injury) || Boolean(out) && !NOT_HURT.has(status(injury)) && missed >= MISSED;

  /*
   * What the finished weeks say. letters: a week each, as in player_week_status.json
   * (A and Q could play, I injured reserve, B bye). through: the last finished week.
   * {reserve: weeks in a row on injured reserve up to now, byes aside, since: the first
   * of them, healthy: the last week he could play, 0 for none}. Null without letters.
   */
  function weeks(letters, through) {
    if (typeof letters !== "string" || !(through >= 1)) return null;
    const at = week => letters[week - 1];
    let reserve = 0, since = null, week = through;
    for (; week >= 1 && "IB".includes(at(week) || "?"); week--) if (at(week) === "I") { reserve++; since = week; }
    for (week = through; week >= 1 && !"AQ".includes(at(week) || "?"); week--);
    return { reserve, since, healthy: week };
  }

  // {reserve, fresh, left: games he still has to miss at least, since}. known: from weeks();
  // without it the missed games decide.
  function facts({ injury, missed }, known) {
    const reserve = onReserve(injury), gone = known ? known.reserve : missed;
    return { reserve, missed, fresh: reserve && gone <= NEWS, left: reserve ? Math.max(0, RULE - gone) : 0, since: reserve ? known?.since ?? null : null };
  }

  function words({ reserve, missed, left, since }) {
    if (!reserve) return `Out for ${missed}${missed >= COUNTED ? " or more" : ""} games in a row, not on IR.`;
    const more = since || missed ? " more" : "";
    return `${since ? `On IR since Week ${since}` : "Just went on IR"}: ${left ? `out at least ${left}${more} ${left === 1 ? "game" : "games"}` : "he may be back any week"}.`;
  }

  // The day before the first game of the last week he could play: the last price that
  // knew nothing of the injury. opening: the season's first Thursday, as a time.
  const lastGoodDay = (opening, healthy) => opening + (Math.max(1, healthy) - 1) * 7 * DAY - DAY;

  // His price on a day, in points: the last saved one until then, or null. points: from
  // SCCValueHistory.series().
  function priceOn(points, time) {
    const known = points.filter(point => point.value !== null && point.time <= time).pop();
    return known && time - known.time <= STALE * DAY ? known.value : null;
  }

  const api = { RULE, MISSED, onReserve, isLong, weeks, facts, words, lastGoodDay, priceOn };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCLongInjuries = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
