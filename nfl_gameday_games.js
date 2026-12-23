(function(){
'use strict';
// GAMEDAY-LIVE.1: one window per day, in Central time (the NFL schedule's
// clock). Only Sunday is split. Every kickoff belongs to a window, so there is
// no "Other". `windows` is the display order within an NFL week.
const central=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const windows=[
  ['Tuesday','Tuesday','Tue'],
  ['Wednesday','Wednesday','Wed'],
  ['Thursday','Thursday','Thu'],
  ['Friday','Friday','Fri'],
  ['Saturday','Saturday','Sat'],
  ['SundayMorning','Sunday Morning','Sun','AM'],
  ['Early','Sunday Early','Sun','Early'],
  ['Late','Sunday Late','Sun','Late'],
  ['SundayNight','Sunday Night','Sun','Night'],
  ['Monday','Monday','Mon']
];
const DAYS={Mon:'Monday',Tue:'Tuesday',Wed:'Wednesday',Thu:'Thursday',Fri:'Friday',Sat:'Saturday'};
function windowFor(kickoff){
  const date=new Date(kickoff);
  if(!Number.isFinite(date.getTime()))throw Error('Invalid kickoff');
  const p=Object.fromEntries(central.formatToParts(date).map(x=>[x.type,x.value]));
  if(p.weekday!=='Sun')return DAYS[p.weekday];
  const hour=Number(p.hour);
  return hour<11?'SundayMorning':hour<15?'Early':hour<18?'Late':'SundayNight';
}
function record(value){return /^\d+-\d+(?:-\d+)?$/.test(value||'')?value.split('-').map(Number):null;}
function wins(value){const r=record(value);return r?r[0]:null;}
function rank(a,b){const fav=g=>Number(g.away_team==='MIN'||g.home_team==='MIN');const values=g=>[wins(g.details.team_records.away),wins(g.details.team_records.home)];const x=values(a),y=values(b);const known=v=>v.every(n=>n!==null);return fav(b)-fav(a)||Number(known(y))-Number(known(x))||(known(x)&&known(y)?y[0]+y[1]-x[0]-x[1]||Math.abs(x[0]-x[1])-Math.abs(y[0]-y[1]):0)||a.sleeper_game_id.localeCompare(b.sleeper_game_id);}
function build(result){if(!result.valid)throw Error('Sleeper schedule validation failed: '+result.errors.map(e=>e.code).join(', '));const details=new Map(result.enrichment.games.map(g=>[g.sleeper_game_id,g]));return result.schedule.games.map(g=>({...g,details:details.get(g.sleeper_game_id),window:windowFor(g.kickoff)})).sort(rank);}
// The favorite and by how many points, or null when Sleeper has no usable line.
function spreadOf(game){
  const line=game.details?.spread;
  if(!line)return null;
  const value=team=>typeof line[team]==='number'&&Number.isFinite(line[team])?line[team]:null;
  const away=value(game.away_team),home=value(game.home_team);
  if(away===null||home===null||away!==-home)return null;
  if(away===0)return {team:null,points:0};
  return away<0?{team:game.away_team,points:-away}:{team:game.home_team,points:-home};
}
// Top game: both teams have winning records and the spread is 3.5 or less.
const TOP_GAME_SPREAD=3.5;
function isTopGame(game){
  const winning=value=>{const r=record(value);return Boolean(r&&r[0]>r[1]);};
  const spread=spreadOf(game),records=game.details?.team_records||{};
  return Boolean(spread&&spread.points<=TOP_GAME_SPREAD&&winning(records.away)&&winning(records.home));
}
// A scheduled game whose kickoff has passed is under way; Sleeper's state just
// has not been refreshed yet.
function isLive(game,now){return game.game_state==='LIVE'||(game.game_state==='SCHEDULED'&&Date.parse(game.kickoff)<=now);}
// The week as a list of windows that have games. Status is live, next (the
// first window with a game still to come and none under way), upcoming or final.
function summarize(games,now=Date.now()){
  const list=windows.map(([key,label,day,part])=>{
    const own=games.filter(g=>g.window===key);
    // Sunday games overlap, so the best one leads. Other days run in order.
    if(!key.startsWith('Sunday')&&!['Early','Late'].includes(key))own.sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff));
    const upcoming=own.filter(g=>g.game_state==='SCHEDULED'&&Date.parse(g.kickoff)>now).map(g=>Date.parse(g.kickoff)).sort((a,b)=>a-b);
    const live=own.filter(g=>isLive(g,now)).length;
    const kickoffs=own.map(g=>Date.parse(g.kickoff)).sort((a,b)=>a-b);
    return {key,label,day,part:part||'',games:own,kickoffs,live,nextKickoff:upcoming[0]??null,top:own.filter(isTopGame).length,
      status:live?'live':upcoming.length?'upcoming':'final'};
  }).filter(w=>w.games.length);
  const next=list.filter(w=>w.status==='upcoming').sort((a,b)=>a.nextKickoff-b.nextKickoff)[0];
  if(next)next.status='next';
  return list;
}
// What to open on: games under way, else the next ones, else the last ones.
function defaultWindow(list){return (list.find(w=>w.status==='live')||list.find(w=>w.status==='next')||list[list.length-1])?.key||null;}
function countdown(kickoff,now=Date.now()){
  const minutes=Math.max(1,Math.ceil((kickoff-now)/60000));
  const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),rest=minutes%60;
  return days?`${days}d ${hours}h`:hours?`${hours}h ${rest}m`:`${rest}m`;
}
function conditions(d){
  const type=String(d.venue?.stadium_details?.type||'').trim().toLowerCase();

  if(['dome','indoor','indoors'].includes(type))return 'Dome';

  if(type==='retractable_dome')return 'Retractable Dome · Roof Status Unknown';

  if(type!=='outdoor')return 'Stadium Type Unknown';

  const w=d.weather;
  return [w.description,w.temperature_low!==null&&w.temperature_high!==null?`${w.temperature_low} to ${w.temperature_high}°F`:null,w.wind_speed!==null?`wind ${w.wind_speed} mph`:null].filter(Boolean).join(', ')||'Weather unavailable';
}
const api={windows,windowFor,rank,build,conditions,spreadOf,isTopGame,isLive,summarize,defaultWindow,countdown};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.NFL_GameDayGames=api;
})();
