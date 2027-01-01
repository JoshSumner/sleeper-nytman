"use strict";
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
const context = vm.createContext({Date, Intl, currentNFLWeek:13,currentSchedule:new Map(),playerDatabase:{a:{team:'PHI'},b:{team:'DAL'},c:{team:'NYG'}},hasVerifiedNFLSchedule:()=>true,playerInfo:id=>context.playerDatabase[id],currentTiming:id=>id==='c'?'locked':'upcoming',scheduleInfo:team=>({date:team==='PHI'||team==='NYG'?'2026-12-04T01:15:00Z':'2026-12-06T18:00:00Z'})});
vm.runInContext(source.slice(source.indexOf('function flexKickoffDifferenceEligible('),source.indexOf('function renderSuggestions(items)')),context);
test('flex threshold is strictly greater than one hour',()=>{for(const n of [0,1200000,3600000,NaN,Infinity,-1]) assert.equal(context.flexKickoffDifferenceEligible(n),false); assert.equal(context.flexKickoffDifferenceEligible(3600001),true);});
test('Thursday relevance uses both sides and all recommendation identity fields',()=>{for(const key of ['incomingPlayerId','outgoingPlayerId','affectedPlayerId','practicePlayerId','earlierPlayerId','laterPlayerId','deadlineReviewPlayerId']) assert.equal(context.isThursdaySuggestion({[key]:'a'}),true);});
test('Saturday relevance uses Eastern Saturday kickoffs and its own prerequisite flag',()=>{
  const ctx=vm.createContext({Date,Intl,currentNFLWeek:15,currentSchedule:new Map(),playerDatabase:{sat:{team:'DEN'},thu:{team:'PHI'},sun:{team:'DAL'},late:{team:'LAC'}},hasVerifiedNFLSchedule:()=>true,playerInfo:id=>ctx.playerDatabase[id],currentTiming:()=> 'upcoming',
    // DEN Sat 4:30 PM ET; LAC Sat 8:15 PM ET is 01:15Z Sunday but still Saturday in Eastern time; PHI Thu; DAL Sun.
    scheduleInfo:team=>({date:{DEN:'2026-12-19T21:30:00Z',LAC:'2026-12-20T01:15:00Z',PHI:'2026-12-18T01:15:00Z',DAL:'2026-12-20T18:00:00Z'}[team]})});
  vm.runInContext(source.slice(source.indexOf('function flexKickoffDifferenceEligible('),source.indexOf('function renderSuggestions(items)')),ctx);
  assert.equal(ctx.isSaturdaySuggestion({incomingPlayerId:'sat'}),true);
  assert.equal(ctx.isSaturdaySuggestion({laterPlayerId:'late'}),true);
  assert.equal(ctx.isSaturdaySuggestion({incomingPlayerId:'thu'}),false);
  assert.equal(ctx.isSaturdaySuggestion({incomingPlayerId:'sun'}),false);
  assert.equal(ctx.isThursdaySuggestion({incomingPlayerId:'sat'}),false);
  assert.equal(ctx.isSaturdaySuggestion({saturdayPrerequisite:true}),true);
  assert.equal(ctx.isThursdaySuggestion({saturdayPrerequisite:true}),false);
  assert.equal(ctx.suggestionDeadlineSlate({earlierPlayerId:'thu',laterPlayerId:'sat'}),'thursday');
  assert.equal(ctx.suggestionDeadlineSlate({earlierPlayerId:'sat'}),'saturday');
  assert.equal(ctx.suggestionDeadlineSlate({earlierPlayerId:'sun'}),null);
});
test('Sunday, locked, missing and unverified games excluded',()=>{for(const id of ['b','c','missing',null]) assert.equal(context.isThursdaySuggestion({incomingPlayerId:id}),false); context.hasVerifiedNFLSchedule=()=>false; assert.equal(context.isThursdaySuggestion({incomingPlayerId:'a'}),false);});

// Execute the actual recommendation builder with deterministic roster inputs.
const reviewedSlotsSource = source.slice(source.indexOf('function reviewedSlots('),source.indexOf('function getEmptyStartingSlots('));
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
  const ctx = vm.createContext({estimateTag:()=>'',projectionIsEstimate:()=>false,Date,Intl,URLSearchParams,console,currentDataReady:true,playerDatabase:players,currentNFLWeek:14,currentSchedule:new Map(),leagueFilter:{kickers:false},MIN_GAIN:2.5,SMALL_GAIN:0.5,isBestBall:()=>false,lineupSlots:()=>slots,playerInfo:id=>players[id],injuryPriority:()=> 'none',playerAlertPriority:id=>options.high===id?'high':'none',currentTiming:id=>options.locked===id?'locked':'upcoming',currentBye:()=> 'none',getEmptyStartingSlots:()=>[],hasZeroProjectionConcern:()=>false,projectedPoints:id=>players[id].points,hasVerifiedNFLSchedule:()=>true,scheduleInfo:team=>({date:times[team]}),displayPosition:s=>s,shortTime:team=>times[team],playerReasons:()=>['OUT'],NFL_TEAMS:new Set(Object.keys(times)),formatPoints:String});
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
  const edge=(f,x,deadline,difference)=>({flex:{index:f,id:String(f)},fixed:{index:x,id:String(x)},deadline:deadline?'thursday':null,difference,flexTime:0});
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
  assert.equal(points.afterDeadlineFlex,true);
  assert.ok(swap.chainKey);
  assert.equal(points.chainKey,swap.chainKey);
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
  assert.equal(swap.deadlineDependent,true);
  assert.ok(swap.chainKey);
  assert.equal(points.chainKey,swap.chainKey);
  assert.ok(all.indexOf(points)<all.indexOf(swap));
});

// Exercise the actual section controller with deterministic local dates and DOM stubs.
// Deadline helpers come from source; coverage, relevance and windows are stubbed per slate.
function sectionController(){
  const nodes = new Map();
  const dotCalls = [];
  const countdowns = [];
  const $ = id => {
    if(!nodes.has(id)) nodes.set(id,{hidden:false,attrs:new Map(),children:[],innerHTML:'',replaceChildren(...c){this.children=c;this.innerHTML='';},setAttribute(k,v){this.attrs.set(k,v)},removeAttribute(k){this.attrs.delete(k)},hasAttribute(k){return this.attrs.has(k)},prepend(c){this.children.unshift(c)},querySelectorAll(){return []},classList:{names:new Set(),get active(){return [...this.names].some(n=>n.endsWith('-action-needed'))},toggle(name,value){value?this.names.add(name):this.names.delete(name)},remove(...names){names.forEach(n=>this.names.delete(n))}}});
    return nodes.get(id);
  };
  // Thursday noon of a week with a Thursday and a Saturday game, unless a test moves it.
  const state={now:'2026-12-10T18:00:00Z',coverage:{thursday:{critical:[],limited:[]},friday:{critical:[],limited:[]},saturday:{critical:[],limited:[]}},relevant:{thursday:()=>true,friday:()=>false,saturday:()=>false}};
  const storage=new Map();
  class TestDate extends Date {
    constructor(...args){ if(args.length) super(...args); else super(state.now); }
    static now(){ return Date.parse(state.now); }
  }
  const ctx=vm.createContext({lineupsResting:false,Date:TestDate,Intl,$,JSON,commissionerAccountId:null,loadedUsername:'',SEASON:'2026',
    localStorage:{getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>storage.set(k,String(v))},
    document:{createElement:tag=>({tag,className:'',textContent:''})},
    text:(id,value)=>{$(id).text=value},currentDataReady:true,currentDataError:"",playerDatabase:{},currentNFLWeek:14,
    currentSchedule:new Map([['MIN',{date:'2026-12-10T21:30:00Z'}],['DEN',{date:'2026-12-12T21:30:00Z'}]]),
    isBestBall:()=>false,isEliminatedChoppedRoster:()=>false,buildSuggestions:()=>[],buildCloseCalls:()=>[],getLineupSuggestionCoverage:()=>[],
    getSlateCoverage:key=>state.coverage[key],hasVerifiedNFLSchedule:()=>true,
    isSlateSuggestion:(key,s)=>state.relevant[key](s),renderSuggestionCards:()=>{},renderDeadlineCountdown:(key,visible)=>countdowns.push([key,visible]),
    renderSectionSuggestionDots:(id,list)=>dotCalls.push([id,list===undefined?0:list.length])});
  vm.runInContext(source.slice(source.indexOf('function deadlineSlate('),source.indexOf('function thursdayGame(')),ctx);
  vm.runInContext(source.slice(source.indexOf('function renderSuggestions(items)'),source.indexOf('function deadlineCountdownParts(')),ctx);
  vm.runInContext(source.slice(source.indexOf('function deferredSuggestionCount('),source.indexOf('function isDeadlineSuggestion(')),ctx);
  return {ctx,$,dotCalls,countdowns,state,storage};
}
test('Thursday section states distinguish empty, action, incomplete and outside window',()=>{
  const {ctx,$,dotCalls,state}=sectionController();
  const item={league:{},myRoster:{players:['a']}};
  ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSection').hidden,false);
  assert.equal($('thursdaySuggestionsSection').classList.active,false);
  ctx.buildSuggestions=()=>[{type:'flex'}]; ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSection').classList.active,true);
  assert.equal($('thursdaySuggestionsSectionSummary').text,'Week 14 · 1 league · 1 suggestion');
  ctx.buildSuggestions=()=>[];ctx.getLineupSuggestionCoverage=()=>['League-scored replacement projections incomplete'];
  state.coverage.thursday={critical:[],limited:['Bench kickoff unverified']};
  let focused;
  ctx.renderSuggestionCards=(cards,key)=>{if(key==='thursday') focused=cards;};
  ctx.renderSuggestions([item]);
  assert.equal(focused.length,0);
  assert.equal($('thursdaySuggestionsSectionSummary').text,'No Thursday changes identified · Limited data for some players');
  state.coverage.thursday={critical:['Bench kickoff unverified'],limited:[]};ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSectionSummary').text,'Thursday lineup review incomplete');
  assert.equal(focused.length,1);
  assert.deepEqual(Array.from(focused[0].deadlineCritical),['Bench kickoff unverified']);
  dotCalls.length=0;
  ctx.currentDataReady=false;ctx.renderSuggestions([item]);
  // Unavailable data clears every header dot row.
  assert.deepEqual(dotCalls,[['suggestionsSectionDots',0],['thursdaySuggestionsSectionDots',0],['fridaySuggestionsSectionDots',0],['saturdaySuggestionsSectionDots',0]]);
  assert.equal($('thursdaySuggestionsSection').hidden,false);
  assert.equal($('thursdaySuggestionsSection').classList.active,false);
  state.now='2026-12-13T18:00:00Z';ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSection').hidden,true);
});
test('Saturday section mirrors Thursday states with Saturday wording and its own suggestions',()=>{
  const {ctx,$,countdowns,state}=sectionController();
  state.now='2026-12-11T18:00:00Z';
  const item={league:{},myRoster:{players:['a']}};
  state.relevant={thursday:()=>false,friday:()=>false,saturday:s=>s.day==='sat'};
  ctx.buildSuggestions=()=>[{type:'points',day:'sat'},{type:'flex',day:'sun'}];
  let focused;
  ctx.renderSuggestionCards=(cards,key)=>{if(key==='saturday') focused=cards;};
  ctx.renderSuggestions([item]);
  const section=$('saturdaySuggestionsSection');
  assert.equal(section.hidden,false);
  assert.equal(section.classList.names.has('saturday-action-needed'),true);
  assert.equal(section.classList.names.has('thursday-action-needed'),false);
  assert.equal($('saturdaySuggestionsSectionSummary').text,'Week 14 · 1 league · 1 suggestion');
  assert.equal(focused[0].suggestions.length,1);
  assert.equal($('thursdaySuggestionsSection').classList.active,false);
  ctx.buildSuggestions=()=>[];ctx.renderSuggestions([item]);
  assert.equal($('saturdaySuggestionsSectionSummary').text,'No Saturday lineup changes needed');
  assert.equal(section.classList.names.has('saturday-review-clear'),true);
  state.coverage.saturday={critical:['Bench kickoff unverified'],limited:[]};ctx.renderSuggestions([item]);
  assert.equal($('saturdaySuggestionsSectionSummary').text,'Saturday lineup review incomplete');
  state.coverage.saturday={critical:[],limited:['Bench kickoff unverified']};ctx.renderSuggestions([item]);
  assert.equal($('saturdaySuggestionsSectionSummary').text,'No Saturday changes identified · Limited data for some players');
  assert.deepEqual(countdowns.at(-1),['saturday',true]);
  // No Saturday games on the schedule: hidden.
  ctx.currentSchedule=new Map([['MIN',{date:'2026-12-10T21:30:00Z'}]]);ctx.renderSuggestions([item]);
  assert.equal(section.hidden,true);
  assert.deepEqual(countdowns.at(-1),['saturday',false]);
});
test('bench injury renderer displays monitored players without recommendation scope errors', async () => {
  const root = {children:[]};
  const append = (parent,tag,text,cls) => {
    const node = {tag,text,cls,children:[],isConnected:true,replaceChildren(){this.children=[];},setAttribute(){},addEventListener(type,fn){this[type]=fn;}};
    parent.children.push(node); return node;
  };
  const players = [{playerId:'1',name:'Questionable Receiver',position:'WR',team:'MIN',designation:'Q'},
    {playerId:'2',name:'Unavailable Receiver',position:'WR',team:'MIN',designation:'OUT'}];
  const ctx = vm.createContext({append,Date,Promise,currentSchedule:new Map(),NFL_STAGING_PREVIEW:false,
    buildBenchInjuryMonitoring:()=>players,shortTime:()=> 'Thursday',stagingSnapshotMatchesCurrentPeriod:()=>false});
  vm.runInContext(source.slice(source.indexOf('const openBenchReports = '),source.indexOf('function sortLineupSuggestionsForDisplay(')),ctx);
  ctx.renderBenchInjuryMonitoring(root,{},[]);
  await Promise.resolve();
  const flatten = n => [n,...n.children.flatMap(flatten)];
  assert.deepEqual(flatten(root).filter(n=>n.cls==='suggestion-name').map(n=>n.text),['Unavailable Receiver','Questionable Receiver']);
  assert.equal(flatten(root).filter(n=>n.text==='Practice data unavailable').length,2);
  // Closed until the user opens it, then open again for that league on the next render only.
  const reports=()=>flatten(root).filter(n=>n.cls==='suggestion-bench-section');
  assert.equal(reports()[0].tag,'details');
  assert.equal(reports()[0].open,false);
  assert.equal(flatten(root).find(n=>n.cls==='suggestion-bench-count').textContent,'2 players');
  const league=id=>({league:{league_id:id}});
  ctx.renderBenchInjuryMonitoring(root,league('A'),[]);
  reports()[1].open=true;reports()[1].toggle();
  ctx.renderBenchInjuryMonitoring(root,league('A'),[]);
  ctx.renderBenchInjuryMonitoring(root,league('B'),[]);
  assert.deepEqual(reports().map(n=>n.open),[false,true,true,false]);
  reports()[2].open=false;reports()[2].toggle();
  ctx.renderBenchInjuryMonitoring(root,league('A'),[]);
  assert.equal(reports()[4].open,false);
});

function coverageFixture({starter='sun',bench=['other'],missing=[],unknown=[],reserve=[],taxi=[],verified=true,upcoming=true,debug=false,slot='QB',high=[],zero=[],suggestions=[],stats={},projected={},depth={}}={}) {
  const players={thu:{name:'Thursday QB',team:'MIN',eligible:['QB']},sun:{name:'Sunday QB',team:'DET',eligible:['QB']},other:{name:'Sunday bench',team:'DET',eligible:['QB']},wr:{name:'Thursday WR',team:'MIN',eligible:['WR']},free:{name:'Elijah Mitchell',team:null,eligible:['QB']},badTeam:{name:'Unknown team code',team:'XYZ',eligible:['QB']}};
  const logs=[];
  const ctx=vm.createContext({Date,Intl,URLSearchParams,location:{search:debug?'?thursdayDiagnostics=1':''},console:{debug:(...args)=>logs.push(args)},currentProjections:new Map(Object.entries(projected)),currentProjectionStats:new Map(Object.entries(stats)),currentNFLWeek:14,currentSchedule:new Map(),playerDatabase:players,NFL_TEAMS:new Set(['MIN','DET']),leagueFilter:{kickers:false},MIN_GAIN:2.5,SMALL_GAIN:0.5,
    playerInfo:id=>({...(players[id]||{name:id,eligible:[]}),depthChartOrder:depth[id]??null}),currentTiming:id=>unknown.includes(id)?'unknown':'upcoming',playerAlertPriority:id=>high.includes(id)?'high':'none',projectedPoints:id=>missing.includes(id)?null:zero.includes(id)?0:10,
    scheduleInfo:team=>({date:team==='MIN'?'2026-12-11T01:15:00Z':team==='DET'?'2026-12-13T18:00:00Z':null}),
    lineupSlots:()=>[{id:starter,slot,index:0}],eligibleFor:(id,s)=>players[id]?.eligible.includes(s),flexibleSlot:()=>false});
  vm.runInContext(reviewedSlotsSource,ctx);
  vm.runInContext(source.slice(source.indexOf('function confirmedTeamlessPlayer('),source.indexOf('function isThursdaySuggestion(')),ctx);
  const result=ctx.getThursdayCoverage({league:{league_id:'fixture',roster_positions:[slot]},myRoster:{players:[starter,...bench],starters:[starter],reserve,taxi}},suggestions,verified,upcoming);
  return {critical:Array.from(result.critical),limited:Array.from(result.limited),unprojected:Array.from(result.unprojected),logs,exported:ctx.thursdayCoverageDiagnostics};
}
test('unrelated Sunday missing projection does not block Thursday review',()=>{
  assert.deepEqual(coverageFixture({missing:['other','sun']}).critical,[]);
  assert.deepEqual(coverageFixture({missing:['other']}).limited,[]);
});
test('Missing Thursday starter projection limits scoring review without blocking availability checks',()=>{
  const result=coverageFixture({starter:'thu',missing:['thu','other']});
  assert.deepEqual(result.critical,[]);
  assert.deepEqual(result.limited,['League-scored starter projections incomplete','League-scored replacement projections incomplete']);
});
test('Thursday bench comparison retains missing starter and optional bench scoring coverage',()=>{
  const result=coverageFixture({bench:['thu'],missing:['thu','sun']});
  assert.deepEqual(result.critical,[]);
  assert.deepEqual(result.limited,['League-scored starter projections incomplete','League-scored replacement projections incomplete']);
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


test('teamless bench is ignored even when position matches a Thursday starter',()=>{
  const result=coverageFixture({starter:'thu',bench:['free'],unknown:['free'],missing:['free'],debug:true});
  assert.deepEqual(result.critical,[]); assert.deepEqual(result.limited,[]);
  assert.equal(result.logs[0][1].details.find(d=>d.playerId==='free').reason,'No scheduled game');
  assert.equal(result.exported.get('fixture'),result.logs[0][1]);
});
test('unrecognized team and missing identity are not assumed to have no game',()=>{
  for(const id of ['badTeam','missingRecord']) {
    const result=coverageFixture({starter:'thu',bench:[id],unknown:[id],missing:[id]});
    assert.ok(result.critical.length>0);
  }
});
test('teamless starter is an availability problem rather than a kickoff coverage failure',()=>{
  const result=coverageFixture({starter:'free',bench:['thu'],unknown:['free'],missing:['free'],suggestions:[{incomingPlayerId:'thu',lineupSlotIndex:0}]});
  assert.deepEqual(result.critical,[]); assert.deepEqual(result.limited,[]);
});
test('missing bench projection does not block a verified necessary Thursday replacement',()=>{
  const result=coverageFixture({starter:'thu',bench:['other'],high:['thu'],missing:['other']});
  assert.deepEqual(result.critical,[]);
  assert.deepEqual(result.limited,['League-scored replacement projections incomplete']);
});
test('positive replacement or already planned replacement keeps optional projection gaps limited',()=>{
  const result=coverageFixture({starter:'thu',bench:['other','sun'],high:['thu'],missing:['other']});
  assert.deepEqual(result.critical,[]); assert.deepEqual(result.limited,['League-scored replacement projections incomplete']);
  const covered=coverageFixture({starter:'thu',bench:['other'],high:['thu'],missing:['other'],suggestions:[{incomingPlayerId:'sun',lineupSlotIndex:0}]});
  assert.deepEqual(covered.critical,[]);
});
test('NO-PROJECTION.1 a backup Sleeper lists without projected stats is no gap, every real gap is, by name',()=>{
  const gap=['League-scored replacement projections incomplete'], listed={stats:{other:{adp_dd_ppr:1000}},projected:{sun:18}};
  const look=options=>coverageFixture({starter:'thu',missing:['other'],debug:true,...listed,...options});
  const quiet=look();
  assert.deepEqual(quiet.critical,[]); assert.deepEqual(quiet.limited,[]); assert.deepEqual(quiet.unprojected,[]);
  const record=quiet.logs[0][1].details.find(d=>d.playerId==='other');
  assert.deepEqual([record.level,record.reason,record.projection],['ignored','Not projected to play',null]);
  for(const [why,options] of Object.entries({
    'no row':{stats:{}},
    'a projected stat':{stats:{other:{adp_dd_ppr:1000,rush_yd:4}}},
    'no projected teammate':{projected:{thu:18}},
    'only a teammate with 0':{projected:{sun:0}},
    'first on the depth chart':{depth:{other:1}}
  })) {
    const result=look(options);
    assert.deepEqual(result.limited,gap,why); assert.deepEqual(result.unprojected,['Sunday bench'],why);
  }
  assert.deepEqual(look({depth:{other:2}}).limited,[]);
});
test('NO-PROJECTION.1 a backup who is needed in the lineup is still named',()=>{
  const needed=coverageFixture({starter:'thu',zero:['thu'],missing:['other'],stats:{other:{adp_dd_ppr:1000}},projected:{sun:18}});
  assert.deepEqual(needed.critical,['League-scored replacement projections incomplete']);
  assert.deepEqual(needed.unprojected,['Sunday bench']);
});
test('NO-PROJECTION.1 a missing starter projection stays a gap',()=>{
  const result=coverageFixture({starter:'thu',missing:['thu'],stats:{thu:{adp_dd_ppr:1000}},projected:{thu2:9}});
  assert.deepEqual(result.limited,['League-scored starter projections incomplete']);
  assert.deepEqual(result.unprojected,['Thursday QB']);
});
test('zero projection is not classified as missing',()=>{
  const result=coverageFixture({starter:'thu',bench:['other'],zero:['other']});
  assert.deepEqual(result.critical,[]); assert.deepEqual(result.limited,[]);
});

// Run the actual recommendation builder, teamless identity/availability helpers,
// and Thursday filter together (only roster and external data are fixtures).
function availabilityFixture({starter='sun',bench=['thu'],injury={},points={},teamOverrides={},locked=[],empty=false,verified=true,ready=true,dateOverrides={}}={}) {
  const players={sun:{name:'Sunday starter',team:'DET',eligible:['QB']},thu:{name:'Thursday candidate',team:'MIN',eligible:['QB']},free:{name:'Teamless QB',team:null,eligible:['QB']},later:{name:'Sunday backup',team:'DET',eligible:['QB']},thu2:{name:'Thursday starter',team:'MIN',eligible:['QB']}};
  for(const [id,team] of Object.entries(teamOverrides)) players[id].team=team;
  const dates={MIN:'2026-12-11T01:15:00Z',DET:'2026-12-13T18:00:00Z',...dateOverrides};
  const roster={players:[...(empty?[]:[starter]),...bench],starters:[empty?'0':starter],reserve:[],taxi:[]};
  const item={league:{league_id:'fixture',name:'Fixture',roster_positions:['QB']},myRoster:roster};
  const ctx=vm.createContext({estimateTag:()=>'',projectionIsEstimate:()=>false,Date,Intl,URLSearchParams,console,currentDataReady:ready,currentProjections:new Map(),currentProjectionStats:new Map(),playerDatabase:players,currentNFLWeek:14,currentSchedule:new Map(),leagueFilter:{kickers:false},MIN_GAIN:2.5,SMALL_GAIN:0.5,NFL_TEAMS:new Set(['MIN','DET']),isBestBall:()=>false,isEliminatedChoppedRoster:()=>false,leagueType:()=> 'Dynasty',leagueRanks:()=>({standing:1}),leaguePriorityData:()=>({activeChopped:false,place:1,winPercentage:null}),NFL_PlayerExposure:{teamRecord:()=>null},lineupSlots:()=>[{slot:'QB',index:0,id:empty?'0':starter}],playerInfo:id=>({...players[id],id,injury:injury[id]||'',eligible:players[id]?.eligible||[]}),currentBye:()=> 'none',timing:team=>Object.keys(dates).includes(team)?'upcoming':'unknown',getEmptyStartingSlots:()=>empty?[{index:0,slot:'QB'}]:[],hasVerifiedNFLSchedule:()=>verified,projectedPoints:id=>Object.prototype.hasOwnProperty.call(points,id)?points[id]:id==='sun'?20:10,scheduleInfo:team=>({date:dates[team]||null}),displayPosition:s=>s,shortTime:team=>dates[team]||'Unverified',formatPoints:String});
  for(const [start,end] of [['function injuryPriority(','function injuryClass('],['function playerReasons(','// ----------------------------------\n// NFL SCHEDULE'],['function currentTiming(','function gameInfo('],['function hasZeroProjectionConcern(','// ----------------------------------\n// SELECTED-WEEK'],['function eligibleFor(','function getEmptyStartingSlots('],['function buildSuggestions(','function resetDashboard('],['function collectLineupAlerts(','/* NFL practice snapshot'],['function getLineupSuggestionCoverage(','function renderSuggestions(items)']]) {
    vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start))),ctx);
  }
  const originalTiming=ctx.currentTiming;
  ctx.currentTiming=id=>locked.includes(id)?'locked':originalTiming(id);
  const all=Array.from(ctx.buildSuggestions(item));
  return {all,focused:all.filter(s=>ctx.isThursdaySuggestion(s)),alerts:ctx.collectLineupAlerts([item]),coverage:Array.from(ctx.getLineupSuggestionCoverage(item)),ctx};
}

test('teamless starter produces weekly alert and verified Thursday replacement',()=>{
  const result=availabilityFixture({starter:'free',bench:['thu']});
  assert.ok(result.alerts.high.has('free'));
  assert.deepEqual(Array.from(result.alerts.high.get('free').reasons),['NO NFL TEAM']);
  assert.equal(result.alerts.high.get('free').gameTime,'No game this week');
  assert.equal(result.focused.length,1); assert.equal(result.focused[0].incomingPlayerId,'thu');
  assert.match(result.focused[0].detail,/NO NFL TEAM/);
  assert.ok(!result.coverage.includes('Starter kickoff unverified'));
});
test('teamless starter without replacement stays a weekly alert, not an unrelated Thursday action',()=>{
  const result=availabilityFixture({starter:'free',bench:[]});
  assert.equal(result.all.length,1); assert.equal(result.all[0].reason,'UNRESOLVED AVAILABILITY');
  assert.equal(result.focused.length,0); assert.ok(result.alerts.high.has('free'));
});
test('teamless bench cannot become replacement or weekly coverage warning',()=>{
  const result=availabilityFixture({starter:'thu2',bench:['free'],injury:{thu2:'Out'},points:{free:99}});
  assert.equal(result.focused.length,1); assert.equal(result.focused[0].reason,'UNRESOLVED AVAILABILITY');
  assert.equal(result.focused[0].replacementStatus,'unavailable');
  assert.ok(!result.coverage.includes('Bench kickoff unverified'));
});
test('Thursday alert categories cover OUT, IR, doubtful, questionable, zero and later replacement',()=>{
  for(const status of ['Out','IR','Doubtful']) {
    const result=availabilityFixture({starter:'thu2',bench:['later'],injury:{thu2:status}});
    assert.equal(result.focused.length,1); assert.equal(result.focused[0].type,'availability');
    assert.equal(result.focused[0].incomingPlayerId,'later');
  }
  const questionable=availabilityFixture({starter:'thu2',bench:[],injury:{thu2:'Questionable'}});
  assert.equal(questionable.focused[0].type,'questionable');
  const zero=availabilityFixture({starter:'thu2',bench:[],points:{thu2:0}});
  assert.equal(zero.focused[0].reason,'ZERO PROJECTION REVIEW');
});
test('Thursday bench solves Sunday unavailable and empty slots',()=>{
  const unavailable=availabilityFixture({injury:{sun:'Out'}});
  assert.equal(unavailable.focused[0].incomingPlayerId,'thu');
  assert.equal(unavailable.focused[0].type,'availability');
  const empty=availabilityFixture({empty:true});
  assert.equal(empty.focused[0].reason,'EMPTY SLOT REPLACEMENT');
});
test('later questionable starter with healthy Thursday option receives advisory deadline, not forced swap',()=>{
  const result=availabilityFixture({injury:{sun:'Questionable'}});
  assert.equal(result.focused.length,1);
  assert.equal(result.focused[0].type,'questionable');
  assert.equal(result.focused[0].deadlineReviewPlayerId,'thu');
  assert.equal(result.focused[0].incomingPlayerId,undefined);
  assert.match(result.focused[0].meta,/Not an assigned replacement/);
});
test('Thursday review excludes locked, zero and unverified candidates',()=>{
  for(const options of [{locked:['thu']},{points:{thu:0}},{teamOverrides:{thu:'XYZ'}},{verified:false}]) {
    const result=availabilityFixture({injury:{sun:'Questionable'},...options});
    assert.equal(result.focused.length,0);
  }
});
test('explicit no team is distinct from absent metadata, invalid team, and schedule failure',()=>{
  const result=availabilityFixture({starter:'sun',bench:[],teamOverrides:{sun:'XYZ'}});
  assert.ok(!result.alerts.high.has('sun')); assert.ok(result.coverage.includes('Starter kickoff unverified'));
  assert.equal(result.ctx.confirmedTeamlessPlayer('missing'),false);
  assert.equal(result.ctx.confirmedTeamlessPlayer('sun'),false);
  const failure=availabilityFixture({starter:'sun',bench:['thu'],verified:false,ready:false});
  assert.equal(failure.focused.length,0); assert.ok(!failure.alerts.high.has('sun'));
  const noTeam=availabilityFixture({starter:'free',bench:[],verified:false,ready:false});
  assert.ok(noTeam.alerts.high.has('free'));
});


test('unscored eligible Thursday replacement remains an actionable availability recommendation',()=>{
  const result=availabilityFixture({starter:'free',bench:['thu'],points:{thu:null}});
  assert.equal(result.focused.length,1);
  assert.equal(result.focused[0].type,'availability');
  assert.equal(result.focused[0].incomingPlayerId,'thu');
  assert.equal(result.focused[0].incomingProjection,null);
  assert.match(result.focused[0].meta,/league projection unavailable/);
});
test('empty slot with a verified zero projection does not create false missing-data warnings',()=>{
  const result=coverageFixture({starter:'0',bench:['thu'],zero:['thu']});
  assert.deepEqual(result.critical,[]); assert.deepEqual(result.limited,[]);
});


test('optional Thursday alternatives below five league points do not create deadline reviews',()=>{
  for(const projection of [0.37,1.98,4.77,4.999]) {
    const result=availabilityFixture({injury:{sun:'Questionable'},points:{thu:projection}});
    assert.equal(result.focused.length,0);
    assert.equal(result.all[0].type,'questionable');
    assert.equal(result.all[0].deadlineReviewPlayerId,undefined);
  }
  assert.equal(availabilityFixture({injury:{sun:'Questionable'},points:{thu:5}}).focused[0].deadlineReviewPlayerId,'thu');
});
test('equal or better healthy later option suppresses only the optional Thursday deadline',()=>{
  for(const projection of [8,9,12]) {
    const result=availabilityFixture({bench:['thu','later'],injury:{sun:'Questionable'},points:{thu:8,later:projection}});
    assert.equal(result.focused.length,0);
    assert.equal(result.all[0].type,'questionable');
  }
});
test('inferior, questionable, locked or unprojected later option does not suppress a viable Thursday review',()=>{
  for(const options of [{points:{thu:8,later:7}},{injury:{sun:'Questionable',later:'Questionable'},points:{thu:8,later:12}},{locked:['later'],points:{thu:8,later:12}},{points:{thu:8,later:null}}]) {
    const result=availabilityFixture({bench:['thu','later'],injury:{sun:'Questionable'},...options});
    assert.equal(result.focused[0].deadlineReviewPlayerId,'thu');
  }
});
test('low projected required replacements and direct Thursday alerts are not subject to optional floor',()=>{
  for(const options of [{injury:{sun:'Out'}},{empty:true}]) {
    const result=availabilityFixture({...options,points:{thu:0.37}});
    assert.equal(result.focused[0].incomingPlayerId,'thu');
    assert.equal(result.focused[0].type,'availability');
  }
  const direct=availabilityFixture({starter:'thu2',bench:[],injury:{thu2:'Questionable'},points:{thu2:0.37}});
  assert.equal(direct.focused[0].type,'questionable');
});
test('ordinary points upgrade below five projected points remains eligible',()=>{
  const result=availabilityFixture({points:{sun:1,thu:4}});
  assert.equal(result.focused[0].type,'points');
  assert.equal(result.focused[0].incomingPlayerId,'thu');
});

// HOTFIX: leagues that score kick/punt return yardage (kr_yd, pr_yd) had every
// league-scored projection withheld, so no points or Thursday suggestions
// appeared. Real week 15 Fight Milk Trade Addicts settings and Sleeper
// projected components (recorded 2026-12-17) run through the real projection
// module and recommendation builder.
test('return-yardage league suggests Thursday bench WR over a lower projected Sunday FLEX starter',()=>{
  globalThis.MondayNightScoring = require('./monday_night_scoring.js');
  const projections = require('./nfl_league_projections.js');
  const scoring = {sack:1,fgm_40_49:4,bonus_rec_te:0.75,pass_int:-3,pts_allow_0:10,pass_2pt:2,st_td:6,rec_td:6,fgm_30_39:3,xpmiss:-1,rush_td:6,rec_2pt:2,pass_int_td:-1,fgmiss:-1,ff:1,rec:1,pts_allow_14_20:1,fgm_0_19:3,int:2,def_st_fum_rec:1,fum_lost:-2,pts_allow_1_6:7,kr_yd:0.025,fgm_20_29:3,xpm:1,rush_2pt:2,fum_rec:2,def_st_td:6,fgm_50p:5,def_td:6,safe:2,pass_yd:0.04,blk_kick:2,pass_td:6,rush_yd:0.1,pr_yd:0.025,pts_allow_28_34:-1,pts_allow_35p:-4,fum_rec_td:6,rec_yd:0.1,def_st_ff:1,pts_allow_7_13:4};
  const stats = new Map([
    ['1479',{bonus_rec_wr:2.84,fum:0.03,fum_lost:0.01,gp:1,rec:2.84,rec_2pt:0.01,rec_fd:3.53,rec_td:0.15,rec_tgt:3.84,rec_yd:35.33}],
    ['8180',{bonus_rec_wr:0.92,fum:0.01,fum_lost:0,gp:1,rec:0.92,rec_2pt:0.01,rec_fd:1.28,rec_td:0.1,rec_tgt:2.41,rec_yd:12.83,rush_2pt:0,rush_att:0.24,rush_fd:0.09,rush_td:0.01,rush_yd:0.9}]
  ]);
  const players={'1479':{name:'Keenan Allen',team:'SF',position:'WR',eligible:['WR']},'8180':{name:'Jalen Nailor',team:'LV',position:'WR',eligible:['WR']}};
  const dates={SF:'2026-12-18T01:15:00Z',LV:'2026-12-20T21:25:00Z',LAC:'2026-12-18T01:15:00Z',DEN:'2026-12-20T21:25:00Z'};
  const injury={'8180':'Questionable'};
  const item={league:{league_id:'fixture',name:'Fixture',roster_positions:['FLEX','BN'],scoring_settings:scoring},myRoster:{players:['8180','1479'],starters:['8180'],reserve:[],taxi:[]}};
  const ctx=vm.createContext({Date,Intl,URLSearchParams,console,NFLLeagueProjections:projections,currentDataReady:true,currentProjectionStats:stats,currentProjections:new Map(),playerDatabase:players,currentNFLWeek:15,currentSchedule:new Map(),leagueFilter:{kickers:false},MIN_GAIN:2.5,SMALL_GAIN:0.5,NFL_TEAMS:new Set(Object.keys(dates)),isBestBall:()=>false,lineupSlots:()=>[{slot:'FLEX',index:0,id:'8180'}],playerInfo:id=>({...players[id],id,injury:injury[id]||'',eligible:players[id]?.eligible||[]}),currentBye:()=> 'none',timing:team=>dates[team]?'upcoming':'unknown',getEmptyStartingSlots:()=>[],hasVerifiedNFLSchedule:()=>true,scheduleInfo:team=>({date:dates[team]||null}),displayPosition:s=>s,shortTime:team=>dates[team]||'Unverified',formatPoints:n=>Number(n).toFixed(2)});
  for(const [start,end] of [['function injuryPriority(','function injuryClass('],['function playerReasons(','// ----------------------------------\n// NFL SCHEDULE'],['function currentTiming(','function gameInfo('],['function leagueProjectionResult(','// ----------------------------------\n// SELECTED-WEEK'],['function eligibleFor(','function getEmptyStartingSlots('],['function buildSuggestions(','function resetDashboard('],['function selectFlexSwaps(','function renderSuggestions(items)']]) {
    vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start))),ctx);
  }
  assert.equal(ctx.projectedPoints('8180',item),2.973);
  assert.equal(ctx.projectedPoints('1479',item),7.273);
  const all=Array.from(ctx.buildSuggestions(item));
  const swap=all.find(s=>s.type==='points');
  assert.ok(swap,'points suggestion expected');
  assert.equal(swap.incomingPlayerId,'1479');
  assert.equal(swap.outgoingPlayerId,'8180');
  assert.equal(swap.lineupSlot,'FLEX');
  assert.ok(swap.projectedGain>2.5);
  assert.equal(ctx.isThursdaySuggestion(swap),true);
});

// SATURDAY.1: late-season Saturday games use the same deadline engine.
const SAT='2026-12-12T21:30:00Z'; // Saturday 4:30 PM ET of the fixture week (Sunday games 2026-12-13)
test('Saturday QB moves to fixed QB before independent Sunday upgrade, labeled Saturday',()=>{
  const all=replay(['jones','gibbs','barkley'],{qbUpgrade:true,all:true,times:{MIN:SAT}});
  const swap=all.find(s=>s.earlierPlayerId==='cousins');
  const points=all.find(s=>s.incomingPlayerId==='ward');
  assert.equal(swap.laterPlayerId,'milton');
  assert.equal(swap.flexDeadline,'saturday');
  assert.equal(points.afterDeadlineFlex,true);
  assert.equal(points.flexDeadline,'saturday');
  assert.equal(points.saturdayPrerequisite,undefined);
});
test('Saturday RB and QB swaps survive every equivalent FLEX permutation',()=>{
  for(const order of [['jones','gibbs','barkley'],['gibbs','barkley','jones'],['barkley','jones','gibbs']]) {
    const swaps=replay(order,{times:{MIN:SAT}});
    assert.deepEqual(swaps.map(s=>[s.earlierPlayerId,s.laterPlayerId]).sort(),[['cousins','milton'],['jones','corum']]);
    assert.ok(swaps.every(s=>s.flexDeadline==='saturday'));
  }
});
test('later questionable starter with healthy Saturday option receives a Saturday advisory review',()=>{
  const result=availabilityFixture({injury:{sun:'Questionable'},dateOverrides:{MIN:SAT}});
  const review=result.all.find(s=>s.type==='questionable');
  assert.equal(review.deadlineReviewPlayerId,'thu');
  assert.match(review.meta,/eligible Saturday alternative/);
  assert.equal(result.ctx.isSaturdaySuggestion(review),true);
  assert.equal(result.ctx.isThursdaySuggestion(review),false);
});
test('Saturday alternative below five league points does not create a review',()=>{
  const result=availabilityFixture({injury:{sun:'Questionable'},points:{thu:4.9},dateOverrides:{MIN:SAT}});
  assert.equal(result.all.find(s=>s.type==='questionable').deadlineReviewPlayerId,undefined);
});
test('Saturday coverage uses Saturday wording when a Saturday starter replacement kickoff is unverified',()=>{
  const players={sat:{name:'Saturday QB',team:'DEN',eligible:['QB']},bench:{name:'Bench QB',team:'DEN',eligible:['QB']}};
  const ctx=vm.createContext({Date,Intl,URLSearchParams,location:{search:'?saturdayDiagnostics=1'},console:{debug(){}},currentNFLWeek:15,currentSchedule:new Map(),playerDatabase:players,NFL_TEAMS:new Set(['DEN']),leagueFilter:{kickers:false},MIN_GAIN:2.5,SMALL_GAIN:0.5,
    playerInfo:id=>players[id]||{name:id,eligible:[]},currentTiming:id=>id==='bench'?'unknown':'upcoming',playerAlertPriority:()=> 'none',projectedPoints:()=>10,
    scheduleInfo:team=>({date:team==='DEN'?SAT:null}),lineupSlots:()=>[{id:'sat',slot:'QB',index:0}],eligibleFor:(id,s)=>players[id]?.eligible.includes(s),flexibleSlot:()=>false});
  vm.runInContext(reviewedSlotsSource,ctx);
  vm.runInContext(source.slice(source.indexOf('function confirmedTeamlessPlayer('),source.indexOf('function isThursdaySuggestion(')),ctx);
  const item={league:{league_id:'f',roster_positions:['QB']},myRoster:{players:['sat','bench'],starters:['sat'],reserve:[],taxi:[]}};
  const result=ctx.getSaturdayCoverage(item,[],true,true);
  assert.deepEqual(Array.from(result.critical),['Bench kickoff unverified']);
  assert.ok(ctx.saturdayCoverageDiagnostics.get('f').details.some(d=>d.relevance==='Potential Saturday replacement'));
  assert.equal(ctx.thursdayCoverageDiagnostics,undefined);
  // The same roster has no Thursday involvement.
  assert.deepEqual(Array.from(ctx.getThursdayCoverage(item,[],true,true).critical),[]);
});
test('Saturday countdown names the first game, then the next one, then hides',()=>{
  const ctx=vm.createContext({Date,Intl,currentSchedule:new Map([['DEN',{date:'2026-12-19T21:30:00Z'}],['LAC',{date:'2026-12-20T01:15:00Z'}],['DAL',{date:'2026-12-20T18:00:00Z'}]])});
  vm.runInContext(source.slice(source.indexOf('function deadlineSlate('),source.indexOf('function thursdayGame(')),ctx);
  vm.runInContext(source.slice(source.indexOf('function slateScheduledGames('),source.indexOf('// A slate game whose players')),ctx);
  vm.runInContext(source.slice(source.indexOf('function deadlineCountdownParts('),source.indexOf('let deadlineCountdownTimer')),ctx);
  const before=ctx.deadlineCountdownParts('saturday',Date.parse('2026-12-19T17:23:05Z'));
  assert.equal(before.first,true);
  assert.equal(before.countdown,'4h 06m 55s');
  const between=ctx.deadlineCountdownParts('saturday',Date.parse('2026-12-19T22:00:00Z'));
  assert.equal(between.first,false);
  assert.equal(between.countdown,'3h 15m 00s');
  assert.equal(ctx.deadlineCountdownParts('saturday',Date.parse('2026-12-20T02:00:00Z')).started,true);
  assert.equal(ctx.deadlineCountdownParts('saturday',Date.parse('2026-12-17T21:30:00Z')).countdown,'2d 0h 00m');
});

test('UX.1 Thursday section locks after the last kickoff and shows the copy saved before kickoff',()=>{
  const {ctx,$,state,storage}=sectionController();
  const item={league:{},myRoster:{players:['a']}};
  ctx.loadedUsername='nytman';
  ctx.buildSuggestions=()=>[{type:'flex'},{type:'points'}];
  // Before kickoff: the rendered list is saved for this account, week and slate.
  $('thursdaySuggestionsList').innerHTML='<details class="league-card">Start A over B</details>';
  ctx.renderSuggestions([item]);
  const key='scc_slate_snapshot_v1:nytman:2026:14:thursday';
  assert.ok(storage.has(key));
  assert.equal(JSON.parse(storage.get(key)).count,2);
  assert.equal($('thursdaySuggestionsSection').hasAttribute('data-slate-locked'),false);
  // Every Thursday game underway: locked, read-only copy, Locked summary.
  ctx.currentSchedule=new Map([['MIN',{date:'2026-12-10T17:30:00Z',state:'Live'}]]);
  ctx.buildSuggestions=()=>[];
  ctx.renderSuggestions([item]);
  const section=$('thursdaySuggestionsSection');
  assert.equal(section.hasAttribute('data-slate-locked'),true);
  assert.equal(section.classList.names.has('slate-locked'),true);
  assert.equal(section.classList.names.has('thursday-action-needed'),false);
  assert.equal($('thursdaySuggestionsSectionSummary').text,'Locked · all Thursday games underway · 2 suggestions');
  assert.match($('thursdaySuggestionsList').innerHTML,/Start A over B/);
  assert.match($('thursdaySuggestionsList').children[0].textContent,/^Locked\. What was suggested before kickoff/);
  // Nothing saved on this device: still locked, with a plain note.
  storage.clear();
  ctx.renderSuggestions([item]);
  assert.equal($('thursdaySuggestionsSectionSummary').text,'Locked · all Thursday games underway');
  assert.match($('thursdaySuggestionsList').children[0].textContent,/No Thursday suggestions were saved/);
});

// FRIDAY.1: Friday games (Christmas week) use the same deadline engine.
const FRI='2026-12-11T21:30:00Z'; // Friday 4:30 PM ET of the fixture week (Sunday games 2026-12-13)
// ONE-DAY.1: only the next day still to play. Local date and time throughout.
test('one day at a time: the next day shows only when every earlier game has locked',()=>{
  const {ctx}=sectionController();
  const at=(d,h,m=0)=>new Date(2026,11,d,h,m);
  // Eastern-evening games stay on their own weekday; noon keeps this test timezone-proof.
  const game=(d,h)=>({date:new Date(Date.UTC(2026,11,d,h)).toISOString()});
  const load=(...games)=>{ctx.currentSchedule=new Map(games.map((g,i)=>['T'+i,g]));};
  const visible=now=>Array.from(ctx.deadlineSlateKeys()).filter(key=>ctx.deadlineSectionVisible(key,now)).join();
  const before=(d,h)=>new Date(Date.UTC(2026,11,d,h)-60000), kick=(d,h)=>new Date(Date.UTC(2026,11,d,h));
  // Christmas week: Thursday 24, two Friday games, two Saturday games, Sunday.
  load(game(24,18),game(25,18),game(25,20),game(26,18),game(26,20),game(27,18));
  for(const d of [22,23]) assert.equal(visible(at(d,12)),'thursday');
  // YEAR.1: nothing to set when the season or every shown league is over.
  ctx.lineupsResting=true;assert.equal(visible(at(23,12)),'');ctx.lineupsResting=false;
  assert.equal(visible(before(24,18)),'thursday');
  assert.equal(ctx.activeDeadlineSlate(kick(24,18)),'friday');
  // The locked Thursday copy stays (on Live) until midnight; Saturday still waits.
  assert.equal(visible(kick(24,18)),'thursday,friday');
  assert.equal(visible(before(25,18)),'friday');
  assert.equal(visible(kick(25,18)),'friday');
  assert.equal(visible(before(25,20)),'friday');
  assert.equal(visible(kick(25,20)),'friday,saturday');
  assert.equal(visible(before(26,20)),'saturday');
  assert.equal(ctx.activeDeadlineSlate(kick(26,20)),null);
  assert.equal(visible(at(27,12)),'');
  assert.equal(visible(at(28,12)),'');
  // No Friday games: Thursday hands over to Saturday.
  load(game(24,18),game(26,18),game(27,18));
  assert.equal(visible(before(24,18)),'thursday');
  assert.equal(visible(kick(24,18)),'thursday,saturday');
  assert.equal(visible(at(25,12)),'saturday');
  // No Thursday games: the first day that has one.
  load(game(26,18),game(27,18));
  assert.equal(visible(at(22,12)),'saturday');
  // Sunday games only: Thursday says so through Thursday, as before.
  load(game(27,18));
  assert.deepEqual([21,22,23,24,25,26,27].map(d=>visible(at(d,12))),['','thursday','thursday','thursday','','','']);
  // A game already live ahead of its listed kickoff counts as locked.
  load({...game(24,20),state:'Live'},game(25,18));
  assert.equal(ctx.activeDeadlineSlate(before(24,18)),'friday');
  // Last week's schedule still loaded on Tuesday: nothing to show.
  load(game(17,18),game(19,18),game(20,18));
  assert.equal(visible(at(22,12)),'');
});
test('Friday relevance uses Eastern Friday kickoffs; slates stay separate and in kickoff order',()=>{
  const ctx=vm.createContext({Date,Intl,currentNFLWeek:16,currentSchedule:new Map(),playerDatabase:{thu:{team:'PHI'},fri:{team:'GB'},late:{team:'SEA'},sat:{team:'DEN'},sun:{team:'DAL'}},hasVerifiedNFLSchedule:()=>true,playerInfo:id=>ctx.playerDatabase[id],currentTiming:()=> 'upcoming',
    // SEA Fri 8:15 PM ET is 01:15Z Saturday but still Friday in Eastern time.
    scheduleInfo:team=>({date:{PHI:'2026-12-25T01:15:00Z',GB:'2026-12-25T18:00:00Z',SEA:'2026-12-26T01:15:00Z',DEN:'2026-12-26T21:30:00Z',DAL:'2026-12-27T18:00:00Z'}[team]})});
  vm.runInContext(source.slice(source.indexOf('function flexKickoffDifferenceEligible('),source.indexOf('function renderSuggestions(items)')),ctx);
  for(const [id,slate] of [['thu','thursday'],['fri','friday'],['late','friday'],['sat','saturday'],['sun',null]]) {
    assert.equal(ctx.isFridaySuggestion({incomingPlayerId:id}),slate==='friday',id);
    assert.equal(ctx.suggestionDeadlineSlate({earlierPlayerId:id}),slate,id);
  }
  assert.equal(ctx.isFridaySuggestion({fridayPrerequisite:true}),true);
  assert.equal(ctx.isSaturdaySuggestion({fridayPrerequisite:true}),false);
  assert.equal(ctx.suggestionDeadlineSlate({earlierPlayerId:'fri',laterPlayerId:'sat'}),'friday');
  assert.equal(ctx.suggestionDeadlineSlate({earlierPlayerId:'thu',laterPlayerId:'fri'}),'thursday');
});
test('Friday section states, hidden without Friday games, and lock after the last kickoff',()=>{
  const {ctx,$,countdowns,state}=sectionController();
  const item={league:{},myRoster:{players:['a']}};
  const section=$('fridaySuggestionsSection');
  // The default fixture week has no Friday game.
  ctx.renderSuggestions([item]);
  assert.equal(section.hidden,true);
  state.now='2026-12-25T19:00:00Z';
  ctx.currentSchedule=new Map([['GB',{date:'2026-12-25T18:00:00Z',state:'Live'}],['SEA',{date:'2026-12-25T21:30:00Z'}]]);
  state.relevant={thursday:()=>false,friday:s=>s.day==='fri',saturday:()=>false};
  ctx.buildSuggestions=()=>[{type:'points',day:'fri'},{type:'flex',day:'sun'}];
  ctx.renderSuggestions([item]);
  // First game underway, a later one still to come: section stays active.
  assert.equal(section.hidden,false);
  assert.equal(section.classList.names.has('friday-action-needed'),true);
  assert.equal(section.hasAttribute('data-slate-locked'),false);
  assert.equal($('fridaySuggestionsSectionSummary').text,'Week 14 · 1 league · 1 suggestion');
  assert.ok(countdowns.some(([k,v])=>k==='friday'&&v===true));
  ctx.buildSuggestions=()=>[];ctx.renderSuggestions([item]);
  assert.equal($('fridaySuggestionsSectionSummary').text,'No Friday lineup changes needed');
  assert.equal(section.classList.names.has('friday-review-clear'),true);
  ctx.currentSchedule=new Map([['GB',{date:'2026-12-25T18:00:00Z',state:'Live'}]]);ctx.renderSuggestions([item]);
  assert.equal(section.hasAttribute('data-slate-locked'),true);
  assert.equal($('fridaySuggestionsSectionSummary').text,'Locked · all Friday games underway');
  state.now='2026-12-26T18:00:00Z';ctx.renderSuggestions([item]);
  assert.equal(section.hidden,true);
  assert.equal(section.hasAttribute('data-slate-locked'),false);
});
test('Friday FLEX swaps and later upgrade are labeled Friday',()=>{
  for(const order of [['jones','gibbs','barkley'],['gibbs','barkley','jones'],['barkley','jones','gibbs']]) {
    const swaps=replay(order,{times:{MIN:FRI}});
    assert.deepEqual(swaps.map(s=>[s.earlierPlayerId,s.laterPlayerId]).sort(),[['cousins','milton'],['jones','corum']]);
    assert.ok(swaps.every(s=>s.flexDeadline==='friday'));
  }
  const points=replay(['jones','gibbs','barkley'],{qbUpgrade:true,all:true,times:{MIN:FRI}}).find(s=>s.incomingPlayerId==='ward');
  assert.equal(points.afterDeadlineFlex,true);
  assert.equal(points.flexDeadline,'friday');
});
test('Friday alternative review keeps the five-point floor',()=>{
  const result=availabilityFixture({injury:{sun:'Questionable'},dateOverrides:{MIN:FRI}});
  const review=result.all.find(s=>s.type==='questionable');
  assert.equal(review.deadlineReviewPlayerId,'thu');
  assert.match(review.meta,/eligible Friday alternative/);
  assert.equal(result.ctx.isFridaySuggestion(review),true);
  assert.equal(result.ctx.isThursdaySuggestion(review),false);
  const low=availabilityFixture({injury:{sun:'Questionable'},points:{thu:4.9},dateOverrides:{MIN:FRI}});
  assert.equal(low.all.find(s=>s.type==='questionable').deadlineReviewPlayerId,undefined);
});

// OUTFLEX.1: an unavailable fixed-slot starter can be covered by a FLEX starter,
// with the best bench player taking the FLEX. Players: [position, team, points, injury].
function twoStep({starters, bench, slots, empty=[], points={}, kickers=false}) {
  const dates={PHI:'2026-12-25T01:15:00Z',IND:'2026-12-26T21:30:00Z',MIA:'2026-12-27T18:00:00Z',TB:'2026-12-27T18:00:00Z',LV:'2026-12-27T21:05:00Z',JAX:'2026-12-28T01:20:00Z',DET:'2026-12-29T01:15:00Z'};
  const players={};
  for(const [id,[position,team,value,injury='']] of Object.entries({...starters,...bench})) players[id]={id,name:id,last_name:id,team,injury,position,eligible:[position],points:id in points?points[id]:value};
  const names=Object.keys(starters);
  const lineup=slots.map((slot,index)=>({slot,index,id:empty.includes(index)?'0':names.shift()}));
  const ctx=vm.createContext({estimateTag:()=>'',projectionIsEstimate:()=>false,Date,Intl,URLSearchParams,console,currentDataReady:true,playerDatabase:players,currentNFLWeek:16,currentSchedule:new Map(),leagueFilter:{kickers},MIN_GAIN:2.5,SMALL_GAIN:0.5,isBestBall:()=>false,confirmedTeamlessPlayer:()=>false,lineupSlots:()=>lineup,playerInfo:id=>players[id],injuryPriority:value=>value==='Q'?'questionable':'none',playerAlertPriority:id=>players[id].injury==='OUT'?'high':players[id].injury==='Q'?'questionable':'none',currentTiming:()=>'upcoming',currentBye:()=>'none',getEmptyStartingSlots:()=>lineup.filter(s=>empty.includes(s.index)),hasZeroProjectionConcern:id=>players[id].points===0,projectedPoints:id=>players[id].points,hasVerifiedNFLSchedule:()=>true,scheduleInfo:team=>({date:dates[team]}),displayPosition:s=>s,shortTime:team=>dates[team],playerReasons:()=>['OUT'],NFL_TEAMS:new Set(Object.keys(dates)),formatPoints:value=>value.toFixed(1)});
  for(const [start,end] of [['function eligibleFor(','function getEmptyStartingSlots('],['function buildSuggestions(','function resetDashboard('],['function selectFlexSwaps(','function renderSuggestions(items)']]) vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end)),ctx);
  const all=Array.from(ctx.buildSuggestions({league:{league_id:'fixture'},myRoster:{players:Object.keys(players)}}));
  return {all,ctx,steps:all.filter(s=>s.moves).map(s=>[s.outgoingPlayerId,...s.moves.map(m=>m.id),s.incomingPlayerId])};
}
const fightMilk={
  slots:['RB','FLEX','FLEX','FLEX'],
  starters:{Barkley:['RB','PHI',8.41,'OUT'],Tuten:['RB','JAX',16.25],Taylor:['RB','IND',16.3],Tucker:['RB','TB',7.76]},
  bench:{Allen:['RB','MIA',3.96],TreTucker:['WR','LV',10.14],Meyers:['WR','JAX',9.27]}
};
test('OUT RB: the earliest FLEX RB moves over and the best bench WR takes the FLEX',()=>{
  const {all,ctx,steps}=twoStep(fightMilk);
  assert.deepEqual(steps,[['Barkley','Taylor','TreTucker']]); // no Allen, no Taylor/Allen swap
  assert.equal(all[0].type,'availability'); assert.equal(all[0].reason,'AVAILABILITY REPLACEMENT');
  assert.equal(all[0].lineupSlotIndex,0); assert.equal(all[0].entrySlotIndex,2);
  assert.equal(all[0].title,'Replace Barkley in 2 steps');
  assert.match(all[0].meta,/^TreTucker: Projected 10\.1 league points/);
  // Barkley plays Thursday and Taylor Saturday: the whole move shows in both sections.
  assert.equal(ctx.isThursdaySuggestion(all[0]),true); assert.equal(ctx.isSaturdaySuggestion(all[0]),true);
  // The Sunday upgrade is listed too, but can wait.
  assert.deepEqual(all.slice(1).map(s=>[s.type,s.incomingPlayerId,s.outgoingPlayerId]),[['points','Meyers','Tucker']]);
  assert.equal(ctx.isDeadlineSuggestion(all[1]),false);
  assert.equal(ctx.deferredSuggestionCount('thursday',all),1);
});
test('an extra step must add more than half a point over the direct replacement',()=>{
  const one={...fightMilk,starters:{...fightMilk.starters,Tucker:['RB','TB',20]},bench:{Allen:['RB','MIA',3.96],TreTucker:['WR','LV',10.14]}};
  for(const [allen,expected] of [[9.6,1],[9.7,0],[12,0]]) {
    const result=twoStep({...one,points:{Allen:allen}});
    const required=result.all.find(s=>s.type==='availability');
    assert.equal(required.moves?1:0,expected,String(allen));
    if(!expected) assert.equal(required.incomingPlayerId,'Allen');
  }
});
test('without a direct replacement the two-step move is still found',()=>{
  const {all,steps}=twoStep({...fightMilk,bench:{TreTucker:['WR','LV',10.14]}});
  assert.deepEqual(steps,[['Barkley','Taylor','TreTucker']]);
  assert.equal(all.length,1);
});
test('an unscored direct replacement counts as no points; unscored, OUT and zero players are not used',()=>{
  const unscored=twoStep({...fightMilk,points:{Allen:null}});
  assert.deepEqual(unscored.steps,[['Barkley','Taylor','TreTucker']]);
  assert.deepEqual(twoStep({...fightMilk,points:{TreTucker:null}}).steps,[['Barkley','Taylor','Meyers']]);
  assert.deepEqual(twoStep({...fightMilk,points:{Taylor:0}}).steps[0].slice(0,2),['Barkley','Tucker']);
  const out={...fightMilk,starters:{...fightMilk.starters,Taylor:['RB','IND',16.3,'OUT']}};
  assert.ok(twoStep(out).steps.every(([,moved])=>moved!=='Taylor'));
});
test('two unavailable RBs and an empty RB slot use different players',()=>{
  const two=twoStep({...fightMilk,slots:['RB','RB','FLEX','FLEX'],starters:{Barkley:['RB','PHI',8,'OUT'],Second:['RB','DET',8,'OUT'],Tuten:['RB','JAX',16.25],Taylor:['RB','IND',16.3]}});
  // Second plays Monday, so his move leaves Saturday's Taylor to Barkley and can wait.
  assert.deepEqual(two.steps,[['Barkley','Taylor','TreTucker'],['Second','Tuten','Meyers']]);
  const ids=two.steps.flat(); assert.equal(new Set(ids).size,ids.length);
  const empty=twoStep({...fightMilk,empty:[0],starters:{Tuten:['RB','JAX',16.25],Taylor:['RB','IND',16.3],Tucker:['RB','TB',7.76]}});
  assert.equal(empty.all[0].reason,'EMPTY SLOT REPLACEMENT');
  assert.equal(empty.all[0].moves[0].id,'Tuten'); assert.equal(empty.all[0].title,'Fill RB in 2 steps');
});
test('the only replacement for another OUT starter is never taken for a FLEX',()=>{
  const {all,steps}=twoStep({slots:['RB','TE','FLEX'],starters:{Barkley:['RB','PHI',8,'OUT'],End:['TE','DET',8,'OUT'],Taylor:['RB','IND',16]},bench:{Allen:['RB','MIA',4],Barner:['TE','LV',9]}});
  assert.deepEqual(steps,[]);
  assert.deepEqual(all.map(s=>s.incomingPlayerId).slice(0,2),['Allen','Barner']);
});
test('a bench QB can take Superflex when its RB covers the RB slot',()=>{
  assert.deepEqual(twoStep({slots:['RB','SUPER_FLEX'],starters:{Barkley:['RB','PHI',8,'OUT'],Taylor:['RB','IND',16]},bench:{Allen:['RB','MIA',4],Goff:['QB','DET',20]}}).steps,[['Barkley','Taylor','Goff']]);
});

// OUTFLEX.1A: Fight Milk 4, week 16. Aiyuk has no projection and used to win
// every open slot decision by making the app ignore everyone's points.
const fightMilk4={
  slots:['FLEX','FLEX','FLEX'],
  starters:{Evans:['WR','LV',14.08,'OUT'],StBrown:['WR','DET',18.53,'OUT'],Barkley:['RB','PHI',8.41,'OUT']},
  bench:{Roschon:['RB','PHI',0.41],Estime:['RB','MIA',7.77],Coleman:['WR','MIA',6.05],KeenanAllen:['WR','LV',9.41],Aiyuk:['WR','IND',null,'Q'],Knox:['TE','IND',4.01]}
};
test('a bench player without a projection never outranks projected ones; the Thursday slot chooses first',()=>{
  const {all}=twoStep(fightMilk4);
  const replaced=all.filter(s=>s.type==='availability');
  assert.deepEqual(replaced.map(s=>[s.outgoingPlayerId,s.incomingPlayerId]),[['Barkley','KeenanAllen'],['Evans','Estime'],['StBrown','Coleman']]);
  assert.ok(replaced.every(s=>s.projectionStatus==='complete' && !/projection unavailable/.test(s.meta)));
});
test('an unprojected player is offered only when nobody eligible projects above zero',()=>{
  const {all}=twoStep({...fightMilk4,slots:['FLEX'],starters:{Barkley:['RB','PHI',8.41,'OUT']},bench:{Roschon:['RB','PHI',0],Aiyuk:['WR','IND',null,'Q']}});
  assert.equal(all[0].incomingPlayerId,'Aiyuk'); assert.match(all[0].meta,/league projection unavailable/);
});
test('Superflex can cover an OUT FLEX starter and drops the weakest direct replacement',()=>{
  const {all,steps}=twoStep({...fightMilk4,slots:['FLEX','FLEX','FLEX','SUPER_FLEX'],starters:{...fightMilk4.starters,Gibbs:['RB','DET',27.19]},bench:{...fightMilk4.bench,Beck:['QB','MIA',13.75],Milton:['QB','PHI',null,'Q']}});
  assert.deepEqual(steps,[['Evans','Gibbs','Beck']]);
  const direct=all.filter(s=>s.type==='availability' && !s.moves);
  assert.deepEqual(direct.map(s=>[s.outgoingPlayerId,s.incomingPlayerId]),[['Barkley','KeenanAllen'],['StBrown','Estime']]);
});

// BEST-LINEUP.1
test('a FLEX starter moves over so a weak healthy starter can be benched',()=>{
  const {all}=twoStep({slots:['RB','FLEX'],starters:{Singleton:['RB','LV',1.07],BAllen:['RB','MIA',10.87]},bench:{Flournoy:['WR','JAX',8.19]}});
  assert.equal(all[0].type,'points'); assert.equal(all[0].outgoingPlayerId,'Singleton');
  assert.deepEqual(Array.from(all[0].moves,m=>[m.id,m.from,m.to]),[['BAllen','FLEX','RB']]);
  assert.equal(all[0].title,'Start Flournoy over Singleton in 2 steps');
  assert.ok(Math.abs(all[0].projectedGain-7.12)<1e-9);
});
test('every upgrade of half a point or more is listed on its own',()=>{
  const roster=points=>twoStep({slots:['WR'],starters:{Old:['WR','MIA',10]},bench:{New:['WR','MIA',points]}}).all.length;
  assert.equal(roster(10.4),0); assert.equal(roster(10.5),1); assert.equal(roster(11),1);
});
test('a starter with no projection is reviewed when a bench player projects 2.5 or more',()=>{
  const qb=points=>twoStep({slots:['QB'],starters:{Milton:['QB','PHI',null,'Q']},bench:{McKee:['QB','PHI',points]}}).all;
  const [review]=qb(11.43);
  assert.equal(review.type,'questionable'); assert.equal(review.incomingPlayerId,'McKee');
  assert.equal(review.unprojectedStarter,true); assert.match(review.detail,/no projection/);
  assert.equal(qb(2.4).some(s=>s.incomingPlayerId),false);
});
test('an equal later player is preferred, so nothing has to be done on Thursday',()=>{
  const pick=(thu,sun)=>twoStep({slots:['WR'],starters:{Old:['WR','JAX',5]},bench:{Thu:['WR','PHI',thu],Sun:['WR','MIA',sun]}}).all[0].incomingPlayerId;
  assert.equal(pick(10.3,10),'Sun'); assert.equal(pick(11,10),'Thu');
});
test('three-step moves are found and keep a legal lineup',()=>{
  const {all}=twoStep({slots:['RB','REC_FLEX','SUPER_FLEX'],starters:{Out:['RB','PHI',9,'OUT'],Wr:['WR','JAX',12],Rb:['RB','IND',15]},bench:{Te:['TE','MIA',1],Qb:['QB','DET',20]}});
  assert.deepEqual([...all[0].moves.map(m=>m.id),all[0].incomingPlayerId],['Rb','Qb']);
  const three=twoStep({slots:['TE','REC_FLEX','FLEX'],starters:{Out:['TE','PHI',9,'OUT'],Te:['TE','JAX',12],Wr:['WR','IND',15]},bench:{Rb:['RB','DET',11]}});
  assert.deepEqual([...three.all[0].moves.map(m=>m.id),three.all[0].incomingPlayerId],['Te','Wr','Rb']);
  assert.equal(three.all[0].title,'Replace Out in 3 steps');
});
test('bestLineupAssignment matches an exhaustive search',()=>{
  const ctx=vm.createContext({}); vm.runInContext(source.slice(source.indexOf('function bestLineupAssignment('),source.indexOf('// ----------------------------------\n// ACCOUNT LOADING')),ctx);
  let seed=11; const random=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const search=(w,row,used)=>row===w.length?0:Math.max(search(w,row+1,used),...w[row].map((value,c)=>value===null||used.has(c)?-Infinity:value+search(w,row+1,new Set([...used,c]))));
  for(let round=0;round<60;round++){
    const w=Array.from({length:4},()=>Array.from({length:5},()=>random()<.35?null:1000+random()*20));
    const seats=ctx.bestLineupAssignment(w);
    assert.equal(new Set(seats.filter(c=>c>=0)).size,seats.filter(c=>c>=0).length);
    const total=seats.reduce((sum,c,row)=>sum+(c<0?0:w[row][c]),0);
    assert.ok(Math.abs(total-search(w,0,new Set()))<1e-6);
  }
  assert.equal(ctx.bestLineupAssignment([]).length,0);
});
test('making only the Thursday moves, then replanning, ends at the same lineup',()=>{
  const roster={slots:['RB','WR','FLEX','FLEX','SUPER_FLEX'],starters:{Barkley:['RB','PHI',8,'OUT'],Weak:['WR','MIA',5],Taylor:['RB','IND',16.3],Tucker:['RB','TB',7.76],Gibbs:['RB','DET',27]},bench:{Allen:['RB','MIA',3.96],TreTucker:['WR','LV',10.14],Meyers:['WR','JAX',9.27],Beck:['QB','MIA',13.7]}};
  const full=twoStep(roster);
  const seat=(lineup,s)=>{for(const m of s.moves||[]) lineup[m.toIndex]=m.id; lineup[s.entrySlotIndex??s.lineupSlotIndex]=s.incomingPlayerId;};
  const start=Object.keys(roster.starters); const planned=[...start];
  full.all.filter(s=>s.incomingPlayerId).forEach(s=>seat(planned,s));
  const thursday=full.all.filter(s=>s.incomingPlayerId && full.ctx.isThursdaySuggestion(s));
  assert.equal(thursday.length,1);
  const later=[...start]; thursday.forEach(s=>seat(later,s));
  const people={...roster.starters,...roster.bench};
  const next=twoStep({slots:roster.slots,starters:Object.fromEntries(later.map(id=>[id,people[id]])),bench:Object.fromEntries(Object.keys(people).filter(id=>!later.includes(id)&&id!=='Barkley').map(id=>[id,people[id]]))});
  next.all.filter(s=>s.incomingPlayerId).forEach(s=>seat(later,s));
  assert.deepEqual([...later].sort(),[...planned].sort());
});

// KICKERS.1: lineup suggestions skip the kicker slot unless the filter is on.
const kickerLineup={
  slots:['RB','K','WR'],
  starters:{Runner:['RB','MIA',10],OutKicker:['K','PHI',null,'OUT'],Receiver:['WR','TB',6]},
  bench:{BenchKicker:['K','IND',null],BenchReceiver:['WR','LV',9]}
};
test('kicker suggestions are off by default and leave every other suggestion alone',()=>{
  const off=twoStep(kickerLineup).all;
  assert.deepEqual(off.map(s=>[s.type,s.incomingPlayerId,s.lineupSlotIndex]),[['points','BenchReceiver',2]]);
  const on=twoStep({...kickerLineup,kickers:true}).all;
  assert.deepEqual(on.map(s=>[s.type,s.incomingPlayerId,s.lineupSlotIndex]),[['availability','BenchKicker',1],['points','BenchReceiver',2]]);
});
test('an empty or questionable kicker slot is suggested only when kickers are on',()=>{
  const {OutKicker,...starters}=kickerLineup.starters;
  const empty={...kickerLineup,starters,empty:[1]};
  assert.deepEqual(twoStep(empty).all.map(s=>s.type),['points']);
  assert.equal(twoStep({...empty,kickers:true}).all[0].reason,'EMPTY SLOT REPLACEMENT');
  const doubtful={...kickerLineup,starters:{...kickerLineup.starters,OutKicker:['K','PHI',null,'Q']}};
  assert.deepEqual(twoStep(doubtful).all.map(s=>s.type),['points']);
  assert.ok(twoStep({...doubtful,kickers:true}).all.some(s=>s.affectedPlayerId==='OutKicker'));
});

// KICKOFF-SPEED.1: remembered kickoff wording must equal formatting it fresh.
function kickoffContext(){
  const ctx=vm.createContext({normalizeTeam:team=>team});
  vm.runInContext(source.slice(source.indexOf('function deadlineSlate('),source.indexOf('// Coverage for one deadline')),ctx);
  vm.runInContext(source.slice(source.indexOf('function scheduleInfo('),source.indexOf('function timing(')),ctx);
  return ctx;
}
const atZone=(zone,run)=>{const before=process.env.TZ;process.env.TZ=zone;try{return run();}finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;}};
test('remembered kickoff days and times equal a fresh answer all season in every zone',()=>{
  const ctx=kickoffContext();
  const full={weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}, short={weekday:'short',hour:'numeric',minute:'2-digit'};
  const eastern=new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'America/New_York'});
  for(const zone of ['America/New_York','America/Chicago','America/Phoenix','America/Los_Angeles','Europe/London','Asia/Tokyo','UTC']) atZone(zone,()=>{
    const local=new Intl.DateTimeFormat(undefined,full), localShort=new Intl.DateTimeFormat(undefined,short);
    // Every 2h45, so times drift across Eastern midnight and the November clock change.
    for(let pass=0;pass<2;pass++) for(let time=Date.UTC(2026,8,8);time<Date.UTC(2027,0,12);time+=9900000){
      const date=new Date(time).toISOString(), schedule=new Map([['PHI',{date,home:true,opponent:'DAL'}]]);
      const weekday=eastern.format(time);
      assert.equal(ctx.kickoffWeekday(date),weekday);
      assert.equal(ctx.deadlineGameSlate({date}),{Thu:'thursday',Fri:'friday',Sat:'saturday'}[weekday]||null);
      assert.equal(ctx.scheduleInfo('PHI',schedule).text,`vs DAL · ${local.format(time)}`);
      assert.equal(ctx.shortTime('PHI',schedule),localShort.format(time));
    }
  });
});
test('a moved kickoff, a changed time zone and a missing date never reuse an old answer',()=>{
  const ctx=kickoffContext(), game={date:'2026-12-27T01:15:00Z',home:false,opponent:'DAL'}, schedule=new Map([['PHI',game]]);
  atZone('America/Chicago',()=>{
    assert.equal(ctx.deadlineGameSlate(game),'saturday');
    assert.match(ctx.shortTime('PHI',schedule),/^Sat 7:15/);
    game.date='2026-12-27T18:00:00Z';
    assert.equal(ctx.deadlineGameSlate(game),null);
    assert.match(ctx.shortTime('PHI',schedule),/^Sun 12:00/);
  });
  atZone('America/Los_Angeles',()=>assert.match(ctx.shortTime('PHI',schedule),/^Sun 10:00/));
  for(const date of [null,undefined,'','TBD']) assert.equal(ctx.kickoffWeekday(date),null);
  game.date='TBD';
  assert.equal(ctx.shortTime('PHI',schedule),'Time unavailable');
  assert.match(ctx.scheduleInfo('PHI',schedule).text,/Time unavailable$/);
});
