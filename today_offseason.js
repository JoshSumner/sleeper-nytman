"use strict";

/*
 * Today while no lineups are set (YEAR.4): which leagues are renewed, when the next
 * drafts are, and which of my players gained or lost the most value. Pure; the page
 * part is today_offseason_view.js.
 */
(function (root) {
  const MOVES = 3;
  const RENEWS = ["Dynasty", "Keeper"];   // the same teams go on; other leagues start over

  /*
   * leagues: [{id, name, type, ahead, trades}]; ahead: already in its next season;
   * trades: "open", "closed" or "unknown". Waiting are only leagues that go on.
   */
  function renewals(leagues) {
    const list = leagues || [], waiting = list.filter(league => !league.ahead && RENEWS.includes(league.type));
    const renewed = list.filter(league => league.ahead);
    return { renewed, waiting, total: renewed.length + waiting.length, open: list.filter(league => league.trades === "open") };
  }

  const timeOf = draft => Number.isFinite(draft?.start_time) && draft.start_time > 0 ? draft.start_time : null;

  /*
   * The next draft of each renewed league: {live, dated, undated, failed}, dated by
   * time. A draft whose day went by without it starting has no known date. drafts:
   * league id -> Sleeper's answer, null when it failed, missing while it loads.
   */
  function nextDrafts(leagues, drafts, now) {
    const result = { live: [], dated: [], undated: [], failed: [], loading: 0 };
    for (const league of leagues || []) {
      if (!league.ahead) continue;
      if (!drafts.has(league.id)) { result.loading++; continue; }
      const answer = drafts.get(league.id);
      if (!Array.isArray(answer)) { result.failed.push({ league }); continue; }
      const mine = answer.filter(draft => String(draft?.season) === String(league.season));
      const live = mine.find(draft => ["drafting", "paused"].includes(draft.status));
      if (live) { result.live.push({ league, paused: live.status === "paused" }); continue; }
      const coming = mine.filter(draft => draft.status === "pre_draft");
      // Every draft is over: nothing is coming. None made yet: the date is open.
      if (mine.length && !coming.length) continue;
      const times = coming.map(timeOf).filter(time => time !== null && time > now).sort((a, b) => a - b);
      if (times.length) result.dated.push({ league, time: times[0] });
      else result.undated.push({ league });
    }
    result.dated.sort((a, b) => a.time - b.time || a.league.name.localeCompare(b.league.name));
    return result;
  }

  // Calendar days from now to time on this device: 0 is today.
  function daysUntil(time, now) {
    const day = value => { const date = new Date(value); return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()); };
    return Math.round((day(time) - day(now)) / 86400000);
  }

  // rows: market rows with move, 0 or null when it is not clear. owned: id -> in how
  // many of my dynasty leagues. The biggest moves of my players, up and down.
  function valueMoves(rows, owned, count = MOVES) {
    const mine = (rows || []).filter(row => row.position !== "PICK" && owned.has(row.id) && row.move)
      .map(row => ({ id: row.id, name: row.name, position: row.position, team: row.team, move: row.move, leagues: owned.get(row.id) }));
    const by = (a, b) => Math.abs(b.move) - Math.abs(a.move) || a.name.localeCompare(b.name);
    return { up: mine.filter(row => row.move > 0).sort(by).slice(0, count), down: mine.filter(row => row.move < 0).sort(by).slice(0, count) };
  }

  const api = { MOVES, renewals, nextDrafts, daysUntil, valueMoves };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SCCTodayOffseason = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
