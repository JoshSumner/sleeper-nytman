"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
function section(a,b){const start=source.indexOf(a),end=source.indexOf(b,start);assert.ok(start>=0&&end>start);return source.slice(start,end);}
function fixture(ids, fetchUsers){
  const sectionEl={open:false},legend={hidden:true};
  const names=ids.map(id=>({dataset:{commissionerLeague:id},dot:null,querySelector(){return this.dot;}}));
  const host={querySelectorAll:()=>names};
  const ctx=vm.createContext({API:'https://api.sleeper.app/v1',$:id=>({portfolioSection:sectionEl,portfolioStandings:host,commissionerLegend:legend})[id],getData:fetchUsers,append:(name)=>{const dot={setAttribute(){},remove(){name.dot=null;}};name.dot=dot;return dot;}});
  vm.runInContext(section('let accountVersion = 0;','let historyVersion = 0;'),ctx);
  vm.runInContext('commissionerAccountId="200";',ctx);
  return {ctx,sectionEl,legend,names,run:()=>ctx.loadPortfolioCommissioners()};
}
test('commissioner lookup waits for expansion, uses exact user and caches unknowns',async()=>{
  let calls=0;
  const f=fixture(['a','b','c'],async url=>{calls++;if(url.includes('/c/'))throw Error('offline');return [{user_id:'201',is_owner:true},{user_id:'200',is_owner:url.includes('/a/')}];});
  await f.run();assert.equal(calls,0);
  f.sectionEl.open=true;await f.run();assert.equal(calls,3);
  assert.deepEqual(f.names.map(n=>!!n.dot),[true,false,false]);assert.equal(f.legend.hidden,false);
  assert.equal(vm.runInContext('commissionerCache.get("c")',f.ctx),null);
  await f.run();assert.equal(calls,3);
  f.names.shift();f.ctx.paintCommissionerDots();assert.equal(f.legend.hidden,true);
});
test('commissioner worker concurrency never exceeds four',async()=>{
  let active=0,peak=0,calls=0;
  const f=fixture(Array.from({length:17},(_,i)=>String(i)),async()=>{calls++;active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,2));active--;return [{user_id:'200',is_owner:true}];});
  f.sectionEl.open=true;await f.run();assert.equal(calls,17);assert.equal(peak,4);
});
test('stale commissioner response cannot repaint a reset account',async()=>{
  let resolve;
  const f=fixture(['a'],()=>new Promise(r=>resolve=r));f.sectionEl.open=true;const job=f.run();
  vm.runInContext('++accountVersion; commissionerCache=new Map(); commissionerPending=new Set(); commissionerRunning=false; commissionerAccountId="201";',f.ctx);
  resolve([{user_id:'200',is_owner:true}]);await job;
  assert.equal(f.names[0].dot,null);assert.equal(f.legend.hidden,true);assert.equal(vm.runInContext('commissionerCache.size',f.ctx),0);
});
test('alert game context retains unknown and bye semantics',()=>{
  const ctx=vm.createContext({currentDataReady:false,currentSchedule:new Map(),scheduleInfo:()=>({opponent:'DAL',home:true}),shortTime:()=> 'Sun 12:00 PM'});
  vm.runInContext(section('function alertGameText(','function renderLeagueAlertRows('),ctx);
  const p={team:'PHI',reasons:['QUESTIONABLE'],gameTime:'Schedule unavailable'};
  assert.equal(ctx.alertGameText(p),'Schedule unavailable');ctx.currentDataReady=true;
  assert.equal(ctx.alertGameText(p),'vs. DAL · Sun 12:00 PM');
  assert.equal(ctx.alertGameText({...p,reasons:['BYE WEEK']}),'No game this week');
  assert.equal(ctx.alertGameText({...p,reasons:['EMPTY SLOT'],gameTime:'Review eligible roster options'}),'Review eligible roster options');
});
test('mixed trend has parallel text arrows and other symbols remain unchanged',()=>{
  const ctx=vm.createContext({});vm.runInContext(section('function practiceTrendSymbol(','function renderPracticeCard('),ctx);
  for(const [direction,symbol] of Object.entries({UP:'↗',DOWN:'↘',STABLE:'—',MIXED:'⇄',UNCERTAIN:'ⓘ'}))assert.equal(ctx.practiceTrendSymbol({direction}),symbol);
  assert.equal(ctx.practiceTrendSymbol({icon:'check-circle'}),'✓');
});
test('Auto-Sub labels distinguish both known raw values and unknowns',()=>{
  const ctx=vm.createContext({});vm.runInContext(section('function autoSubRuleSummary(','function renderAutoSubs('),ctx);
  for(const [value,label] of [[0,'Unused sub can unlock'],['0','Unused sub can unlock'],[1,'Unused sub stays locked'],['1','Unused sub stays locked'],[null,'Sub lock rule unknown'],[2,'Sub lock rule unknown']])assert.ok(ctx.autoSubRuleSummary({sub_lock_if_starter_active:value}).endsWith(label));
});
