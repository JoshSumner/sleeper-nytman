"use strict";
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
const context = vm.createContext({Date, Intl, currentNFLWeek:13,currentSchedule:new Map(),playerDatabase:{a:{team:'PHI'},b:{team:'DAL'},c:{team:'NYG'}},hasVerifiedNFLSchedule:()=>true,playerInfo:id=>context.playerDatabase[id],currentTiming:id=>id==='c'?'locked':'upcoming',scheduleInfo:team=>({date:team==='PHI'||team==='NYG'?'2026-12-04T01:15:00Z':'2026-12-06T18:00:00Z'})});
vm.runInContext(source.slice(source.indexOf('function flexKickoffDifferenceEligible('),source.indexOf('function renderSuggestions(items)')),context);
test('flex threshold is strictly greater than one hour',()=>{for(const n of [0,1200000,3600000,NaN,Infinity,-1]) assert.equal(context.flexKickoffDifferenceEligible(n),false); assert.equal(context.flexKickoffDifferenceEligible(3600001),true);});
test('local Tuesday through Thursday only',()=>{for(let d=7;d<=13;d++) assert.equal(context.thursdayVisibilityWindow(new Date(2026,11,d,23,59)),[8,9,10].includes(d));});
test('Thursday relevance uses both sides and all recommendation identity fields',()=>{for(const key of ['incomingPlayerId','outgoingPlayerId','affectedPlayerId','practicePlayerId','earlierPlayerId','laterPlayerId']) assert.equal(context.isThursdaySuggestion({[key]:'a'}),true);});
test('Sunday, locked, missing and unverified games excluded',()=>{for(const id of ['b','c','missing',null]) assert.equal(context.isThursdaySuggestion({incomingPlayerId:id}),false); context.hasVerifiedNFLSchedule=()=>false; assert.equal(context.isThursdaySuggestion({incomingPlayerId:'a'}),false);});

// Execute the actual recommendation builder with deterministic roster inputs.
function replay(order, options = {}) {
  const players = {
    jones:{name:'Aaron Jones',team:'MIN',eligible:['RB'],points:10.67},
    corum:{name:'Blake Corum',team:'LAR',eligible:['RB'],points:14.02},
    gibbs:{name:'Jahmyr Gibbs',team:'DET',eligible:['RB'],points:26.82},
    barkley:{name:'Saquon Barkley',team:'PHI',eligible:['RB'],points:13.82},
    cousins:{name:'Kirk Cousins',team:'MIN',eligible:['QB'],points:10.18},
    milton:{name:'Joe Milton',team:'PHI',eligible:['QB'],points:15.10}
  };
  if(options.bench) { players.cousins.points=35; players.upgrade={name:'Bench RB',team:'DET',eligible:['RB'],points:30}; }
  if(options.qbUpgrade) {
    players.cousins.points=20;
    players.milton.points=14;
    players.ward={name:'Cam Ward',team:'DET',eligible:['QB'],points:16.7};
  }
  if(options.qbReplace) {
    players.cousins.points=5;
    players.ward={name:'Cam Ward',team:'DET',eligible:['QB'],points:16.7};
  }
  const times = {MIN:'2026-12-11T01:15:00Z',LAR:'2026-12-13T21:25:00Z',DET:'2026-12-13T18:00:00Z',PHI:'2026-12-13T18:00:00Z',...options.times};
  const slots = [['RB','corum'],['QB','milton'],...order.map(id=>['FLEX',id]),['SUPER_FLEX','cousins']].map(([slot,id],index)=>({slot,id,index}));
  const ctx = vm.createContext({Date,Intl,URLSearchParams,console,currentDataReady:true,playerDatabase:players,currentNFLWeek:14,currentSchedule:new Map(),MIN_GAIN:2.5,isBestBall:()=>false,lineupSlots:()=>slots,playerInfo:id=>players[id],injuryPriority:()=> 'none',playerAlertPriority:id=>options.high===id?'high':'none',currentTiming:id=>options.locked===id?'locked':'upcoming',currentBye:()=> 'none',getEmptyStartingSlots:()=>[],hasZeroProjectionConcern:()=>false,projectedPoints:id=>players[id].points,hasVerifiedNFLSchedule:()=>true,scheduleInfo:team=>({date:times[team]}),displayPosition:s=>s,shortTime:team=>times[team],playerReasons:()=>['OUT'],NFL_TEAMS:new Set(Object.keys(times)),formatPoints:String});
  for(const [start,end] of [['function eligibleFor(','function getEmptyStartingSlots('],['function buildSuggestions(','function resetDashboard('],['function selectFlexSwaps(','function renderSuggestions(items)']]) vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end)),ctx);
  const all = Array.from(ctx.buildSuggestions({league:{league_id:'fixture'},myRoster:{players:Object.keys(players)}}));
  return options.all ? all : all.filter(s=>s.type==='flex');
}
test('Thursday RB and QB swaps survive every equivalent FLEX permutation',()=>{
  for(const order of [['jones','gibbs','barkley'],['jones','barkley','gibbs'],['gibbs','jones','barkley'],['gibbs','barkley','jones'],['barkley','jones','gibbs'],['barkley','gibbs','jones']]) {
    const swaps=replay(order);
    assert.deepEqual(swaps.map(s=>[s.earlierPlayerId,s.laterPlayerId]).sort(),[['cousins','milton'],['jones','corum']]);
  }
});
test('locked or high priority Thursday player is not moved',()=>{
  for(const options of [{locked:'jones'},{high:'jones'}]) assert.ok(!replay(['gibbs','barkley','jones'],options).some(s=>s.earlierPlayerId==='jones'));
});
test('unknown kickoff and exact one hour gap suppress swaps',()=>{
  for(const time of [null,'2026-12-11T02:15:00Z']) assert.ok(!replay(['jones','gibbs','barkley'],{times:{LAR:time}}).some(s=>s.earlierPlayerId==='jones'));
});
test('matching reassigns a contested fixed slot without losing Thursday priority',()=>{
  const ctx=vm.createContext({}); vm.runInContext(source.slice(source.indexOf('function selectFlexSwaps('),source.indexOf('function flexKickoffDifferenceEligible(')),ctx);
  const edge=(f,x,thursday,difference)=>({flex:{index:f,id:String(f)},fixed:{index:x,id:String(x)},thursday,difference,flexTime:0});
  const result=ctx.selectFlexSwaps([edge(1,3,true,9),edge(1,4,true,8),edge(2,3,false,7)]);
  assert.equal(result.length,2); assert.equal(result.find(x=>x.flex.index===1).fixed.index,4);
});

test('prior points replacement is not contradicted by a dependent flex swap',()=>{
  const swaps=replay(['jones','gibbs','barkley'],{bench:true});
  assert.ok(!swaps.some(s=>s.earlierPlayerId==='jones'||s.earlierPlayerId==='upgrade'||s.laterPlayerId==='upgrade'));
});

test('Thursday QB moves to fixed QB before independent Sunday upgrade',()=>{
  const all=replay(['jones','gibbs','barkley'],{qbUpgrade:true,all:true});
  const swap=all.find(s=>s.earlierPlayerId==='cousins');
  const points=all.find(s=>s.incomingPlayerId==='ward');
  assert.equal(swap.laterPlayerId,'milton');
  assert.equal(points.lineupSlot,'SUPER_FLEX');
  assert.equal(points.afterThursdayFlex,true);
  assert.ok(all.indexOf(swap)<all.indexOf(points));
  assert.equal(points.thursdayPrerequisite,undefined);
});
test('higher projected Sunday QB replaces Thursday QB when gain qualifies',()=>{
  const all=replay(['jones','gibbs','barkley'],{qbReplace:true,all:true});
  assert.ok(all.some(s=>s.outgoingPlayerId==='cousins' && s.incomingPlayerId==='ward'));
  assert.ok(!all.some(s=>s.earlierPlayerId==='cousins'));
});
test('replacement of a later Thursday QB is prerequisite to fixed slot swap',()=>{
  const all=replay(['jones','gibbs','barkley'],{qbUpgrade:true,all:true,times:{PHI:'2026-12-11T04:15:00Z'}});
  const swap=all.find(s=>s.earlierPlayerId==='cousins');
  const points=all.find(s=>s.incomingPlayerId==='ward');
  assert.equal(swap.laterPlayerId,'ward');
  assert.equal(points.thursdayPrerequisite,true);
  assert.equal(swap.thursdayDependent,true);
  assert.ok(all.indexOf(points)<all.indexOf(swap));
});

// Exercise the actual section controller with deterministic local dates and DOM stubs.
test('Thursday section states distinguish empty, action, incomplete and outside window',()=>{
  const nodes = new Map();
  const $ = id => {
    if(!nodes.has(id)) nodes.set(id,{hidden:false,replaceChildren(){},classList:{active:false,toggle(name,value){if(name==="thursday-action-needed")this.active=value},remove(name){if(name==="thursday-action-needed")this.active=false}}});
    return nodes.get(id);
  };
  const ctx=vm.createContext({Date,Intl,$,text:(id,value)=>{$(id).text=value},currentDataReady:true,currentDataError:"",playerDatabase:{},currentNFLWeek:14,currentSchedule:new Map([['MIN',{date:'2099-12-10T01:15:00Z'}]]),isBestBall:()=>false,isEliminatedChoppedRoster:()=>false,buildSuggestions:()=>[],getLineupSuggestionCoverage:()=>[],getThursdayCoverage:()=>({critical:[],limited:[]}),thursdayGame:()=>true,hasVerifiedNFLSchedule:()=>true,thursdayVisibilityWindow:()=>true,isThursdaySuggestion:()=>true,renderSuggestionCards:()=>{}});
  vm.runInContext(source.slice(source.indexOf('function renderSuggestions(items)'),source.indexOf('function renderSuggestionCards(')),ctx);
  const item={league:{},myRoster:{players:['a']}};
  ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSection').hidden,false);
  assert.equal($('thursdaySuggestionsSection').classList.active,false);
  ctx.buildSuggestions=()=>[{type:'flex'}]; ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSection').classList.active,true);
  assert.equal($('thursdaySuggestionsSectionSummary').text,'Week 14 · 1 league · 1 suggestion');
  ctx.buildSuggestions=()=>[];ctx.getLineupSuggestionCoverage=()=>['Replacement projections incomplete'];
  ctx.getThursdayCoverage=()=>({critical:[],limited:['Bench kickoff unverified']});
  let focused;
  ctx.renderSuggestionCards=(cards,thursday)=>{if(thursday) focused=cards;};
  ctx.renderSuggestions([item]);
  assert.equal(focused.length,0);
  assert.equal($('thursdaySuggestionsSectionSummary').text,'No Thursday changes identified · Limited data for some players');
  ctx.getThursdayCoverage=()=>({critical:['Bench kickoff unverified'],limited:[]});ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSectionSummary').text,'Thursday lineup review incomplete');
  assert.equal(focused.length,1);
  assert.deepEqual(Array.from(focused[0].thursdayCritical),['Bench kickoff unverified']);
  ctx.currentDataReady=false;ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSection').hidden,false);
  assert.equal($('thursdaySuggestionsSection').classList.active,false);
  ctx.thursdayVisibilityWindow=()=>false;ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSection').hidden,true);
});

test('bench injury renderer displays monitored players without recommendation scope errors', async () => {
  const root = {children:[]};
  const append = (parent,tag,text,cls) => {
    const node = {tag,text,cls,children:[],isConnected:true,replaceChildren(){this.children=[];}};
    parent.children.push(node); return node;
  };
  const players = [{playerId:'1',name:'Questionable Receiver',position:'WR',team:'MIN',designation:'Q'},
    {playerId:'2',name:'Unavailable Receiver',position:'WR',team:'MIN',designation:'OUT'}];
  const ctx = vm.createContext({append,Date,Promise,currentSchedule:new Map(),NFL_STAGING_PREVIEW:false,
    buildBenchInjuryMonitoring:()=>players,shortTime:()=> 'Thursday',stagingSnapshotMatchesCurrentPeriod:()=>false});
  vm.runInContext(source.slice(source.indexOf('function renderBenchInjuryMonitoring('),source.indexOf('function sortLineupSuggestionsForDisplay(')),ctx);
  ctx.renderBenchInjuryMonitoring(root,{},[]);
  await Promise.resolve();
  const flatten = n => [n,...n.children.flatMap(flatten)];
  assert.deepEqual(flatten(root).filter(n=>n.cls==='suggestion-name').map(n=>n.text),['Unavailable Receiver','Questionable Receiver']);
  assert.equal(flatten(root).filter(n=>n.text==='Practice data unavailable').length,2);
});

function coverageFixture({starter='sun',bench=['other'],missing=[],unknown=[],reserve=[],taxi=[],verified=true,upcoming=true,debug=false,slot='QB'}={}) {
  const players={thu:{name:'Thursday QB',team:'MIN',eligible:['QB']},sun:{name:'Sunday QB',team:'DET',eligible:['QB']},other:{name:'Sunday bench',team:'DET',eligible:['QB']},wr:{name:'Thursday WR',team:'MIN',eligible:['WR']}};
  const logs=[];
  const ctx=vm.createContext({Date,Intl,URLSearchParams,location:{search:debug?'?thursdayDiagnostics=1':''},console:{debug:(...args)=>logs.push(args)},currentNFLWeek:14,currentSchedule:new Map(),playerDatabase:players,
    playerInfo:id=>players[id]||{name:id,eligible:[]},currentTiming:id=>unknown.includes(id)?'unknown':'upcoming',playerAlertPriority:()=> 'none',projectedPoints:id=>missing.includes(id)?null:10,
    scheduleInfo:team=>({date:team==='MIN'?'2026-12-11T01:15:00Z':'2026-12-13T18:00:00Z'}),
    lineupSlots:()=>[{id:starter,slot,index:0}],eligibleFor:(id,s)=>players[id]?.eligible.includes(s),flexibleSlot:()=>false});
  vm.runInContext(source.slice(source.indexOf('function thursdayGame('),source.indexOf('function isThursdaySuggestion(')),ctx);
  const result=ctx.getThursdayCoverage({league:{league_id:'fixture',roster_positions:[slot]},myRoster:{players:[starter,...bench],starters:[starter],reserve,taxi}},[],verified,upcoming);
  return {critical:Array.from(result.critical),limited:Array.from(result.limited),logs};
}
test('unrelated Sunday missing projection does not block Thursday review',()=>{
  assert.deepEqual(coverageFixture({missing:['other','sun']}).critical,[]);
  assert.deepEqual(coverageFixture({missing:['other']}).limited,[]);
});
test('Thursday starter and eligible later replacement missing projections block review',()=>{
  const result=coverageFixture({starter:'thu',missing:['thu','other']});
  assert.deepEqual(result.critical,['Starter projections incomplete','Replacement projections incomplete']);
});
test('Thursday bench candidate requires its own and starter projections',()=>{
  assert.deepEqual(coverageFixture({bench:['thu'],missing:['thu','sun']}).critical,['Starter projections incomplete','Replacement projections incomplete']);
});
test('ineligible Thursday bench and reserve or taxi are excluded',()=>{
  assert.deepEqual(coverageFixture({bench:['wr','thu','other'],reserve:['thu'],taxi:['other'],missing:['wr','thu','other']}).critical,[]);
});
test('unknown unrelated kickoff is limited, but relevant replacement is critical',()=>{
  assert.deepEqual(coverageFixture({unknown:['other']}).limited,['Bench kickoff unverified']);
  assert.deepEqual(coverageFixture({starter:'thu',unknown:['other']}).critical,['Bench kickoff unverified']);
});
test('schedule failure blocks, completed Thursday does not inherit weekly warnings',()=>{
  assert.deepEqual(coverageFixture({verified:false}).critical,['Current NFL data unavailable']);
  assert.deepEqual(coverageFixture({upcoming:false,starter:'thu',missing:['thu','other']}).critical,[]);
});
test('diagnostics opt in and retain ignored player-level reason',()=>{
  assert.equal(coverageFixture({missing:['other']}).logs.length,0);
  const {logs}=coverageFixture({missing:['other'],debug:true});
  assert.equal(logs[0][1].details[0].playerId,'other');
  assert.equal(logs[0][1].details[0].level,'ignored');
});
