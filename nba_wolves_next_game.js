(function(){
'use strict';
// WOLVES.1: Timberwolves "Next Game" card. Pure data and rendering helpers shared by the
// browser (gameday_wolves.js), the scheduled collector (collect_wolves_next_game.js) and tests.
const TEAM='MIN';
const FEED_URL='https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json';
const LOGO_BASE='https://sleepercdn.com/images/team_logos/nba/';
const DAY=864e5;
const NAMES={ATL:'Hawks',BOS:'Celtics',BKN:'Nets',CHA:'Hornets',CHI:'Bulls',CLE:'Cavaliers',DAL:'Mavericks',DEN:'Nuggets',DET:'Pistons',GSW:'Warriors',HOU:'Rockets',IND:'Pacers',LAC:'Clippers',LAL:'Lakers',MEM:'Grizzlies',MIA:'Heat',MIL:'Bucks',MIN:'Timberwolves',NOP:'Pelicans',NYK:'Knicks',OKC:'Thunder',ORL:'Magic',PHI:'76ers',PHX:'Suns',POR:'Trail Blazers',SAC:'Kings',SAS:'Spurs',TOR:'Raptors',UTA:'Jazz',WAS:'Wizards'};
// Teams whose abbreviation differs between data providers. Used for Sleeper matching and logo fallbacks.
const GROUPS=[['GSW','GS'],['NOP','NO'],['NYK','NY'],['SAS','SA'],['PHX','PHO'],['UTA','UTAH'],['BKN','BRK'],['CHA','CHO'],['WAS','WSH']];
const tv='<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 3 4 4 4-4M8 23h8"/></svg>';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function variants(code){const c=String(code||'').toUpperCase();const g=GROUPS.find(x=>x.includes(c));return g?[c,...g.filter(x=>x!==c)]:[c];}
function sameTeam(a,b){return variants(a).includes(String(b||'').toUpperCase());}
function clean(v){if(typeof v!=='string')return null;const s=v.replace(/[\u0000-\u001f\u007f]/g,'').trim();return s&&s.length<=60?s:null;}
function parseISO(v){if(typeof v!=='string')return null;const t=Date.parse(v);return Number.isFinite(t)?new Date(t).toISOString():null;}
function list(arr){
  if(!Array.isArray(arr))return [];
  const seen=new Set(),out=[];
  for(const b of arr){
    if(!b||typeof b!=='object')continue;
    const display=clean(b.broadcasterDisplay)||clean(b.broadcastDisplay)||clean(b.broadcasterName);
    const abbr=clean(b.broadcasterAbbreviation)||clean(b.broadcastAbbreviation);
    const label=abbr||display;
    if(!label||seen.has(label.toLowerCase()))continue;
    seen.add(label.toLowerCase());
    out.push({label,name:display&&display!==label?display:null});
  }
  return out;
}
// null means the feed gave no broadcaster object at all (unknown); empty arrays mean nothing is listed.
function broadcasts(raw){
  if(!raw||typeof raw!=='object')return null;
  const national=[].concat(Array.isArray(raw.nationalBroadcasters)?raw.nationalBroadcasters:[],Array.isArray(raw.nationalOttBroadcasters)?raw.nationalOttBroadcasters:[]);
  return {national:list(national),away:list(raw.awayTvBroadcasters),home:list(raw.homeTvBroadcasters)};
}
function team(t){
  if(!t||typeof t!=='object')return null;
  const code=String(t.teamTricode||'').toUpperCase();
  if(!/^[A-Z]{2,4}$/.test(code))return null;
  const n=x=>Number.isInteger(x)&&x>=0?x:null;
  return {code,name:clean(t.teamName)||NAMES[code]||code,city:clean(t.teamCity),wins:n(t.wins),losses:n(t.losses)};
}
function normalizeGame(g){
  if(!g||typeof g!=='object')return null;
  const id=typeof g.gameId==='string'||typeof g.gameId==='number'?String(g.gameId):null;
  const tipoff=parseISO(g.gameDateTimeUTC),home=team(g.homeTeam),away=team(g.awayTeam);
  if(!id||!tipoff||!home||!away||home.code===away.code)return null;
  const post=String(g.postponedStatus??'N').trim().toUpperCase();
  return {gameId:id,tipoff,status:Number.isInteger(g.gameStatus)?g.gameStatus:null,postponed:post!==''&&post!=='N',away,home,arena:{name:clean(g.arenaName),city:clean(g.arenaCity),state:clean(g.arenaState)},broadcasts:broadcasts(g.broadcasters)};
}
// Builds the published snapshot from the NBA league schedule feed. Throws on any shape problem so a
// scheduled run fails loudly instead of publishing a wrong "next game".
function extractUpcoming(feed,{now=new Date(),team:code=TEAM,limit=5}={}){
  const ls=feed&&feed.leagueSchedule;
  if(!ls||!Array.isArray(ls.gameDates)||!ls.gameDates.length)throw new Error('NBA schedule feed has no gameDates');
  const season=/^\d{4}-\d{2}$/.test(String(ls.seasonYear))?String(ls.seasonYear):null;
  if(!season)throw new Error('NBA schedule feed has no valid seasonYear');
  let total=0,invalid=0;const games=[];
  for(const d of ls.gameDates){
    if(!d||!Array.isArray(d.games))continue;
    for(const raw of d.games){
      const tri=[raw&&raw.homeTeam&&raw.homeTeam.teamTricode,raw&&raw.awayTeam&&raw.awayTeam.teamTricode];
      if(!tri.includes(code))continue;
      total++;
      const g=normalizeGame(raw);
      if(!g){invalid++;continue;}
      if(g.status!==3&&Date.parse(g.tipoff)>now.getTime())games.push(g);
    }
  }
  if(!total)throw new Error(`NBA schedule feed has no ${code} games`);
  if(invalid)throw new Error(`${invalid} ${code} games in the NBA schedule feed failed validation`);
  games.sort((a,b)=>Date.parse(a.tipoff)-Date.parse(b.tipoff)||a.gameId.localeCompare(b.gameId));
  return {schemaVersion:1,generatedAt:now.toISOString(),team:code,seasonYear:season,sleeperSeason:Number(season.slice(0,4)),source:{name:'NBA schedule feed',url:FEED_URL},games:games.slice(0,limit)};
}
function validateData(data){
  const bad=reason=>({ok:false,reason});
  if(!data||typeof data!=='object'||Array.isArray(data))return bad('Schedule file is not an object');
  if(data.schemaVersion!==1)return bad('Unsupported schedule file version');
  if(!Array.isArray(data.games))return bad('Schedule file has no games list');
  if(data.generatedAt!==null&&!Number.isFinite(Date.parse(data.generatedAt)))return bad('Schedule file has an invalid update time');
  if(data.generatedAt!==null&&!Number.isInteger(data.sleeperSeason))return bad('Schedule file has no season');
  for(const g of data.games){
    if(!g||typeof g.gameId!=='string'||!Number.isFinite(Date.parse(g.tipoff)))return bad('Schedule file has an invalid game');
    for(const side of ['home','away'])if(!g[side]||!/^[A-Z]{2,4}$/.test(String(g[side].code)))return bad('Schedule file has an invalid team');
    const b=g.broadcasts;
    if(b!==null&&b!==undefined&&(typeof b!=='object'||!['national','away','home'].every(k=>Array.isArray(b[k]))))return bad('Schedule file has invalid broadcasts');
  }
  return {ok:true};
}
function pickNext(data,now=new Date()){return (data.games||[]).filter(g=>Date.parse(g.tipoff)>now.getTime()).sort((a,b)=>Date.parse(a.tipoff)-Date.parse(b.tipoff))[0]||null;}
function etDate(iso){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(iso));}
function dayNumber(ymd){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd||''));return m?Date.UTC(+m[1],+m[2]-1,+m[3])/DAY:null;}
function walkGames(node,out,depth){
  if(!node||typeof node!=='object'||depth>5)return out;
  if(!Array.isArray(node)&&node.home&&node.away&&typeof node.home==='object'&&typeof node.away==='object'&&typeof node.home.team==='string'&&typeof node.away.team==='string'){out.push(node);return out;}
  for(const v of Array.isArray(node)?node:Object.values(node))walkGames(v,out,depth+1);
  return out;
}
const validRecord=r=>typeof r==='string'&&/^\d{1,2}-\d{1,2}$/.test(r)?r:null;
// Finds the Sleeper schedule entry for this game (same teams and side, date within one day of the
// Eastern-time tip-off date). Returns null when there is no single unambiguous match.
function sleeperRecords(schedule,game){
  const target=dayNumber(etDate(game.tipoff));
  let best=null,bestDiff=Infinity,tie=false;
  for(const g of walkGames(schedule,[],0)){
    if(!sameTeam(game.home.code,g.home.team)||!sameTeam(game.away.code,g.away.team))continue;
    const n=dayNumber(g.date);
    if(n===null||target===null)continue;
    const diff=Math.abs(n-target);
    if(diff>1)continue;
    if(diff<bestDiff){best=g;bestDiff=diff;tie=false;}else if(diff===bestDiff)tie=true;
  }
  if(!best||tie)return null;
  const away=validRecord(best.away.record),home=validRecord(best.home.record);
  return away||home?{away,home}:null;
}
// The NBA feed's own win-loss totals are only a fallback: a 0-0 total is treated as unknown and
// the numbers are used only while the snapshot is fresh.
function fallbackRecords(game,generatedAt,now=new Date()){
  const fresh=generatedAt&&now.getTime()-Date.parse(generatedAt)<=2*DAY;
  const r=t=>fresh&&t.wins!==null&&t.losses!==null&&t.wins+t.losses>0?`${t.wins}-${t.losses}`:null;
  const away=r(game.away),home=r(game.home);
  return {away,home,source:away||home?'nba':null};
}
function formatWhen(iso,zone){
  try{
    const d=new Date(iso);
    return {
      day:new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',month:'short',day:'numeric'}).format(d),
      time:new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(d)
    };
  }catch(_){return null;}
}
function logo(t){
  const [first,...rest]=variants(t.code).map(c=>LOGO_BASE+c.toLowerCase()+'.png');
  const alts=rest.join(',');
  return `<div class="logo"><b>${esc(t.code)}</b><img src="${esc(first)}" alt="${esc(t.name)} logo" data-alts="${esc(alts)}" onload="this.previousElementSibling.hidden=true" onerror="var a=(this.dataset.alts||'').split(',').filter(Boolean);if(a.length){this.dataset.alts=a.slice(1).join(',');this.src=a[0];}else{this.hidden=true;}"></div>`;
}
const teamBlock=(t,record)=>`<div class="team">${logo(t)}<div class="record">${esc(record||'Record unavailable')}</div></div>`;
function chips(items){return `<div class="tile-items">${items.map(i=>`<span class="channel${i.label.length>6?' long':''}">${tv}${esc(i.label)}</span>${i.name?`<span class="conditions">${esc(i.name)}</span>`:''}`).join('')}</div>`;}
function watch(g){
  const b=g.broadcasts;
  const local=b?[['away',`${g.away.code} · AWAY TV`],['home',`${g.home.code} · HOME TV`]].filter(([k])=>b[k].length):[];
  const national=b&&b.national.length?[['national','NATIONAL TV']]:[];
  if(!local.length&&!national.length)return '<p class="empty wolves-tv">TV listing not published yet.</p>';
  const grid=tiles=>tiles.length?`<div class="channel-grid ${tiles.length===1?'one':''}">${tiles.map(([k,label])=>`<div><span class="channel-team">${esc(label)}</span>${chips(b[k])}</div>`).join('')}</div>`:'';
  return `<div class="channel-section"><span class="channel-label">WHERE TO WATCH</span></div>${grid(local)}${grid(national)}`;
}
function dayCount(generatedAt,now){const t=Date.parse(generatedAt);return Number.isFinite(t)?Math.floor((now.getTime()-t)/DAY):null;}
function note(state,now){
  const g=state.generatedAt?formatWhen(state.generatedAt,'UTC'):null;
  const rec=state.records||{};
  const parts=[rec.source==='sleeper'?'Records: Sleeper.':rec.source==='nba'?'Records: NBA schedule feed (Sleeper unavailable).':'Records unavailable.'];
  parts.push(`Tip-off and TV: NBA schedule feed${g?`, updated ${g.day}`:''}. Channels vary by TV market and blackouts may apply; not verified.`);
  const age=dayCount(state.generatedAt,now);
  if(age!==null&&age>8)parts.push(`Schedule data is ${age} days old.`);
  return `<p class="wolves-note">${esc(parts.join(' '))}</p>`;
}
function card(state,zone,now){
  const g=state.game,when=formatWhen(g.tipoff,zone);
  const rec=state.records||{};
  const place=[g.arena.name,g.arena.city].filter(Boolean).join(' · ');
  const kick=g.postponed?'Postponed · New date to be announced':when?`${when.day} · ${when.time}`:'Tip-off time unavailable';
  return `<article class="game favorite"><div class="game-top"><div class="meta"><span class="rank">Next game</span><span class="game-state">${g.postponed?'Postponed':'Upcoming'}</span></div><div class="teams">${teamBlock(g.away,rec.away)}<div class="conditions">AT</div>${teamBlock(g.home,rec.home)}</div><div class="broadcast"><div class="kickoff">${esc(kick)}</div>${place?`<span class="conditions">${esc(place)}</span>`:''}</div>${watch(g)}</div>${note(state,now)}</article>`;
}
// state.kind: loading | failed | pending | none | ready
function renderSection(state,{zone='America/Chicago',now=new Date(),open=false}={}){
  const when=state.kind==='ready'?formatWhen(state.game.tipoff,zone):null;
  const desc={loading:'Loading…',failed:'Unavailable',pending:'Waiting for first schedule update',none:'No upcoming games scheduled',ready:state.kind==='ready'?(state.game.postponed?'Postponed':when?`${when.day} · ${when.time}`:'Tip-off time unavailable'):''}[state.kind]||'';
  const body={
    loading:'<p class="empty" role="status">Loading Timberwolves schedule…</p>',
    failed:`<p class="empty" role="status">Timberwolves schedule unavailable${state.message?` (${esc(state.message)})`:''}. Select Refresh to retry.</p>`,
    pending:'<p class="empty" role="status">The schedule file has not been published yet. It is refreshed once a day after the schedule workflow is enabled.</p>',
    none:'<p class="empty" role="status">No upcoming Timberwolves games are scheduled.</p>',
    ready:state.kind==='ready'?card(state,zone,now):''
  }[state.kind]||'';
  return `<details class="window wolves" data-id="wolves" ${open?'open':''}><summary class="section-toggle"><div><span class="section-title">Timberwolves · Next Game</span><span class="section-description">${esc(desc)}</span></div><span class="chev" aria-hidden="true"></span></summary><div class="games">${body}</div></details>`;
}
const api={TEAM,FEED_URL,NAMES,variants,sameTeam,normalizeGame,extractUpcoming,validateData,pickNext,sleeperRecords,fallbackRecords,formatWhen,renderSection};
if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.NBA_WolvesNextGame=api;
})();
