(function(){
'use strict';
// WOLVES.1A: Timberwolves "Next Game" card. Pure data and rendering helpers shared by the browser
// (gameday_wolves.js), the scheduled collector (collect_wolves_next_game.js) and tests.
// Tip-off, logos and TV listings come from ESPN's public team schedule; records come from Sleeper.
const TEAM='MIN';
const FEED_URL='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/min/schedule';
const LOGO_HOST='https://a.espncdn.com/';
const SLEEPER_LOGO_BASE='https://sleepercdn.com/images/team_logos/nba/';
const DAY=864e5;
// The snapshot has no live feed, so a game counts as started for this long after its scheduled tip-off.
const STARTED_MS=3.5*36e5;
const STARTED_STATUSES=['STATUS_SCHEDULED','STATUS_IN_PROGRESS','STATUS_HALFTIME','STATUS_END_PERIOD','STATUS_FINAL'];
const recentlyStarted=(g,now)=>{const age=now.getTime()-Date.parse(g.tipoff);return g.timeKnown!==false&&age>=0&&age<STARTED_MS;};
const NAMES={ATL:'Hawks',BOS:'Celtics',BKN:'Nets',CHA:'Hornets',CHI:'Bulls',CLE:'Cavaliers',DAL:'Mavericks',DEN:'Nuggets',DET:'Pistons',GSW:'Warriors',HOU:'Rockets',IND:'Pacers',LAC:'Clippers',LAL:'Lakers',MEM:'Grizzlies',MIA:'Heat',MIL:'Bucks',MIN:'Timberwolves',NOP:'Pelicans',NYK:'Knicks',OKC:'Thunder',ORL:'Magic',PHI:'76ers',PHX:'Suns',POR:'Trail Blazers',SAC:'Kings',SAS:'Spurs',TOR:'Raptors',UTA:'Jazz',WAS:'Wizards'};
// Teams whose abbreviation differs between providers (ESPN uses UTAH, GS, NO, NY, SA, WSH). The first
// entry is the canonical code stored in the snapshot; all are tried for Sleeper matching and logos.
const GROUPS=[['GSW','GS'],['NOP','NO'],['NYK','NY'],['SAS','SA'],['PHX','PHO'],['UTA','UTAH'],['BKN','BRK'],['CHA','CHO'],['WAS','WSH']];
const icon={
  tv:'<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 3 4 4 4-4M8 23h8"/></svg>',
  streaming:'<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/></svg>'
};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function canonical(code){const c=String(code||'').toUpperCase();const g=GROUPS.find(x=>x.includes(c));return g?g[0]:c;}
function variants(code){const c=String(code||'').toUpperCase();const g=GROUPS.find(x=>x.includes(c));return g?[c,...g.filter(x=>x!==c)]:[c];}
function sameTeam(a,b){return variants(a).includes(String(b||'').toUpperCase());}
function clean(v){if(typeof v!=='string')return null;const s=v.replace(/[\u0000-\u001f\u007f]/g,'').trim();return s&&s.length<=60?s:null;}
function parseISO(v){if(typeof v!=='string')return null;const t=Date.parse(v);return Number.isFinite(t)?new Date(t).toISOString():null;}
const validRecord=r=>typeof r==='string'&&/^\d{1,2}-\d{1,2}$/.test(r)?r:null;
const validLogo=u=>typeof u==='string'&&u.startsWith(LOGO_HOST)&&/^https:\/\/a\.espncdn\.com\/[\w\-./]+$/.test(u)?u:null;

// ESPN broadcast entries look like {type:{shortName:'TV'|'Streaming'},market:{type:'National'|'Home'|'Away'},media:{shortName}}.
// Home and Away are relative to the game's home and away teams. null means ESPN gave no list (unknown).
const MARKETS={national:'national',home:'home',away:'away'};
const KINDS={tv:'tv',streaming:'streaming'};
function stationLabel(item){
  const raw=clean(item&&item.media&&item.media.shortName);
  return raw?raw.replace(/^([A-Z]{3,5})-TV$/,'$1'):null; // KJZZ-TV is shown as the call letters, KJZZ
}
function parseBroadcasts(list){
  if(!Array.isArray(list))return null;
  const out={national:[],away:[],home:[]},seen=new Set();
  for(const b of list){
    if(!b||typeof b!=='object')continue;
    const market=MARKETS[String(b.market&&b.market.type||'').toLowerCase()];
    const kind=KINDS[String(b.type&&b.type.shortName||'').toLowerCase()];
    const label=stationLabel(b);
    if(!market||!kind||!label)continue;
    const key=`${market}|${kind}|${label.toLowerCase()}`;
    if(seen.has(key))continue;
    seen.add(key);
    out[market].push({label,kind});
  }
  return out;
}
function pickLogo(t){
  const logos=Array.isArray(t.logos)?t.logos:[];
  const has=(l,rel)=>l&&Array.isArray(l.rel)&&l.rel.includes('full')&&l.rel.includes(rel)&&!l.rel.includes('scoreboard');
  const dark=logos.find(l=>has(l,'dark')),light=logos.find(l=>has(l,'default'));
  // The page is dark, so prefer ESPN's dark-background logo.
  return validLogo(dark&&dark.href)||validLogo(light&&light.href)||validLogo(t.logo)||null;
}
function team(c){
  const t=c&&c.team;
  if(!t||typeof t!=='object')return null;
  const raw=clean(t.abbreviation);
  if(!raw||!/^[A-Za-z]{2,4}$/.test(raw))return null;
  const code=canonical(raw);
  return {code,name:clean(t.shortDisplayName)||NAMES[code]||code,record:null,logo:pickLogo(t)};
}
function normalizeEvent(e,teamCode){
  if(!e||typeof e!=='object')return null;
  const comp=Array.isArray(e.competitions)?e.competitions[0]:null;
  if(!comp||typeof comp!=='object')return null;
  const id=typeof e.id==='string'||typeof e.id==='number'?String(e.id):null;
  const tipoff=parseISO(e.date||comp.date);
  const competitors=Array.isArray(comp.competitors)?comp.competitors:[];
  const home=team(competitors.find(c=>c&&c.homeAway==='home')),away=team(competitors.find(c=>c&&c.homeAway==='away'));
  if(!id||!tipoff||!home||!away||home.code===away.code)return null;
  if(home.code!==teamCode&&away.code!==teamCode)return null;
  const type=comp.status&&comp.status.type;
  const venue=comp.venue&&typeof comp.venue==='object'?comp.venue:{};
  const address=venue.address&&typeof venue.address==='object'?venue.address:{};
  return {gameId:id,tipoff,timeKnown:e.timeValid!==false&&comp.timeValid!==false,status:clean(type&&type.name),away,home,arena:{name:clean(venue.fullName),city:clean(address.city),state:clean(address.state)},broadcasts:parseBroadcasts(comp.broadcasts)};
}
// Builds the published snapshot from ESPN's team schedule. Throws on any shape problem so a scheduled
// run fails loudly instead of publishing a wrong "next game".
function extractUpcoming(feed,{now=new Date(),team:code=TEAM,limit=5}={}){
  if(!feed||typeof feed!=='object'||!Array.isArray(feed.events)||!feed.events.length)throw new Error('ESPN schedule feed has no events');
  if(!feed.team||String(feed.team.abbreviation).toUpperCase()!==code)throw new Error(`ESPN schedule feed is not for ${code}`);
  const year=feed.season&&feed.season.year;
  if(!Number.isInteger(year)||year<2000||year>2100)throw new Error('ESPN schedule feed has no valid season year');
  const label=String(feed.season.displayName||'');
  const seasonYear=/^\d{4}-\d{2}$/.test(label)?label:`${year-1}-${String(year).slice(2)}`;
  const teamRecord=validRecord(feed.team.recordSummary);
  let invalid=0;const games=[],started=[];
  for(const e of feed.events){
    const g=normalizeEvent(e,code);
    if(!g){invalid++;continue;}
    const upcoming=g.status==='STATUS_SCHEDULED'&&Date.parse(g.tipoff)>now.getTime();
    // A refresh during a game must not drop it from the snapshot.
    const current=STARTED_STATUSES.includes(g.status)&&recentlyStarted(g,now);
    if(upcoming||current){
      for(const side of [g.home,g.away])if(side.code===code)side.record=teamRecord;
      (current?started:games).push(g);
    }
  }
  if(invalid)throw new Error(`${invalid} events in the ESPN schedule feed failed validation`);
  games.sort((a,b)=>Date.parse(a.tipoff)-Date.parse(b.tipoff)||a.gameId.localeCompare(b.gameId));
  return {schemaVersion:2,generatedAt:now.toISOString(),team:code,seasonYear,sleeperSeason:year-1,source:{name:'ESPN schedule feed',url:FEED_URL},games:[...started,...games.slice(0,limit)]};
}
function validateData(data){
  const bad=reason=>({ok:false,reason});
  if(!data||typeof data!=='object'||Array.isArray(data))return bad('Schedule file is not an object');
  if(data.schemaVersion!==2)return bad('Unsupported schedule file version');
  if(!Array.isArray(data.games))return bad('Schedule file has no games list');
  if(data.generatedAt!==null&&!Number.isFinite(Date.parse(data.generatedAt)))return bad('Schedule file has an invalid update time');
  if(data.generatedAt!==null&&!Number.isInteger(data.sleeperSeason))return bad('Schedule file has no season');
  for(const g of data.games){
    if(!g||typeof g.gameId!=='string'||!Number.isFinite(Date.parse(g.tipoff)))return bad('Schedule file has an invalid game');
    for(const side of ['home','away']){
      const t=g[side];
      if(!t||!/^[A-Z]{2,4}$/.test(String(t.code)))return bad('Schedule file has an invalid team');
      if(t.record!==null&&t.record!==undefined&&!validRecord(t.record))return bad('Schedule file has an invalid record');
      if(t.logo!==null&&t.logo!==undefined&&!validLogo(t.logo))return bad('Schedule file has an invalid logo');
    }
    const b=g.broadcasts;
    if(b!==null&&b!==undefined){
      if(typeof b!=='object')return bad('Schedule file has invalid broadcasts');
      for(const k of ['national','away','home'])
        if(!Array.isArray(b[k])||!b[k].every(i=>i&&typeof i.label==='string'&&i.label&&Object.values(KINDS).includes(i.kind)))return bad('Schedule file has invalid broadcasts');
    }
  }
  return {ok:true};
}
function pickNext(data,now=new Date()){return (data.games||[]).filter(g=>Date.parse(g.tipoff)>now.getTime()).sort((a,b)=>Date.parse(a.tipoff)-Date.parse(b.tipoff))[0]||null;}

// The most recent game that has tipped off and is probably still being played, or null.
function pickStarted(data,now=new Date()){return (data.games||[]).filter(g=>recentlyStarted(g,now)).sort((a,b)=>Date.parse(b.tipoff)-Date.parse(a.tipoff))[0]||null;}

// --- Sleeper records -------------------------------------------------------------------------
function etDate(iso){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(iso));}
function dayNumber(ymd){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd||''));return m?Date.UTC(+m[1],+m[2]-1,+m[3])/DAY:null;}
function walkGames(node,out,depth){
  if(!node||typeof node!=='object'||depth>5)return out;
  if(!Array.isArray(node)&&node.home&&node.away&&typeof node.home==='object'&&typeof node.away==='object'&&typeof node.home.team==='string'&&typeof node.away.team==='string'){out.push(node);return out;}
  for(const v of Array.isArray(node)?node:Object.values(node))walkGames(v,out,depth+1);
  return out;
}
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
// ESPN's schedule only carries the Timberwolves' own record, and only while the snapshot is fresh.
// It is a fallback for Sleeper's records; the opponent's record is left unknown rather than guessed.
function fallbackRecords(game,generatedAt,now=new Date()){
  const fresh=generatedAt&&now.getTime()-Date.parse(generatedAt)<=2*DAY;
  const r=t=>fresh?validRecord(t.record):null;
  const away=r(game.away),home=r(game.home);
  return {away,home,source:away||home?'espn':null};
}

// --- Rendering -------------------------------------------------------------------------------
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
  const sources=[...(t.logo?[t.logo]:[]),...variants(t.code).map(c=>SLEEPER_LOGO_BASE+c.toLowerCase()+'.png')];
  const [first,...rest]=sources;
  return `<div class="logo"><b>${esc(t.code)}</b><img src="${esc(first)}" alt="${esc(t.name)} logo" data-alts="${esc(rest.join(','))}" onload="this.previousElementSibling.hidden=true" onerror="var a=(this.dataset.alts||'').split(',').filter(Boolean);if(a.length){this.dataset.alts=a.slice(1).join(',');this.src=a[0];}else{this.hidden=true;}"></div>`;
}
const teamBlock=(t,record)=>`<div class="team">${logo(t)}<div class="record">${esc(record||'Record unavailable')}</div></div>`;
const chip=(item,kind)=>`<span class="channel${item.label.length>6?' long':''}">${icon[kind]}${esc(item.label)}</span>`;
// One tile per market. TV listings are the main chips; streaming-only markets show their streaming
// service instead; when both exist the streaming services appear as a caption.
function tile(label,items){
  const tv=items.filter(i=>i.kind==='tv'),streaming=items.filter(i=>i.kind==='streaming');
  const main=tv.length?tv:streaming,kind=tv.length?'tv':'streaming';
  const caption=tv.length&&streaming.length?`<span class="conditions">Also streaming: ${esc(streaming.map(i=>i.label).join(', '))}</span>`:'';
  return `<div><span class="channel-team">${esc(label)} ${kind==='tv'?'TV':'STREAMING'}</span><div class="tile-items">${main.map(i=>chip(i,kind)).join('')}${caption}</div></div>`;
}
function watch(g){
  const b=g.broadcasts;
  const local=b?[['away',`${g.away.code} · AWAY`],['home',`${g.home.code} · HOME`]].filter(([k])=>b[k].length):[];
  const national=b&&b.national.length?[['national','NATIONAL']]:[];
  if(!local.length&&!national.length)return '<p class="empty wolves-tv">TV listing not published yet.</p>';
  const grid=tiles=>tiles.length?`<div class="channel-grid ${tiles.length===1?'one':''}">${tiles.map(([k,label])=>tile(label,b[k])).join('')}</div>`:'';
  return `<div class="channel-section"><span class="channel-label">WHERE TO WATCH</span></div>${grid(local)}${grid(national)}`;
}
function dayCount(generatedAt,now){const t=Date.parse(generatedAt);return Number.isFinite(t)?Math.floor((now.getTime()-t)/DAY):null;}
function note(state,now){
  const g=state.generatedAt?formatWhen(state.generatedAt,'UTC'):null;
  const rec=state.records||{};
  const parts=[rec.source==='sleeper'?'Records: Sleeper.':rec.source==='espn'?'Records: ESPN schedule feed (Sleeper unavailable).':'Records unavailable.'];
  parts.push(`Tip-off, logos and TV: ESPN schedule feed${g?`, updated ${g.day}`:''}. Channels vary by TV market and blackouts may apply; not verified.`);
  const age=dayCount(state.generatedAt,now);
  if(age!==null&&age>8)parts.push(`Schedule data is ${age} days old.`);
  return `<p class="wolves-note">${esc(parts.join(' '))}</p>`;
}
function kickoff(g,zone){
  const when=formatWhen(g.tipoff,zone);
  if(!when)return 'Tip-off time unavailable';
  return g.timeKnown===false?`${when.day} · Time to be announced`:`${when.day} · ${when.time}`;
}
function card(state,zone,now,started=false){
  const g=started?state.started:state.game,rec=(started?state.startedRecords:state.records)||{};
  const place=[g.arena.name,g.arena.city].filter(Boolean).join(' · ');
  return `<article class="game favorite"><div class="game-top"><div class="meta"><span class="rank">${started?'Current game':'Next game'}</span><span class="game-state">${started?'Started':'Upcoming'}</span></div><div class="teams">${teamBlock(g.away,rec.away)}<div class="conditions">AT</div>${teamBlock(g.home,rec.home)}</div><div class="broadcast"><div class="kickoff">${esc(kickoff(g,zone))}</div>${place?`<span class="conditions">${esc(place)}</span>`:''}</div>${watch(g)}</div>${note({generatedAt:state.generatedAt,records:rec},now)}</article>`;
}
// state.kind: loading | failed | pending | none | ready
function renderSection(state,{zone='America/Chicago',now=new Date(),open=false}={}){
  const ready=state.kind==='ready';
  const next=ready&&state.game?kickoff(state.game,zone):'';
  const readyDesc=ready&&state.started?`Started ${kickoff(state.started,zone)}${next?` · Next: ${next}`:''}`:next;
  const desc={loading:'Loading…',failed:'Unavailable',pending:'Waiting for first schedule update',none:'No upcoming games scheduled',ready:readyDesc}[state.kind]||'';
  const body={
    loading:'<p class="empty" role="status">Loading Timberwolves schedule…</p>',
    failed:`<p class="empty" role="status">Timberwolves schedule unavailable${state.message?` (${esc(state.message)})`:''}. Select Refresh to retry.</p>`,
    pending:'<p class="empty" role="status">The schedule file has not been published yet. It is refreshed once a day after the schedule workflow is enabled.</p>',
    none:'<p class="empty" role="status">No upcoming Timberwolves games are scheduled.</p>',
    ready:ready?(state.started?card(state,zone,now,true):'')+(state.game?card(state,zone,now):''):''
  }[state.kind]||'';
  return `<details class="window wolves" data-id="wolves" ${open?'open':''}><summary class="section-toggle"><div><span class="section-title">Timberwolves · ${ready&&state.started?'Games':'Next Game'}</span><span class="section-description">${esc(desc)}</span></div><span class="chev" aria-hidden="true"></span></summary><div class="games">${body}</div></details>`;
}
const api={TEAM,FEED_URL,NAMES,canonical,variants,sameTeam,normalizeEvent,extractUpcoming,validateData,pickNext,pickStarted,sleeperRecords,fallbackRecords,formatWhen,renderSection};
if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.NBA_WolvesNextGame=api;
})();
