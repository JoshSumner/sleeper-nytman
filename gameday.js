(() => {
'use strict';
// GAMEDAY-LIVE.1: GameDay is the first section of the Live tab. It reuses the
// leagues, filters, playoff status and player directory Command Center has
// already loaded (SCCGameDayHost, app.js), so there is no second sign-in.
// NFL games and scores load when the Live tab is opened, then on Refresh, or on
// returning to the tab after two minutes. There is no background polling.
const {visibleChannels,names}=NFL_GameDayChannels;
const Games=NFL_GameDayGames;
const Starters=NFL_GameDayStarters;
const Exposure=NFL_PlayerExposure;
const byId=id=>document.getElementById(id);
const esc=Exposure.esc;
const section=byId('gamedaySection'),strip=byId('gamedayStrip'),panel=byId('gamedayPanel');
if(!section||!strip||!panel)return;
const refresh=byId('gamedayRefresh'),status=byId('gamedayStatus');
const host=()=>globalThis.SCCGameDayHost;
const STALE_MS=2*60*1000;
// A typical NFL broadcast, used only for "to about 6:35 PM".
const GAME_MS=190*60*1000;
const {networkHtml}=globalThis.NFL_NetworkLogos;

let zone;try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone;}catch(_){}
zone=zone||'America/Chicago';
const format=options=>new Intl.DateTimeFormat('en-US',{timeZone:zone,...options});
const clock=format({hour:'numeric',minute:'2-digit'}),dayNumber=format({day:'numeric'}),monthDay=format({month:'short',day:'numeric'});
const plural=(n,word)=>`${n} ${word}${n===1?'':'s'}`;

let period=null,games=[],loadedAt=0,gamesLoading=null,gamesVersion=0;
let fantasy=null,fantasyAccount=null,fantasyLoading=false,fantasyVersion=0,fantasyError='',loadingOpponents='';
let stats=null,practice=null,metadata=new Map();
let chosen=null,autoKey='';

const liveTab=()=>document.body.dataset.activeTab==='live';

async function get(path){
  const response=await fetch('https://api.sleeper.app'+path,{cache:'no-store'});
  if(!response.ok)throw Error('HTTP '+response.status);
  return response.json();
}

// ---- NFL games -------------------------------------------------------------

async function loadGames(){
  if(gamesLoading)return gamesLoading;
  const version=++gamesVersion;
  gamesLoading=(async()=>{
    refresh.disabled=true;
    if(!games.length)status.textContent='Loading NFL games…';
    try{
      const state=await get('/v1/state/nfl');
      const season=Number(state.season);let week=Number(state.week);
      if(season!==2026||String(state.season_type).toLowerCase()!=='regular'||!Number.isInteger(week)||week<1||week>18)throw Error('Current regular-season week unavailable');
      const weekly=async w=>{
        const result=await NFL_SleeperWeeklySchedule.loadBrowserWeeklySchedule(()=>get(`/schedule/nfl/regular/${season}`),()=>get(`/scores/nfl/regular/${season}/${w}`),{season,week:w,season_type:'REG'});
        if(!result.valid)throw Error('Schedule validation failed: '+result.errors.map(e=>e.code).join(', '));
        return result;
      };
      let result=await weekly(week);
      // Once every game is final, look ahead to next week.
      if(week<18&&result.schedule.games.length&&result.schedule.games.every(g=>g.game_state==='FINAL'))result=await weekly(++week);
      if(version!==gamesVersion)return;
      const next=`${season}-${week}`;
      if(period!==next){period=next;chosen=null;fantasy=null;fantasyAccount=null;stats=null;practice=null;}
      games=Games.build(result);
      loadedAt=Date.now();
      status.dataset.lag=result.diagnostics?.reconciled_statuses?.length?'1':'';
      status.textContent=`Updated ${clock.format(new Date())}${status.dataset.lag?' · Weekly scores used for delayed season game status':''}`;
    }catch(error){
      status.textContent=(loadedAt?`Refresh failed · Showing games from ${clock.format(new Date(loadedAt))}`:'NFL games unavailable · Select Refresh to retry')+` · ${error.message}`;
    }finally{
      gamesLoading=null;
      refresh.disabled=false;
    }
  })();
  render();
  await gamesLoading;
  render();
}

// ---- My leagues --------------------------------------------------------------

// Answers the league requests from what Command Center already holds. Only
// weekly lineups and opponent names go to Sleeper.
function hostGet(data){
  const base='/v1/user/'+encodeURIComponent(data.username);
  const byLeague=new Map(data.items.map(item=>[`/v1/league/${encodeURIComponent(item.league.league_id)}/rosters`,item.rosters]));
  return async path=>{
    if(path===base)return {user_id:data.userId,username:data.username};
    if(path.startsWith(`/v1/user/${encodeURIComponent(data.userId)}/leagues/`))return data.items.map(item=>item.league);
    if(byLeague.has(path))return byLeague.get(path);
    if(metadata.has(path))return metadata.get(path);
    const result=await get(path);
    if(!path.includes('/matchups/')&&result&&typeof result==='object')metadata.set(path,result);
    return result;
  };
}

async function loadStats(season,week){
  try{
    const response=await fetch(`https://api.sleeper.com/stats/nfl/${season}/${week}?season_type=regular`,{cache:'no-store'});
    return response.ok?await response.json():null;
  }catch(_){return null;}
}

const practiceEnabled=!['localhost','127.0.0.1','[::1]'].includes(location.hostname)||new URLSearchParams(location.search).get('injuryPreview')==='1';
async function loadPractice(season,week){
  if(!practiceEnabled)return null;
  try{
    const response=await fetch('./nfl_injuries_staging.json',{cache:'no-store'});
    if(!response.ok)return null;
    const data=await response.json();
    return NFLStagingSnapshotValidation.validateStagingSnapshot(data).valid&&data.season===season&&data.week===week&&data.season_type==='REG'?data:null;
  }catch(_){return null;}
}

// Playoff opponents come from the brackets, which can arrive after the lineups.
const opponentKey=data=>data.items.map(item=>item.league.league_id+':'+host().opponent(item)).join();
const needsFantasy=data=>Boolean(data?.username&&data.directory&&period)&&
  (fantasyLoading?loadingOpponents!==opponentKey(data):fantasyAccount!==data.account||loadingOpponents!==opponentKey(data));

async function loadFantasy(){
  const data=host()?.data();
  if(!period||!data?.username||!data.directory)return;
  loadingOpponents=opponentKey(data);
  const opponents=new Map(data.items.map(item=>[String(item.league.league_id),host().opponent(item)]));
  const version=++fantasyVersion,key=period;
  const [season,week]=key.split('-').map(Number);
  if(fantasyAccount!==data.account){fantasy=null;stats=null;metadata=new Map();}
  fantasyLoading=true;fantasyError='';render();
  try{
    const [result,weekStats,snapshot]=await Promise.all([
      Starters.load(hostGet(data),data.username,season,week,async()=>data.directory,fantasy,league=>opponents.get(String(league.league_id))),
      loadStats(season,week),loadPractice(season,week)
    ]);
    if(version!==fantasyVersion||key!==period||host()?.data()?.account!==data.account)return;
    fantasy=result;fantasyAccount=data.account;stats=weekStats;
    practice=snapshot||practice;
  }catch(error){
    if(version===fantasyVersion)fantasyError=error.message;
  }finally{
    if(version===fantasyVersion){fantasyLoading=false;render();}
  }
}

async function reload(){await loadGames();await loadFantasy();}

// Called by app.js whenever leagues, filters or the player directory change.
let hostKey='';
function sync(){
  const data=host()?.data();
  if(!data?.username&&(fantasy||fantasyLoading)){++fantasyVersion;fantasy=null;fantasyAccount=null;fantasyLoading=false;stats=null;}
  const key=data?.username?[data.account,Boolean(data.directory),data.items.map(i=>i.league.league_id+':'+host().included(i)+':'+host().stake(i)+':'+host().opponent(i)).join()].join('|'):'';
  if(key===hostKey)return;
  hostKey=key;
  if(liveTab()&&needsFantasy(data))void loadFantasy();
  else render();
}

// ---- View --------------------------------------------------------------------

// Players in my filtered leagues, with the leagues' playoff stakes.
function view(){
  const data=host()?.data();
  if(!fantasy||!data?.username||fantasyAccount!==data.account)return null;
  const items=new Map(data.items.map(item=>[String(item.league.league_id),item]));
  const filtered=Starters.filterLeagues(fantasy,id=>items.has(id)&&host().included(items.get(id)));
  return {...Starters.exposure(filtered,stats),items,directory:data.directory};
}
const startersIn=(v,g)=>v?v.players.filter(p=>p.mine.length&&(p.team===g.away_team||p.team===g.home_team)).length:null;

function exposureHtml(g,v,open){
  if(!v){
    if(fantasyLoading)return '<p class="empty">Loading your lineups…</p>';
    if(fantasyError)return `<p class="empty">Your lineups are unavailable (${esc(fantasyError)}). Select Refresh to retry.</p>`;
    return '<p class="empty">Load your leagues on the Today tab to see your starters.</p>';
  }
  const [season,week]=period.split('-').map(Number);
  const mine=v.players.filter(p=>p.team===g.away_team||p.team===g.home_team);
  const starting=mine.filter(p=>p.mine.length||p.opponents.length),bench=mine.filter(p=>!p.mine.length&&!p.opponents.length);
  const options={
    open,stale:fantasy.stale,pprUnavailable:false,opponentCount:true,stackedName:true,
    designation:p=>Exposure.designationText(v.directory?.[p.id]?.injury_status),
    leagueIcon:l=>{const item=v.items.get(String(l.id));return item?host().icon(item):'';},
    stake:l=>{const item=v.items.get(String(l.id));return item?host().stake(item):'';},
    practice:p=>practice?NFLStagingPracticeAdapter.buildStagingPracticeCard({player_id:p.id,name:p.name,team:p.team},practice,{season,week,season_type:'REG'},new Date()):null
  };
  const starts=starting.reduce((n,p)=>n+p.mine.length,0);
  const benchId=`bench-${g.sleeper_game_id}`;
  return `<div class="gameday-exposure-title"><strong>Player exposure</strong><span>${plural(starting.filter(p=>p.mine.length).length,'starter')} · ${plural(starts,'start')}</span></div>`+
    Exposure.render(starting,{...options,prefix:`player-${g.sleeper_game_id}`,pprUnavailable:!stats,partial:Boolean(fantasy.failed||fantasy.opponentFailed),emptyMessage:'None of your starters are in this game.'}).body+
    (bench.length?`<details class="gameday-bench" data-id="${esc(benchId)}" ${open.has(benchId)?'open':''}><summary>${plural(bench.length,'player')} on your bench only <span class="exposure-chevron" aria-hidden="true"></span></summary>${Exposure.render(bench,{...options,prefix:`player-${g.sleeper_game_id}`,legend:false}).body}</details>`:'');
}

const network=g=>networkHtml(g.details.broadcast.channel);
const logo=team=>`<span class="gameday-logo"><b>${esc(team)}</b><img src="https://sleepercdn.com/images/team_logos/nfl/${esc(team.toLowerCase())}.png" alt="${esc(names[team]||team)} logo" onload="this.previousElementSibling.hidden=true" onerror="this.hidden=true"></span>`;
const shortRecord=value=>value?value.replace(/^(\d+-\d+)-0$/,'$1'):'';

function gameState(g,now){
  const p=g.details.game_progress;
  if(g.game_state==='FINAL')return p.is_overtime?'Final/OT':'Final';
  if(g.game_state==='SCHEDULED')return Date.parse(g.kickoff)<=now?'Started · Refresh for the score':'';
  return String(p.quarter).toUpperCase()==='HALF'?'Halftime':[p.quarter||'In progress',p.time_remaining].filter(Boolean).join(' · ');
}

function gameHtml(g,v,open,now){
  const p=g.details.game_progress,scored=g.game_state!=='SCHEDULED';
  const live=Games.isLive(g,now),state=gameState(g,now);
  const vikings=g.away_team==='MIN'||g.home_team==='MIN',top=Games.isTopGame(g);
  const spread=Games.spreadOf(g),count=startersIn(v,g);
  const side=(team,record)=>`${esc(team)}${record?` <span class="gameday-record">${esc(shortRecord(record))}</span>`:''}`;
  const title=scored
    ?`${esc(g.away_team)} <span class="gameday-score">${p.away_score??'—'} – ${p.home_score??'—'}</span> ${esc(g.home_team)}`
    :`${side(g.away_team,g.details.team_records.away)} at ${side(g.home_team,g.details.team_records.home)}`;
  const line=state
    ?`<span class="game-state ${live?'live':''}">${esc(state)}</span> · ${network(g)}`
    :[esc(clock.format(new Date(g.kickoff))),network(g),spread?esc(spread.team?`${spread.team} by ${spread.points}`:'Even'):null].filter(Boolean).map(x=>`<span>${x}</span>`).join(' · ');
  const tiles=visibleChannels(host()?.data()?.username,g.details.broadcast.channel,g.away_team,g.home_team);
  const isOpen=open.has(g.sleeper_game_id);
  return `<details class="gameday-game ${top?'is-top':''}" data-id="${esc(g.sleeper_game_id)}" ${isOpen?'open':''}><summary><span class="gameday-logos">${logo(g.away_team)}${logo(g.home_team)}</span><span class="gameday-game-text"><span class="gameday-teams">${title}</span><span class="gameday-line">${line}</span></span><span class="gameday-game-side">${top?'<span class="gameday-tag">Top game</span>':vikings?'<span class="gameday-tag">Vikings</span>':''}${count===null?'':`<span class="gameday-starters">${plural(count,'starter')}</span>`}</span></summary><div class="gameday-game-body">${tiles.length?`<div class="gameday-channels">${tiles.map(t=>`<div><span>${esc(t.team)} · TV channel</span><strong>${t.number}</strong></div>`).join('')}</div>`:''}<p class="gameday-weather">${esc(Games.conditions(g.details))}</p>${exposureHtml(g,v,open)}</div></details>`;
}

function hoursText(w){
  const first=w.kickoffs[0],end=w.kickoffs[w.kickoffs.length-1]+GAME_MS;
  return `${clock.format(new Date(first))} to about ${clock.format(new Date(end))}`;
}

function stripHtml(list,selected){
  return list.map(w=>{
    const date=dayNumber.format(new Date(w.kickoffs[0]));
    const words={live:'on now',next:'up next',final:'finished',upcoming:''}[w.status];
    const label=[`${w.label}, ${monthDay.format(new Date(w.kickoffs[0]))}`,plural(w.games.length,'game'),w.top?plural(w.top,'top game'):'',words].filter(Boolean).join(', ');
    return `<button type="button" class="gameday-day is-${w.status}" data-window="${w.key}" aria-pressed="${w.key===selected}" aria-label="${esc(label)}"><span>${w.day}</span><strong>${w.part||date}</strong><span class="gameday-day-count">${w.games.length}</span><span class="gameday-day-dots" aria-hidden="true">${'<i></i>'.repeat(w.top)}</span></button>`;
  }).join('');
}

function panelHtml(w,v,open,now){
  const count=v?v.players.filter(p=>p.mine.length&&w.games.some(g=>p.team===g.away_team||p.team===g.home_team)).length:null;
  const finals=w.games.filter(g=>g.game_state==='FINAL').length;
  const note=w.status==='live'?`<p class="gameday-when is-live">${w.live} on now${w.nextKickoff?` · next at ${esc(clock.format(new Date(w.nextKickoff)))}`:''}</p>`
    :w.status==='next'?`<p class="gameday-when">Up next · <strong>starts in ${Games.countdown(w.nextKickoff,now)}</strong></p>`
    :w.status==='final'?'<p class="gameday-when">Finished</p>':'';
  return `<div class="gameday-window is-${w.status}" data-window="${w.key}"><h3>${w.label} <span>${esc(monthDay.format(new Date(w.kickoffs[0])))}</span></h3>${note}${w.status==='final'?'':`<p>${esc(hoursText(w))}</p>`}<p>${plural(w.games.length,'game')}${finals&&w.status!=='final'?` · ${finals} final`:''} · ${w.top?`<strong>${plural(w.top,'top game')}</strong>`:'no top games'}${count===null?'':` · <span class="gameday-starters">${plural(count,'starter')}</span>`}</p></div>${w.games.map(g=>gameHtml(g,v,open,now)).join('')}`;
}

function coverageHtml(open){
  const data=host()?.data();
  if(!fantasy||!data?.username)return '';
  const e=Starters.exposure(fantasy,stats);
  const issues=[...fantasy.issues,...e.benchIssues,...fantasy.mappingIssues,...data.failed.map(name=>({league:name,reason:'League could not be loaded'}))];
  const review=issues.length||fantasy.stale.length||!stats;
  const notes=[fantasy.bestBall?`${plural(fantasy.bestBall,'Best Ball league')} not included`:'',fantasy.stale.length?`${plural(fantasy.stale.length,'league')} showing previous data`:'',stats?'':'Full-PPR scores unavailable'].filter(Boolean).join(' · ');
  return `<details id="gamedayCoverage" data-id="coverage" ${open.has('coverage')?'open':''}><summary>Data coverage · ${review?'Review details':'No reported issues'}</summary>${notes?`<p>${esc(notes)}</p>`:''}${issues.length?`<ul>${issues.map(x=>`<li>${esc(x.league||'Unnamed league')}: ${esc(x.reason)}</li>`).join('')}</ul>`:''}</details>`;
}

let drawn={strip:'',panel:'',coverage:''};
function put(element,html,key){
  if(drawn[key]===html)return;
  drawn[key]=html;
  const focused=element.contains(document.activeElement)?document.activeElement:null;
  const focusKey=focused&&(focused.dataset.window?`[data-window="${focused.dataset.window}"]`:focused.parentElement?.dataset?.id?`[data-id="${CSS.escape(focused.parentElement.dataset.id)}"] > summary`:null);
  element.innerHTML=html;
  if(focusKey)element.querySelector(focusKey)?.focus({preventScroll:true});
}

function render(){
  const now=Date.now(),list=Games.summarize(games,now);
  const summary=byId('gamedaySectionSummary');
  if(!list.length){
    put(strip,'','strip');put(panel,'','panel');
    summary.textContent=gamesLoading?'Loading NFL games…':'NFL games, scores and your starters';
    return;
  }
  // Follow the games: when a window starts or a new one is next, go back to
  // the automatic choice.
  const key=list.map(w=>w.key+(w.status==='live'||w.status==='next'?w.status:'')).join();
  if(key!==autoKey){autoKey=key;chosen=null;}
  const selected=list.find(w=>w.key===chosen)||list.find(w=>w.key===Games.defaultWindow(list));
  const v=view();
  const open=new Set([...section.querySelectorAll('details[data-id][open]')].map(d=>d.dataset.id));
  const live=list.reduce((n,w)=>n+w.live,0);
  summary.textContent=`Week ${period.split('-')[1]} · ${plural(games.length,'game')}${live?` · ${live} on now`:''}`;
  strip.style.setProperty('--gameday-days',list.length);
  const scroller=section.closest('.tab-panel'),top=scroller?.scrollTop;
  put(strip,stripHtml(list,selected.key),'strip');
  put(panel,panelHtml(selected,v,open,now),'panel');
  put(byId('gamedayCoverageHost'),coverageHtml(open),'coverage');
  if(scroller&&scroller.scrollTop!==top)scroller.scrollTop=top;
}

// ---- Events --------------------------------------------------------------------

strip.addEventListener('click',event=>{
  const button=event.target.closest('button[data-window]');
  if(!button)return;
  chosen=button.dataset.window;
  render();
});
refresh.addEventListener('click',event=>{
  // The button sits in the section header; do not also close the section.
  event.preventDefault();event.stopPropagation();
  void reload();
});
function enterLive(){
  if(!liveTab()||document.hidden)return;
  if(Date.now()-loadedAt>STALE_MS)void reload();
  else if(needsFantasy(host()?.data()))void loadFantasy();
  else render();
}
new MutationObserver(enterLive).observe(document.body,{attributes:true,attributeFilter:['data-active-tab']});
document.addEventListener('visibilitychange',enterLive);
setInterval(()=>{if(liveTab()&&!document.hidden)render();},30*1000);

globalThis.SCCGameDay={sync,refresh:reload};

// The former GameDay page (gameday.html) forwards here. Load the saved
// account, so its bookmark still opens on your players.
function arrive(){
  if(location.hash==='#gameday'){
    history.replaceState(null,'',location.pathname+location.search);
    const username=byId('sleeperUsername'),load=byId('loadButton');
    if(username?.value.trim()&&load&&!load.disabled)load.click();
  }
  enterLive();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',arrive);else arrive();
})();
