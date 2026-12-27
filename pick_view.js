"use strict";

// PICK-SCREENS.1: what past rookie picks turned into (Players > Market > Picks),
// the card of a slot, and the value chart on every player card. The math is in
// pick_history.js and value_history.js. It runs after app.js and uses its
// market files, state and helpers.

const PICK_RESULTS = {more:"Worth more",same:"About the same",less:"Worth less",none:"No value"};
const PICK_ROUNDS = ["1st","2nd","3rd","4th"];
const PICK_WORTH = {top:"More than 1.01","1":"A 1st","2":"A 2nd","3":"A 3rd","4":"A 4th",none:"Below a 4th"};
// Best first; an object would put the number-like keys ahead of "top".
const PICK_WORTH_ORDER = ["top","1","2","3","4","none"];
// arriving: opened from Dynasty Draft Picks and not on screen yet.
const pickFlowsState = {open:false,round:0,arriving:false};
let pickMarketCache = null;

const pickPercent = share => share > 0 && share < .01 ? "under 1%" : `${Math.round(share * 100)}%`;

function pickSharesLabel(shares) {
  return Object.entries(PICK_RESULTS).map(([key,label]) => `${pickPercent(shares[key])} ${label.toLowerCase()}`).join(", ");
}

function loadPickHistory() {
  return loadMarketFile("picks","./rookie_draft_history.json",globalThis.SCCPickHistory.validHistory);
}

function loadValueHistory() {
  return loadMarketFile("history","./player_value_history.jsonl",globalThis.SCCValueHistory.valid,async file => {
    const response = await fetch(file,{cache:"no-store"});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return globalThis.SCCValueHistory.parse(await response.text());
  });
}

// Slot prices follow the values on screen, so they change with the period.
function pickMarket(assets, period) {
  const data = marketFiles.picks.data;
  if (pickMarketCache?.period !== period || pickMarketCache.data !== data) {
    pickMarketCache = {period,data,...globalThis.SCCPickHistory.withSlots(data,assets,Date.now(),marketPoints),
      values:new Map(assets.map(row => [row.id,row.value]))};
  }
  return pickMarketCache;
}

function svgNode(host, tag, attributes, content = "") {
  const node = document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [name,value] of Object.entries(attributes)) node.setAttribute(name,String(value));
  if (content) node.textContent = content;
  host.append(node);
  return node;
}

function appendPickBar(host, shares) {
  const bar = append(host,"span","","pick-bar");
  bar.setAttribute("aria-hidden","true");
  for (const key of Object.keys(PICK_RESULTS)) {
    if (shares[key]) append(bar,"span","",`pick-${key}`).style.flexGrow = String(shares[key]);
  }
}

function appendPickStats(host, shares, labels = PICK_RESULTS) {
  const grid = append(host,"div","","pick-stats");
  for (const [key,label] of Object.entries(labels)) {
    const box = append(grid,"div");
    append(box,"strong",pickPercent(shares[key]));
    const text = append(box,"span");
    append(text,"i","",`pick-${key}`).setAttribute("aria-hidden","true");
    text.append(label);
  }
}

// ---- One slot ----

function pickClasses(data) {
  const seasons = globalThis.SCCPickHistory.finishedClasses(data,Date.now()).map(item => item.season);
  return `${seasons[0]}–${seasons[seasons.length - 1]}`;
}

function appendPickHistory(card, row, priced) {
  const data = marketFiles.picks.data, number = value => value.toLocaleString("en-US");
  const slot = globalThis.SCCPickHistory.slotHistory(data,priced.values,priced.prices,row.slot,Date.now());
  const section = append(card,"section","","pick-history");
  append(section,"h4",`What a ${slot.slot} turned into`);
  append(section,"p",`${number(slot.picks)} real picks, ${number(slot.players)} different players, ${pickClasses(data)}. Worth today, against ${marketPointsText(marketPoints(slot.price)).toLowerCase()} for a ${priced.season} ${slot.slot}.`,"pick-note");
  appendPickStats(section,slot.shares);
  for (const [title,players,tone] of [["Biggest gainers",slot.gainers,"market-up"],["Biggest busts",slot.busts,"market-down"]]) {
    append(section,"h5",title);
    if (!players.length) append(section,"p","None taken here often enough to list.","pick-note");
    for (const player of players) {
      const line = append(section,"div","","pick-player");
      const name = append(line,"span");
      append(name,"strong",player.name);
      append(name,"small",`${player.position} · ${player.season} · here in ${pickPercent(player.share)} of drafts`);
      const points = player.value === null ? null : marketPoints(player.value);
      append(line,"b",points === null ? "–" : marketPointsText(points),points === 0 ? "market-waiver" : "");
      const gap = points === null ? null : points - marketPoints(slot.price);
      append(line,"span",gap === null ? "No value" : gap ? `${gap > 0 ? "+" : "−"}${Math.abs(gap)}` : "Same",tone);
    }
  }
  append(section,"p",`About the same = within ${Math.round(slot.price * .15)} points of the slot's price. Every draft year counts the same. No value = traded too rarely lately. Lists show players taken at this exact slot in at least 8% of a year's drafts.`,"pick-note");
}

// ---- The Sankey ----

function pickResultOf(round, worth) {
  if (worth === "none") return "none";
  if (worth === "top" || Number(worth) < round) return "more";
  return Number(worth) === round ? "same" : "less";
}

function drawPickFlows(host, flows, round) {
  const width = 358, height = 440, gap = 30, outGap = 24, keys = PICK_WORTH_ORDER;
  const leftHeight = (height - 3 * gap) / 4, scale = (height - 5 * outGap) / 4;
  const chosen = round ? [flows[round - 1]] : flows;
  const share = key => chosen.reduce((sum,flow) => sum + flow.shares[key],0) / chosen.length;
  const out = keys.map(key => flows.reduce((sum,flow) => sum + flow.shares[key],0) * scale);
  const svg = svgNode(host,"svg",{viewBox:`0 -12 ${width} ${height + 24}`,class:"pick-flows",role:"img",
    "aria-label":flows.map(flow => `Drafted in the ${PICK_ROUNDS[flow.round - 1]} round, worth today: ` +
      keys.map(key => `${PICK_WORTH[key].toLowerCase()} ${pickPercent(flow.shares[key])}`).join(", ")).join(". ")});
  const tops = [];
  out.reduce((at,size,i) => { tops[i] = at; return at + size + outGap; },0);
  const fill = [...tops], bands = [];
  for (const flow of flows) {
    let left = (flow.round - 1) * (leftHeight + gap);
    keys.forEach((key,i) => {
      if (!flow.shares[key]) return;
      const h1 = flow.shares[key] * leftHeight, h2 = flow.shares[key] * scale, a = left, b = fill[i];
      left += h1;
      fill[i] += h2;
      bands.push({flow,key,on:!round || flow.round === round,
        d:`M48 ${a}C140 ${a} 150 ${b} 240 ${b}V${b + h2}C150 ${b + h2} 140 ${a + h1} 48 ${a + h1}Z`});
    });
  }
  // The chosen round is drawn last, over the faded ones.
  for (const band of bands.sort((a,b) => a.on - b.on)) {
    const path = svgNode(svg,"path",{d:band.d,class:`pick-${pickResultOf(band.flow.round,band.key)}${band.on ? "" : " pick-off"}`});
    svgNode(path,"title",{},`${PICK_ROUNDS[band.flow.round - 1]} round to ${PICK_WORTH[band.key].toLowerCase()}: ${pickPercent(band.flow.shares[band.key])}`);
  }
  for (const flow of flows) {
    const y = (flow.round - 1) * (leftHeight + gap);
    svgNode(svg,"rect",{x:42,y,width:6,height:leftHeight,rx:2,class:"pick-node"});
    svgNode(svg,"text",{x:0,y:y + leftHeight / 2 + 4,class:"pick-node-name"},PICK_ROUNDS[flow.round - 1]);
  }
  keys.forEach((key,i) => {
    const middle = tops[i] + out[i] / 2;
    svgNode(svg,"rect",{x:240,y:tops[i],width:6,height:Math.max(2,out[i]),rx:2,class:"pick-node"});
    svgNode(svg,"text",{x:252,y:middle - 1,class:"pick-node-name"},PICK_WORTH[key]);
    svgNode(svg,"text",{x:252,y:middle + 14,class:"pick-node-share"},pickPercent(share(key)));
  });
  const totals = {more:0,same:0,less:0,none:0};
  for (const flow of chosen) for (const key of keys) totals[pickResultOf(flow.round,key)] += flow.shares[key] / chosen.length;
  return totals;
}

// A small Sankey, so the button says there is a chart behind it.
function prependFlowIcon(button) {
  const icon = svgNode(button,"svg",{viewBox:"0 0 24 24","aria-hidden":"true"});
  svgNode(icon,"path",{d:"M3 4v7M3 15v5M21 4v5M21 13v7M3 6C12 6 12 6 21 6M3 9C12 9 12 15 21 15M3 18C12 18 12 18 21 18"});
  button.prepend(icon);
}

// From Dynasty Draft Picks on Teams: the Market view's picks with the chart open.
function openPickFlows() {
  trackEvent("open_pick_history");
  Object.assign(pickFlowsState,{open:true,arriving:true});
  Object.assign(playersState,CLOSED_PLAYER,{shown:PLAYERS_PAGE,query:"",only:{}});
  $("playerSearch").value = "";
  setPlayersPrefs({view:"market",position:"PICK"});
  playersPainted = null;
  globalThis.SCCNav.selectTab("players",{smooth:false});
  $("exposureSection").focus({preventScroll:true});
  $("exposureSection").scrollIntoView({block:"start"});
  renderPlayers();
}

prependFlowIcon($("pickFlowsLink"));
$("pickFlowsLink").addEventListener("click",openPickFlows);

function appendPickFlows(list, priced) {
  const host = append(list,"section","","pick-panel");
  if (!priced?.prices) {
    const failed = marketFiles.picks.status === "failed";
    append(host,"p",failed ? "Past rookie drafts did not load, so picks are shown without slots."
      : "Prices by slot need a value for all four rounds of the next draft.","pick-note");
    if (failed) appendPlayersButton(host,"Try again","picks-retry",() => { marketFiles.picks.status = ""; });
    return;
  }
  const toggle = appendPlayersButton(host,"What rookie picks turned into","pick-flows",() => {
    pickFlowsState.open = !pickFlowsState.open;
    playersPainted = null;
    if (pickFlowsState.open) trackEvent("open_pick_history");
  });
  toggle.classList.add("pick-toggle");
  prependFlowIcon(toggle);
  if (pickFlowsState.arriving) {
    pickFlowsState.arriving = false;
    // Once the rest of the list is there. Whoever moved on is left alone.
    requestAnimationFrame(() => {
      if (!toggle.isConnected || ![$("exposureSection"),document.body].includes(document.activeElement)) return;
      toggle.focus({preventScroll:true});
      toggle.scrollIntoView({block:"start"});
    });
  }
  toggle.setAttribute("aria-expanded",String(pickFlowsState.open));
  if (!pickFlowsState.open) {
    const legend = append(host,"p","","pick-legend");
    append(legend,"span",`What each slot turned into, ${pickClasses(marketFiles.picks.data)}:`);
    for (const [key,label] of Object.entries(PICK_RESULTS)) {
      const entry = append(legend,"span");
      append(entry,"i","",`pick-${key}`).setAttribute("aria-hidden","true");
      entry.append(label);
    }
    return;
  }
  const data = marketFiles.picks.data;
  append(host,"p",`${pickClasses(data)} rookie drafts. Left: the round a player was drafted in. Right: the ${priced.season} pick that player is worth today.`,"pick-note");
  const rounds = append(host,"div","","rankings-sorts pick-rounds");
  rounds.setAttribute("role","group");
  rounds.setAttribute("aria-label","Round drafted");
  ["All",...PICK_ROUNDS.map(name => `${name}s`)].forEach((label,round) => {
    const button = append(rounds,"button",label);
    button.type = "button";
    button.dataset.focus = `pick-round-${round}`;
    button.setAttribute("aria-pressed",String(round === pickFlowsState.round));
    button.addEventListener("click",() => { pickFlowsState.round = round; playersPainted = null; renderPlayers(); });
  });
  const heads = append(host,"div","","pick-heads");
  append(heads,"span","Drafted");
  append(heads,"span","Worth today");
  const flows = globalThis.SCCPickHistory.roundFlows(data,priced.values,priced.prices,Date.now());
  const totals = drawPickFlows(host,flows,pickFlowsState.round);
  appendPickStats(host,totals,{more:"Rose",same:"Held",less:"Fell",none:"Below a 4th"});
  const drafts = globalThis.SCCPickHistory.finishedClasses(data,Date.now()).reduce((sum,item) => sum + item.drafts,0);
  append(host,"p",`${drafts.toLocaleString("en-US")} 12-team superflex, tight end premium drafts; every draft year counts the same. Rose, held and fell compare rounds. Below a 4th = worth less than 4.12, or traded too rarely for a value.`,"pick-note");
}

// ---- Value over time ----

// Where he was drafted and what he is worth in picks, each in the color of its
// line on the chart, and the round bands. Picks have only the bands.
function appendPickContext(host, row, priced) {
  const file = marketFiles.picks, module = globalThis.SCCPickHistory;
  const origin = file.status === "ready" ? module.draftOrigin(file.data,row.id) : null, prices = priced?.prices?.map(marketPoints);
  const player = row.position !== "PICK";
  const {own,worth} = prices && player ? module.referenceSlots(prices,origin?.slot || null,row.points) : {};
  if (origin?.slot || worth) {
    const box = append(host,"div","","pick-origin"), sentence = append(box,"p");
    // From the drafted slot to today's: up, down or level.
    const from = origin?.slot ? module.slotIndex(origin.slot) : null, to = worth ? module.slotIndex(worth.slot) : null;
    const rise = from === null || to === null ? 0 : Math.sign(from - to), icon = svgNode(box,"svg",{viewBox:"0 0 24 24","aria-hidden":"true"});
    box.prepend(icon);
    svgNode(icon,"path",{d:rise > 0 ? "M8 15.5 17 7M11.5 6.5H17.5V12.5" : rise < 0 ? "M8 8.5 17 17M11.5 17.5H17.5V11.5" : "M9 12H19M15 7.5 19.5 12 15 16.5",class:"pick-worth"});
    svgNode(icon,"circle",{cx:5,cy:rise > 0 ? 18 : rise < 0 ? 6 : 12,r:2.6,class:origin?.slot ? "pick-drafted" : "pick-worth"});
    if (origin?.slot) {
      const drafted = append(sentence,"span","Drafted around ");
      append(drafted,"b",origin.slot,"pick-drafted");
      drafted.append(` in ${origin.season}. `);
    }
    if (worth) {
      // Clearly above the best pick, there is no pick to name.
      const today = append(sentence,"span",row.points > prices[0] * 1.05 ? "Worth more than a " : "Worth about a ");
      append(today,"b",worth.slot,"pick-worth");
      today.append(" today.");
    }
  }
  if (!prices) return {lines:[],bands:[]};
  const same = own && worth && own.slot === worth.slot, best = player && row.points > prices[0] * 1.05;
  // One line when both are the same slot: the drafted one if he is worth more than any pick.
  return {
    lines:[["own",same && !best ? null : own,"Drafted"],["worth",same && best ? null : worth,same ? "Drafted and worth" : best ? "Best pick," : "Worth"]].filter(([,line]) => line)
      .map(([key,line,label]) => ({key,value:line.value,text:`${label} ${line.slot}: ${line.value}`})),
    bands:module.roundBands(prices)
  };
}

const VALUE_BOX = {left:38,right:309,top:20,bottom:176};

function drawPickBands(svg, bands, chart, busy, nameX = VALUE_BOX.left + 5) {
  const {left,right,top,bottom} = VALUE_BOX, y = value => Math.max(top,Math.min(bottom,chart.y(value)));
  bands.forEach((band,i) => {
    const from = y(band.top), to = y(band.bottom);
    if (to - from < 2) return;
    svgNode(svg,"rect",{x:left,y:from,width:right - left,height:to - from,class:`value-band value-band-${i + 1}`});
    if (to - from < 13) return;
    // The name goes where his line and the pick lines leave room at the left edge.
    const room = at => Math.min(...busy.map(other => Math.abs(other - at + 4)));
    const spots = [from + 11];
    while (spots[spots.length - 1] + 4 <= to - 4) spots.push(spots[spots.length - 1] + 4);
    const at = spots.reduce((best,spot) => Math.min(20,room(spot)) > Math.min(20,room(best)) ? spot : best);
    if (room(at) > 8) svgNode(svg,"text",{x:nameX,y:at,class:"value-band-name"},band.name);
  });
}

// The chosen view of the value chart, in days, for every card until the page reloads.
let valueRange = globalThis.SCCValueHistory?.RANGES[0][1];

function appendValueRanges(box, options, days, change) {
  const module = globalThis.SCCValueHistory, host = append(box,"div","","rankings-sorts value-ranges");
  host.setAttribute("role","group");
  host.setAttribute("aria-label","Time shown");
  for (const [label,size] of module.RANGES.filter(([,size]) => options.includes(size))) {
    const button = append(host,"button",label);
    button.type = "button";
    button.setAttribute("aria-pressed",String(size === days));
    button.addEventListener("click",() => { valueRange = size; change(); });
  }
}

function appendValueChart(host, row, priced) {
  const file = marketFiles.history, module = globalThis.SCCValueHistory;
  if (!file.status) void loadValueHistory();
  const box = append(host,"div","","value-chart");
  const picks = appendPickContext(box,row,priced);
  if (file.status !== "ready") {
    append(box,"p",file.status === "failed" ? "The value history did not load." : "Loading value history…","rankings-none");
    if (file.status === "failed") appendPlayersButton(box,"Try again","history-retry",() => { file.status = ""; });
    return;
  }
  const all = module.series(file.data,row.id,globalThis.SCCMarketValues.waiverLevel(marketFiles.values.data));
  // A view without two values for him gives way to the next longer one.
  const options = module.ranges(all), days = options.find(size => size >= valueRange) ?? options[options.length - 1];
  const long = days > module.RANGES[0][1], actual = module.within(all,days ?? 0), moved = module.change(actual);
  const points = long ? module.smooth(actual) : actual;
  const {left,right,top,bottom} = VALUE_BOX;
  const chart = module.chart(points,{left,right,top,bottom,mark:Math.max(0,...picks.lines.map(line => line.value))});
  if (!chart) {
    if (!box.childElementCount) box.remove();
    return;
  }
  // The year only where it is not the year of the last day.
  const thisYear = points[points.length - 1].date.slice(0,4);
  const day = date => marketDay(Date.parse(`${date}T12:00:00`) / 1000) + (date.startsWith(thisYear) ? "" : `, ${date.slice(0,4)}`), dayOf = time => day(new Date(time).toISOString().slice(0,10));
  const head = append(box,"div","","value-chart-head");
  append(head,"h4","Value over time");
  append(head,"span",moved.change ? `${moved.change > 0 ? "▲" : "▼"} ${Math.abs(moved.change)} ${Math.abs(moved.change) === 1 ? "point" : "points"} since ${day(moved.from.date)}` : `Same as on ${day(moved.from.date)}`,
    moved.change > 0 ? "market-up" : moved.change < 0 ? "market-down" : "");
  if (options.length > 1) {
    appendValueRanges(box,options,days,() => {
      // Redrawn in its own place: the card around it, and its scroll position, stay.
      const next = document.createElement("div");
      appendValueChart(next,row,priced);
      box.replaceWith(next.firstElementChild);
      host.querySelector('.value-ranges [aria-pressed="true"]')?.focus({preventScroll:true});
    });
  }
  const read = append(box,"p","Tap the chart to read a day.","value-read");
  read.setAttribute("aria-live","polite");

  const known = chart.points, last = known[known.length - 1], ends = module.extremes(points);
  const at = point => known.find(item => item.date === point.date);
  const high = ends && at(ends.high), low = ends && at(ends.low);
  const lines = picks.lines.map(line => ({...line,y:chart.y(line.value)}));
  const svg = svgNode(box,"svg",{viewBox:long ? "0 -16 328 216" : "0 0 328 200",role:"img",tabindex:0,
    "aria-label":`Value from ${moved.from.value} on ${day(moved.from.date)} to ${moved.to.value} on ${day(moved.to.date)}` +
      (ends ? `, lowest ${low.value} on ${day(low.date)}, highest ${high.value} on ${day(high.date)}.` : ".") +
      picks.lines.map(line => ` ${line.text}.`).join("") + " Left and right arrow keys read each day."});
  const first = points[0].time, end = points[points.length - 1].time;
  const seasons = long ? module.seasonStarts(first,end) : [];
  // The names of the bands start at the left edge, or right of a season line there.
  const early = seasons.map(season => chart.x(season.time)).find(x => x < left + 72), nameX = (early ?? left) + 5;
  // His line between two weeks counts too, not only the weeks.
  const between = chart.lines.flatMap(line => line.slice(1).flatMap((to,i) => [.25,.5,.75].map(part =>
    ({x:line[i].x + (to.x - line[i].x) * part,y:line[i].y + (to.y - line[i].y) * part}))));
  drawPickBands(svg,picks.bands,chart,[...lines.map(line => line.y),...chart.grid.map(line => line.y),...between.filter(point => long && point.x > nameX - 5 && point.x < nameX + 65).map(point => point.y),
    ...known.filter(point => point.x > nameX - 6 && point.x < nameX + 65).flatMap(point => [point.y,...(point === high ? [point.y - 14] : point === low ? [point.y + 15] : [])])],nameX);
  for (const line of chart.grid) {
    svgNode(svg,"line",{x1:left,x2:right,y1:line.y,y2:line.y,class:"value-grid"});
    svgNode(svg,"text",{x:left - 5,y:line.y + 4,"text-anchor":"end"},line.value.toLocaleString("en-US"));
  }
  // Their names have a row of their own above the chart.
  for (const {year,time} of seasons) {
    const x = chart.x(time);
    svgNode(svg,"line",{x1:x,x2:x,y1:-14,y2:bottom,class:"value-season"});
    // Beside its line, on the side with room.
    svgNode(svg,"text",{x:x > right - 70 ? x - 4 : x + 4,y:-5,"text-anchor":x > right - 70 ? "end" : "start",class:"value-day"},`${year} season`);
  }
  const months = long ? module.monthTicks(first,end) : [];
  for (const [i,time] of months.entries()) {
    const date = new Date(time), x = chart.x(time);
    svgNode(svg,"line",{x1:x,x2:x,y1:bottom,y2:bottom + 4,class:"value-grid"});
    svgNode(svg,"text",{x,y:bottom + 17,"text-anchor":"middle",class:"value-day"},
      date.toLocaleDateString("en-US",{month:"short",timeZone:"UTC"}) + (!i || date.getUTCMonth() < new Date(months[i - 1]).getUTCMonth() ? ` ’${String(date.getUTCFullYear()).slice(2)}` : ""));
  }
  if (!months.length) for (const time of module.ticks(points)) {
    const x = chart.x(time);
    svgNode(svg,"line",{x1:x,x2:x,y1:bottom,y2:bottom + 4,class:"value-grid"});
    svgNode(svg,"text",{x,y:bottom + 17,"text-anchor":"middle",class:"value-day"},dayOf(time));
  }
  for (const line of lines) svgNode(svg,"line",{x1:left,x2:right,y1:line.y,y2:line.y,class:`value-mark value-mark-${line.key}`});
  for (const line of chart.lines) {
    if (line.length > 1) svgNode(svg,"path",{d:line.map((point,i) => `${i ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(""),class:"value-line"});
  }
  const guide = svgNode(svg,"line",{x1:left,x2:left,y1:top,y2:bottom,class:"value-guide",visibility:"hidden"});
  // High and low are drawn last, so today's dot never hides them.
  const dots = [...chart.dots.filter(point => point !== high && point !== low),...(ends ? [high,low] : [])];
  for (const point of dots) {
    const kind = point === high ? " value-dot-high" : point === low ? " value-dot-low" : "";
    svgNode(svg,"circle",{cx:point.x,cy:point.y,r:kind ? 5.5 : point === last ? 5 : 3,class:`value-dot${kind}`});
  }
  const marks = ends ? [{key:"high",text:`High ${high.value}`,x:high.x,y:high.y,above:true},{key:"low",text:`Low ${low.value}`,x:low.x,y:low.y,above:false}] : [];
  for (const label of module.placeLabels({marks,lines,dots:known,left,right,bottom})) {
    svgNode(svg,"text",{x:label.x.toFixed(1),y:label.y.toFixed(1),class:`value-label value-label-${label.key}`},label.text);
    // A band's name gives way to a label that needs its spot.
    for (const name of svg.querySelectorAll(".value-band-name")) {
      const x = Number(name.getAttribute("x")), y = Number(name.getAttribute("y"));
      if (x < label.x + label.size && label.x < x + name.textContent.length * 5.5 && Math.abs(y - label.y) < 10) name.remove();
    }
  }

  let shown = known.length;
  const show = index => {
    shown = Math.max(0,Math.min(known.length - 1,index));
    const point = known[shown], before = known[shown - 1], value = item => item.actual ?? item.value, gap = before ? value(point) - value(before) : 0, week = module.nflWeek(point.date);
    guide.setAttribute("x1",point.x);
    guide.setAttribute("x2",point.x);
    guide.setAttribute("visibility","visible");
    read.textContent = `${day(point.date)}${week ? ` (Wk ${week})` : ""}: ${value(point)}` +
      (before ? `, ${gap ? `${gap > 0 ? "up" : "down"} ${Math.abs(gap)}` : "no change"} since ${day(before.date)}` : "");
  };
  const point = event => {
    const frame = svg.getBoundingClientRect(), x = (event.clientX - frame.left) / frame.width * 328;
    show(known.reduce((best,item,i) => Math.abs(item.x - x) < Math.abs(known[best].x - x) ? i : best,0));
  };
  svg.addEventListener("pointermove",point);
  svg.addEventListener("pointerdown",point);
  svg.addEventListener("keydown",event => {
    const step = {ArrowLeft:-1,ArrowRight:1}[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    show(shown + step);
  });
  append(box,"p","Points above waiver level. " + (long ? "Each week uses the 4 weeks of trades before it. The line is lightly smoothed; tap it for a week's own value. No line = too few trades."
    : "Each dot uses the 4 weeks of trades before it.") + (picks.bands.length ? " Shading shows what each round's picks cost today." : ""),"pick-note");
}
