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

  const LABELS = Object.freeze({
    championship: "Championship bracket",
    bye: "First-round bye",
    consolation: "Consolation / toilet bowl",
    eliminated: "Eliminated / done",
    regular: "Playoffs not started",
    unknown: "Status unavailable",
    not_applicable: "No playoffs"
  });

  const SHORT_LABELS = Object.freeze({
    championship: "Championship",
    bye: "Bye",
    consolation: "Consolation",
    eliminated: "Out",
    regular: "Reg. season",
    unknown: "Unknown",
    not_applicable: "No playoffs"
  });

  function defaultFilter() {
    return Object.fromEntries(STATUSES.map(s => [s, true]));
  }

  function normalizeFilter(value) {
    const base = defaultFilter();
    if (!value || typeof value !== "object") return base;
    for (const key of STATUSES) {
      if (typeof value[key] === "boolean") base[key] = value[key];
    }
    // PLAYOFF-UI.1: there is no "Playoffs not started" tile, so a saved
    // false from the old checkbox must not hide leagues with no way back.
    base.regular = true;
    return base;
  }

  // Unknown and not-applicable leagues are never hidden by playoff boxes,
  // so a failed bracket request can never silently drop lineup alerts.
  function matchesFilter(result, filter) {
    const status = result?.status;
    if (!STATUSES.includes(status)) return true;
    return normalizeFilter(filter)[status] === true;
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
        return result("championship", { ...base, round, roundName: name, ...vs(match, name) });
      }
      if (!match && round === 1 && entrants.byes.has(me)) {
        const next = roundName(2, rounds);
        return result("bye", { ...base, round, roundName: name, detail: `Bye · ${next.toLowerCase()} week ${schedule.rounds[1]?.firstWeek ?? "?"}` });
      }
      return result("championship", { ...base, round, roundName: name, detail: `${name} · opponent pending` });
    }
    if (wonTitle) return result("eliminated", { ...base, detail: "Champion" });

    // Placement games (3rd, 5th) belong to the championship bracket in
    // Sleeper; they are labelled by game, not treated as consolation.
    if (inWinners) {
      const match = currentMatch(winners, round, me);
      if (match && !isTitlePath(match)) {
        return result("championship", { ...base, round, roundName: placeLabel(match.p), titleAlive: false, ...vs(match, placeLabel(match.p)) });
      }
      const feed = pendingFeed(winners, me);
      if (feed && !isTitlePath(feed) && Number(feed.r) >= round) {
        return result("championship", { ...base, round, roundName: placeLabel(feed.p), titleAlive: false, detail: `${placeLabel(feed.p)} · opponent pending` });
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

  const ORDER = ["bye", "championship", "consolation", "regular", "unknown", "eliminated", "not_applicable"];

  function compareStandings(a, b) {
    const sa = ORDER.indexOf(a.status), sb = ORDER.indexOf(b.status);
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
    return STATUSES.some(s => f[s] === false);
  }

  return {
    FILTER_KEY,
    readSavedFilter,
    isFiltering,
    STATUSES,
    LABELS,
    SHORT_LABELS,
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
    classify,
    countByStatus,
    compareStandings
  };
});
