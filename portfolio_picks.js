/*
 * Portfolio draft picks (PORTFOLIO.3)
 * Pure helpers for the Draft Picks group in an expanded Portfolio Summary
 * league: which future rookie picks a roster owns, whose they were, and an
 * estimated slot for next season's picks.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2026-12-17):
 *   Only next season's picks are estimated; later seasons show no slot.
 *   Teams that miss the playoffs pick by Max PF: lowest Max PF picks 1st.
 *   Playoff teams pick by their finish: the champion picks last.
 *   Regular season: places 1 to (playoff teams - 2) by current place
 *   (1st-4th in a 6-team bracket, picks .12-.09). The next four places
 *   (5th-8th) get a range: the Max PF pick if they miss, to the last
 *   playoff pick (5th -> .08, 6th-8th -> .07). The rest by Max PF.
 *   Playoffs: bracket teams by current place, kept inside the finishes
 *   still possible in the bracket; the rest by Max PF.
 *   Once Sleeper's draft for that season has a slot order, it is used and
 *   the pick is no longer an estimate.
 * Leagues I run (2026-12-31): their own draft order from the Commissioner section
 *   counts instead (order: roster id -> {min, max} pick). One pick left is no
 *   estimate. Once the regular season is over, picks are named by their slot.
 * Unknown is never a slot: missing Max PF or standings leave it null.
 */

(function (root) {
  "use strict";

  const History = root.SCCPortfolioHistory ||
    (typeof require === "function" ? require("./portfolio_history.js") : null);

  // Places this close to the playoff line (below and above) get a range.
  const BUBBLE_ABOVE = 1;
  const BUBBLE_BELOW = 2;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function finite(value) {
    if (value == null || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function rosterId(value) {
    const n = finite(value);
    return Number.isInteger(n) && n > 0 ? n : null;
  }

  function points(settings, field) {
    const whole = finite(settings?.[field]);
    if (whole == null) return null;
    const decimal = finite(settings[`${field}_decimal`] ?? 0);
    return decimal == null ? null : whole + decimal / 100;
  }

  // Same order as the dashboard's estimated place: wins (ties half), then PF.
  function standings(rosters) {
    const wins = r => (finite(r?.settings?.wins) ?? 0) + (finite(r?.settings?.ties) ?? 0) / 2;
    return [...rosters].sort((a, b) =>
      wins(b) - wins(a) ||
      (points(b.settings, "fpts") ?? 0) - (points(a.settings, "fpts") ?? 0));
  }

  function standingsComplete(rosters) {
    const count = v => v != null && v !== "" && Number.isInteger(Number(v)) && Number(v) >= 0;
    return rosters.every(r => count(r?.settings?.wins) && count(r?.settings?.losses) &&
      count(r?.settings?.ties ?? 0));
  }

  function ordinal(n) {
    return History.ordinal(n);
  }

  /*
   * Picks the roster owns. rounds: league settings draft_rounds.
   * seasons: the seasons to list. traded: Sleeper /traded_picks rows
   * ({season, round, roster_id: original, owner_id: current}).
   */
  function ownedPicks({ rosters, traded, rounds, seasons, myRosterId }) {
    const mine = rosterId(myRosterId);
    const count = finite(rounds);
    if (mine == null || !Number.isInteger(count) || count < 1) return [];
    const ids = (Array.isArray(rosters) ? rosters : [])
      .map(r => rosterId(r?.roster_id)).filter(id => id != null);
    const owner = new Map();
    for (const row of Array.isArray(traded) ? traded : []) {
      const original = rosterId(row?.roster_id);
      const current = rosterId(row?.owner_id);
      const round = finite(row?.round);
      if (original == null || current == null || !Number.isInteger(round)) continue;
      owner.set(`${row.season}:${round}:${original}`, current);
    }
    const picks = [];
    for (const season of seasons) {
      for (let round = 1; round <= count; round++) {
        for (const original of ids) {
          const current = owner.get(`${season}:${round}:${original}`) ?? original;
          if (current === mine) {
            picks.push({ season: String(season), round, originalRosterId: original, own: original === mine });
          }
        }
      }
    }
    return picks;
  }

  /*
   * Possible final places for every championship-bracket team while the
   * playoffs are being played. Works from the shape of the bracket (main
   * games per round), so re-seeded brackets with empty future slots work.
   * Returns Map roster id -> {min, max}.
   */
  function bracketRanges(winners) {
    const matches = (Array.isArray(winners) ? winners : []).filter(m => m && finite(m.r) != null);
    const ranges = new Map();
    if (!matches.length) return ranges;
    const isMain = m => m.p == null || finite(m.p) === 1;
    const rounds = [...new Set(matches.map(m => finite(m.r)))].sort((a, b) => a - b);
    const mainCount = r => matches.filter(m => finite(m.r) === r && isMain(m)).length;
    // Teams that get past round r, and the places its losers share.
    const survivors = r => {
      const next = rounds.find(x => x > r);
      return next == null ? 1 : 2 * mainCount(next);
    };
    const loserPlaces = r => ({ min: survivors(r) + 1, max: survivors(r) + mainCount(r) });

    const teams = History.bracketTeams(matches);
    const firstRound = rounds[0];
    const inFirst = new Set();
    for (const m of matches.filter(x => finite(x.r) === firstRound)) {
      for (const key of ["t1", "t2"]) if (rosterId(m[key]) != null) inFirst.add(rosterId(m[key]));
    }
    for (const id of teams) {
      let lostIn = null;
      let lastWon = null;
      for (const m of matches.filter(isMain)) {
        if (rosterId(m.l) === id) lostIn = finite(m.r);
        if (rosterId(m.w) === id) lastWon = Math.max(lastWon ?? 0, finite(m.r));
      }
      let range;
      if (lostIn != null) range = lostIn === rounds[rounds.length - 1]
        ? { min: 2, max: 2 } : loserPlaces(lostIn);
      else {
        const next = lastWon != null
          ? rounds.find(r => r > lastWon)
          : (inFirst.has(id) ? firstRound : rounds.find(r => r > firstRound));
        if (next == null) range = { min: 1, max: 1 };
        else range = { min: 1, max: next === rounds[rounds.length - 1] ? 2 : loserPlaces(next).max };
      }
      ranges.set(id, range);
    }
    // A played placement game fixes both places.
    for (const m of matches) {
      const p = finite(m.p);
      if (!Number.isInteger(p) || rosterId(m.w) == null || rosterId(m.l) == null) continue;
      ranges.set(rosterId(m.w), { min: p, max: p });
      ranges.set(rosterId(m.l), { min: p + 1, max: p + 1 });
    }
    return ranges;
  }

  function bracketStarted(winners) {
    return History.bracketTeams(winners).size > 0;
  }

  // Standings mean something once a game has been played.
  function gamesPlayed(rosters) {
    return rosters.some(r => ["wins", "losses", "ties"].some(key => finite(r?.settings?.[key]) > 0));
  }

  /*
   * Estimated final place range for every roster, for next season's draft.
   * Returns Map roster id -> {min, max} (null when unknown).
   */
  function placeRanges({ league, rosters, winners }) {
    const list = Array.isArray(rosters) ? rosters : [];
    const result = new Map();
    if (!list.length) return result;
    const bestBall = Number(league?.settings?.best_ball) === 1;
    const maxPf = r => History.maxPf(r, bestBall);
    const status = String(league?.status || "");

    if (status === "complete") {
      const places = History.finalPlaces(list, winners, bestBall);
      for (const r of list) {
        const place = places?.get(rosterId(r.roster_id)) ?? null;
        result.set(rosterId(r.roster_id), place == null ? null : { min: place, max: place });
      }
      return result;
    }

    if (bracketStarted(winners)) {
      const ranges = bracketRanges(winners);
      // Current place, kept inside what the bracket still allows.
      const order = standingsComplete(list) ? standings(list) : null;
      for (const [id, range] of ranges) {
        const roster = list.find(r => rosterId(r.roster_id) === id);
        const place = order && roster ? order.indexOf(roster) + 1 : null;
        if (place != null) {
          const fixed = clamp(place, range.min, range.max);
          ranges.set(id, { min: fixed, max: fixed });
        }
      }
      const size = ranges.size;
      const rest = list.filter(r => !ranges.has(rosterId(r.roster_id)));
      const known = rest.every(r => maxPf(r) != null);
      rest.sort((a, b) => (maxPf(b) ?? 0) - (maxPf(a) ?? 0));
      for (const r of list) {
        const id = rosterId(r.roster_id);
        if (ranges.has(id)) result.set(id, ranges.get(id));
        else {
          const place = size + rest.indexOf(r) + 1;
          result.set(id, known ? { min: place, max: place } : null);
        }
      }
      return result;
    }

    // Regular season.
    if (!standingsComplete(list) || !gamesPlayed(list)) {
      for (const r of list) result.set(rosterId(r.roster_id), null);
      return result;
    }
    const order = standings(list);
    const placeOf = r => order.indexOf(r) + 1;
    const playoffTeams = finite(league?.settings?.playoff_teams);
    const noPlayoffs = !Number.isInteger(playoffTeams) || playoffTeams < 1 ||
      finite(league?.settings?.playoff_week_start) === 0;
    if (noPlayoffs) {
      for (const r of list) result.set(rosterId(r.roster_id), { min: placeOf(r), max: placeOf(r) });
      return result;
    }
    const outGroup = order.filter(r => placeOf(r) > playoffTeams);
    const maxPfKnown = list.every(r => maxPf(r) != null);
    // Place among the non-playoff teams by Max PF, highest first, for a
    // team that misses (a playoff-place team joins that group).
    const missPlace = r => {
      const group = outGroup.includes(r) ? outGroup : [...outGroup, r];
      const sorted = [...group].sort((a, b) => maxPf(b) - maxPf(a));
      return list.length - group.length + sorted.indexOf(r) + 1;
    };
    for (const r of list) {
      const id = rosterId(r.roster_id);
      const place = placeOf(r);
      const bubble = place >= playoffTeams - BUBBLE_ABOVE && place <= playoffTeams + BUBBLE_BELOW;
      if (place <= playoffTeams && !bubble) result.set(id, { min: place, max: place });
      else if (!maxPfKnown) result.set(id, null);
      else if (!bubble) result.set(id, { min: missPlace(r), max: missPlace(r) });
      else {
        const a = Math.min(place, playoffTeams);
        const b = missPlace(r);
        result.set(id, { min: Math.min(a, b), max: Math.max(a, b) });
      }
    }
    return result;
  }

  function slotLabel(round, slot) {
    return `${round}.${String(slot).padStart(2, "0")}`;
  }

  // The draft for a season with Sleeper's slot order, if it is set.
  function assignedSlots(drafts, season, teams) {
    const draft = (Array.isArray(drafts) ? drafts : [])
      .find(d => String(d?.season) === String(season) && d?.slot_to_roster_id &&
        typeof d.slot_to_roster_id === "object");
    if (!draft) return null;
    const slots = new Map();
    for (const [slot, id] of Object.entries(draft.slot_to_roster_id)) {
      const n = finite(slot);
      if (Number.isInteger(n) && rosterId(id) != null) slots.set(rosterId(id), n);
    }
    if (slots.size !== teams) return null;
    return { slots, snake: draft.type === "snake" };
  }

  function roundName(round) {
    return ordinal(round);
  }

  /*
   * Rows for the Draft Picks group, sorted by season, round, slot.
   * users: Map roster id -> username for original owners.
   * previous: {league, rosters, winners} of the season before, for a league that
   * was renewed and has not drafted yet; its results set the order of that draft.
   * order: Map roster id -> {min, max}, the picks a team can still get by the league's
   * own rule, or null. named: the regular season is over, so the slot can be its name.
   */
  function pickRows({ league, rosters, winners, previous = null, order = null, traded, drafts, myRosterId, usernames }) {
    const season = finite(league?.season);
    const rounds = finite(league?.settings?.draft_rounds);
    if (season == null) return [];
    const list = Array.isArray(rosters) ? rosters : [];
    const teams = list.length;
    // A season whose draft has finished is no longer a future pick.
    const ownDone = (Array.isArray(drafts) ? drafts : [])
      .some(d => String(d?.season) === String(season) && d?.status === "complete");
    const first = ownDone || ["in_season", "post_season", "complete"].includes(String(league?.status))
      ? season + 1 : season;
    const seasons = [first, first + 1];
    const picks = ownedPicks({ rosters: list, traded, rounds, seasons, myRosterId });
    const results = first === season + 1 ? { league, rosters: list, winners } : previous;
    const ranges = results ? placeRanges(results) : new Map();
    const names = usernames instanceof Map ? usernames : new Map();
    const over = Boolean(results) && (String(results.league?.status) === "complete" || bracketStarted(results.winners));

    const rows = picks.map(pick => {
      const row = {
        season: pick.season,
        round: pick.round,
        label: `${pick.season} ${roundName(pick.round)}`,
        own: pick.own,
        originalRosterId: pick.originalRosterId,
        from: pick.own ? null : (names.get(pick.originalRosterId) || `Team ${pick.originalRosterId}`),
        slot: null,
        slotMax: null,
        estimated: false,
        named: false,
        text: ""
      };
      const assigned = assignedSlots(drafts, pick.season, teams);
      if (assigned?.slots.has(pick.originalRosterId)) {
        let slot = assigned.slots.get(pick.originalRosterId);
        if (assigned.snake && pick.round % 2 === 0) slot = teams - slot + 1;
        row.slot = slot;
        row.slotMax = slot;
        row.text = slotLabel(pick.round, slot);
        row.named = true;
      } else if (Number(pick.season) === first && results) {
        const range = ranges.get(pick.originalRosterId), own = order?.get(pick.originalRosterId);
        if (own || range) {
          row.slot = own ? own.min : teams - range.max + 1;
          row.slotMax = own ? own.max : teams - range.min + 1;
          row.estimated = !own || own.min !== own.max;
          row.named = over;
          row.text = row.slot === row.slotMax
            ? slotLabel(pick.round, row.slot)
            : `${slotLabel(pick.round, row.slot)}–${slotLabel(pick.round, row.slotMax)}`;
        }
      }
      return row;
    });
    return rows.sort((a, b) =>
      Number(a.season) - Number(b.season) || a.round - b.round ||
      (a.slot ?? Infinity) - (b.slot ?? Infinity) ||
      a.originalRosterId - b.originalRosterId);
  }

  /*
   * All Dynasty Picks (PORTFOLIO.4): next-draft picks across leagues,
   * one row per slot. leagues: [{leagueId, name, teams, rows}] with rows
   * from pickRows. A range estimate sits at its middle slot (earlier when
   * even) and is flagged. Each round lists slots up to the largest league
   * up to 12, or deeper only as far as a pick held in that round; rounds
   * stop after the deepest round with a pick.
   */
  function allPicksBoard(leagues) {
    const picks = [];
    const unslotted = [];
    const later = new Map();
    let season = null;
    for (const league of Array.isArray(leagues) ? leagues : []) {
      const rows = Array.isArray(league?.rows) ? league.rows : [];
      const next = rows.length ? Math.min(...rows.map(r => Number(r.season))) : null;
      for (const row of rows) {
        if (Number(row.season) !== next) {
          const key = `${row.season}:${row.round}`;
          later.set(key, (later.get(key) || 0) + 1);
          continue;
        }
        season = season == null ? next : Math.min(season, next);
        if (row.slot == null) { unslotted.push({ ...row, leagueId: league.leagueId, league: league.name }); continue; }
        const range = row.slotMax != null && row.slotMax !== row.slot;
        picks.push({
          ...row,
          leagueId: league.leagueId,
          league: league.name,
          teams: league.teams,
          range,
          at: range ? Math.floor((row.slot + row.slotMax) / 2) : row.slot
        });
      }
    }
    const rounds = [];
    const deepest = Math.max(0, ...picks.map(p => p.round));
    for (let round = 1; round <= deepest; round++) {
      const inRound = picks.filter(p => p.round === round);
      // Slots past 12 only show as deep as a pick the owner holds.
      const size = Math.max(Math.min(12, Math.max(0, ...picks.map(p => p.teams || 0))),
        ...inRound.map(p => p.at));
      const slots = [];
      for (let slot = 1; slot <= size; slot++) {
        const here = inRound.filter(p => p.at === slot)
          .sort((a, b) => Number(a.range) - Number(b.range) || String(a.league).localeCompare(String(b.league)));
        slots.push({ round, slot, label: slotLabel(round, slot), picks: here });
      }
      rounds.push({ round, slots });
    }
    const laterRows = [...later.entries()]
      .map(([key, count]) => { const [s, r] = key.split(":"); return { season: s, round: Number(r), count }; })
      .sort((a, b) => Number(a.season) - Number(b.season) || a.round - b.round);
    return { season, rounds, unslotted, later: laterRows, count: picks.length };
  }

  // DRAFT-COST.1: what each player cost in a finished draft: dollars in an
  // auction, otherwise round and pick ("1.08", by the order picks were made, so
  // snake rounds count from their own first pick). Null until the draft is done.
  function draftCosts(draft, picks) {
    if (draft?.status !== "complete" || !Array.isArray(picks) || !picks.length) return null;
    const auction = draft.type === "auction";
    const teams = finite(draft.settings?.teams);
    const byId = new Map();
    for (const pick of picks) {
      const id = String(pick?.player_id ?? "");
      if (!id) continue;
      const amount = auction ? finite(pick.metadata?.amount) : null;
      const round = finite(pick.round), number = finite(pick.pick_no);
      const place = teams && round && number ? number - (round - 1) * teams : null;
      const label = auction ? (amount == null ? null : `$${amount}`)
        : place >= 1 && place <= teams ? slotLabel(round, place) : null;
      byId.set(id, { label, keeper: pick.is_keeper === true });
    }
    return { auction, byId };
  }

  // A pick's name in a trade: "2027 1.04" once the regular season is over, with "est."
  // while the slot can still change, else "2027 1st".
  const pickName = pick => pick.named ? `${pick.season} ${pick.estimated ? "est. " : ""}${pick.text}` : `${pick.season} ${roundName(Number(pick.round))}`;

  const api = {
    draftCosts,
    pickName,
    roundName,
    allPicksBoard,
    ownedPicks,
    bracketRanges,
    placeRanges,
    assignedSlots,
    pickRows,
    slotLabel
  };

  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCPortfolioPicks = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
