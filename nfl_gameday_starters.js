(function(){
'use strict';
const validator=typeof module==='object'&&module.exports?require('./nfl_sleeper_schedule_validation.js'):globalThis.NFL_SleeperScheduleValidation;
function points(match,id){const v=match.players_points?.[id];return (typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v))?Number(v):null;}
function group(entries,players){const groups=new Map();let unknown=0;for(const {league,match,opponent} of entries){for(const id of new Set(match.starters.map(String))){if(id==='0'||!id)continue;const p=players[id];const defense=validator.normalizeTeam(id);const team=validator.normalizeTeam(p?.team)||defense;if(!team){unknown++;continue;}if(!groups.has(id))groups.set(id,{id,team,name:p?.full_name||[p?.first_name,p?.last_name].filter(Boolean).join(' ')||(defense?`${defense} Defense`:`Player ${id}`),position:p?.position||(defense?'DEF':'—'),leagues:[]});groups.get(id).leagues.push({id:String(league.league_id),name:league.name||'Unnamed league',points:points(match,id),opponent});}}return {players:[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name)),unknown};}
async function load(get,username,season,week,directory,previous=null){const user=await get('/v1/user/'+encodeURIComponent(username));if(!user?.user_id)throw Error('Sleeper username not found');const uid=String(user.user_id);const leagues=await get(`/v1/user/${encodeURIComponent(uid)}/leagues/nfl/${season}`);if(!Array.isArray(leagues))throw Error('Invalid leagues response');const players=await directory();const entries=[],opponents=[],stale=[],issues=[],identityRequests=new Map();
function resolveUsername(id){if(!identityRequests.has(id))identityRequests.set(id,Promise.resolve().then(()=>get(`/v1/user/${encodeURIComponent(id)}`)).then(u=>String(u?.user_id)===id&&typeof u.username==='string'&&u.username.trim()?'@'+u.username.trim():null).catch(()=>null));return identityRequests.get(id);}let opponentFailed=0,failed=0,eligible=0,bestBall=0;for(let i=0;i<leagues.length;i+=5){await Promise.all(leagues.slice(i,i+5).map(async league=>{try{if(Number(league.settings?.best_ball)===1){bestBall++;return;}const base='/v1/league/'+encodeURIComponent(league.league_id);const rosters=await get(base+'/rosters');if(!Array.isArray(rosters))throw Error('Invalid rosters');const mine=rosters.find(r=>String(r.owner_id)===uid||(r.co_owners||[]).some(x=>String(x)===uid));if(!mine||rosters.length&&rosters.every(r=>Array.isArray(r.players)&&!r.players.length))return;eligible++;const rows=await get(base+'/matchups/'+week);if(!Array.isArray(rows))throw Error('Invalid matchups');const match=rows.find(r=>String(r.roster_id)===String(mine.roster_id));if(!match||!Array.isArray(match.starters)||!Array.isArray(match.players))throw Error('Weekly roster unavailable');entries.push({league,match,roster:mine});
if(match.matchup_id==null)return;
const rivals=rows.filter(r=>r.matchup_id!=null&&String(r.matchup_id)===String(match.matchup_id)&&String(r.roster_id)!==String(mine.roster_id));
if(!rivals.length)return;
if(rivals.length!==1||!Array.isArray(rivals[0].starters)){opponentFailed++;issues.push({league:league.name,reason:"Opponent matchup ambiguous or incomplete"});return;}
const rival=rivals[0];const roster=rosters.find(r=>String(r.roster_id)===String(rival.roster_id));let opponent='Username unavailable';
try{const users=await get(base+'/users');if(!Array.isArray(users))throw Error('Invalid users');const owner=users.find(u=>roster?.owner_id!=null&&String(u.user_id)===String(roster.owner_id));if(typeof owner?.username==='string'&&owner.username.trim())opponent='@'+owner.username.trim();}catch(_){/* Keep opponent scores even if identity lookup fails. */}
if(opponent==='Username unavailable'&&roster?.owner_id!=null)opponent=await resolveUsername(String(roster.owner_id))||opponent;
if(opponent==='Username unavailable')issues.push({league:league.name,reason:'Opponent username unavailable'});
opponents.push({league,match:rival,opponent});}catch(e){failed++;issues.push({league:league.name,reason:'League retrieval failed: '+(e?.message||'Unknown error')});const id=String(league.league_id);const old=previous?.entries?.filter(e=>String(e.league.league_id)===id)||[];if(old.length){entries.push(...old);opponents.push(...(previous.opponentEntries||[]).filter(e=>String(e.league.league_id)===id));stale.push(id);}}}));}const rivalGroups=group(opponents,players);return {issues,directory:players,entries,opponentEntries:opponents,stale,...group(entries,players),opponents:rivalGroups.players,opponentUnknown:rivalGroups.unknown,opponentFailed,loaded:entries.length-stale.length,eligible,failed,bestBall};}
function extractWeeklyPpr(data,id){
 const r=Array.isArray(data)?data.find(x=>String(x?.player_id)===String(id)):data?.[id]??(Array.isArray(data?.data)?data.data.find(x=>String(x?.player_id)===String(id)):null);
 const v=r?.stats?.pts_ppr??r?.pts_ppr;return (typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v))?Number(v):null;
}
function exposure(result,stats){
 const map=new Map();let benchUnknown=0;
 function add(p,kind){if(!map.has(p.id))map.set(p.id,{id:p.id,name:p.name,team:p.team,position:p.position,mine:[],bench:[],opponents:[],ppr:extractWeeklyPpr(stats,p.id)});map.get(p.id)[kind].push(...p.leagues);}
 for(const p of result.players)add(p,'mine');for(const p of result.opponents)add(p,'opponents');
 for(const e of result.entries){const r=e.roster,m=e.match;const starters=new Set(m.starters.map(String));const candidates=[...new Set(m.players.map(String))].filter(id=>id&&id!=='0'&&!starters.has(id));
 if(!r||!Array.isArray(r.players)){benchUnknown+=candidates.length;continue;}
 const current=new Set(r.players.map(String)),excluded=new Set([...(r.reserve||[]),...(r.taxi||[])].map(String));
 const ids=candidates.filter(id=>{if(!current.has(id)){benchUnknown++;return false;}return !excluded.has(id);});
 const b=group([{league:e.league,match:{...m,starters:ids}}],result.directory);benchUnknown+=b.unknown;for(const p of b.players)add(p,'bench');
 }
 return {players:[...map.values()].sort((a,b)=>(b.mine.length+b.opponents.length)-(a.mine.length+a.opponents.length)||b.mine.length-a.mine.length||b.bench.length-a.bench.length||a.name.localeCompare(b.name)||a.id.localeCompare(b.id)),benchUnknown};
}
const api={points,group,load,exposure,extractWeeklyPpr};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.NFL_GameDayStarters=api;
})();
