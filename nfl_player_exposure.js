(function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const starts=p=>Array.isArray(p.mine)?p.mine.length+p.opponents.length:p.mine+p.opponents;
const compare=(a,b)=>starts(b)-starts(a)||a.name.localeCompare(b.name)||String(a.id).localeCompare(String(b.id));
// UX.1: list league names drop "Dynasty League" / "Dynasty" / "Best Ball" (shared rule in league_type_icons.js).
const shortName=name=>{const icons=typeof globalThis!=='undefined'?globalThis.SCCLeagueTypeIcons:null;return icons&&typeof icons.shortLeagueName==='function'?icons.shortLeagueName(name):String(name??'');};
const EXPOSURE_STATUS_ORDER={Starting:0,Bench:1,'Not Starting':1,IR:2,Taxi:3};
function compareLeaguePriority(a,b){
 const chopped=Number(Boolean(b.activeChopped))-Number(Boolean(a.activeChopped));
 if(chopped)return chopped;
 const place=value=>Number.isInteger(value?.place)&&value.place>0?value.place:Infinity;
 const byPlace=place(a)-place(b);
 if(byPlace)return byPlace;
 const winPct=value=>typeof value?.winPercentage==='number'&&Number.isFinite(value.winPercentage)?value.winPercentage:-Infinity;
 const byWinPct=winPct(b)-winPct(a);
 if(byWinPct)return byWinPct;
 return String(a.name||'').localeCompare(String(b.name||''))||String(a.id||'').localeCompare(String(b.id||''));
}
function compareExposureLeagues(a,b){
 return (EXPOSURE_STATUS_ORDER[a.status]??9)-(EXPOSURE_STATUS_ORDER[b.status]??9)||compareLeaguePriority(a,b);
}
function designationText(raw){const s=String(raw??'').trim();return /^(?:healthy|none|unknown|unavailable|—|-)?$/i.test(s)?'':s;}
function statusCode(raw){return ({questionable:'Q',q:'Q',doubtful:'D',d:'D',out:'O',o:'O','injured reserve':'IR',ir:'IR'})[String(raw).trim().toLowerCase()]||'';}
function statusClass(raw){const code=statusCode(raw);return code==='Q'?'status-q':code?'status-red':'';}
function positionBadge(raw){const pos=String(raw||'—').toUpperCase();const kind=['QB','RB','WR','TE','K','DEF'].includes(pos)?pos.toLowerCase():'other';return `<span class="exposure-position pos-${kind}">${esc(pos)}</span>`;}
function injuryBadge(raw,report){const designation=designationText(raw),code=statusCode(designation);if(code)return `<span class="exposure-status ${statusClass(code)}" title="${esc(designation)}" aria-label="${esc(({Q:'Questionable',D:'Doubtful',O:'Out',IR:'Injured reserve'})[code])}">${code}</span>`;if(!designation&&(report?.injury||report?.injury_status==='CONFLICT'||report?.days?.some(d=>d.candidate_status||d.status==='CONFLICT')))return '<span class="exposure-status status-practice" role="img" aria-label="Current-week practice information" title="Current-week practice information"><svg aria-hidden="true" width="12" height="14" viewBox="0 0 16 18" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="10" height="13" rx="2"/><rect x="6" y="1" width="4" height="4" rx="1"/><path d="M5 8h6M5 11h6"/></svg></span>';return '';}
function injuryContent(designation,result){
 const evidence=result?.days?.some(d=>d.candidate_status||d.status==='CONFLICT');
 const injury=result?.injury_status==='CONFLICT'?'Injury details conflict':result?.injury_status==='UNVERIFIED'?result.injury:'';
 if(!designation&&!injury&&!evidence)return '';
 const days=evidence?result.days.map(d=>{const candidate=d.status==='UNVERIFIED'&&['DNP','LP','FP'].includes(d.candidate_status)?d.candidate_status:null;const value=candidate||(d.status==='UPCOMING'?'—':'?');const label=new Date(d.date+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'});return `<span class="gd-practice-day" title="${esc([d.date,d.label,d.estimated===true?'Estimated':'',d.preservation_status==='RETAINED'?'Previously collected':''].filter(Boolean).join(' · '))}"><small>${esc(label)}</small><b class="gd-practice-${candidate||'unknown'}">${value}</b>${d.estimated===true?'<small>Est.</small>':''}${d.preservation_status==='RETAINED'?'<small>Prior</small>':''}</span>`;}).join(''):'';
 return `<div class="gd-injury"><div class="gd-injury-heading">${designation?`<span class="gd-designation ${statusClass(designation)}">${esc(designation)}</span>`:''}<span class="gd-injury-body">${esc(injury)}</span></div><div class="gd-injury-right">${days?`<div class="gd-practice-days">${days}</div>`:''}${injury||days?'<small>Unverified · Beta</small>':''}</div></div>`;
}
function rankColor(rank){return !Number.isInteger(rank)||rank<1?'':rank<=2?'portfolio-rank-elite':rank<=4?'portfolio-rank-strong':rank<=6?'portfolio-rank-good':rank<=8?'portfolio-rank-middle':rank<=10?'portfolio-rank-low':'portfolio-rank-bottom';}
function teamRecord(league,mine,rosters){
 if(Number(league?.settings?.type)===3||!mine?.settings)return null;
 const valid=v=>v!=null&&v!==''&&Number.isInteger(Number(v))&&Number(v)>=0;
 const record=r=>valid(r?.settings?.wins)&&valid(r?.settings?.losses)&&valid(r.settings.ties??0);
 if(!record(mine))return null;
 const points=r=>{const v=Number(r.settings.fpts)+Number(r.settings.fpts_decimal||0)/100;return r.settings.fpts!=null&&Number.isFinite(v)?v:0;};
 const wins=r=>Number(r.settings.wins)+Number(r.settings.ties||0)/2;
 const rank=Array.isArray(rosters)&&rosters.every(record)?[...rosters].sort((a,b)=>wins(b)-wins(a)||points(b)-points(a)).findIndex(r=>String(r.roster_id)===String(mine.roster_id))+1:0;
 const t=Number(mine.settings.ties||0);
 return {record:`${Number(mine.settings.wins)}-${Number(mine.settings.losses)}${t?'-'+t:''}`,rank:rank||null};
}
// GAMEDAY-LIVE.1: what a start is worth, one glyph per start. Keys, words and
// colors are the playoff filter tiles' (playoff_status.js, playoffs.css).
const STAKES={
 championship:['Title','<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4c0 3 1.5 5 4 5M16 6h4c0 3-1.5 5-4 5M12 14v4M8 20h8"/>'],
 bye:['Bye','<path d="M19 14.5A8 8 0 1 1 10 4.5a6.5 6.5 0 0 0 9 10z"/>'],
 placement:['5th place','<circle cx="12" cy="12" r="9.5"/><path d="M14.8 7.5h-5l-.5 4.5c3-1 5.7 0 5.7 2.4 0 2.6-3.7 3.4-5.8 1.6"/>'],
 consolation:['Consol.','<path d="M8 3l3 6M16 3l-3 6"/><circle cx="12" cy="15" r="6"/>'],
 eliminated:['Out','<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>']
};
const STAKE_ORDER=Object.keys(STAKES);
function stakeGlyph(key,labelled=true){
 const stake=STAKES[key];if(!stake)return '';
 return `<span class="stake-glyph playoff-${key}" title="${esc(stake[0])}" ${labelled?`role="img" aria-label="${esc(stake[0])}"`:'aria-hidden="true"'}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${stake[1]}</svg></span>`;
}
// opponentCount shows opponent starts as one red number instead of dots.
function render(players,{stake=null,opponentCount=false,stackedName=false,legend=true,order=null,prefix='player',open=new Set(),stale=[],partial=false,pprUnavailable=false,designation=()=>'',practice=()=>null,showBench=true,emptyMessage='No identified players in this game.',leagueTag=null,detailTop=null,leagueIcon=null}={}){
 const positions=new Map((order||[]).map((id,index)=>[String(id),index]));
 const list=[...players].sort((a,b)=>(positions.get(String(a.id))??Infinity)-(positions.get(String(b.id))??Infinity)||compare(a,b));
 const starts=list.reduce((n,p)=>n+p.mine.length+p.opponents.length,0);
 const score=v=>typeof v==='number'&&Number.isFinite(v)?v.toFixed(2):'—';
 const dots=(n,kind)=>Array.from({length:n},()=>`<span class="exposure-dot ${kind}" aria-hidden="true"></span>`).join('');
 const stakeOf=l=>{const key=typeof stake==='function'?stake(l):'';return STAKES[key]?key:'';};
 const usedStakes=new Set(typeof stake==='function'?list.flatMap(p=>p.mine.map(stakeOf)):[]);
 // Glyphs go before the team, most important first. Without any playoff
 // league, the green dots stay where they always were.
 const ownMarks=p=>{
  const keys=p.mine.map(stakeOf).filter(Boolean).sort((a,b)=>STAKE_ORDER.indexOf(a)-STAKE_ORDER.indexOf(b));
  if(!keys.length)return {before:'',after:dots(p.mine.length,'own'),label:''};
  const words=STAKE_ORDER.filter(k=>keys.includes(k)).map(k=>`${keys.filter(x=>x===k).length} ${STAKES[k][0]}`).join(', ');
  return {before:`<span class="exposure-stakes" aria-hidden="true">${keys.map(k=>stakeGlyph(k,false)).join('')}${dots(p.mine.length-keys.length,'own')}</span>`,after:'',label:` (${words})`};
 };
 const against=p=>opponentCount?p.opponents.length?`<span class="exposure-against-count" title="Opponent starts">${p.opponents.length}</span>`:'':dots(p.opponents.length,'against');
 // First name over last name, as in Player Performance, then every mark. The
 // team is not shown; screen readers still hear it.
 const stackedIdentity=(p,own,status,report)=>{
  const [,first,last]=String(p.name).trim().match(/^(\S+)\s+(.+)$/)||[null,'',String(p.name)];
  return `<span class="exposure-identity is-stacked">${positionBadge(p.position)}<span class="exposure-name">${first?`<span class="exposure-first">${esc(first)}</span> `:''}<span class="exposure-last-line"><strong class="exposure-last">${esc(last)}</strong>${injuryBadge(status,report)}</span></span><span class="exposure-marks" role="img" aria-label="${esc(p.team)}, ${p.mine.length} my starts${own.label}, ${showBench?p.bench.length+' my bench, ':''}${p.opponents.length} opponent starts">${own.before}${own.after}${dots(p.bench.length,'bench')}${against(p)}</span></span>`;
 };
 const rows=(ls,kind)=>ls.map(l=>`<div class="exposure-league">${kind==='own'&&stakeOf(l)?stakeGlyph(stakeOf(l)):`<span class="exposure-dot ${kind}" aria-hidden="true"></span>`}<span class="league"><span class="league-line">${typeof leagueIcon==='function'?leagueIcon(l)||'':''}<span class="league-name-clip" title="${esc(l.name)}">${esc(shortName(l.name))}</span>${typeof leagueTag==='function'?leagueTag(l):l.teamRecord?` <span class="exposure-record ${rankColor(l.teamRecord.rank)}">(${esc(l.teamRecord.record)})</span>`:''}${stale.includes(l.id)?' · Stale':''}</span>${kind==='against'?`<span class="opponent-user">${esc(l.opponent)}</span>`:''}</span><span class="exposure-score">${score(l.points)}</span></div>`).join('');
 
 return {count:`${list.length} players · ${starts} combined starts`,body:(partial?'<p class="empty">League or opponent data incomplete · See Data Coverage.</p>':'')+(pprUnavailable?'<p class="empty">Full-PPR scores unavailable.</p>':'')+(!legend?'':`<div class="exposure-legend"><span class="legend-own">● My starts</span>${STAKE_ORDER.filter(k=>usedStakes.has(k)).map(k=>`<span class="legend-stake playoff-${k}">${stakeGlyph(k,false)}${STAKES[k][0]}</span>`).join('')}${showBench?'<span class="legend-bench">● My bench</span>':''}<span class="legend-against">${opponentCount?'<b>#</b>':'●'} Opponent starts</span><span>Full PPR</span></div>`)+ (list.map(p=>{const id=`${prefix}-${p.id}`;const status=designation(p), report=practice(p), own=ownMarks(p);return `<details class="exposure-player" data-id="${esc(id)}" ${open.has(id)?'open':''}><summary>${stackedName?stackedIdentity(p,own,status,report):`<span class="exposure-identity">${positionBadge(p.position)} <strong>${esc(p.name)}</strong> ${injuryBadge(status,report)} ${own.before?`${own.before} <span class="starter-count">${esc(p.team)}</span>`:`<span class="starter-count">· ${esc(p.team)}</span>`}<span class="exposure-dots" role="img" aria-label="${p.mine.length} my starts${own.label}, ${showBench?p.bench.length+' my bench, ':''}${p.opponents.length} opponent starts">${own.after}${dots(p.bench.length,'bench')}${against(p)}</span></span>`}<span class="exposure-score">${score(p.ppr)}</span><span class="exposure-chevron" aria-hidden="true"></span></summary><div class="exposure-detail">${typeof detailTop==='function'?detailTop(p):''}${injuryContent(status,report)}${p.mine.length?'<div class="exposure-label">MY STARTING LINEUPS</div>'+rows(p.mine,'own'):''}${p.opponents.length?'<div class="exposure-label">OPPONENT STARTING LINEUPS</div>'+rows(p.opponents,'against'):''}${!p.mine.length&&!p.opponents.length?'<p class="empty">Bench exposure only.</p>':''}</div></details>`;}).join('')||`<p class="empty">${esc(emptyMessage)}</p>`)};
}
const api={esc,rankColor,teamRecord,compare,compareLeaguePriority,compareExposureLeagues,designationText,statusCode,injuryBadge,positionBadge,STAKES,stakeGlyph,render};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.NFL_PlayerExposure=api;
})();
