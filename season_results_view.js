"use strict";

// How the season ended (LIVE-OFFSEASON.1): on the Live tab while no season is on, my
// final place in every league shown, best first. Loads after app.js, which calls
// renderSeasonResults. Places are the ones of Franchise history and the Trophy case
// (portfolio_history.js), from data that is loaded already: nothing is asked for it.

let seasonResultsAll = false;   // the leagues under the top three are open

// My result in the season on screen: a renewed league's is in the league before it.
// Null for a league that is new next season.
function seasonEndRow(item) {
  const played = seasonItem(item);
  if (!played?.league || !Array.isArray(played.rosters)) return null;
  const row = globalThis.SCCPortfolioHistory.seasonResult({league:played.league,rosters:played.rosters,winners:played.playoff?.winners,
    userId:commissionerAccountId ?? played.myRoster?.owner_id});
  return row && {...row,open:played.league.status !== "complete"};
}

function appendSeasonResult(host, row) {
  const {ordinal} = globalThis.SCCPortfolioHistory, name = row.name || "Unnamed league", record = row.chopped ? null : row.record;
  const place = row.place == null ? row.open ? "not final yet" : "place unknown" : `${ordinal(row.place)} of ${row.teams}`;
  const line = append(host,"li","",`season-result tier-${row.tier}`);
  const own = append(line,"span","","season-result-place");
  if (row.place <= 3 && row.place != null) appendTrophyIcon(own,row.tier,18);
  if (row.place == null) append(own,"small",row.open ? "Not final" : "Unknown");
  else {
    own.append(ordinal(row.place));
    append(own,"small",`of ${row.teams}`);
  }
  const title = append(line,"span","","season-result-name league-name-row");
  appendLeagueNameLabel(title,name);
  if (globalThis.SCCLeagueTypeIcons) title.prepend(globalThis.SCCLeagueTypeIcons.createIcon(document,row.leagueType));
  if (record) append(line,"span",record,"season-result-record");
  line.setAttribute("aria-label",`${name}: ${place}${record ? `, record ${record}` : ""}`);
}

// The leagues shown. A guillotine league that chopped me, or one renewed without
// teams yet, counts as empty by now; its place still belongs here.
function seasonEndRows() {
  const shown = new Set(selectedLeagues());
  return leagueData.filter(item => !item.failed && item.myRoster && leagueFilterIncludes(item) && playoffFilterIncludes(item))
    .map(item => [item,seasonEndRow(item)]).filter(([item,row]) => row && (row.place != null || shown.has(item))).map(([,row]) => row);
}

// over: no season is on. Without a single final place the section stays hidden.
function renderSeasonResults(over) {
  const section = $("seasonResultsSection"), body = $("seasonResultsBody"), all = over && loadedUsername ? seasonEndRows() : [];
  const rows = all.some(row => row.place != null) ? all : [];
  section.hidden = !rows.length;
  $("liveSeasonNote").classList.toggle("is-line",rows.length > 0);
  const focused = body.contains(document.activeElement);
  body.replaceChildren();
  if (!rows.length) return;
  const {podium,others,titles} = globalThis.SCCPortfolioHistory.seasonEnd(rows), open = rows.filter(row => row.place == null && row.open).length;
  text("seasonResultsTitle",`How ${SEASON} ended`);
  text("seasonResultsSummary",[plural(titles,"title"),podium.length > titles ? `${podium.length - titles} more in the top 3` : "",plural(rows.length,"league"),open ? `${open} not final yet` : ""].filter(Boolean).join(" · "));
  const list = (host, shown) => {
    const box = append(host,"ul","","season-results");
    shown.forEach(row => appendSeasonResult(box,row));
  };
  if (podium.length) list(body,podium);
  if (!others.length) return;
  if (!podium.length) return list(body,others);
  const more = append(body,"details","","season-results-more");
  more.open = seasonResultsAll;
  more.addEventListener("toggle",() => { seasonResultsAll = more.open; });
  const summary = append(more,"summary",`See your other ${plural(others.length,"league")}`);
  list(more,others);
  if (focused) summary.focus({preventScroll:true});
}

renderSeasonNotes();
