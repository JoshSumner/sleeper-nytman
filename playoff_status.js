// PLAYOFF.1 — Fantasy playoff status, seeds and filter matching.
//
// Pure helpers: no network, no DOM. The application supplies the league,
// rosters, the user's roster, Sleeper's winners/losers brackets and the
// current NFL week. Unknown is never treated as a status: when the bracket
// or week cannot be verified the league is "unknown" and stays visible.
(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.SCCPlayoffStatus = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  // Filterable statuses. Each league is in exactly one for the current week.
  const STATUSES = Object.freeze([
    "championship",
    "bye",
    "consolation",
    "eliminated",
    "regular"
  ]);

  // PLAYOFF-FILTER.1: filter boxes. "placement" is the part of the championship
  // bracket that can no longer finish 1st or 3rd (5th-place games and lower).
  // It keeps the championship status; only the filter and counts split it out.
  const FILTER_KEYS = Object.freeze([
    "championship",
    "bye",
    "placement",
    "consolation",
    "eliminated",
    "regular"
  ]);

  const LABELS = Object.freeze({
    placement: "Playing for 5th place or lower",
    championship: "Championship bracket",
    bye: "First-round bye",
    consolation: "Consolation / toilet bowl",
    eliminated: "Eliminated / done",
    regular: "Playoffs not started",
    unknown: "Status unavailable",
    not_applicable: "No playoffs"
  });

  const SHORT_LABELS = Object.freeze({
    placement: "5th place",
    championship: "Championship",
    bye: "Bye",
    consolation: "Consolation",
    eliminated: "Out",
    regular: "Reg. season",
    unknown: "Unknown",
    not_applicable: "No playoffs"
  });

  // LABELS.1: the words on the filter tiles, reused by the league badges.
  const TILE_LABELS = Object.freeze({
    championship: "Title",
    bye: "Bye",
    placement: "5th place",
    consolation: "Consol.",
    eliminated: "Out"
  });

  function defaultFilter() {
    return Object.fromEntries(FILTER_KEYS.map(s => [s, true]));
  }

  function normalizeFilter(value) {
    const base = defaultFilter();
    if (!value || typeof value !== "object") return base;
    for (const key of FILTER_KEYS) {
      if (typeof value[key] === "boolean") base[key] = value[key];
    }
    // A choice saved before the 5th-place box existed covered those leagues
    // through Title, so Title off keeps them hidden.
    if (typeof value.placement !== "boolean") base.placement = base.championship;
    // PLAYOFF-UI.1: there is no "Playoffs not started" tile, so a saved
    // false from the old checkbox must not hide leagues with no way back.
    base.regular = true;
    return base;
  }

  // Unknown and not-applicable leagues are never hidden by playoff boxes,
  // so a failed bracket request can never silently drop lineup alerts.
  function matchesFilter(result, filter) {
    const key = filterKey(result);
    if (!FILTER_KEYS.includes(key)) return true;
    return normalizeFilter(filter)[key] === true;
  }

  // The box a league belongs to. Leagues playing for 3rd stay with Title.
  function filterKey(result) {
    return result?.status === "championship" && result.titleAlive === false && Number(result.place) > 3
      ? "placement"
      : result?.status;
  }

  // Which of the two swapping boxes to show. Bye has the slot until no league
  // has a bye and one is past round one; then 5th place takes it. A box with
  // leagues in it always shows, so nothing can be hidden without a way back.
  function visibleTiles(results) {
    const list = (results || []).filter(Boolean);
    const count = key => list.filter(r => filterKey(r) === key).length;
    const byes = count("bye");
    const placement = count("placement") > 0 || (!byes && list.some(r => Number(r.round) > 1));
    return { placement, bye: byes > 0 || !placement };
  }

  function isWholeNumber(value) {
    return value !== null && value !== undefined && value !== "" &&
      Number.isInteger(Number(value));
  }

  function rosterId(value) {
    return isWholeNumber(value) ? String(Number(value)) : null;
  }

  function teamsOf(match) {
    return [match?.t1, match?.t2].map(rosterId).filter(Boolean);
  }

  function isTitlePath(match) {
    return match?.p === undefined || match?.p === null || Number(match.p) === 1;
  }

  function isPlayed(match) {
    return rosterId(match?.w) !== null;
  }

  function validBracket(value) {
    return Array.isArray(value) && value.every(m =>
      m && typeof m === "object" &&
      isWholeNumber(m.r) && Number(m.r) >= 1 &&
      isWholeNumber(m.m)
    );
  }

  function titleRounds(winners) {
    const rounds = winners.filter(isTitlePath).map(m => Number(m.r));
    return rounds.length ? Math.max(...rounds) : 0;
  }

  // Sleeper playoff_round_type: 0 one week per round, 1 two-week final,
  // 2 two weeks per round. Anything else is unverified.
  function roundSchedule(settings, rounds) {
    const start = Number(settings?.playoff_week_start);
    const type = settings?.playoff_round_type ?? 0;
    if (!Number.isInteger(start) || start < 1) return null;
    if (![0, 1, 2].includes(Number(type))) return null;
    const list = [];
    for (let r = 1; r <= rounds; r++) {
      const first = Number(type) === 2 ? start + 2 * (r - 1) : start + (r - 1);
      const span = Number(type) === 2 || (Number(type) === 1 && r === rounds) ? 2 : 1;
      list.push({ round: r, firstWeek: first, lastWeek: first + span - 1 });
    }
    return { start, type: Number(type), rounds: list };
  }

  function roundForWeek(schedule, week) {
    if (!schedule || !Number.isInteger(week)) return null;
    if (week < schedule.start) return { phase: "regular" };
    const hit = schedule.rounds.find(r => week >= r.firstWeek && week <= r.lastWeek);
    if (hit) return { phase: "playoffs", round: hit.round };
    return { phase: "complete" };
  }

  function roundName(round, rounds) {
    const fromEnd = rounds - round;
    if (fromEnd === 0) return "Championship";
    if (fromEnd === 1) return "Semifinal";
    if (round === 1) return "First round";
    if (fromEnd === 2) return "Quarterfinal";
    return `Round ${round}`;
  }

  function scoreValue(settings, field) {
    const whole = settings?.[field];
    if (!isWholeNumber(whole)) return null;
    const decimal = settings?.[`${field}_decimal`];
    return Number(whole) + (isWholeNumber(decimal) ? Number(decimal) / 100 : 0);
  }

  function winValue(settings) {
    if (!isWholeNumber(settings?.wins)) return null;
    return Number(settings.wins) + (isWholeNumber(settings?.ties) ? Number(settings.ties) / 2 : 0);
  }

  // Teams that entered the winners bracket, and those that skipped round 1.
  function bracketEntrants(winners) {
    const roundOne = new Set(winners.filter(m => Number(m.r) === 1).flatMap(teamsOf));
    const byes = new Set();
    for (const m of winners) {
      if (Number(m.r) === 1 || !isTitlePath(m)) continue;
      if (!m.t1_from && rosterId(m.t1) && !roundOne.has(rosterId(m.t1))) byes.add(rosterId(m.t1));
      if (!m.t2_from && rosterId(m.t2) && !roundOne.has(rosterId(m.t2))) byes.add(rosterId(m.t2));
    }
    return { all: new Set([...roundOne, ...byes]), byes, roundOne };
  }

  // Seeds come from Sleeper's own bracket slots. Sleeper places teams in
  // the winners bracket by its playoff seed (division and points-for rules,
  // commissioner edits included), so the slot is the seed the app shows.
  // Layouts confirmed against real 5- and 6-team brackets, fixed and
  // re-seeded (playoff_seed_type 0 and 1). Other sizes stay unverified.
  //   r1: round-one matches in match-id order, [t1 seed, t2 seed]
  //   r2: title-path round-two matches in match-id order; null = a slot
  //       filled later from round one (any team there must already be seeded)
  const SEED_LAYOUTS = Object.freeze({
    5: { r1: [[4, 5]], r2: [[1, null], [2, 3]] },
    6: { r1: [[4, 5], [6, 3]], r2: [[1, null], [2, null]] }
  });

  function deriveSeeds(rosters, winners) {
    const empty = { verified: false, seeds: new Map(), reason: "" };
    const entrants = bracketEntrants(winners);
    const size = entrants.all.size;
    if (!size) return { ...empty, reason: "Bracket has no teams yet" };
    const layout = SEED_LAYOUTS[size];
    if (!layout) return { ...empty, reason: `Seed layout not confirmed for ${size}-team brackets` };
    const byId = (a, b) => Number(a.m) - Number(b.m);
    const r1 = winners.filter(m => Number(m.r) === 1).sort(byId);
    const r2 = winners.filter(m => Number(m.r) === 2 && isTitlePath(m)).sort(byId);
    if (r1.length !== layout.r1.length || r2.length !== layout.r2.length) {
      return { ...empty, reason: "Bracket layout not recognised" };
    }
    const seeds = new Map();
    const place = (id, seed) => {
      if (!id || seeds.has(id) || [...seeds.values()].includes(seed)) return false;
      seeds.set(id, seed);
      return true;
    };
    for (let i = 0; i < r1.length; i++) {
      const [s1, s2] = layout.r1[i];
      if (!place(rosterId(r1[i].t1), s1) || !place(rosterId(r1[i].t2), s2)) {
        return { ...empty, reason: "Bracket layout not recognised" };
      }
    }
    const later = [];
    for (let i = 0; i < r2.length; i++) {
      const slots = [[r2[i].t1, layout.r2[i][0]], [r2[i].t2, layout.r2[i][1]]];
      for (const [team, seed] of slots) {
        const id = rosterId(team);
        if (seed === null) {
          if (id) later.push(id);
        } else if (!place(id, seed)) {
          return { ...empty, reason: "Bracket layout not recognised" };
        }
      }
    }
    if (seeds.size !== size || later.some(id => !seeds.has(id))) {
      return { ...empty, reason: "Bracket layout not recognised" };
    }
    return { verified: true, seeds, reason: "" };
  }

  // Sleeper playoff_type: 1 consolation (best non-playoff teams get byes,
  // playing for 7th), 0 toilet bowl (worst teams get byes). Confirmed from
  // real losers brackets; anything else is a generic losers bracket.
  function losersBracketName(settings) {
    const type = settings?.playoff_type;
    if (Number(type) === 1) return "Consolation";
    if (Number(type) === 0 && type !== null && type !== "") return "Toilet bowl";
    return "Losers bracket";
  }

  // Sleeper can take a day or more after a round ends to write winners into
  // the bracket. Until it does, finished rounds are filled in from final
  // weekly scores. Sleeper's own results always win; nothing is guessed:
  // a week must be final (last_scored_leg), and a tie or a missing score
  // leaves the game undecided.
  function finishedRound(league, schedule, round, week) {
    const timing = schedule?.rounds.find(r => r.round === round);
    const scored = league?.settings?.last_scored_leg;
    return timing && week > timing.lastWeek && isWholeNumber(scored) &&
      Number(scored) >= timing.lastWeek ? timing : null;
  }

  // Weeks whose scores are needed to decide games Sleeper has not posted.
  function weeksToScore(league, winners, week) {
    if (Number(league?.settings?.type) === 3 || !validBracket(winners) || !winners.length) return [];
    const schedule = roundSchedule(league.settings, titleRounds(winners));
    const weeks = new Set();
    for (const m of winners) {
      const timing = isPlayed(m) ? null : finishedRound(league, schedule, Number(m.r), Number(week));
      for (let w = timing?.firstWeek; w <= timing?.lastWeek; w++) weeks.add(w);
    }
    return [...weeks].sort((a, b) => a - b);
  }

  // records: { [week]: Sleeper matchup rows }. Returns a filled copy.
  function fillBracket(league, winners, records, week) {
    if (!validBracket(winners) || !winners.length) return winners;
    const seeds = deriveSeeds([], winners);
    const bracket = winners.map(m => ({ ...m }));
    const rounds = titleRounds(bracket);
    const schedule = roundSchedule(league?.settings, rounds);
    if (!schedule) return winners;
    const matches = r => bracket.filter(m => Number(m.r) === r).sort((a, b) => Number(a.m) - Number(b.m));
    const score = (id, timing) => {
      let total = 0;
      for (let w = timing.firstWeek; w <= timing.lastWeek; w++) {
        const row = (records?.[w] || []).filter(x => rosterId(x?.roster_id) === id);
        const points = row.length === 1 ? row[0].custom_points ?? row[0].points : null;
        if (points === null || points === undefined || !Number.isFinite(Number(points))) return null;
        total += Number(points);
      }
      return Math.round(total * 100) / 100;
    };
    const place = (m, slot, id) => {
      if (id && !rosterId(m[slot])) m[slot] = Number(id);
    };
    for (let round = 1; round <= rounds; round++) {
      for (const m of matches(round)) {
        for (const slot of ["t1", "t2"]) {
          const from = m[`${slot}_from`];
          const key = from?.w !== undefined ? "w" : from?.l !== undefined ? "l" : null;
          const source = key && bracket.find(x => Number(x.m) === Number(from[key]));
          if (source) place(m, slot, rosterId(source[key]));
        }
      }
      // Re-seeded 6-team brackets have no feeds: seed 1 meets the lowest seed
      // left, and both round-one losers meet for 5th.
      if (round === 2 && seeds.verified && seeds.seeds.size === 6) {
        const first = matches(1);
        const semis = matches(2).filter(isTitlePath);
        const fifth = matches(2).find(m => Number(m.p) === 5);
        if (first.every(isPlayed) && semis.every(m => !m.t2_from)) {
          const left = first.map(m => rosterId(m.w)).sort((a, b) => seeds.seeds.get(b) - seeds.seeds.get(a));
          semis.forEach((m, i) => place(m, "t2", left[i]));
          if (fifth && !fifth.t1_from && !rosterId(fifth.t1) && !rosterId(fifth.t2)) {
            place(fifth, "t1", rosterId(first[0].l));
            place(fifth, "t2", rosterId(first[1].l));
          }
        }
      }
      const timing = finishedRound(league, schedule, round, Number(week));
      if (!timing) continue;
      const decided = [];
      for (const m of matches(round)) {
        const [a, b] = teamsOf(m);
        if (isPlayed(m) || !a || !b) continue;
        // Round type 1 plays only the title game over two weeks.
        if (schedule.type === 1 && round === rounds && Number(m.p) !== 1) continue;
        const x = score(a, timing), y = score(b, timing);
        if (x === null || y === null || x === y) continue;
        decided.push([m, x > y ? a : b, x > y ? b : a]);
      }
      // Without feeds a half-decided round cannot place its losers, so keep
      // the bracket as Sleeper has it.
      const reseeded = round === 1 && matches(2).some(m => isTitlePath(m) && !rosterId(m.t2) && !m.t2_from);
      if (reseeded && matches(1).filter(isPlayed).length + decided.length < matches(1).length) return winners;
      for (const [m, w, l] of decided) { m.w = Number(w); m.l = Number(l); }
    }
    return bracket;
  }

  // Fetches the scores fillBracket needs. getRows(week) returns that week's
  // matchup rows; a failed week leaves its games undecided.
  async function resolveBracket(league, winners, week, getRows) {
    const weeks = weeksToScore(league, winners, week);
    const rows = await Promise.all(weeks.map(async w => {
      try {
        const data = await getRows(w);
        return [w, Array.isArray(data) ? data : null];
      } catch(_) {
        return [w, null];
      }
    }));
    return fillBracket(league, winners, Object.fromEntries(rows), week);
  }

  function currentMatch(bracket, round, me) {
    return bracket.find(m => Number(m.r) === round && teamsOf(m).includes(me)) || null;
  }

  function opponentOf(match, me) {
    return teamsOf(match).find(id => id !== me) || null;
  }

  // A later match fed by one of my results whose slot is not filled yet.
  function pendingFeed(bracket, me) {
    const refs = [];
    for (const m of bracket) {
      if (!isPlayed(m)) continue;
      if (rosterId(m.w) === me) refs.push(["w", Number(m.m)]);
      if (rosterId(m.l) === me) refs.push(["l", Number(m.m)]);
    }
    return bracket.find(m => !isPlayed(m) && [m.t1_from, m.t2_from].some(from =>
      from && refs.some(([k, id]) => Number(from[k]) === id)
    )) || null;
  }

  function placeLabel(p) {
    const n = Number(p);
    const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
    return `${n}${suffix}-place game`;
  }

  function result(status, extra) {
    return {
      status,
      label: LABELS[status],
      shortLabel: SHORT_LABELS[status],
      seed: null,
      seedVerified: false,
      seedReason: "",
      round: null,
      roundName: "",
      opponentRosterId: null,
      opponentSeed: null,
      detail: "",
      hadBye: false,
      // Final place this week's placement game is for (3, 5, 7), or null.
      place: null,
      // 1 or 3 in the week of the game for that place, else null.
      playingFor: null,
      titleAlive: status === "championship" || status === "bye",
      ...extra
    };
  }

  // input: { league, rosters, myRoster, winners, losers, week, bracketError }
  function classify(input) {
    const league = input?.league;
    const me = rosterId(input?.myRoster?.roster_id);
    if (!league || !me) return result("not_applicable", { detail: "No roster in this league" });
    const settings = league.settings || {};
    if (Number(settings.type) === 3) return result("not_applicable", { detail: "Chopped leagues have no bracket" });

    const week = isWholeNumber(input.week) ? Number(input.week) : null;
    if (week === null || week < 1) return result("unknown", { detail: "Current NFL week unavailable" });
    const start = Number(settings.playoff_week_start);
    // Leagues without playoffs (for example best-ball tournaments) report 0.
    if (settings.playoff_week_start === 0 && !(Array.isArray(input.winners) && input.winners.length)) {
      return result("not_applicable", { detail: "No playoffs in this league" });
    }
    if (Number.isInteger(start) && start > 0 && week < start) {
      return result("regular", { detail: `Playoffs start week ${start}` });
    }
    if (!Number.isInteger(start) || start < 1) {
      return result("unknown", { detail: "Playoff start week unavailable" });
    }
    if (input.bracketError || !validBracket(input.winners)) {
      return result("unknown", { detail: "Playoff bracket unavailable" });
    }
    const winners = input.winners;
    const losers = validBracket(input.losers) ? input.losers : [];
    if (!winners.length) return result("unknown", { detail: "Playoff bracket not published yet" });

    const rounds = titleRounds(winners);
    const schedule = roundSchedule(settings, rounds);
    const timing = roundForWeek(schedule, week);
    if (!timing) return result("unknown", { detail: "Playoff schedule unverified" });

    const seedInfo = deriveSeeds(input.rosters, winners);
    const seedOf = id => seedInfo.verified ? seedInfo.seeds.get(id) ?? null : null;
    const entrants = bracketEntrants(winners);
    const base = {
      seed: seedOf(me),
      seedVerified: seedInfo.verified && seedOf(me) !== null,
      seedReason: seedInfo.reason,
      hadBye: entrants.byes.has(me)
    };
    const vs = (match, prefix) => {
      const opp = opponentOf(match, me);
      const oppSeed = opp ? seedOf(opp) : null;
      return {
        opponentRosterId: opp,
        opponentSeed: oppSeed,
        detail: opp
          ? `${prefix} vs ${oppSeed ? `#${oppSeed} seed` : "opponent"}`
          : `${prefix} · opponent pending`
      };
    };

    const inWinners = entrants.all.has(me) || winners.some(m => teamsOf(m).includes(me));
    const lostTitle = winners.some(m => isTitlePath(m) && rosterId(m.l) === me);
    const wonTitle = winners.some(m => Number(m.p) === 1 && rosterId(m.w) === me);

    if (timing.phase === "complete") {
      return result("eliminated", { ...base, detail: wonTitle ? "Champion" : "Season complete" });
    }
    const round = timing.round;
    const name = roundName(round, rounds);

    if (inWinners && !lostTitle && !wonTitle) {
      const match = currentMatch(winners, round, me);
      if (match && isTitlePath(match)) {
        return result("championship", { ...base, round, roundName: name, playingFor: round === rounds ? 1 : null, ...vs(match, name) });
      }
      if (!match && round === 1 && entrants.byes.has(me)) {
        const next = roundName(2, rounds);
        return result("bye", { ...base, round, roundName: name, detail: `Bye · ${next.toLowerCase()} week ${schedule.rounds[1]?.firstWeek ?? "?"}` });
      }
      const feed = pendingFeed(winners, me);
      const final = round === rounds && feed && isTitlePath(feed) && Number(feed.r) === round;
      return result("championship", { ...base, round, roundName: name, playingFor: final ? 1 : null, detail: `${name} · opponent pending` });
    }
    if (wonTitle) return result("eliminated", { ...base, detail: "Champion" });

    // Placement games (3rd, 5th) belong to the championship bracket in
    // Sleeper; they are labelled by game, not treated as consolation.
    if (inWinners) {
      const match = currentMatch(winners, round, me);
      if (match && !isTitlePath(match)) {
        return result("championship", { ...base, round, roundName: placeLabel(match.p), place: Number(match.p), playingFor: Number(match.p) === 3 && !isPlayed(match) ? 3 : null, titleAlive: false, ...vs(match, placeLabel(match.p)) });
      }
      const feed = pendingFeed(winners, me);
      if (feed && !isTitlePath(feed) && Number(feed.r) >= round) {
        return result("championship", { ...base, round, roundName: placeLabel(feed.p), place: Number(feed.p), playingFor: Number(feed.p) === 3 && Number(feed.r) === round ? 3 : null, titleAlive: false, detail: `${placeLabel(feed.p)} · opponent pending` });
      }
      return result("eliminated", { ...base, detail: "Out of the title bracket" });
    }

    const bracketName = losersBracketName(settings);
    const losersBase = { ...base, seed: null, seedVerified: false, shortLabel: bracketName, bracketName };
    const lMatch = currentMatch(losers, round, me);
    if (lMatch) {
      const lRounds = titleRounds(losers) || rounds;
      const stage = Number(lMatch.p) === 1 ? "final" : lMatch.p ? placeLabel(lMatch.p) : roundName(round, lRounds).toLowerCase();
      const prefix = `${bracketName} ${stage}`;
      return result("consolation", { ...losersBase, round, roundName: prefix, ...vs(lMatch, prefix) });
    }
    const upcoming = losers.find(m => !isPlayed(m) && Number(m.r) > round && teamsOf(m).includes(me)) ||
      pendingFeed(losers, me);
    if (upcoming && Number(upcoming.r) >= round) {
      return result("consolation", { ...losersBase, round, roundName: bracketName, detail: `${bracketName} · bye this week` });
    }
    return result("eliminated", { ...base, detail: losers.some(m => teamsOf(m).includes(me)) ? `${bracketName} finished` : "Missed the playoffs" });
  }

  function countByStatus(results) {
    const counts = Object.fromEntries([...STATUSES, "unknown", "not_applicable"].map(s => [s, 0]));
    for (const r of results) {
      if (r && counts[r.status] !== undefined) counts[r.status]++;
    }
    return counts;
  }

  // Counts for the filter boxes: placement leagues are not also in Title.
  function countByFilter(results) {
    const counts = countByStatus(results);
    counts.placement = results.filter(r => filterKey(r) === "placement").length;
    counts.championship -= counts.placement;
    return counts;
  }

  // TITLE-GAMES.1: the lists of Playoffs? Playoffs!!! by what the game is for.
  // Only once a listed league plays for 1st or 3rd; before that, one list
  // without headings: [{key: "", label: "", rows}].
  const GAME_GROUPS = [
    ["first", "Championship game", "Championship games"],
    ["third", "3rd-place game", "3rd-place games"],
    ["race", "Title bracket", "Title bracket"],
    ["placement", "5th place and lower", "5th place and lower"],
    ["consolation", "Consolation", "Consolation"]
  ];

  function gameGroup(row) {
    if (row?.playingFor === 1) return "first";
    if (Number(row?.place) === 3) return "third";
    if (row?.status === "consolation") return "consolation";
    return filterKey(row) === "placement" ? "placement" : "race";
  }

  function groupGames(rows) {
    if (!rows.some(row => row?.playingFor)) return rows.length ? [{ key: "", label: "", rows }] : [];
    return GAME_GROUPS.map(([key, one, many]) => {
      const list = rows.filter(row => gameGroup(row) === key);
      return { key, label: list.length === 1 ? one : many, rows: list };
    }).filter(group => group.rows.length);
  }

  const ORDER = ["bye", "championship", "placement", "consolation", "regular", "unknown", "eliminated", "not_applicable"];

  function compareStandings(a, b) {
    const sa = ORDER.indexOf(filterKey(a)), sb = ORDER.indexOf(filterKey(b));
    if (sa !== sb) return sa - sb;
    const xa = a.seed ?? 99, xb = b.seed ?? 99;
    if (xa !== xb) return xa - xb;
    return String(a.leagueName || "").localeCompare(String(b.leagueName || ""));
  }

  // Shared by the dashboard and GameDay (same origin), so one set of boxes
  // drives both pages.
  const FILTER_KEY = "scc_playoff_filter_v1";

  function readSavedFilter(storage) {
    try {
      return normalizeFilter(JSON.parse(storage.getItem(FILTER_KEY)));
    } catch(_) {
      return defaultFilter();
    }
  }

  function isFiltering(filter) {
    const f = normalizeFilter(filter);
    return FILTER_KEYS.some(s => f[s] === false);
  }

  return {
    FILTER_KEY,
    readSavedFilter,
    isFiltering,
    STATUSES,
    FILTER_KEYS,
    filterKey,
    visibleTiles,
    countByFilter,
    weeksToScore,
    fillBracket,
    resolveBracket,
    LABELS,
    SHORT_LABELS,
    TILE_LABELS,
    defaultFilter,
    normalizeFilter,
    matchesFilter,
    roundSchedule,
    roundForWeek,
    roundName,
    deriveSeeds,
    losersBracketName,
    SEED_LAYOUTS,
    bracketEntrants,
    scoreValue,
    winValue,
    classify,
    countByStatus,
    compareStandings,
    gameGroup,
    groupGames
  };
});
