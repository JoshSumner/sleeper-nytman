"use strict";

// Pick history (PICK-HISTORY.1): what past rookie picks turned into, and a price
// for every slot from 1.01 to 4.12. Pure functions so Node tests can run them.
// rookie_draft_history.json is collected once a year (collect_rookie_drafts.py);
// today's values come from player_market_values.json, so results stay current.
(function (root) {
  const TEAMS = 12, ROUNDS = 4, SLOTS = TEAMS * ROUNDS;
  const POSITIONS = ["QB", "RB", "WR", "TE"];
  const SAME = .15;          // within 15% of the slot's price is "about the same"
  const LIST_SHARE = .08;    // gainers and busts: taken there in 8% of a year's drafts
  const LIST_SHOWN = 4;
  const RESULTS = ["more", "same", "less", "none"];
  const WORTH = ["top", "1", "2", "3", "4", "none"];

  const slotName = index => `${Math.floor(index / TEAMS) + 1}.${String(index % TEAMS + 1).padStart(2, "0")}`;

  function validHistory(data) {
    return data?.schemaVersion === 1 && data.teams === TEAMS && data.players && typeof data.players === "object" &&
      Array.isArray(data.curve?.values) && data.curve.values.length === SLOTS &&
      data.curve.values.every((value, i, all) => value > 0 && (!i || value <= all[i - 1])) &&
      Array.isArray(data.classes) && data.classes.length > 0 && data.classes.every(item =>
        Number.isInteger(item?.season) && item.drafts > 0 && Array.isArray(item.slots) && item.slots.length === SLOTS &&
        item.slots.every(slot => slot && Object.entries(slot).every(([id, count]) => count > 0 && Array.isArray(data.players[id]))));
  }

  // Classes that have played a season: counted from mid-February of the next year.
  function finishedClasses(data, now) {
    return data.classes.filter(item => now >= Date.UTC(item.season + 1, 1, 15));
  }

  // The next draft whose four rounds all have a value today.
  function pricedSeason(values) {
    const prices = new Map();
    for (const [id, value] of values) {
      const match = /^(\d{4}) R([1-4])(?: (early|mid|late))?$/.exec(id);
      if (!match) continue;
      const season = Number(match[1]), rounds = prices.get(season) || prices.set(season, {}).get(season);
      (rounds[match[2]] ||= []).push(value);
    }
    const season = [...prices.keys()].sort((a, b) => a - b).find(key => [1, 2, 3, 4].every(round => prices.get(key)[round]));
    if (!season) return null;
    return { season, rounds: [1, 2, 3, 4].map(round => {
      const list = prices.get(season)[round];
      return list.reduce((sum, value) => sum + value, 0) / list.length;
    }) };
  }

  // Price of each slot if the pick lands there: the springs' curve, moved to
  // today's price of each round. Null when a round has no price today.
  function slotPrices(data, values) {
    const priced = pricedSeason(values);
    if (!priced) return null;
    let last = Infinity;
    const prices = data.curve.values.map((value, i) => {
      const round = Math.floor(i / TEAMS), part = data.curve.values.slice(round * TEAMS, (round + 1) * TEAMS);
      last = Math.min(last, Math.round(value * priced.rounds[round] * TEAMS / part.reduce((sum, item) => sum + item, 0)));
      return last;
    });
    return { season: priced.season, prices };
  }

  // Sleeper lists a few players (Travis Hunter) at a position without market
  // values. Theirs is unknown, not zero, so they are left out.
  const known = (data, id) => POSITIONS.includes(data.players[id][1]);

  function resultOf(value, price) {
    return !value ? "none" : value > price * (1 + SAME) ? "more" : value < price * (1 - SAME) ? "less" : "same";
  }

  // The best pick the value still buys today.
  function worthOf(value, prices) {
    if (!value) return "none";
    if (value > prices[0]) return "top";
    const round = [1, 2, 3, 4].find(item => value >= prices[item * TEAMS - 1]);
    return round ? String(round) : "none";
  }

  const zero = keys => Object.fromEntries(keys.map(key => [key, 0]));

  // Each class counts the same, however many drafts it has: recent classes have
  // the most drafts and the least time to fade.
  function yearShares(years, keys) {
    const used = years.map(counts => ({ counts, total: keys.reduce((sum, key) => sum + counts[key], 0) })).filter(year => year.total);
    return Object.fromEntries(keys.map(key =>
      [key, used.length ? used.reduce((sum, year) => sum + year.counts[key] / year.total, 0) / used.length : 0]));
  }

  // One slot: percentages with every class counted the same, and the biggest gainers and busts.
  function slotHistory(data, values, prices, index, now) {
    const price = prices[index], years = [], players = [];
    let picks = 0;
    for (const item of finishedClasses(data, now)) {
      const counts = zero(RESULTS);
      years.push(counts);
      for (const [id, count] of Object.entries(item.slots[index])) {
        if (!known(data, id)) continue;
        const value = values.get(id) ?? null, result = resultOf(value, price);
        counts[result] += count;
        picks += count;
        players.push({ id, name: data.players[id][0], position: data.players[id][1], season: item.season,
          value, share: count / item.drafts, change: value ? value / price - 1 : null, result });
      }
    }
    const listed = players.filter(player => player.share >= LIST_SHARE);
    return {
      slot: slotName(index), price, picks, players: players.length, shares: yearShares(years, RESULTS),
      gainers: listed.filter(player => player.result === "more").sort((a, b) => b.value - a.value || b.share - a.share).slice(0, LIST_SHOWN),
      busts: listed.filter(player => player.result === "less" || player.result === "none")
        .sort((a, b) => (a.value || 0) - (b.value || 0) || b.share - a.share).slice(0, LIST_SHOWN)
    };
  }

  // The Sankey: for each round drafted, the share now worth each kind of pick.
  function roundFlows(data, values, prices, now) {
    return Array.from({ length: ROUNDS }, (_, round) => {
      const years = [];
      let picks = 0;
      for (const item of finishedClasses(data, now)) {
        const counts = zero(WORTH);
        years.push(counts);
        for (const slot of item.slots.slice(round * TEAMS, (round + 1) * TEAMS)) {
          for (const [id, count] of Object.entries(slot)) {
            if (!known(data, id)) continue;
            counts[worthOf(values.get(id), prices)] += count;
            picks += count;
          }
        }
      }
      return { round: round + 1, picks, shares: yearShares(years, WORTH) };
    });
  }

  // Where a player went as a rookie: his average slot, or null when he was taken
  // in fewer than half of his class's drafts or his class is not covered.
  function draftOrigin(data, id) {
    for (const item of data.classes) {
      let count = 0, sum = 0;
      item.slots.forEach((slot, i) => { if (slot[id]) { count += slot[id]; sum += slot[id] * i; } });
      if (count) {
        const share = count / item.drafts;
        return { season: item.season, share, slot: share >= .5 ? slotName(Math.round(sum / count)) : null };
      }
    }
    return null;
  }

  const slotIndex = name => { const [round, slot] = name.split(".").map(Number); return (round - 1) * TEAMS + slot - 1; };

  // The pick a slot trades as until the draft order is known.
  function genericPick(season, index, has) {
    const round = `${season} R${Math.floor(index / TEAMS) + 1}`, third = ["early", "mid", "late"][Math.floor(index % TEAMS / 4)];
    return [`${round} ${third}`, round, `${round} mid`, `${round} late`, `${round} early`].find(has) || null;
  }

  // The market list with the next draft's generic picks replaced by its 48 slots.
  // A slot sits in the tier of the last row worth at least as much. Unchanged
  // when a round has no price today.
  function withSlots(data, rows, now, above = value => value) {
    const values = new Map(rows.map(row => [row.id, row.value])), priced = slotPrices(data, values);
    if (!priced) return { rows, prices: null, season: null };
    const ranked = [...rows].sort((a, b) => b.value - a.value), byId = new Map(rows.map(row => [row.id, row]));
    const generic = new RegExp(`^${priced.season} R[1-4]( |$)`);
    const slots = priced.prices.map((value, index) => ({
      id: `slot ${slotName(index)}`, name: `${priced.season} ${slotName(index)}`, position: "PICK", team: null, age: null, rookie: false,
      value, points: above(value), tier: ranked.filter(row => row.value >= value).pop()?.tier ?? ranked[0].tier,
      trend: null, move: null, busy: false, slot: index, parent: byId.get(genericPick(priced.season, index, id => byId.has(id))) || null,
      shares: slotHistory(data, values, priced.prices, index, now).shares
    }));
    return { ...priced, rows: [...rows.filter(row => !generic.test(row.id)), ...slots].sort((a, b) => b.value - a.value) };
  }

  // VALUE-CHART.1: `points` are the 48 slot prices above waiver level, best first.

  // The slot whose price today is closest to a value; null for nothing to compare.
  function closestSlot(points, value) {
    const known = points.map((price, index) => ({ price, index })).filter(slot => slot.price > 0);
    if (!(value > 0) || !known.length) return null;
    return slotName(known.reduce((best, slot) => Math.abs(slot.price - value) < Math.abs(best.price - value) ? slot : best).index);
  }

  // The pick lines on a value chart: the slot he was drafted at, and the same slot
  // in whichever other round is closest to his value today. Without a slot, the
  // closest first pick of a round. A pick too cheap to tell from zero is left out.
  const LEAST_PRICE = 10;
  function referenceSlots(points, slot, value) {
    const line = index => ({ slot: slotName(index), value: points[index] });
    const own = slot ? slotIndex(slot) : null, column = own === null ? 0 : own % TEAMS;
    const others = Array.from({ length: SLOTS / TEAMS }, (_, round) => round * TEAMS + column)
      .filter(index => index !== own && points[index] >= LEAST_PRICE)
      .sort((a, b) => Math.abs(points[a] - value) - Math.abs(points[b] - value) || a - b);
    return { own: own === null ? null : line(own), other: others.length ? line(others[0]) : null };
  }

  // What each round's picks cost, from its first pick down to the next round's.
  function roundBands(points) {
    return [
      { name: "1st round", top: points[0], bottom: points[TEAMS - 1] },
      { name: "2nd round", top: points[TEAMS - 1], bottom: points[2 * TEAMS - 1] },
      { name: "3rd and 4th", top: points[2 * TEAMS - 1], bottom: 0 }
    ];
  }

  const api = { closestSlot, referenceSlots, roundBands, SLOTS, RESULTS, WORTH, slotName, slotIndex, withSlots, validHistory, finishedClasses, slotPrices, slotHistory, roundFlows, draftOrigin };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCPickHistory = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
