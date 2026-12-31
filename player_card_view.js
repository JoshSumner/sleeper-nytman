"use strict";

// PLAYER-CARD.3: the player card as a trading card in his team's colors. Loads after
// app.js and pick_view.js and uses their globals; colors are in player_card.js, the
// chart's math in value_history.js, and picks keep their own card.
// Order: photo, age, picks, numbers, practice reports, chart, seasons, players at
// about the same price, trades, leagues.

function buildTradingCard(card, row, market, context) {
  const {field,trim} = globalThis.SCCPlayerCard.teamColors(normalizeTeam(row.team));
  card.classList.add("trading-card");
  card.style.setProperty("--team-field",field);
  card.style.setProperty("--team-trim",trim);
  const inner = append(card,"div","","trading-card-inner"), body = document.createElement("div");
  body.className = "trading-card-body";
  appendCardHero(inner,row,market);
  if (celebrates(row)) globalThis.SCCIceman?.card(inner.querySelector(".exposure-profile"));
  inner.append(body);
  appendAgeLine(body,row);
  const picks = globalThis.pickReference(row.position === "PICK" ? row : {...row,points:market?.points ?? null},context.priced);
  appendCardPicks(body,picks);
  appendCardStats(body,row,market,context);
  appendPricePoints(body,row,picks,context.week);
  appendCardSeasons(body,row);
  appendCardPeers(body,row);
  if (market) appendCardTrades(append(body,"section","","card-trades"),market,context);
  const trade = append(body,"section","","card-trade");
  appendCardLeagues(trade,row,context);
  appendSymbolKey(body,market);
}

// CALEB-CARD.1: Caleb Williams celebrates in his photo each time his card is opened. The
// pictures show him in a Bears uniform, so only while he plays there.
function celebrates(row) {
  return String(row.id) === "11560" && normalizeTeam(row.team) === "CHI";
}

// The photo, with his place on the market left of it and his season right of it, in the same
// order: what it is, the big number, then the smaller ones.
function appendCardHero(host, row, market) {
  renderExposureProfile(host,row);
  const profile = host.querySelector(".exposure-profile"), status = marketFiles.values.status;
  const side = (name,title,big,unit,...lines) => {
    const box = append(profile,"div","",`card-hero-side card-hero-${name}`);
    append(box,"span",title,"card-hero-title");
    const number = append(box,"strong",big);
    if (unit) append(number,"small",unit);
    for (const line of lines) append(box,"span",line);
    return box;
  };
  if (market) {
    const box = side("value","Market",`${market.position}${market.positionRank}`,"",`#${market.overall.toLocaleString("en-US")} overall`);
    const worth = append(box,"span","","card-hero-worth");
    append(worth,"b",marketPointsText(market.points));
    if (market.points > 0) append(worth,"span",`Tier ${market.tier}`);
    else worth.classList.add("card-hero-waiver");
  } else side("value","Market",status === "ready" ? "–" : status === "failed" ? "?" : "…","",status === "ready" ? "Few trades" : status === "failed" ? "Unavailable" : "Loading");
  side("points","Season",row.ppg == null ? "–" : row.ppg.toFixed(1),row.ppg == null ? "" : "ppg",row.rank == null ? "No games" : `${row.position}${row.rank}`);
}

// Where his age sits between 20 and 40, on the owner's age ratings for his position:
// the years behind him dimmed, his age in the full color of the part he is on.
function appendAgeLine(card, row) {
  const {ageRating,ageColor} = globalThis.SCCPlayerRankings, age = Number(row.age), rating = ageRating(row.position,row.age);
  if (rating === null) return;
  const left = 6, right = 334, years = 21, x = value => left + Math.max(0,Math.min(years,value - 20)) / years * (right - left);
  const svg = svgNode(card,"svg",{viewBox:"0 0 340 57",class:"age-line",role:"img",
    "aria-label":`Age ${row.age}. Rated ${rating} of 5 for a ${row.position} of his age.`});
  for (let from = 20; from <= 40;) {
    let to = from + 1;
    while (to <= 40 && ageRating(row.position,to) === ageRating(row.position,from)) to++;
    svgNode(svg,"rect",{x:x(from) + 1,y:30,width:x(to) - x(from) - 2,height:9,rx:2,class:`age-band ${ageColor(row.position,from)}`});
    from = to;
  }
  svgNode(svg,"rect",{x:left,y:29,width:x(age) - left,height:11,class:"age-behind"});
  for (const tick of [20,25,30,35,40]) svgNode(svg,"text",{x:x(tick),y:54,"text-anchor":"middle",class:"age-tick"},tick);
  const color = ageColor(row.position,age), tag = Math.max(left + 21,Math.min(right - 21,x(age)));
  // The name of the line sits above its left end, or its right end when his own number is there.
  const young = tag < 58;
  svgNode(svg,"text",{x:young ? right : left,y:17,"text-anchor":young ? "end" : "start",class:"age-tick age-name"},"Age");
  svgNode(svg,"rect",{x:tag - 21,y:1,width:42,height:22,rx:5,class:`age-tag ${color}`});
  svgNode(svg,"rect",{x:x(age) - 1.5,y:22,width:3,height:20,rx:1.5,class:`age-mark ${color}`});
  svgNode(svg,"text",{x:tag,y:18.5,"text-anchor":"middle",class:"age-now"},row.age);
}

// Where he was drafted and what he is worth in picks, each in the color of its line on the chart.
function appendCardPicks(host, {origin,worth,best}) {
  if (!origin && !worth) return;
  const box = append(host,"p","","pick-origin"), said = (name,...parts) => {
    const span = append(box,"span");
    for (const part of parts) if (Array.isArray(part)) append(span,"b",part[0],name); else span.append(part);
    return span;
  };
  if (origin?.slot) said("pick-drafted","Drafted ",[origin.slot],` in ${origin.season}`);
  else if (origin) said("pick-drafted",["Rarely drafted"],` in ${origin.season}`);
  if (!worth) return;
  const now = said("pick-worth",best ? "Worth over " : "Worth ",[worth.slot]," today");
  if (!origin) return;
  const arrow = svgNode(now,"svg",{viewBox:"0 0 34 12","aria-hidden":"true"});
  svgNode(arrow,"path",{d:"M1 6h30M25 1l6 5-6 5"});
  now.prepend(arrow);
}

function appendCardStats(host, row, market, {week,period}) {
  const status = marketFiles.values.status, grid = append(host,"div","","card-stats");
  const stat = (name,value,note,className = "") => {
    const box = append(grid,"div","",`card-stat card-stat-${name}`), strong = append(box,"strong","",className);
    if (/^[▲▼]/.test(value)) append(strong,"i",value[0]);
    strong.append(value.replace(/^[▲▼] /,""));
    if (value.length > 8) strong.classList.add("card-stat-long");
    return append(box,"span",note);
  };
  appendRecentForm(stat("form","…","Last games"),row,week);
  if (market) {
    // Always the change; gray when it could be chance.
    const {change,changePercent:percent} = market, moved = !change ? "" : !market.move ? "market-unclear" : change > 0 ? "market-up" : "market-down";
    const weeks = (market.trendDays || 14) / 7;
    const trades = stat("range",marketRangeText(market.lowPoints,market.highPoints),`${market.trades} ${market.trades === 1 ? "trade" : "trades"}${period.days === 28 ? "" : `, ${period.days / 7} weeks`} `);
    if (market.busy) appendMarketBusy(trades);
    stat("trend",change === null ? "–" : change ? `${change > 0 ? "▲" : "▼"} ${Math.abs(change)}` : "Steady",
      change === null ? "Too few trades" : `${weeks} weeks${!change ? "" : moved === "market-unclear" ? ", may\u00a0be\u00a0chance" : percent === null ? "" : `, ${change > 0 ? "up" : "down"} ${Math.abs(percent)}%`}`,moved);
  }
  const {points,projected,game,when} = row.week;
  // Once the season is over there is no "this week" for him.
  if (seasonRunning()) stat("week",points == null ? game : points.toFixed(1),
    `${week ? `Week ${week}` : "Week"}${points == null ? when ? `, ${when}` : "" : ` ${game}${projected ? ", projected" : ""}`}`,points == null || projected ? "" : "card-stat-played");
  grid.style.setProperty("--stats",String(grid.childElementCount));
  if (market) return;
  append(host,"p",status === "ready" ? "Traded too rarely for a value." : status === "failed" ? "Market values did not load." : "Loading market values…","rankings-none");
  if (status === "failed") appendPlayersButton(host,"Try again","market-retry",() => { marketFiles.values.status = ""; });
}

const FORM_GAMES = 4;

// His average in his last finished games, to compare with the season's next to the photo.
function appendRecentForm(note, row, week) {
  const strong = note.previousElementSibling, say = (big,small) => { strong.textContent = big; note.textContent = small; };
  loadSeasonPoints(row.id).then(points => {
    // Without one of the weeks these could be the wrong games.
    if (points.incomplete) throw new Error("A week's points are missing");
    const last = finishedPoints(points,weekGame(row,week)).filter(value => value != null).slice(-FORM_GAMES);
    if (!last.length) say("–","No games");
    else say((last.reduce((sum,value) => sum + value,0) / last.length).toFixed(1),last.length === 1 ? "ppg, 1\u00a0game" : `ppg, last ${last.length}\u00a0games`);
  }).catch(() => say("?","Points did not load"));
}

// This week's game, once it has begun: only a finished one counts in an average, as in Sleeper's own.
function weekGame(row, week) {
  return week === currentNFLWeek && playersWeek.week === week && ["Live","Started","Final"].includes(row.week.when)
    ? {week,points:row.week.points,live:row.week.when !== "Final"} : null;
}

// The season's points by week, with this week's game as soon as it is final.
function finishedPoints(points, now) {
  const actual = points ? [...points.actual] : [];
  if (points && now && !now.live && actual[now.week - 1] == null) actual[now.week - 1] = now.points;
  return actual;
}

// ---- Price and points: his value over time, and this season's points under it ----

const CARD_CHART = {left:30,top:30,bottom:142,panel:166,base:274,height:312,box:17};
// A crescent for the week off, around 0,0.
const BYE_MOON = "M.9-5.4A5.5 5.5 0 1 0 5.4 1.2A4.6 4.6 0 0 1 .9-5.4Z";

function appendPricePoints(host, row, picks, week) {
  const module = globalThis.SCCValueHistory, file = marketFiles.history;
  if (!file.status) void loadValueHistory();
  const section = append(host,"section","","price-points"), head = append(section,"div","","price-points-head");
  append(head,"h4","Price and points");
  // The line is in points above waiver level, which comes from the market values. Either file can arrive first.
  const values = marketFiles.values, ready = file.status === "ready" && Boolean(values.data);
  const all = ready ? module.series(file.data,row.id,globalThis.SCCMarketValues.waiverLevel(values.data)) : [];
  const moved = module.change(all), said = date => `${marketDay(Date.parse(`${date}T12:00:00`) / 1000)}, ${date.slice(0,4)}`;
  if (moved) append(head,"span",`${moved.change ? `${moved.change > 0 ? "▲" : "▼"} ${Math.abs(moved.change)}` : "No change"} since ${said(moved.from.date)}`,
    moved.change > 0 ? "market-up" : moved.change < 0 ? "market-down" : "");
  if (!ready) {
    append(section,"p",file.status === "failed" ? "The value history did not load." : values.status === "failed" ? "The value line needs the market values." : "Loading value history…","rankings-none");
    if (file.status === "failed") appendPlayersButton(section,"Try again","history-retry",() => { file.status = ""; });
  }
  const read = append(section,"p","Tap a week to read it.","value-read"), plot = append(section,"div","","price-points-plot");
  read.setAttribute("aria-live","polite");
  const now = weekGame(row,week);
  const state = {points:null,finishes:null,byes:null,failed:false}, draw = () => drawPricePoints(plot,read,{all,picks,moved,said,now,ppg:row.ppg,team:row.team,...state});
  draw();
  // Drawn at the size it is shown, so its words keep their size on every screen.
  if (typeof ResizeObserver === "function") new ResizeObserver(() => { if (Math.abs(plot.clientWidth - Number(plot.dataset.width)) > 1) draw(); }).observe(plot);
  // Without the schedule his week off is a week like others without points.
  loadSeasonByes().then(byes => { state.byes = byes; if (section.isConnected && state.points) draw(); },() => {});
  // Without his finishes the bars still show his points.
  Promise.all([
    loadSeasonPoints(row.id).then(points => { state.points = points; },() => { state.failed = true; }),
    loadWeeklyFinishes(row.id,row.position).then(finishes => { state.finishes = finishes; },() => {})
  ]).then(() => {
    if (!section.isConnected) return;
    draw();
    if (state.points && state.finishes) appendWeekKinds(section,state.finishes);
  });
}

// WEEKLY-FINISHES.1: his games by kind of week, right under the bars in the same colors,
// so it is their legend too. Below it, the same for a typical player of his level.
function appendWeekKinds(section, {position,games,shares,typical,best}) {
  const names = globalThis.SCCWeeklyFinishes.kindNames(position);
  const host = append(section,"div","","week-kinds"), head = append(host,"div","","week-kinds-head");
  append(head,"h5","Kinds of weeks");
  append(head,"span",`${games} ${games === 1 ? "game" : "games"}`);
  appendShareBar(host,shares,names,"His games",{className:"week-kinds-own"});
  appendShareKey(host,names);
  if (!typical) return;
  const line = append(host,"p","","week-kinds-typical");
  append(line,"b",`A typical ${typical.name}`);
  line.append(` (${position} ${typical.from}–${typical.to} by points per game)`);
  appendShareBar(host,typical.shares,names,`A typical ${typical.name}`);
  if (best) append(host,"p",`His share of ${names[0]} weeks ranks ${ordinal(best)} among ${position}s.`,"week-kinds-best");
}

// Shares of a whole, best kind first; the last one is always the bench gray. Also used by
// Close calls (close_calls_view.js).
const shareColor = (i, names) => i === names.length - 1 ? "week-bench" : `week-kind-${i}`;

function appendShareBar(host, shares, names, said, {className = "", unit = " week", least = .06} = {}) {
  const percent = share => `${Math.round(100 * share)}%`, box = append(host,"div","",`week-kinds-bar ${className}`.trim());
  box.setAttribute("role","img");
  box.setAttribute("aria-label",`${said}: ${shares.map((share,i) => `${names[i]}${unit} ${percent(share)}`).join(", ")}`);
  shares.forEach((share,i) => {
    if (!share) return;
    // A narrow part keeps its color; its number would not fit.
    const part = append(box,"span",share < least ? "" : percent(share),shareColor(i,names));
    part.style.flexGrow = String(share);
  });
}

function appendShareKey(host, names) {
  const key = append(host,"div","","week-kinds-key");
  names.forEach((name,i) => { append(key,"span",name).prepend(Object.assign(document.createElement("i"),{className:shareColor(i,names)})); });
}

function drawPricePoints(plot, read, {all,picks,moved,said,now,ppg,team,points,finishes,byes,failed}) {
  const module = globalThis.SCCValueHistory, width = Math.max(240,Math.min(480,plot.clientWidth || 326));
  // With his finishes, every bar stands on a box with that week's finish.
  const {left,top,bottom,panel,base,box} = CARD_CHART, height = CARD_CHART.height + (finishes ? box : 0), right = width - 6;
  plot.dataset.width = String(plot.clientWidth);
  const focused = plot.contains(document.activeElement);
  plot.replaceChildren();
  const known = all.filter(point => point.value !== null), first = known[0], last = known[known.length - 1];
  const chart = module.chart(all,{left,right,top,bottom,mark:Math.max(0,...picks.lines.map(line => line.value))});
  const shift = chart ? 0 : panel, svg = svgNode(plot,"svg",{viewBox:`0 ${shift} ${width} ${height - shift}`,role:"img",tabindex:0,class:"price-points-svg"});
  const spots = [];

  if (chart) {
    const {weeks,line} = module.flow(all,{apart:42 / (right - left) * (last.time - first.time)});
    const at = point => ({x:chart.x(point.time),y:chart.y(point.value)}), path = line.map(at);
    // This season's part of the line opens into the panel below it.
    const span = module.seasonSpan(Number(SEASON)), from = Math.max(left,chart.x(span.start)), to = Math.min(right + 3,chart.x(span.end));
    if (to - from > 3) {
      svgNode(svg,"path",{d:`M${from} 0H${to}V${bottom}H${from}Z`,class:"season-part"});
      svgNode(svg,"path",{d:`M${from} ${bottom}H${to}L${width} ${panel}H0Z`,class:"season-panel"});
      if (to - from > 30) svgNode(svg,"text",{x:from + 4,y:11,class:"season-name"},SEASON);
    }
    for (const grid of chart.grid) {
      svgNode(svg,"line",{x1:left,x2:width,y1:grid.y,y2:grid.y,class:"value-grid"});
      svgNode(svg,"text",{x:left - 5,y:grid.y + 4,"text-anchor":"end"},grid.value.toLocaleString("en-US"));
    }
    for (const {time,text,year} of module.monthLetters(first.time,last.time,right - left)) {
      svgNode(svg,"text",{x:chart.x(time),y:bottom + 15,"text-anchor":"middle",class:year ? "value-month value-year" : "value-month"},text);
    }
    const d = module.curve(path);
    svgNode(svg,"path",{d:`${d}L${path[path.length - 1].x} ${bottom}L${path[0].x} ${bottom}Z`,class:"value-fill"});
    const lines = picks.lines.map(mark => ({...mark,y:chart.y(mark.value),letter:6.8}));
    for (const mark of lines) svgNode(svg,"line",{x1:left,x2:width,y1:mark.y,y2:mark.y,class:`value-mark value-mark-${mark.key}`});
    svgNode(svg,"path",{d,class:"value-line"});
    const labels = line.filter(point => point.label);
    for (const point of labels) svgNode(svg,"circle",{cx:chart.x(point.time),cy:chart.y(point.own),r:point.time === last.time ? 5 : 4,class:"value-dot"});
    const marks = labels.map((point,i) => {
      // A high point's number goes above the line, a low one's below it if there is room.
      const spot = line.indexOf(point), beside = line.slice(Math.max(0,spot - 4),spot + 5), y = chart.y(point.own);
      return {key:"point",text:point.own.toLocaleString("en-US"),x:chart.x(point.time),y,letter:8.6,
        above:!i || i === labels.length - 1 || y > bottom - 20 || point.own >= beside.reduce((sum,other) => sum + other.value,0) / beside.length};
    });
    for (const label of module.placeLabels({marks,lines,dots:path,left,right:width,bottom,reach:30})) {
      svgNode(svg,"text",{x:label.x.toFixed(1),y:label.y.toFixed(1),class:`value-label value-label-${label.key}`},label.text);
    }
    for (const [i,point] of weeks.entries()) {
      const before = weeks.slice(0,i).findLast(other => other.actual !== null && other.value !== null), week = module.nflWeek(point.date);
      const day = `${said(point.date)}${week ? ` (Wk ${week})` : ""}`, change = before && point.value !== null ? point.value - before.value : 0;
      spots.push({x:chart.x(point.time),upper:true,text:point.value === null ? `${day}: too few trades for a value`
        : `${day}: ${point.value.toLocaleString("en-US")}${before ? `, ${change ? `${change > 0 ? "up" : "down"} ${Math.abs(change)}` : "no change"}` : ""}`});
    }
  }

  // The panel: one bar a week, striped while it is a projection.
  svgNode(svg,"rect",{x:0,y:panel,width,height:height - panel,class:"season-panel"});
  svgNode(svg,"text",{x:8,y:panel + 17,class:"season-title"},`${SEASON} points ${finishes ? "and finishes" : "by week"}`);
  const actual = finishedPoints(points,now), begun = now && points && points.actual[now.week - 1] == null ? now : null;
  // Sleeper has no points for a game he played without a single one.
  finishes?.finishes.forEach((game,i) => { if (game && actual[i] == null) actual[i] = game.points; });
  const games = actual.map((value,i) => ({week:i + 1,value,note:""})).filter(item => item.value != null);
  const ahead = points ? points.projected.map((value,i) => ({week:i + 1,value,note:"projected"})).filter(item => item.value !== null && actual[item.week - 1] == null && item.week !== begun?.week) : [];
  if (begun?.live && begun.points != null) ahead.push({week:begun.week,value:begun.points,note:"so far"});
  // Sleeper's own average, the one at the top of the card: it also counts games without a point.
  const average = !games.length ? null : ppg ?? games.reduce((sum,item) => sum + item.value,0) / games.length;
  if (!games.length && !ahead.length) {
    svgNode(svg,"text",{x:width / 2,y:(panel + height) / 2 + 12,"text-anchor":"middle"},failed ? "Points did not load." : points ? "No points this season." : "Loading points…");
  } else {
    const values = [...games,...ahead].map(item => item.value), most = Math.max(5,...values), least = Math.min(0,...values);
    const slot = (width - 12) / 17, x = week => 6 + (week - .5) * slot, y = value => panel + 40 + (most - value) / (most - least) * (base - panel - 40);
    const high = Math.max(...games.map(item => item.value)), low = Math.min(...games.map(item => item.value));
    const weekKind = week => {
      const game = finishes.finishes[week - 1], index = game && globalThis.SCCWeeklyFinishes.kindOf(finishes.position,game.finish);
      return !game ? "" : index === finishes.shares.length - 1 ? " week-bench" : ` week-kind-${index}`;
    };
    const kind = item => item.note ? item.note === "projected" ? " points-projected" : " points-live" : finishes ? weekKind(item.week) : high === low ? "" : item.value === high ? " points-high" : item.value === low ? " points-low" : "";
    if (average !== null) {
      svgNode(svg,"text",{x:width - 8,y:panel + 17,"text-anchor":"end",class:"points-average-name"},`${width < 290 ? "avg" : "average"} ${average.toFixed(1)}`);
      svgNode(svg,"line",{x1:6,x2:width - 6,y1:y(average),y2:y(average),class:"points-average"});
    }
    const byWeek = new Map([...games,...ahead].map(item => [item.week,item]));
    const off = new Set(byes && points ? globalThis.SCCPlayerCard.byesOf({byes,teams:points.teams,team:normalizeTeam(team)}).filter(week => {
      const item = byWeek.get(week);
      return week <= 17 && (!item || item.note === "projected");
    }) : []);
    for (const week of off) byWeek.delete(week);
    for (let week = 1; week <= 17; week += 1) {
      const item = byWeek.get(week), finish = item && !item.note ? finishes?.finishes[week - 1]?.finish : null;
      if (finish) {
        svgNode(svg,"rect",{x:x(week) - slot / 2 + 1,y:base + 1,width:slot - 2,height:box,rx:3,class:`week-box${weekKind(week)}`});
        svgNode(svg,"text",{x:x(week),y:base + box - 3,"text-anchor":"middle",class:`week-finish${weekKind(week)}`},String(finish));
      }
      if (item) {
        const bar = svgNode(svg,"rect",{x:x(week) - slot / 2 + 2,y:Math.min(y(0),y(item.value)),width:slot - 4,height:Math.max(1.5,Math.abs(y(item.value) - y(0))),rx:1.5,class:`points-bar${kind(item)}`});
        svgNode(bar,"title",{},`Week ${week}: ${item.value.toFixed(1)} PPR (${item.note || "actual"})`);
        svgNode(svg,"text",{x:x(week),y:Math.min(y(0),y(item.value)) - 4,"text-anchor":"middle",class:`points-value${kind(item)}${slot < 17 ? " points-value-small" : ""}`},String(Math.round(item.value)));
      } else if (!off.has(week)) svgNode(svg,"text",{x:x(week),y:y(0) - 4,"text-anchor":"middle"},"–");
      if (off.has(week)) svgNode(svgNode(svg,"path",{d:BYE_MOON,transform:`translate(${x(week)} ${height - 26})`,class:"points-bye"}),"title",{},`Week ${week}: bye`);
      else svgNode(svg,"text",{x:x(week),y:height - 22,"text-anchor":"middle",class:`points-week${slot < 17 ? " points-week-small" : ""}`},String(week));
      spots.push({x:x(week),upper:false,text:`Week ${week}, ${SEASON}: ${item ? `${item.value.toFixed(1)} points${item.note ? `, ${item.note}` : ""}${finish ? `, ${ordinal(finish)} among ${finishes.position}s` : ""}` : off.has(week) ? "bye week" : "no points"}`});
    }
    svgNode(svg,"text",{x:8,y:height - 6},"Week");
    if (off.size) {
      svgNode(svg,"text",{x:width - 8,y:height - 6,"text-anchor":"end",class:"points-bye-name"},"Bye");
      svgNode(svg,"path",{d:BYE_MOON,transform:`translate(${width - 38} ${height - 10})`,class:"points-bye"});
    }
  }

  svg.setAttribute("aria-label",[
    chart ? `Value from ${moved.from.value} on ${said(moved.from.date)} to ${moved.to.value} on ${said(moved.to.date)}.` : "No value over time.",
    ...picks.lines.map(line => `${line.text}.`),
    average === null ? "" : `${SEASON} points: average ${average.toFixed(1)}.`,
    spots.length ? "Left and right arrow keys read each week." : ""].filter(Boolean).join(" "));
  if (!spots.length) { read.hidden = true; return; }
  read.hidden = false;
  const guide = svgNode(svg,"line",{x1:0,x2:0,y1:0,y2:0,class:"value-guide",visibility:"hidden"});
  // The keys start at today's value and go on into the season's weeks.
  let shown = Math.max(0,spots.filter(spot => spot.upper).length - 1), used = false;
  const show = index => {
    shown = Math.max(0,Math.min(spots.length - 1,index));
    used = true;
    const {x,upper,text} = spots[shown];
    for (const [name,value] of Object.entries({x1:x,x2:x,y1:upper ? 0 : panel + 24,y2:upper ? bottom : base,visibility:"visible"})) guide.setAttribute(name,String(value));
    read.textContent = text;
  };
  const point = event => {
    const frame = svg.getBoundingClientRect(), scale = width / frame.width, x = (event.clientX - frame.left) * scale;
    const upper = (event.clientY - frame.top) * scale + shift < (panel + bottom) / 2;
    const near = spots.map((spot,i) => ({i,away:Math.abs(spot.x - x) + (spot.upper === upper ? 0 : 1e4)}));
    show(near.reduce((best,item) => item.away < best.away ? item : best).i);
  };
  svg.addEventListener("pointermove",point);
  svg.addEventListener("pointerdown",point);
  svg.addEventListener("keydown",event => {
    const step = {ArrowLeft:-1,ArrowRight:1}[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    show(used ? shown + step : shown);
  });
  if (focused) svg.focus({preventScroll:true});
}

// ---- Players and picks at about his price ----

function appendCardPeers(host, row) {
  const module = globalThis.SCCPlayerCard, {same,others} = module.peers(currentMarket()?.rows || [],row.id);
  if (same.length < 2 && !others.length) return;
  const section = append(host,"section","","card-peers");
  for (const [title,note,list] of [["Same price",row.position,same],["Other positions","",others]]) {
    if (!list.length) continue;
    const half = append(section,"div"), head = append(half,"div","","card-peers-head");
    append(head,"h4",title);
    if (note) append(head,"span",note);
    const rows = append(half,"ul");
    let tier = null;
    for (const item of list) {
      if (item.tier !== tier) append(rows,"li",`Tier ${item.tier}`,"card-peers-tier");
      tier = item.tier;
      const line = append(rows,"li","",item.id === row.id ? "card-peer card-peer-him" : "card-peer");
      if (!note) append(line,"span",item.position === "PICK" ? "Pick" : item.position,`card-peer-position position-${item.position.toLowerCase()}`);
      const name = append(line,"span",module.shortName(item),"card-peer-name");
      name.title = item.name;
      if (item.age) append(name,"small",` ${Math.floor(item.age)}`);
      append(line,"b",item.points.toLocaleString("en-US"));
    }
  }
}

// ---- His leagues: mine first, then the managers who can trade him ----

const LEAGUES_SHOWN = 8;

function appendCardLeagues(host, row, {items,managers,freeAgent}) {
  const module = globalThis.SCCPlayerRankings, byId = new Map(items.map(item => [String(item.league.league_id),item]));
  const mine = [...row.leagues].sort(globalThis.NFL_PlayerExposure.compareExposureLeagues)
    .map(league => ({league,item:byId.get(league.id),trade:leagueTrading(byId.get(league.id)?.league)}));
  const closed = managers.filter(manager => manager.trade.state === "closed"), open = managers.filter(manager => manager.trade.state !== "closed");
  const openCount = open.length + mine.filter(entry => entry.trade.state === "open").length;

  const head = append(host,"div","","card-trade-head");
  append(head,"h4","Trade him");
  append(head,"span",[managers.length || mine.length ? `${openCount || "No"} ${openCount === 1 ? "league" : "leagues"} open` : "",
    freeAgent ? `free agent in ${freeAgent}` : ""].filter(Boolean).join(" · "));
  appendCardTrade(host,row,"");

  // [item, how to say it, where it goes], for the rows that tell what the teams want.
  const wants = [];
  if (mine.length) {
    const box = append(host,"section","","card-mine"), title = append(box,"p","","card-mine-head");
    append(title,"b","My leagues");
    append(title,"span",`${plainShares(mine.length)}${items.length ? ` · ${globalThis.SCCPlayersList.percent(mine.length,items.length)}% of ${items.length}` : ""}`);
    for (const {league,item,trade} of mine) {
      const line = cardLeagueRow(box,row,item,trade,null), record = item && leagueRecord(item,item.myRoster);
      appendCardLeagueName(line,league,trade);
      appendRankingsTeam(line,{record:record?.record,rank:record?.rank,stake:teamStake(item,item?.myRoster)});
      const said = append(line,"span",cardLeagueKind(item,true),"card-league-wants");
      append(line,"span",seasonRunning() ? `${league.status} ${formatPoints(scoreForPlayer(league.id,row.id))}` : league.status,"card-league-points");
      if (line.tagName === "BUTTON") { append(line,"span"); append(line,"span","Trade","card-league-go"); }
      wants.push([item,({mine:me}) => [me.goal,me.rank && `your\u00a0${row.position}s\u00a0${ordinal(me.rank)}`].filter(Boolean).join(" · "),said]);
    }
  } else {
    append(host,"p",!items.length ? "No leagues to show with these filters."
      : items.length === 1 ? "Not on your roster in the league shown."
      : `Not on any of your rosters in the ${items.length} leagues shown.`,"rankings-none");
  }

  const all = [...open,...closed], shown = playersState.allManagers ? all : open.slice(0,LEAGUES_SHOWN);
  const list = append(host,"div","","card-leagues");
  for (const manager of shown) {
    const item = byId.get(manager.leagueId), line = cardLeagueRow(list,row,item,manager.trade,manager);
    // Top line: that manager's team. Second line: my team in the same league.
    append(line,"strong",rankingsManagerName(manager));
    appendRankingsTeam(line,manager);
    appendCardLeagueName(line,{id:manager.leagueId,name:manager.leagueName},manager.trade);
    appendRankingsTeam(line,manager.mine,"Me");
    if (manager.trade.state === "closed") continue;
    const said = append(line,"span",cardLeagueKind(item),"card-league-wants");
    if (line.tagName === "BUTTON") append(line,"span","Trade","card-league-go");
    wants.push([item,({mine:me,theirs}) => [theirs?.goal,theirs?.rank && `${row.position}s\u00a0${ordinal(theirs.rank)}${me.rank ? `,\u00a0yours\u00a0${ordinal(me.rank)}` : ""}`].filter(Boolean).join(" · "),said,manager.rosterId]);
  }
  const hidden = all.length - (playersState.allManagers ? Math.min(LEAGUES_SHOWN,open.length) : shown.length);
  if (hidden) {
    const more = appendPlayersButton(host,playersState.allManagers ? "Show fewer leagues"
      : `Show ${hidden} ${open.length > LEAGUES_SHOWN ? "more" : "closed"} ${hidden === 1 ? "league" : "leagues"}`,"managers",() => { playersState.allManagers = !playersState.allManagers; });
    more.classList.add("card-more");
    more.setAttribute("aria-expanded",String(playersState.allManagers));
  }
  void fillCardLeagues(host,row,wants.filter(([item]) => item && leagueType(item.league) === "Dynasty"));
}

// A row; a button to the calculator when its league can trade. The calculator is for dynasty leagues.
function cardLeagueRow(host, row, item, trade, manager) {
  const opens = trade.state === "open" && tradeLeagues().includes(item), line = append(host,opens ? "button" : "div","","card-league");
  if (!opens) return line;
  const id = String(item.league.league_id);
  line.type = "button";
  line.dataset.focus = `card-league-${id}`;
  line.addEventListener("click",() => openCardTrade(row,item,manager?.rosterId ?? null,line.dataset.focus));
  return line;
}

function appendCardLeagueName(host, league, trade) {
  const name = append(host,"span","","league-name-row");
  appendLeagueNameLabel(name,league.name);
  prependLeagueTypeIcon(name,league.id);
  appendTradeIndicator(name,trade);
}

// What kind of league it is; dynasty rows say what the teams want once that is known.
function cardLeagueKind(item, mine = false) {
  const kind = item ? leagueType(item.league) : "";
  if (kind !== "Chopped" || !mine) return kind === "Other" ? "" : kind;
  const out = Number(item.myRoster?.settings?.eliminated);
  return out > 0 ? `Chopped in week ${out}` : "Chopped, still alive";
}

// Each side's goal and rank at his position, as in Trade Suggestions. null until it is worked out.
function cardLeagueTeams(item, position, rosterId, savedOnly) {
  const now = teamOutlook(item,savedOnly), later = nextTeamOutlook(item,savedOnly);
  if (!now.outlook || !later.outlook) return null;
  const season = tradeSeason(item), {scored,teams} = now.outlook, module = globalThis.SCCPlayerCard;
  const team = (id,goal) => {
    const next = season.next(id), shown = (next ? later.outlook : now.outlook).teams.find(entry => entry.rosterId === id);
    return shown && {goal:scored ? module.goalText(goal(shown,id),goalSeason(next)) : "",rank:shown.positions?.[position] ?? null};
  };
  const mine = team(Number(item.myRoster.roster_id),shown => tradePartnerGoal(item,shown));
  return mine && teams.length ? {mine,theirs:rosterId === undefined ? null
    : team(rosterId,(shown,id) => season.racing(id) ? "now" : globalThis.SCCTradePartners.goalOf(shown.label))} : null;
}

// Fills in the goals and ranks league by league, so the page stays responsive.
async function fillCardLeagues(host, row, wants) {
  const paint = ([item,say,where,rosterId],savedOnly) => {
    const teams = cardLeagueTeams(item,row.position,rosterId,savedOnly);
    if (teams) where.textContent = say(teams) || where.textContent;
    return Boolean(teams);
  };
  const left = wants.filter(entry => !paint(entry,true));
  if (!left.length) return;
  // Once the card is on the page; a card that was closed or redrawn meanwhile stops here.
  await new Promise(resolve => setTimeout(resolve,0));
  if (!host.isConnected) return;
  await loadTradeInputs();
  await Promise.all(Array.from({length:4},async () => {
    while (left.length && host.isConnected) {
      const entry = left.shift();
      if (portfolioHasPicks(entry[0])) await loadPortfolioPicks(entry[0]);
      await new Promise(resolve => setTimeout(resolve,0));
      if (host.isConnected) paint(entry,false);
    }
  }));
}

// The calculator with this league, the other manager and him filled in, and a way back to this card.
function openCardTrade(row, item, rosterId, focus) {
  const market = currentMarket(), him = [{entry:tradePlayer(row.id,market)}], mine = Number(item.myRoster.roster_id);
  const back = {view:playersPrefs.view,open:playersState.open,allManagers:playersState.allManagers,showTrades:playersState.showTrades};
  const other = rosterId ?? item.rosters.map(roster => Number(roster.roster_id)).find(id => id !== mine);
  openTradeIdea(item,other,{sends:rosterId === null ? him : [],gets:rosterId === null ? [] : him},focus,{name:row.name,open:key => {
    setPlayersPrefs({view:back.view});
    Object.assign(playersState,CLOSED_PLAYER,{open:back.open,allManagers:back.allManagers,showTrades:back.showTrades});
    renderPlayers();
    const target = $("playerCard")?.querySelector(`[data-focus="${CSS.escape(key)}"]`);
    target?.scrollIntoView({block:"center"});
    target?.focus({preventScroll:true});
  }});
}
