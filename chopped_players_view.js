"use strict";

// Players and Rivals (CHOPPED.3), Beta: two more parts of an open Chopped league, for the
// usernames of best_deals.js, while my team is in it. Players: everybody without a team who
// helps my lineup, with the price to expect and what to bid. Rivals: who can outbid me, where
// they are thin and how they bid in this league. Only this league is read, nothing of their
// other leagues. The rules are in chopped_prices.js. Loads after chopped_week_view.js and
// before chopped_view.js, which calls it.

const CHOPPED_OFFERS = 6, CHOPPED_LOOK = 14;   // shown first; looked at for each position
const choppedBeta = (row, about) => dealsAllowed() && choppedFaab(row) && Boolean(about && !about.why);

// A player with what he should score a week from now on, or null when nobody would bid on him
// or it can't be told.
function choppedValue(id, item, week) {
  const info = playerInfo(id), position = [info.position,...info.eligible].find(place => CHOPPED_SCORED.includes(place));
  if (!position) return null;
  // Out this week only may be back; on injured reserve and the like he is no help.
  const away = choppedOut(id);
  if (away && !/^out$/i.test(info.injury)) return null;
  const {points,unknown} = choppedPoints(id,item);
  if (unknown) return null;
  const bye = choppedByes?.get(normalizeTeam(info.team)) === week;
  return {id,position,eligible:info.eligible,bye,now:points,value:globalThis.SCCChoppedPrices.value({projection:points,average:seasonPprRanks.get(id)?.ppg ?? null,bye})};
}

// Worked out once for each choppedWeek(): every team's lineup by those values, and the offers.
function choppedMarket(row, found) {
  if (found.market?.byes === choppedByes && found.market.ranks === seasonPprRanks) return found.market;
  const {item,league,mine,budget} = row, {week,rows} = found, ball = globalThis.SCCBestBall, slots = ball.lineupSlots(league), taken = new Set();
  const teams = rows.map(({id,team}) => {
    const players = (team.players || []).map(String).map(player => { taken.add(player); return choppedValue(player,item,week); }).filter(Boolean).map(player => ({id:player.id,eligible:player.eligible,points:player.value}));
    const total = more => ball.bestLineup(slots,more ? [...players,more] : players).total;
    return {id,team,total,base:total(null)};
  });
  const free = [...new Set([...currentProjectionStats.keys(),...seasonPprRanks.keys()])].filter(id => !taken.has(id)).map(id => choppedValue(id,item,week)).filter(player => player && player.value >= 5);
  const list = CHOPPED_SCORED.flatMap(position => free.filter(player => player.position === position).sort((a,b) => b.value - a.value).slice(0,CHOPPED_LOOK)).map(player => ({...player,
    add:Object.fromEntries(teams.map(team => [team.id,Math.round(10 * (team.total({id:player.id,eligible:player.eligible,points:player.value}) - team.base)) / 10]))}));
  const money = Object.fromEntries(teams.map(({id,team}) => [id,row.leftOf(team) / budget])), left = found.left;
  const offers = globalThis.SCCChoppedPrices.offers(list,money,Number(mine.roster_id),{week,budget,minimum:Number(league.settings?.waiver_bid_min) || 0,
    superflex:slots.includes("SUPER_FLEX") || slots.filter(slot => slot === "QB").length > 1,all:["push","final"].includes(globalThis.SCCChoppedOdds.phase(left,found.chops,false))});
  return found.market = {byes:choppedByes,ranks:seasonPprRanks,teams,offers};
}

// My danger with this player in my lineup this week.
function choppedDangerWith(row, found, player) {
  const ball = globalThis.SCCBestBall, players = (row.mine.players || []).map(String).map(id => ({id,eligible:playerInfo(id).eligible,...choppedPoints(id,row.item)}));
  const points = ball.bestLineup(ball.lineupSlots(row.league),[...players,{id:player.id,eligible:player.eligible,points:player.now}]).total;
  return globalThis.SCCChoppedOdds.week(found.rows.map(team => ({id:team.id,points:team === found.mine ? points : team.points})),found.mine.id,found.chops)?.mine.risk ?? null;
}

function choppedByeWords(player, week) {
  const bye = choppedByes?.get(normalizeTeam(playerInfo(player.id).team));
  return !bye ? "" : bye < week ? "Bye passed. " : bye === week ? "On bye this week. " : `Bye in week ${bye}. `;
}

const choppedBadge = (host, position) => append(host,"span",position,`exposure-position pos-${position.toLowerCase()}`);

function drawChoppedPlayers(host, row, entry) {
  const found = choppedWeek(row), {week} = found;
  if (week < 2) return append(host,"p","Players show from week 2 on, after the first chop.","status");
  const market = choppedMarket(row,found), {offers} = market, forecast = found.final ? null : choppedForecast(row,entry,found,market), have = row.leftOf(row.mine), state = choppedState, key = `${row.id}-offers`;
  const list = offers.filter(offer => offer.mine >= 1).sort((a,b) => (found.final ? 0 : (a.advice === "dear") - (b.advice === "dear")) || b.mine - a.mine);
  append(host,"p",`Players without a team who help your lineup, for the next waivers. You have ${choppedMoney(have)}.`,"partner-note");
  if (!list.length) return append(host,"p","Nobody without a team would improve your lineup.","status");
  const rival = found.final ? Math.max(0,row.leftOf(found.rows.find(team => team !== found.mine).team)) : 0, sure = Math.min(have,Math.max(rival + 1,Number(row.league.settings?.waiver_bid_min) || 0));
  const cards = append(host,"ul","","chopped-bids"), whole = state.shown.has(key);
  for (const offer of whole ? list : list.slice(0,CHOPPED_OFFERS)) {
    const line = append(cards,"li"), top = append(line,"div","","chopped-top"), card = append(line,"p","","partner-note chopped-deal");
    choppedBadge(top,offer.position);
    append(top,"strong",playerInfo(offer.id).name);
    append(top,"b",`+${offer.mine.toFixed(1)} a week`);
    if (found.final) append(card,"strong",have <= 0 ? "You have no money left." : sure > rival ? `Bid ${choppedMoney(sure)}: your rival can't top it.` : `Bid all ${choppedMoney(have)}. Your rival has ${choppedMoney(rival)}.`);
    else {
      const says = {worth:`Worth it: bid ${choppedMoney(offer.bid)}.`,limit:`Bid up to ${choppedMoney(offer.bid)}, not more.`,dear:"Too expensive for you."}[offer.advice];
      append(card,"strong",says,offer.advice === "worth" ? "is-good" : offer.advice === "limit" ? "is-over" : "");
      card.append(` Likely price ${offer.low === offer.high ? choppedMoney(offer.low) : `${choppedMoney(offer.low)} to ${choppedMoney(offer.high)}`}${offer.advice === "limit" ? "" : `, worth ${choppedMoney(offer.worth)} to you`}.`);
    }
    const chopped = entry.played?.dropped.get(offer.id) && entry.played.dropped.get(offer.id) === [...entry.played.chops.values()].at(-1);
    append(line,"p",`${chopped ? "From the chopped team. " : ""}${choppedByeWords(offer,week)}${offer.rivals ? `Helps ${plural(offer.rivals,"other team")} too.` : "Helps no other team much."}`,"partner-note");
    const against = forecast && offer.low >= .08 * row.budget ? forecast.names(offer) : [];
    if (against.length) append(line,"p",`Most likely against you: ${against.map(id => choppedName(row,entry,id)).join(", ")}.`,"partner-note");
    if (found.danger && offer.now > 0) {
      const risk = choppedDangerWith(row,found,offer);
      if (risk !== null && found.mine.risk - risk >= .01) append(line,"p",`Your danger this week: ${choppedPercent(found.mine.risk)} → ${choppedPercent(risk)}`,"partner-note is-mine");
    }
  }
  if (!whole && list.length > CHOPPED_OFFERS) tradeButton(host,`Show all ${list.length}`,`chopped-${key}-all`,"rankings-more",() => toggleChopped(state.shown,key));
  append(host,"p",found.final ? "Points a week are this week's projection and points a game so far." : `The higher price wins about 3 of 4 times. Worth: 10% of the budget for 2.5 points a week${row.rosters.length === 18 ? "" : "; prices come from leagues of 18 teams"}. Each bid is for one player; together they can't be more than you have.`,"partner-note chopped-small");
}

function drawChoppedRivals(host, row, entry) {
  const found = choppedWeek(row), {week} = found, market = choppedMarket(row,found), {teams,offers} = market, forecast = choppedForecast(row,entry,found,market), prices = globalThis.SCCChoppedPrices, mine = Number(row.mine.roster_id), have = row.leftOf(row.mine);
  const rivals = teams.filter(team => team.id !== mine).map(team => ({...team,money:Math.max(0,row.leftOf(team.team))})).sort((a,b) => (forecast ? forecast.of(b.id).score - forecast.of(a.id).score : 0) || b.money - a.money || a.id - b.id), richer = rivals.filter(team => team.money > have).length, even = rivals.filter(team => team.money === have).length;
  append(host,"p",richer ? `${plural(richer,"team")} can outbid you. You have ${choppedMoney(have)}.` : `Nobody can outbid your ${choppedMoney(have)}${even ? `, but ${plural(even,"team")} can match it` : ""}.`,"partner-note");
  const cards = append(host,"ul","","chopped-bids");
  for (const team of rivals) {
    const line = append(cards,"li"), top = append(line,"div","","chopped-top"), thin = prices.thin(more => team.total(more && {id:"new",eligible:[more.position],points:more.points}));
    append(top,"strong",choppedName(row,entry,team.id));
    append(top,"b",choppedMoney(team.money));
    if (forecast) append(line,"p",choppedForecastWords(row,forecast.of(team.id)),"partner-note is-mine");
    if (thin.length) {
      const needs = append(line,"p","Thin at ","partner-note chopped-needs");
      for (const position of thin) choppedBadge(needs,position);
    }
    // Only players this team gains more from than nearly all others; the best help everybody.
    const fits = team.money > 0 ? offers.filter(offer => offer.add[team.id] >= 3 && teams.filter(other => offer.add[other.id] > offer.add[team.id]).length < 3).sort((a,b) => b.add[team.id] - a.add[team.id]).slice(0,2) : [];
    if (fits.length) append(line,"p",`Gains a lot from ${fits.map(offer => `${choppedPlayer(offer.id).brief} (+${offer.add[team.id].toFixed(1)})`.replaceAll(" ","\u00a0")).join(" and ")}.`,"partner-note");
    if (entry.status !== "ready" || week < 3) continue;
    const habit = prices.habit(entry.played,team.id,{week,budget:row.budget}), rate = habit.bids / habit.weeks;
    append(line,"p",habit.bids ? `${rate < .95 ? "Bids on a player in some weeks" : `Bids on ${rate.toFixed(1).replace(/\.0$/,"")} players a week`}, highest ${choppedMoney(habit.most)}${habit.round >= .6 ? ", mostly round numbers" : ""}.` : "No real bid yet.","partner-note");
  }
  append(host,"p",entry.status === "failed" ? "Their bids are unavailable right now." : entry.status === "loading" ? "Reading their bids…" : "Bids are those of this league this season, from 1% of the budget on.","partner-note chopped-small");
  drawChoppedLock(host,week);
}
