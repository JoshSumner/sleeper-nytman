"use strict";

// CLOSE-CALLS.1: draws what close_calls.js finds in the Lineup Suggestions league cards.
// Uses the helpers of app.js and the bars of the player card.

// The lineup once every suggestion is followed, so a close call never argues with one.
function suggestedLineup(item, suggestions) {
  const slots = reviewedSlots(item).map(slot => ({...slot}));
  const seat = (index,id) => { const slot = slots.find(entry => entry.index === index); if (slot) slot.id = String(id); };
  for (const suggestion of suggestions) {
    if (!suggestion.incomingPlayerId) continue;
    for (const move of suggestion.moves || []) seat(move.toIndex,move.id);
    seat(suggestion.entrySlotIndex ?? suggestion.lineupSlotIndex,suggestion.incomingPlayerId);
  }
  return slots;
}

function buildCloseCalls(item, suggestions) {
  if (!currentDataReady || !playerDatabase || !item.myRoster) return [];
  const ids = value => (value || []).map(String), lineup = suggestedLineup(item,suggestions);
  // A starter a suggestion benches is an option like the others.
  const skip = new Set([...ids(item.myRoster.reserve),...ids(item.myRoster.taxi),...lineup.map(slot => slot.id)]);
  const open = id => isVerifiedLineupReplacement(id) && Number.isFinite(projectedPoints(id,item));
  return globalThis.SCCCloseCalls.find({
    slots:lineup.filter(slot => slot.id && slot.id !== "0" && open(slot.id)).map(slot => ({...slot,points:projectedPoints(slot.id,item)})),
    bench:[...new Set(ids(item.myRoster.players))].filter(id => !skip.has(id) && open(id)).map(id => ({id,points:projectedPoints(id,item)})),
    eligible:eligibleFor
  });
}

// players: {id, label, start, points, note}. Each with his projection and a bar.
function appendStartChances(parent, players, item) {
  const {chances,NAMES} = globalThis.SCCCloseCalls;
  const host = append(parent,"div","","start-chances");
  for (const {id,label,start,points,note} of players) {
    const player = playerInfo(id), row = append(host,"div","","start-chance"), head = append(row,"div","","start-chance-head"), line = append(head,"div","","start-chance-line");
    append(line,"small",label,start ? "green" : "");
    append(line,"strong",player.name);
    append(line,"span",[player.position,player.team,note].filter(Boolean).join(" · "),"start-chance-meta");
    if (injuryPriority(player.injury) === "questionable") append(line,"span","Q","tag orange").setAttribute("aria-label","Questionable");
    append(head,"b",`${formatPoints(points)}${estimateTag(id,item)}`,"start-chance-points").setAttribute("aria-label",`${formatPoints(points)} projected points${estimateTag(id,item)}`);
    const shares = chances(player.position,points);
    if (shares) appendShareBar(row,shares,NAMES,`${player.name}, chances`,{unit:"",least:.01});
  }
  appendShareKey(host,NAMES);
}

function appendCloseCalls(section, calls, item) {
  append(section,"h4","Close calls");
  append(section,"p","Within 2 projected points of a starter. The bars show what players projected like them scored in 2025 and 2026.","suggestion-note");
  for (const call of calls) {
    const group = append(section,"div","","close-call");
    append(group,"div",displayPosition(call.slot),"close-call-slot");
    appendStartChances(group,[
      {id:call.id,label:"START",start:true,points:call.points},
      ...call.options.map(({id,points,steps}) => ({id,label:"BENCH",points,note:steps > 1 ? `${steps} moves` : ""}))
    ],item);
  }
}

const closeCallCount = count => `${count} close ${count === 1 ? "call" : "calls"}`;

// Drawn when a league card opens, so a page of closed cards stays quick.
function drawWhenOpen(card, draw) {
  let drawn = false;
  const run = () => { if (card.open && !drawn) { drawn = true; draw(); } };
  card.addEventListener("toggle",run);
  run();
}
