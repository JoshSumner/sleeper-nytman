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
function render(players,{order=null,prefix='player',open=new Set(),stale=[],partial=false,pprUnavailable=false,designation=()=>'',practice=()=>null,showBench=true,emptyMessage='No identified players in this game.',leagueTag=null,detailTop=null,leagueIcon=null}={}){
 const positions=new Map((order||[]).map((id,index)=>[String(id),index]));
 const list=[...players].sort((a,b)=>(positions.get(String(a.id))??Infinity)-(positions.get(String(b.id))??Infinity)||compare(a,b));
 const starts=list.reduce((n,p)=>n+p.mine.length+p.opponents.length,0);
 const score=v=>typeof v==='number'&&Number.isFinite(v)?v.toFixed(2):'—';
 const dots=(n,kind)=>Array.from({length:n},()=>`<span class="exposure-dot ${kind}" aria-hidden="true"></span>`).join('');
 const rows=(ls,kind)=>ls.map(l=>`<div class="exposure-league"><span class="exposure-dot ${kind}" aria-hidden="true"></span><span class="league"><span class="league-line">${typeof leagueIcon==='function'?leagueIcon(l)||'':''}<span class="league-name-clip" title="${esc(l.name)}">${esc(shortName(l.name))}</span>${typeof leagueTag==='function'?leagueTag(l):l.teamRecord?` <span class="exposure-record ${rankColor(l.teamRecord.rank)}">(${esc(l.teamRecord.record)})</span>`:''}${stale.includes(l.id)?' · Stale':''}</span>${kind==='against'?`<span class="opponent-user">${esc(l.opponent)}</span>`:''}</span><span class="exposure-score">${score(l.points)}</span></div>`).join('');
 
 return {count:`${list.length} players · ${starts} combined starts`,body:(partial?'<p class="empty">League or opponent data incomplete · See Data Coverage.</p>':'')+(pprUnavailable?'<p class="empty">Full-PPR scores unavailable.</p>':'')+`<div class="exposure-legend"><span class="legend-own">● My starts</span>${showBench?'<span class="legend-bench">● My bench</span>':''}<span class="legend-against">● Opponent starts</span><span>Full PPR</span></div>`+ (list.map(p=>{const id=`${prefix}-${p.id}`;const status=designation(p), report=practice(p);return `<details class="exposure-player" data-id="${esc(id)}" ${open.has(id)?'open':''}><summary><span class="exposure-identity">${positionBadge(p.position)} <strong>${esc(p.name)}</strong> ${injuryBadge(status,report)} <span class="starter-count">· ${esc(p.team)}</span><span class="exposure-dots" role="img" aria-label="${p.mine.length} my starts, ${showBench?p.bench.length+' my bench, ':''}${p.opponents.length} opponent starts">${dots(p.mine.length,'own')}${dots(p.bench.length,'bench')}${dots(p.opponents.length,'against')}</span></span><span class="exposure-score">${score(p.ppr)}</span><span class="exposure-chevron" aria-hidden="true"></span></summary><div class="exposure-detail">${typeof detailTop==='function'?detailTop(p):''}${injuryContent(status,report)}${p.mine.length?'<div class="exposure-label">MY STARTING LINEUPS</div>'+rows(p.mine,'own'):''}${p.opponents.length?'<div class="exposure-label">OPPONENT STARTING LINEUPS</div>'+rows(p.opponents,'against'):''}${!p.mine.length&&!p.opponents.length?'<p class="empty">Bench exposure only.</p>':''}</div></details>`;}).join('')||`<p class="empty">${esc(emptyMessage)}</p>`)};
}
const api={esc,rankColor,teamRecord,compare,compareLeaguePriority,compareExposureLeagues,designationText,statusCode,injuryBadge,positionBadge,render};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.NFL_PlayerExposure=api;
})();
