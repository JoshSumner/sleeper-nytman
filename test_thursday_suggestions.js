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
  const times = {MIN:'2026-12-11T01:15:00Z',LAR:'2026-12-13T21:25:00Z',DET:'2026-12-13T18:00:00Z',PHI:'2026-12-13T18:00:00Z',...options.times};
  const slots = [['RB','corum'],['QB','milton'],...order.map(id=>['FLEX',id]),['SUPER_FLEX','cousins']].map(([slot,id],index)=>({slot,id,index}));
  const ctx = vm.createContext({Date,Intl,URLSearchParams,console,currentDataReady:true,playerDatabase:players,currentNFLWeek:14,currentSchedule:new Map(),MIN_GAIN:2.5,isBestBall:()=>false,lineupSlots:()=>slots,playerInfo:id=>players[id],injuryPriority:()=> 'none',playerAlertPriority:id=>options.high===id?'high':'none',currentTiming:id=>options.locked===id?'locked':'upcoming',currentBye:()=> 'none',getEmptyStartingSlots:()=>[],hasZeroProjectionConcern:()=>false,projectedPoints:id=>players[id].points,hasVerifiedNFLSchedule:()=>true,scheduleInfo:team=>({date:times[team]}),displayPosition:s=>s,shortTime:team=>times[team],playerReasons:()=>['OUT'],NFL_TEAMS:new Set(Object.keys(times)),formatPoints:String});
  for(const [start,end] of [['function eligibleFor(','function getEmptyStartingSlots('],['function buildSuggestions(','function resetDashboard('],['function selectFlexSwaps(','function renderSuggestions(items)']]) vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end)),ctx);
  return Array.from(ctx.buildSuggestions({league:{league_id:'fixture'},myRoster:{players:Object.keys(players)}})).filter(s=>s.type==='flex');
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
