/*
 * Trade partners (TRADE-PARTNERS.1)
 * Pure helpers: which leaguemates to trade with, why, and fair trades of up to
 * two pieces a side that help both teams.
 *
 * Read-only. No Sleeper changes.
 *
 * Owner rules (2026-12-25):
 *   Win now wants a better best lineup, Build wants value in picks and players
 *   in their prime, Both takes either. Other teams always go by their label.
 *   Only trades the calculator calls fair, and only when both teams gain.
 *   A team that is out of the title race, or can no longer trade, goes by next
 *   season's points, and gets a player past his prime only when it is a player
 *   away, one at most (2026-12-25).
 *   Running backs are the last piece: a team that builds gets none, only
 *   quarterbacks, receivers, elite tight ends and picks; any other team adds one
 *   only where two must start and it has no weak spot elsewhere (2026-12-25).
 *   Every player must be of use to the team getting him, and a team with
 *   quarterbacks to spare does not get another (2026-12-25).
 *   A piece without a value or a player under three games is never offered.
 * Owner rule (2027-01-01, INJURY-TRADES.1): a team that builds takes a player on a long
 *   injury who is still in his prime next season for about equal value, whatever his
 *   position, running backs included. He costs it points today, which helps its own 1st.
 * Owner rule (2026-12-31): a goal always shows the season it is for. Win now is the
 *   season a team goes by, Build the one after it and later.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const lineups = () => node ? require("./best_ball.js") : root.SCCBestBall;
  const trades = () => node ? require("./trade_calculator.js") : root.SCCTrade;

  const GOALS = { now: "Win now", build: "Build", both: "Both" };
  const LABEL_GOALS = { contending: "now", allIn: "now", rising: "build", rebuilding: "build", middle: "both" };
  const MIN_PIECE = 40;       // market points; less is a throw-in
  const POOL = 24;            // pieces per team, most valuable first
  const SECOND = .15;         // the smaller of two pieces, as a share of the larger
  const LINEUP_GAIN = 1;      // points a week
  const PRIME_GAIN = 100;     // market points in picks and players in their prime
  const GOOD_AGE = 4;         // of the owner's 0 to 5
  const LINEUPS = 300;        // trades per partner whose lineups are worked out
  const HURT_LINEUPS = 75;    // and those about a hurt player, on top
  const PARTNERS = 5, IDEAS = 3;
  const CLOSE = 3;            // lineup rank of a team that is a player away
  const OLD_BACK = 27;        // a running back's age from which every other position must be good
  const ELITE_TE = 6;         // market rank among tight ends
  const PAST = 1;             // age rating next season of a player past his prime
  const HURT_LEAST = -.5;     // share of the usual gain a building team needs when it gets a hurt one

  const sum = list => list.reduce((total, n) => total + n, 0);
  // The words for a goal, the same on every screen. season: the one the team goes by.
  const goalYears = (goal, season) => goal === "now" ? String(season) : goal === "build" ? String(Number(season) + 1) : `${season} + ${Number(season) + 1}`;
  const goalName = (goal, season) => `${GOALS[goal]} · ${goalYears(goal, season)}`;
  const goalText = (goal, season) => `${GOALS[goal]} (${goalYears(goal, season)})`;
  const goalMeaning = (goal, season) => ({
    now: `Win now means a better lineup for ${season}. It may cost picks and young players, so value for ${Number(season) + 1} and later.`,
    build: `Build means picks and players in their prime, for ${Number(season) + 1} and later. It may cost points in ${season}.`,
    both: `Both takes either: a better lineup for ${season}, or more value for ${Number(season) + 1} and later.`
  })[goal];
  const goalOf = label => LABEL_GOALS[label] || "both";
  // My starting goal is always one or the other: a team in the middle goes by
  // its stronger side, today's lineup or total value.
  function suggest({ label, parts }) {
    const goal = goalOf(label);
    return goal !== "both" || !parts ? goal : Math.max(parts.lineup, parts.full) >= parts.value ? "now" : "build";
  }
  const inPrime = piece => piece.position === "PICK" || piece.rating >= GOOD_AGE;

  // The hurt player a side is about (piece.hurt): nothing beside him is worth more.
  const hurtOf = pieces => pieces.find(piece => piece.hurt && pieces.every(other => other.points <= piece.points)) || null;
  // Played enough to count on. now: both teams go by this season, where a player on a long
  // injury adds nothing, so his points per game need not be known.
  const played = (piece, now) => piece.position === "PICK" || Number.isFinite(piece.average) || Boolean(now && piece.hurt);

  // One or two pieces a team could send, by total points.
  function bundles(pieces, now = false) {
    const pool = pieces.filter(piece => !piece.keep && Number.isFinite(piece.value) && piece.points >= MIN_PIECE && played(piece, now))
      .sort((a, b) => b.points - a.points || String(a.key).localeCompare(String(b.key))).slice(0, POOL);
    const sets = pool.flatMap((first, i) => [[first],
      ...pool.slice(i + 1).filter(second => second.points >= SECOND * first.points).map(second => [first, second])]);
    return sets.map(set => ({
      set, points: sum(set.map(piece => piece.points)),
      prime: sum(set.filter(inPrime).map(piece => piece.points)),
      // Who is out adds nothing today.
      average: sum(set.map(piece => piece.out ? 0 : piece.average || 0)), next: sum(set.map(piece => piece.next || 0))
    })).sort((a, b) => a.points - b.points);
  }

  // How much a team gains by its goal, 1 = just worth it; null when it does not.
  // least: the share of that gain that is asked for. hurt: it gets a player on a long
  // injury, and a team that builds needs about equal value only.
  function gain(goal, lineup, prime, least = 1, hurt = false) {
    const now = lineup / LINEUP_GAIN, later = prime / PRIME_GAIN;
    if (goal === "now") return now >= least ? now : null;
    if (goal === "build" && hurt) return later >= Math.min(least, HURT_LEAST) ? Math.max(later, 1) : null;
    if (goal === "build") return later >= least ? later : null;
    const best = Math.max(now, lineup >= -LINEUP_GAIN ? later : -Infinity);
    return best >= least ? best : null;
  }

  // Does this team want these players at all? team.positions: league ranks by
  // position, of team.teams teams; without them there is no opinion on backs.
  function welcome(team, wants, out, into, slots) {
    const back = piece => piece.position === "RB", backs = into.filter(back);
    if (wants === "build") return into.every(piece => piece.hurt || !back(piece) && (piece.position !== "TE" || piece.elite));
    if (!backs.length || !team.positions) return true;
    const others = ["QB", "WR", "TE"].map(position => team.positions[position]);
    const old = backs.some(piece => piece.age >= OLD_BACK);
    // One back for another is not adding one, unless he is older.
    if (!old && backs.length <= out.filter(back).length) return true;
    return slots.filter(slot => slot === "RB").length >= 2 &&
      others.every(rank => rank <= team.teams * (old ? 1 / 2 : 2 / 3));
  }

  const isQB = piece => piece.position === "QB";
  /*
   * What a trade does to the lineups of these teams, for every search and for an offer
   * (TRADE-ANSWER.1). total(team, out, into): points a week. needs(): every player coming
   * in is of use. full(): see below.
   */
  function lineupRules(slots, teams) {
    const { bestLineup, canFill } = lineups();
    // A team with more quarterbacks worth trading than spots for them only gets
    // one when it sends one. Other positions can fill in at flex.
    const spots = slots.filter(slot => canFill(["QB"], slot)).length;
    const full = team => team.pieces.filter(piece => isQB(piece) && piece.points >= MIN_PIECE).length > spots;
    // Only players who could start, even after losing two pieces: the best at
    // the same positions, as many as the spots they fit plus two.
    const useful = team => {
      const seen = new Map();
      return team.active.filter(player => Number.isFinite(player.points)).sort((a, b) => b.points - a.points).filter(player => {
        const key = player.eligible.join(), before = seen.get(key) || 0;
        seen.set(key, before + 1);
        return before < slots.filter(slot => canFill(player.eligible, slot)).length + 2;
      });
    };
    const could = new Map(teams.map(team => [team, useful(team)]));
    const total = (team, out, into) => bestLineup(slots, could.get(team).filter(player => !out.some(piece => piece.id === player.id))
      .concat(into.filter(piece => piece.position !== "PICK" && (team.next || !piece.out))
        .map(piece => ({ id: piece.id, eligible: piece.eligible, points: team.next ? piece.next : piece.average })))).total;
    // Nobody is there to even out the values: each player adds to the lineup of
    // the team getting him, or is in his prime for a team not set on winning now.
    const idle = (team, wants, out, into, after, least) => into.find(piece => !(piece.position === "PICK" || wants !== "now" && inPrime(piece) ||
      after - total(team, out, into.filter(other => other !== piece)) >= LINEUP_GAIN * least - 1e-9));
    const tooOld = (team, into) => team.next && into.filter(piece => piece.past).length > (team.close ? 1 : 0);
    const needs = (team, wants, out, into, after, least) => !tooOld(team, into) && !idle(team, wants, out, into, after, least);
    return { total, idle, tooOld, needs, full };
  }

  /*
   * Fair trades between two teams that help both, best first.
   * team: {rosterId, active, pieces}. active: players who can start, as
   * {id, eligible, points per game}. pieces: {key, id, name, position, value,
   * points, rating, average, eligible, out}; value and points are the market's,
   * average is points per game this season, next what is expected next season.
   * team.next: this team goes by next season; its active points already do.
   * team.close: a player away, its lineup is among the league's best.
   * team.positions and team.teams: see welcome(). piece.elite: a top tight end.
   * piece.past: past his prime next season.
   * focus: {send} or {get}, a test for the piece every trade must be about: he is
   * in it, and nothing on his side is worth more (TRADE-TARGETS.1). Nothing like
   * him goes the other way, such as one 1st for another. A back asked for with
   * {get} is welcome on a team that builds while he keeps his prime (owner,
   * 2026-12-26: piece.keeps).
   * focus.with: a test for a piece I send in every trade, whatever its place.
   * edge: {min, max, rate}: instead of fair trades, those that favor my team by more
   * than min and at most max of the larger side, best by rate(idea) (BEST-DEALS.1).
   * least: {mine, theirs}, the share of the usual gain each team needs. Below 1 the
   * trade may be small, below 0 it may cost that team a little. least.points: the most
   * points a week the other team's lineup may lose, whatever its goal (BEST-DEALS.1).
   * judge: my team's gain by its chance to reach the championship game instead of its
   * goal (TITLE-PROFILE.2), as {quick(send, get), near(sends, gets), exact(sends, gets),
   * looks}. quick guesses the gain from two bundles(), 1 = just worth it. near says early
   * whether it can be worth it, by my lineup alone. exact gives {score, ...}, or null when it is not worth it,
   * and becomes idea.title. looks: how many trades to work out, LINEUPS when left out.
   * My team then takes a running back whatever its goal and before the rest is good. All
   * rules on prices, tight ends, the other team and what a player must add stay.
   * piece.hurt: on a long injury and in his prime next season, worth trading for. Such a
   * trade has idea.hurt, the player, when a team that builds gets him. In a general search
   * (no focus, no judge) the other trades are found as if there were none, and one such
   * trade comes after them: they are easy to make and would push everything else out.
   * rate: my own order for the trades found, rate(idea), instead of what the team that
   * gains less gets out of it.
   * piece.keep: never sent, such as a player who only just came.
   */
  const about = (sets, test) => test ? sets.filter(({ set }) => set.some(piece => test(piece) && set.every(other => other.points <= piece.points))) : sets;
  function between({ slots, mine, theirs, goal, theirGoal, config, focus = {}, edge = null, least = { mine: 1, theirs: 1 }, judge = null, rate = null }) {
    const { evaluate, FAIR } = trades(), now = !mine.next && !theirs.next;
    const sends = about(bundles(mine.pieces, now), focus.send).filter(({ set }) => (!focus.get || !set.some(focus.get)) && (!focus.with || set.some(focus.with))),
      gets = about(bundles(theirs.pieces, now), focus.get).filter(({ set }) => !focus.send || !set.some(focus.send)), found = [];
    const asked = piece => piece.position === "RB" && piece.keeps && Boolean(focus.get?.(piece)) && goal === "build";
    // A first look without lineups: the promising ones, most first.
    const promise = (kind, points, prime, hurt) => kind === "build" && hurt ? Math.max(1, prime / PRIME_GAIN)
      : Math.max(kind === "build" ? -Infinity : points, kind === "now" ? -Infinity : prime / PRIME_GAIN);
    const enough = (prime, share, hurt) => prime >= PRIME_GAIN * (hurt ? Math.min(share, HURT_LEAST) : share);
    const { total, needs, full } = lineupRules(slots, [mine, theirs]), mineFull = full(mine), theirsFull = full(theirs);
    // The points a trade may bring for what I send. pct counts the waiver level too.
    const floor = points => edge ? points : points * (1 - 2 * FAIR);
    const ceiling = points => edge ? (points + 2 * edge.max * config.level) / (1 - edge.max) : points * (1 + 2 * FAIR);
    const wanted = result => edge ? result.favors === 0 && result.pct > edge.min && result.pct <= edge.max : result.level === "fair";
    let from = 0;
    for (const send of sends) {
      while (from < gets.length && gets[from].points < floor(send.points)) from++;
      for (let i = from; i < gets.length && gets[i].points <= ceiling(send.points); i++) {
        const get = gets[i], prime = get.prime - send.prime;
        const change = team => team.next ? get.next - send.next : get.average - send.average;
        // A pick for an equal pick is no trade at all.
        if (send.set.some(a => a.position === "PICK" && get.set.some(b => b.position === "PICK" && b.points === a.points))) continue;
        if (mineFull && get.set.some(isQB) && !send.set.some(isQB) || theirsFull && send.set.some(isQB) && !get.set.some(isQB)) continue;
        if (!welcome(mine, goal, send.set, get.set.filter(piece => !asked(piece) && !(judge && piece.position === "RB")), slots) || !welcome(theirs, theirGoal, get.set, send.set, slots)) continue;
        const [mineHurt, theirsHurt] = [get, send].map(({ set }) => Boolean(hurtOf(set)));
        if (!judge && goal === "build" && !enough(prime, least.mine, mineHurt) || theirGoal === "build" && !enough(-prime, least.theirs, theirsHurt)) continue;
        const both = Math.min(judge ? judge.quick(send, get) : promise(goal, change(mine), prime, mineHurt), promise(theirGoal, -change(theirs), -prime, theirsHurt));
        // With an edge, the most value first among those that look good for both.
        const score = edge ? get.points - send.points + (both >= Math.min(least.mine, least.theirs) ? 1e6 : 0) : both - send.set.length - get.set.length;
        found.push({ send, get, prime, score, hurt: goal === "build" && mineHurt || theirGoal === "build" && theirsHurt });
      }
    }
    found.sort((a, b) => b.score - a.score);

    const myLineup = total(mine, [], []), theirLineup = total(theirs, [], []), ideas = [];
    const general = !focus.send && !focus.get && !judge;
    let looked = 0, lookedHurt = 0;
    for (const { send, get, prime, hurt: apart } of found) {
      if (looked === (judge?.looks || LINEUPS)) break;
      if (general && apart && lookedHurt === HURT_LINEUPS) continue;
      const result = evaluate([send.set, get.set], config);
      if (!wanted(result)) continue;
      if (general && apart) lookedHurt++;
      else looked++;
      if (judge && !judge.near(send.set, get.set)) continue;
      const lineup = total(mine, send.set, get.set) - myLineup, mineHurt = hurtOf(get.set), theirsHurt = hurtOf(send.set);
      const my = judge ? 1 : gain(goal, lineup, prime, least.mine, Boolean(mineHurt));
      if (my === null) continue;
      const theirChange = total(theirs, get.set, send.set) - theirLineup, their = gain(theirGoal, theirChange, -prime, least.theirs, Boolean(theirsHurt));
      if (their === null || theirChange < -(least.points ?? Infinity)) continue;
      if (!needs(mine, goal, send.set, get.set, myLineup + lineup, least.mine) || !needs(theirs, theirGoal, get.set, send.set, theirLineup + theirChange, least.theirs)) continue;
      const idea = { sends: send.set, gets: get.set, lineup, theirLineup: theirChange, prime,
        score: Math.min(my, their) / (send.set.length + get.set.length) };
      const hurt = goal === "build" && mineHurt || theirGoal === "build" && theirsHurt;
      if (hurt) idea.hurt = hurt;
      if (rate) idea.score = rate(idea);
      if (judge) {
        // Last, because it costs the most.
        idea.title = judge.exact(send.set, get.set);
        if (!idea.title) continue;
        idea.score = idea.title.score;
      }
      if (edge) Object.assign(idea, { value: result.diff, pct: result.pct });
      if (edge) idea.score = edge.rate(idea);
      ideas.push(idea);
    }
    ideas.sort((a, b) => (general ? Number(Boolean(a.hurt)) - Number(Boolean(b.hurt)) : 0) || b.score - a.score);
    // Different trades: no piece is in two of them.
    const kept = [], used = new Set();
    for (const idea of ideas) {
      const keys = [...idea.sends, ...idea.gets].map(piece => piece.key);
      if (keys.some(key => used.has(key))) continue;
      if (general && idea.hurt && kept.some(other => other.hurt)) continue;
      keys.forEach(key => used.add(key));
      kept.push(idea);
      if (kept.length === IDEAS) break;
    }
    return kept;
  }

  // Best and worst position by league rank: a top-third one is strong, a
  // bottom-third one thin.
  function reasons(positions, teams) {
    const list = Object.entries(positions).map(([position, rank]) => ({ position, rank })).sort((a, b) => a.rank - b.rank);
    const best = list[0], worst = list[list.length - 1];
    return { strong: best.rank <= teams / 3 ? best : null, thin: worst.rank > teams * 2 / 3 ? worst : null };
  }

  // partners: [{ideas}]. Those with an idea, by their best one; after them those with
  // nothing but a trade for a hurt player.
  const rank = partners => partners.filter(partner => partner.ideas.length)
    .sort((a, b) => Number(Boolean(a.ideas[0].hurt)) - Number(Boolean(b.ideas[0].hurt)) || b.ideas[0].score - a.ideas[0].score).slice(0, PARTNERS);

  const api = { GOALS, goalYears, goalName, goalText, goalMeaning, CLOSE, PAST, ELITE_TE, HURT_LEAST, hurtOf, played, welcome, inPrime, isQB, lineupRules, POOL, MIN_PIECE, PARTNERS, IDEAS, LINEUP_GAIN, PRIME_GAIN, goalOf, suggest, bundles, gain, between, reasons, rank };
  if (node) module.exports = api;
  else root.SCCTradePartners = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
