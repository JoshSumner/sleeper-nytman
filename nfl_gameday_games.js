(function(){
'use strict';
const central = new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const windows=[['Thursday','Thursday Night Football'],['International','NFL International Series'],['Early','Sunday Early Window'],['Late','Sunday Late Window'],['SundayNight','Sunday Night Football'],['Monday','Monday Night Football'],['Other','Other Time Slots']];
function windowFor(kickoff){const date=new Date(kickoff);if(!Number.isFinite(date.getTime()))throw Error('Invalid kickoff');const p=Object.fromEntries(central.formatToParts(date).map(x=>[x.type,x.value]));const m=Number(p.hour)*60+Number(p.minute);if(p.weekday==='Thu'&&m>=1080)return 'Thursday';if(p.weekday==='Mon'&&m>=1080)return 'Monday';if(p.weekday==='Sun'){if(m<720)return 'International';if(m===720)return 'Early';if(m>=900&&m<=960)return 'Late';if(m>=1080)return 'SundayNight';}return 'Other';}
function wins(record){return /^\d+-\d+(?:-\d+)?$/.test(record||'')?Number(record.split('-')[0]):null;}
function rank(a,b){const fav=g=>Number(g.away_team==='MIN'||g.home_team==='MIN');const values=g=>[wins(g.details.team_records.away),wins(g.details.team_records.home)];const x=values(a),y=values(b);const known=v=>v.every(n=>n!==null);return fav(b)-fav(a)||Number(known(y))-Number(known(x))||(known(x)&&known(y)?y[0]+y[1]-x[0]-x[1]||Math.abs(x[0]-x[1])-Math.abs(y[0]-y[1]):0)||a.sleeper_game_id.localeCompare(b.sleeper_game_id);}
function build(result){if(!result.valid)throw Error('Sleeper schedule validation failed: '+result.errors.map(e=>e.code).join(', '));const details=new Map(result.enrichment.games.map(g=>[g.sleeper_game_id,g]));return result.schedule.games.map(g=>({...g,details:details.get(g.sleeper_game_id),window:windowFor(g.kickoff)})).filter(g=>g.window).sort(rank);}
function conditions(d){
  const type=String(d.venue?.stadium_details?.type||'').trim().toLowerCase();

  if(['dome','indoor','indoors'].includes(type))return 'Dome';

  if(type==='retractable_dome')return 'Retractable Dome · Roof Status Unknown';

  if(type!=='outdoor')return 'Stadium Type Unknown';

  const w=d.weather;
  return [w.description,w.temperature_low!==null&&w.temperature_high!==null?`Forecast ${w.temperature_low}–${w.temperature_high}°F`:null,w.wind_speed!==null?`Wind ${w.wind_speed} mph`:null].filter(Boolean).join(' · ')||'Weather unavailable';
}
const api={windows,windowFor,rank,build,conditions};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.NFL_GameDayGames=api;
})();
