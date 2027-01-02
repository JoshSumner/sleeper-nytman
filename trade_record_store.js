"use strict";

/*
 * Trade Grades store (TRADE-RECORD.2): past league seasons from Sleeper. What is over
 * never changes, so it is read once per browser and then kept (Cache Storage: about
 * 0.1 MB for each league and season, too much for localStorage). Without that storage,
 * in a private window or on an address without https, it lasts for the visit.
 * All calls take their turn in sleeper_pace.js. Best Deals reads its trades here too,
 * and the Chopped section its leagues, teams and bids.
 */
(function (root) {
  const NAME = "scc-seasons-v1", SHORT_DRAFT = 6, TRADE_WEEKS = 18;

  // Only what is used, in the form Sleeper sends it.
  const slimTrade = row => ({
    type: "trade", status: "complete", transaction_id: String(row.transaction_id), created: Number(row.created), status_updated: Number(row.status_updated || row.created),
    creator: String(row.creator || ""), leg: Number(row.leg) || 1, roster_ids: row.roster_ids.map(Number), adds: row.adds || {}, drops: row.drops || {},
    draft_picks: (row.draft_picks || []).map(({ season, round, roster_id, owner_id, previous_owner_id }) => ({ season: String(season), round, roster_id, owner_id, previous_owner_id })),
    waiver_budget: row.waiver_budget || []
  });
  function slimTrades(rows) {
    if (!Array.isArray(rows)) throw new Error("No list of trades");
    return rows.filter(row => row?.type === "trade" && row.status === "complete" && Array.isArray(row.roster_ids)).map(slimTrade);
  }

  // A week as lists, half as long: [roster, matchup, points, players, their points, starters].
  function packWeek(rows) {
    if (!Array.isArray(rows)) throw new Error("No lineups");
    return rows.map(row => [row.roster_id, row.matchup_id ?? null, row.points || 0, row.players || null, (row.players || []).map(id => row.players_points?.[id] ?? null), row.starters || null]);
  }
  const openWeek = rows => rows.map(([roster_id, matchup_id, points, players, scored, starters]) => ({
    roster_id, matchup_id, points, players, starters, players_points: Object.fromEntries((players || []).map((id, i) => [id, scored[i]]).filter(([, value]) => value !== null))
  }));

  const slimLeague = league => ({ league_id: String(league.league_id), previous_league_id: league.previous_league_id || null, name: league.name, season: String(league.season), status: league.status,
    settings: league.settings || {}, roster_positions: league.roster_positions || [] });
  const slimRoster = team => ({ roster_id: team.roster_id, owner_id: team.owner_id, co_owners: team.co_owners || null, players: team.players || [], settings: team.settings || {} });
  const slimDraft = draft => ({ id: String(draft.draft_id), season: String(draft.season), rounds: Number(draft.settings?.rounds) || 0, status: draft.status,
    start: Number(draft.start_time || draft.created) || 0, last: Number(draft.last_picked) || 0 });
  const slimTraded = rows => (Array.isArray(rows) ? rows : []).map(({ season, round, roster_id, owner_id }) => ({ season: String(season), round, roster_id, owner_id }));

  // read(path): an answer of Sleeper's API. saved: {get(key), put(key, value)}, both async.
  function create({ read, saved }) {
    const memory = new Map(), writing = new Map();
    const list = value => { if (!Array.isArray(value)) throw new Error("Not a list"); return value; };

    // The same question at the same time is asked once; a failed one is asked again.
    function once(key, run) {
      if (!memory.has(key)) {
        const answer = run();
        memory.set(key, answer);
        answer.catch(() => memory.delete(key));
      }
      return memory.get(key);
    }
    const kept = (key, load) => once(key, async () => {
      const old = await saved.get(key);
      if (old !== null) return old;
      const value = await load();
      await saved.put(key, value);
      return value;
    });

    // Weeks of a league, {week: ...}, read one by one and saved together.
    const shelf = key => once(key, async () => await saved.get(key) || {});
    function save(key, weeks) {
      if (writing.has(key)) return;
      writing.set(key, setTimeout(() => { writing.delete(key); void saved.put(key, weeks); }, 500));
    }
    async function weekOf(kind, id, week, final, load) {
      const key = `${kind}/${id}`, weeks = await shelf(key);
      if (weeks[week]) return weeks[week];
      // Not over yet: for this visit only.
      if (!final) return once(`${key}/${week}`, load);
      const value = await once(`${key}/${week}`, load);
      weeks[week] = value;
      save(key, weeks);
      return value;
    }

    const api = {
      // The trades of one week. final: nothing can be added any more.
      weekTrades: (id, week, final) => weekOf("trades", id, week, final, async () => slimTrades(await read(`league/${encodeURIComponent(id)}/transactions/${week}`))),

      // All trades of a league season. last: its latest week, or 18 when it is over.
      async trades(id, { last = TRADE_WEEKS, over = false } = {}) {
        const weeks = await Promise.all(Array.from({ length: last }, (_, i) => api.weekTrades(id, i + 1, over || i + 1 < last - 1)));
        return weeks.flat();
      },

      // {week: matchup rows} up to a week. final(week): its points are settled.
      async weeks(id, last, final = () => true) {
        const all = await Promise.all(Array.from({ length: last }, async (_, i) => [i + 1, openWeek(await weekOf("weeks", id, i + 1, final(i + 1),
          async () => packWeek(await read(`league/${encodeURIComponent(id)}/matchups/${i + 1}`)))) ]));
        return Object.fromEntries(all);
      },

      // The leagues of a user in a season that is over.
      leagues: (user, season) => kept(`leagues/${user}/${season}`, async () => list(await read(`user/${encodeURIComponent(user)}/leagues/nfl/${season}`)).map(slimLeague)),

      // The teams of a league season that is over, and the people of any: {user id: {name, runs}}.
      // runs: this is a commissioner.
      teams: id => kept(`teams/${id}`, async () => list(await read(`league/${encodeURIComponent(id)}/rosters`)).map(slimRoster)),
      people(id, over) {
        const load = async () => Object.fromEntries(list(await read(`league/${encodeURIComponent(id)}/users`)).map(user => [String(user.user_id), { name: String(user.display_name || user.username || ""), runs: user.is_owner === true }]));
        return over ? kept(`people/${id}`, load) : once(`people/${id}`, load);
      },

      // Every waiver bid, chop and money trade of a league up to a week, in one list. slim makes a week small.
      async moves(id, last, over, slim) {
        const weeks = await Promise.all(Array.from({ length: last }, (_, i) => weekOf("moves", id, i + 1, over || i + 1 < last - 1,
          async () => slim(await read(`league/${encodeURIComponent(id)}/transactions/${i + 1}`)))));
        return weeks.flat();
      },

      // Everything else of a season that is over: {rosters, bracket, traded, drafts}.
      core: id => kept(`league/${id}`, async () => {
        const base = `league/${encodeURIComponent(id)}`;
        const [rosters, bracket, traded, drafts] = await Promise.all([read(`${base}/rosters`), read(`${base}/winners_bracket`), read(`${base}/traded_picks`), read(`${base}/drafts`)]);
        return { rosters: list(rosters).map(slimRoster), bracket: Array.isArray(bracket) ? bracket : [], traded: slimTraded(traded), drafts: await api.drafts(list(drafts)) };
      }),

      // The drafts of a league; the rookie draft, once it is over, with its picks.
      async drafts(rows) {
        const drafts = rows.map(slimDraft), rookie = drafts.filter(draft => draft.status === "complete" && draft.rounds <= SHORT_DRAFT).sort((a, b) => a.start - b.start)[0];
        if (rookie) Object.assign(rookie, await kept(`draft/${rookie.id}`, async () => {
          const path = `draft/${encodeURIComponent(rookie.id)}`, [draft, picks] = await Promise.all([read(path), read(`${path}/picks`)]);
          return { slots: draft?.slot_to_roster_id || {}, picks: list(picks).map(pick => ({ round: pick.round, slot: pick.draft_slot, player: String(pick.player_id), by: pick.roster_id })) };
        }));
        return drafts;
      },

      // Player id -> full-PPR points a game in a season that is over, from 3 games on.
      averages: season => kept(`averages/${season}`, async () => {
        const rows = await read(`stats/nfl/regular/${season}`), result = {};
        for (const [id, line] of Object.entries(rows || {})) if (line?.gp >= 3) result[id] = (line.pts_ppr || 0) / line.gp;
        if (!Object.keys(result).length) throw new Error("No season totals");
        return result;
      }),

      // Results that were worked out before, per league season.
      results: (id, user) => saved.get(`results/${user}/${id}`),
      keepResults: (id, user, value) => saved.put(`results/${user}/${id}`, value),
      forget: () => memory.clear()
    };
    return api;
  }

  const api = { create, slimLeague, slimRoster, slimDraft, slimTraded, packWeek, openWeek, NAME, TRADE_WEEKS };
  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  // Saved under addresses of this site that nobody ever asks for.
  let box = null;
  const open = () => box ||= root.caches.open(NAME), address = key => new URL(`/scc-saved/${key}`, root.location.origin).href;
  api.browser = {
    async get(key) {
      try { const found = await (await open()).match(address(key)); return found ? await found.json() : null; } catch (_) { return null; }
    },
    async put(key, value) {
      try { await (await open()).put(address(key), new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } })); } catch (_) { /* full, private or blocked: this visit only */ }
    }
  };
  root.SCCTradeStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
