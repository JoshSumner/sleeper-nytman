/*
 * An answer to a trade offer (TRADE-ANSWER.1, #183)
 * Pure helpers: does an offer help my team, and which fair counters stay close to it.
 *
 * Read-only. Nothing is sent to Sleeper.
 *
 * Owner rules (2027-01-01):
 *   The same rules as Trade Suggestions for my team. Looser for the other team, which
 *   has said whom it wants: a counter may cost it a little, or as much as its own offer.
 *   A counter is fair in the calculator, changes at most two pieces, always keeps the
 *   piece they asked for, and never adds another of my top players.
 *   A team that builds takes a hurt player in his prime for about equal value, as in Trade
 *   Suggestions (INJURY-TRADES.1).
 *   First the counters that help my goal, fewest changes first. The others help it a
 *   little, and leave today's lineup and the future about where they are.
 */
(function (root) {
  "use strict";

  const node = typeof module === "object" && module.exports;
  const partners = () => node ? require("./trade_partners.js") : root.SCCTradePartners;
  const trades = () => node ? require("./trade_calculator.js") : root.SCCTrade;

  const CHANGES = 2, COUNTERS = 3;
  const PIECES = 3;           // a side, or as many as the offer has
  const LITTLE = .25;         // share of the usual gain of a counter that only helps a little
  const EXTRA = .5;           // what I add is worth at most this share of the piece they want

  const sum = list => list.reduce((total, n) => total + n, 0);
  const top = list => [...list].sort((a, b) => b.points - a.points || String(a.key).localeCompare(String(b.key)))[0];
  const keyOf = sides => sides.map(side => side.map(piece => piece.key).sort().join()).join("|");

  // Every trade one piece away: one less, one more or one exchanged, on either side.
  function edits([mine, theirs], pools, most) {
    const side = (list, pool, limit) => [
      ...(list.length > 1 ? list.map(piece => list.filter(other => other !== piece)) : []),
      ...pool.filter(piece => !list.includes(piece)).flatMap(piece => [
        ...(list.length < limit ? [[...list, piece]] : []), ...list.map(old => list.map(other => other === old ? piece : other))])
    ];
    return [...side(mine, pools[0], most[0]).map(list => [list, theirs]), ...side(theirs, pools[1], most[1]).map(list => [mine, list])];
  }

  /*
   * mine, theirs, goal, theirGoal, slots, config: as for SCCTradePartners.between().
   * sends, gets: keys of the pieces in the offer, seen from my team.
   * Null when the offer can't be judged. Else {answer: "take", "counter" or "pass",
   * asked: the piece they want, result: the calculator's, mine: my side of it as from
   * judge() below, counters: [{sends, gets, changes, helps, lineup, prime, theirLineup}]}.
   */
  function answer({ slots, mine, theirs, goal, theirGoal, config, sends, gets }) {
    const P = partners(), { evaluate } = trades();
    const find = (team, keys) => keys.map(key => team.pieces.find(piece => piece.key === key));
    const offer = [find(mine, sends), find(theirs, gets)];
    if (offer.some(side => !side.length || !side.every(piece => piece && Number.isFinite(piece.value)))) return null;
    const { total, idle, tooOld, full } = P.lineupRules(slots, [mine, theirs]), asked = top(offer[0]);
    const before = new Map([mine, theirs].map(team => [team, total(team, [], [])])), crowded = new Map([mine, theirs].map(team => [team, full(team)]));
    const now = !mine.next && !theirs.next, isPlayed = piece => P.played(piece, now), known = piece => Number.isFinite(piece.value) && isPlayed(piece);
    const effect = (team, out, into) => ({
      lineup: total(team, out, into.filter(isPlayed)) - before.get(team),
      prime: sum(into.filter(P.inPrime).map(piece => piece.points)) - sum(out.filter(P.inPrime).map(piece => piece.points))
    });
    // least: the share of the usual gain. free: a piece that team asked for itself.
    // why: the first rule that says no, piece: the one it is about.
    function judge(team, wants, out, into, least = 1, free = null) {
      const change = effect(team, out, into), fresh = into.filter(piece => piece !== free), no = (why, piece = null) => ({ ...change, why, piece });
      if (crowded.get(team) && fresh.some(P.isQB) && !out.some(P.isQB)) return no("crowded", fresh.find(P.isQB));
      if (!P.welcome(team, wants, out, fresh, slots)) return no("unwanted", fresh.find(piece => !P.welcome(team, wants, out, [piece], slots)) || fresh.find(piece => piece.position === "RB"));
      if (P.gain(wants, change.lineup, change.prime, least, Boolean(P.hurtOf(into))) === null) return no("gain");
      if (tooOld(team, fresh)) return no("past", fresh.find(piece => piece.past));
      if (least > 0) {
        const unknown = fresh.find(piece => !isPlayed(piece) && !(wants !== "now" && P.inPrime(piece)));
        if (unknown) return no("unknown", unknown);
        const spare = idle(team, wants, out, fresh.filter(isPlayed), before.get(team) + change.lineup, least);
        if (spare) return no("idle", spare);
      }
      return { ...change, why: null, piece: null };
    }
    // Neither today's lineup nor the future gets noticeably worse.
    const steady = change => change.lineup >= -P.LINEUP_GAIN && change.prime >= -P.PRIME_GAIN;
    const result = evaluate(offer, config), my = judge(mine, goal, ...offer);
    const good = result.level === "fair" || result.favors === 0;
    // Much more value than I give is worth taking, whatever my goal, if it costs nothing else.
    const take = good && (!my.why || result.level !== "fair" && steady(my));
    const answered = { asked, result, mine: my };
    if (take) return { ...answered, answer: "take", counters: [] };

    // A counter helps their goal, or costs them little now and later. As much as their own
    // offer would cost them is fine as well.
    const cost = judge(theirs, theirGoal, offer[1], offer[0], -Infinity, asked);
    const theirsFine = (out, into) => {
      const helped = judge(theirs, theirGoal, out, into, 1, asked);
      if (!helped.why) return helped;
      const change = judge(theirs, theirGoal, out, into, -1, asked);
      if (change.why && change.why !== "gain") return null;
      return steady(change) || change.lineup >= cost.lineup && change.prime >= cost.prime ? change : null;
    };
    const pool = (team, most) => team.pieces.filter(piece => !piece.keep && known(piece) && piece.points >= P.MIN_PIECE && piece.points <= most);
    const pools = [pool(mine, asked.points * EXTRA), pool(theirs, Infinity)], most = offer.map(side => Math.max(PIECES, side.length));
    const seen = new Set([keyOf(offer)]), found = [];
    let last = [offer];
    for (let changes = 1; changes <= CHANGES; changes++) {
      const next = [];
      for (const from of last) for (const sides of edits(from, pools, most)) {
        if (!sides[0].includes(asked)) continue;
        const key = keyOf(sides);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(sides);
        const [out, into] = sides, twin = piece => piece.position === "PICK" && into.some(other => other.position === "PICK" && other.points === piece.points);
        if (out.some(twin)) continue;
        const price = evaluate(sides, config);
        if (price.level !== "fair") continue;
        let change = judge(mine, goal, out, into);
        const helps = !change.why;
        if (!helps) change = judge(mine, goal, out, into, LITTLE);
        // Picks for picks that change little are no answer to anything.
        if (change.why || !helps && (!steady(change) || sides.flat().every(piece => piece.position === "PICK"))) continue;
        const their = theirsFine(into, out);
        if (!their) continue;
        const worth = (wants, { lineup, prime }) => wants === "now" ? lineup / P.LINEUP_GAIN : wants === "build" ? prime / P.PRIME_GAIN : Math.max(lineup / P.LINEUP_GAIN, prime / P.PRIME_GAIN);
        found.push({ sends: out, gets: into, changes, helps, lineup: change.lineup, prime: change.prime, theirLineup: their.lineup, theirPrime: their.prime,
          score: worth(goal, change) + worth(theirGoal, their) });
      }
      last = next;
    }
    found.sort((a, b) => Number(b.helps) - Number(a.helps) || a.changes - b.changes || b.score - a.score || keyOf([a.sends, a.gets]).localeCompare(keyOf([b.sends, b.gets])));
    // Different counters: none adds a piece that one before it added.
    const counters = [], used = new Set(offer.flat().map(piece => piece.key)), added = new Set();
    for (const counter of found) {
      const fresh = [...counter.sends, ...counter.gets].map(piece => piece.key).filter(key => !used.has(key));
      if (fresh.some(key => added.has(key))) continue;
      fresh.forEach(key => added.add(key));
      counters.push(counter);
      if (counters.length === COUNTERS) break;
    }
    return { ...answered, answer: counters.length ? "counter" : "pass", counters };
  }

  const api = { CHANGES, COUNTERS, PIECES, LITTLE, EXTRA, answer };
  if (node) module.exports = api;
  else root.SCCTradeAnswer = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
