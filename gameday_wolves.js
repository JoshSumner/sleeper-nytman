(()=>{
'use strict';
// WOLVES.1: loads the published Timberwolves schedule snapshot and Sleeper records for the card at the
// bottom of the Live tab, the first time the tab is opened (GAMEDAY-LIVE.1). Independent of the NFL loader: a failure here never affects NFL games.
const mod=globalThis.NBA_WolvesNextGame;
const host=document.getElementById('wolves');
if(!mod||!host)return;
let zone;try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone;}catch(_){}
zone=zone||'America/Chicago';
let state={kind:'loading'},open=false,version=0,drawn='';
function draw(){
  const html=mod.renderSection(state,{zone,now:new Date(),open});
  if(html===drawn)return;
  drawn=html;
  host.innerHTML=html;
  const details=host.querySelector('details');
  if(details)details.addEventListener('toggle',()=>{open=details.open;});
}
async function json(url,options){
  const response=await fetch(url,options);
  if(!response.ok)throw new Error('HTTP '+response.status);
  return response.json();
}
async function sleeperSchedule(season){
  const controller=typeof AbortController==='function'?new AbortController():null;
  const timer=controller?setTimeout(()=>controller.abort(),10000):null;
  try{return await json(`https://api.sleeper.app/schedule/nba/regular/${season}`,{cache:'no-store',signal:controller?controller.signal:undefined});}
  finally{if(timer)clearTimeout(timer);}
}
async function load(){
  const run=++version;
  try{
    const data=await json('./wolves_next_game.json',{cache:'no-store'});
    if(run!==version)return;
    const check=mod.validateData(data);
    if(!check.ok)throw new Error(check.reason);
    if(data.generatedAt===null){state={kind:'pending'};draw();return;}
    const now=new Date(),game=mod.pickNext(data,now),started=mod.pickStarted(data,now);
    if(!game&&!started){state={kind:'none',generatedAt:data.generatedAt};draw();return;}
    const fallback=g=>g?mod.fallbackRecords(g,data.generatedAt,now):null;
    state={kind:'ready',game,started,generatedAt:data.generatedAt,records:fallback(game),startedRecords:fallback(started)};
    draw();
    try{
      const schedule=await sleeperSchedule(data.sleeperSeason);
      if(run!==version)return;
      for(const [key,target] of [['records',game],['startedRecords',started]]){
        const records=target&&mod.sleeperRecords(schedule,target);
        if(records)state={...state,[key]:{...records,source:'sleeper'}};
      }
      draw();
    }catch(_){/* Sleeper unavailable: keep the fallback records already shown. */}
  }catch(error){
    if(run!==version)return;
    if(state.kind!=='ready'){state={kind:'failed',message:error.message};draw();}
  }
}
const refresh=document.getElementById('gamedayRefresh');
if(refresh)refresh.addEventListener('click',load);
draw();
function start(){
  if(document.body.dataset.activeTab!=='live')return false;
  load();
  return true;
}
if(!start()){
  const observer=new MutationObserver(()=>{if(start())observer.disconnect();});
  observer.observe(document.body,{attributes:true,attributeFilter:['data-active-tab']});
}
})();
