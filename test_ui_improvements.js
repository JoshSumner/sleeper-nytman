"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
function section(a,b){const start=source.indexOf(a),end=source.indexOf(b,start);assert.ok(start>=0&&end>start);return source.slice(start,end);}
// COMPACT-ROWS.1: lookups follow the ranked rows; the tag paints only into
// open league panel heads (rows no longer carry the indicator).
function fixture(ids, fetchUsers){
  const sectionEl={open:false};
  const rows=ids.map(id=>({dataset:{portfolioLeague:id}}));
  const heads=ids.map(id=>({dataset:{commissionerLeague:id},tag:null,querySelector(){return this.tag;}}));
  const host={querySelectorAll:selector=>selector.includes('portfolio-league')?rows:heads};
  const ctx=vm.createContext({API:'https://api.sleeper.app/v1',$:id=>({portfolioSection:sectionEl,portfolioStandings:host})[id],getData:fetchUsers,append:(parent,tag,text,cls)=>{const el={setAttribute(){},remove(){parent.tag=null;}};if(cls==='commissioner-tag')parent.tag=el;return el;}});
  vm.runInContext(section('let accountVersion = 0;','let historyVersion = 0;'),ctx);
  vm.runInContext('commissionerAccountId="200";',ctx);
  return {ctx,sectionEl,rows,heads,run:()=>ctx.loadPortfolioCommissioners()};
}
test('commissioner lookup waits for expansion, uses exact user and caches unknowns',async()=>{
  let calls=0;
  const f=fixture(['a','b','c'],async url=>{calls++;if(url.includes('/c/'))throw Error('offline');return [{user_id:'201',is_owner:true},{user_id:'200',is_owner:url.includes('/a/')}];});
  await f.run();assert.equal(calls,0);
  f.sectionEl.open=true;await f.run();assert.equal(calls,3);
  assert.deepEqual(f.heads.map(n=>!!n.tag),[true,false,false]);
  assert.equal(vm.runInContext('commissionerCache.get("c")',f.ctx),null);
  await f.run();assert.equal(calls,3);
  vm.runInContext('commissionerCache.set("a",false)',f.ctx);f.ctx.paintCommissionerDots();assert.equal(f.heads[0].tag,null);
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
  assert.equal(f.heads[0].tag,null);assert.equal(vm.runInContext('commissionerCache.size',f.ctx),0);
});
test('UX.1 short names drop Dynasty League, Dynasty and Best Ball for every league type',()=>{
  const icons=require('./league_type_icons.js');
  const ctx=vm.createContext({globalThis:{SCCLeagueTypeIcons:icons}});
  vm.runInContext(section('function portfolioShortName(','function portfolioRankSummary('),ctx);
  const s=ctx.portfolioShortName;
  assert.equal(s('Fight Milk 3 Dynasty League','Dynasty'),'Fight Milk 3');
  assert.equal(s('Fight Milk 8, The Ocho Dynasty','Dynasty'),'Fight Milk 8, The Ocho');
  assert.equal(s('Fight Milk V dynasty league ','Dynasty'),'Fight Milk V');
  assert.equal(s('SF Auction Draft League','Dynasty'),'SF Auction Draft League');
  assert.equal(s('Dynasty Kings','Dynasty'),'Kings');
  assert.equal(s('Dynasty','Dynasty'),'Dynasty');
  assert.equal(s('Fight Milk 3 Dynasty League','Redraft'),'Fight Milk 3');
  assert.equal(s('Milk Steak 🥛🥩 Dynasty Bestball','Dynasty'),'Milk Steak 🥛🥩');
  assert.equal(s('Dynasty Bestball Degeneration X','Dynasty'),'Degeneration X');
  assert.equal(s('Summer Best Ball - Round 2','Redraft'),'Summer - Round 2');
  assert.equal(s('Dynasty Best Ball','Dynasty'),'Dynasty Best Ball');
  assert.equal(s(null,'Dynasty'),'');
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

test('missing compact injury uses dash without masking conflicts or unavailable reports',()=>{
  const ctx=vm.createContext({});vm.runInContext(section('function setAlertInjuryDescription(','function appendAlertTrendHeading('),ctx);
  const el={};
  for(const missing of [null,'','   ','Not specified','Injury not reported','—','unknown','N/A']){
    ctx.setAlertInjuryDescription(el,missing,true);assert.equal(el.textContent,'—');assert.equal(el.title,'Injury description not reported');
  }
  for(const reported of ['Achilles','Injury details conflict','Current injury details unavailable']){
    ctx.setAlertInjuryDescription(el,reported,true);assert.equal(el.textContent,reported);assert.equal(el.title,'');
  }
  ctx.setAlertInjuryDescription(el,'Injury not reported',false);assert.equal(el.textContent,'Injury not reported');
});
function presentationFixture(){
  const append=(host,tag,text='',cls='')=>{const el={tag,text,cls,children:[],style:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;}};host.children.push(el);return el;};
  const ctx=vm.createContext({append});return {ctx,host:{children:[]}};
}
test('compact Q remains orange and accessible; other statuses and full view remain unchanged',()=>{
  const {ctx,host}=presentationFixture();vm.runInContext(section('function appendAlertTags(','function alertGameText('),ctx);
  const player={reasons:['QUESTIONABLE','IR','ZERO PROJECTION']};ctx.appendAlertTags(host,player,true);ctx.appendAlertTags(host,player,false);
  const [compact,full]=host.children.map(x=>x.children);
  assert.deepEqual(compact.map(x=>x.text),['Q','IR','ZERO PROJECTION']);assert.deepEqual(full.map(x=>x.text),player.reasons);
  assert.equal(compact[0].cls,'tag orange');assert.equal(compact[0].title,'Questionable');assert.equal(compact[0].attrs['aria-label'],'Questionable');assert.equal(compact[0].attrs.role,'img');assert.equal(compact[1].cls,'tag red');
});
test('compact trend displays actual semantic color and readable text alongside decorative symbol',()=>{
  const {ctx,host}=presentationFixture();vm.runInContext(section('function appendAlertTrendHeading(','function renderPracticeCard('),ctx);
  const heading=ctx.appendAlertTrendHeading(host,'Mixed participation','⇄','var(--theme-ink-f0c568, #f0c568)');
  assert.equal(heading.style.color,'var(--theme-ink-f0c568, #f0c568)');assert.equal(heading.title,'Mixed participation');
  assert.equal(heading.children[0].text,'⇄');assert.equal(heading.children[0].attrs['aria-hidden'],'true');assert.equal(heading.children[1].text,'Mixed participation');
});
test('alert team logo immediately follows name and falls back to abbreviation on error',()=>{
  const host={children:[]};
  const append=(parent,tag,text='',cls='')=>{const node={tag,text,cls,addEventListener(type,fn){assert.equal(type,'error');this.onError=fn;},replaceWith(other){parent.children[parent.children.indexOf(this)]=other;}};parent.children.push(node);return node;};
  const ctx=vm.createContext({append,normalizeTeam:team=>String(team||'').toUpperCase(),NFL_TEAMS:new Set(['PHI']),document:{createElement:tag=>({tag})}});
  vm.runInContext(section('function appendAlertIdentity(','function appendAlertTags('),ctx);
  ctx.appendAlertIdentity(host,{name:'Example Player',position:'WR',team:'PHI'},true);
  assert.equal(host.children[1].cls,'alert-player-name');const image=host.children[2];assert.equal(image.cls,'alert-team-logo');assert.equal(image.src,'https://sleepercdn.com/images/team_logos/nfl/phi.png');assert.equal(image.alt,'PHI');assert.equal(image.loading,'lazy');image.onError();assert.equal(host.children[2].className,'alert-team-fallback');assert.equal(host.children[2].textContent,'PHI');
});

// ICEMAN.2: asset-only retouch must preserve animation timing, canvas and transparency.
test('Iceman polish WebP retains ten transparent 130ms frames and infinite loop',()=>{
  const image=fs.readFileSync(require('node:path').join(__dirname,'iceman-player.webp'));
  assert.equal(image.toString('ascii',0,4),'RIFF');
  assert.equal(image.toString('ascii',8,12),'WEBP');
  assert.equal(image.readUInt32LE(4)+8,image.length);
  let offset=12,canvas=null,loop=null;const frames=[];
  while(offset+8<=image.length){
    const type=image.toString('ascii',offset,offset+4),size=image.readUInt32LE(offset+4),start=offset+8;
    assert.ok(start+size<=image.length,'complete RIFF chunk');
    if(type==='VP8X'){
      assert.equal(size,10);assert.equal(image[start]&0x12,0x12,'animation and alpha flags');
      canvas=[image.readUIntLE(start+4,3)+1,image.readUIntLE(start+7,3)+1];
    }else if(type==='ANIM'){
      assert.equal(size,6);loop=image.readUInt16LE(start+4);
    }else if(type==='ANMF'){
      assert.ok(size>16);frames.push(image.readUIntLE(start+12,3));
    }
    offset=start+size+(size%2);
  }
  assert.equal(offset,image.length);assert.deepEqual(canvas,[316,319]);assert.equal(loop,0);
  assert.deepEqual(frames,Array(10).fill(130));
});
test('Iceman reduced-motion still retains the original RGBA PNG dimensions',()=>{
  const image=fs.readFileSync(require('node:path').join(__dirname,'iceman-player-still.png'));
  assert.deepEqual([...image.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  assert.equal(image.toString('ascii',12,16),'IHDR');
  assert.equal(image.readUInt32BE(16),316);assert.equal(image.readUInt32BE(20),319);
  assert.equal(image[24],8);assert.equal(image[25],6,'RGBA color type');
});


test('league priority metadata uses the authoritative Chopped elimination rule and complete standings',()=>{
  const ctx=vm.createContext({
    leagueType:league=>Number(league?.settings?.type)===3?'Chopped':'Dynasty',
    isEliminatedChoppedRoster:item=>Number.isInteger(item?.myRoster?.settings?.eliminated)&&item.myRoster.settings.eliminated>0,
    leagueRanks:item=>({standing:2}),seasonItem:item=>item?.previous||item
  });
  vm.runInContext(section('function leaguePriorityData(item) {','function sortSuggestionCardsByLeaguePriority('),ctx);
  const roster=(id,wins,losses,ties=0)=>({roster_id:id,settings:{wins,losses,ties}});
  const item={league:{settings:{type:3}},myRoster:roster('me',8,4,1),rosters:[roster('me',8,4,1),roster('rival',7,5)]};
  assert.deepEqual({...ctx.leaguePriorityData(item)},{activeChopped:true,place:2,winPercentage:8.5/13});
  item.myRoster.settings.eliminated=0;
  assert.equal(ctx.leaguePriorityData(item).activeChopped,true);
  item.myRoster.settings.eliminated=1;
  assert.equal(ctx.leaguePriorityData(item).activeChopped,false);
  // A renewed league goes by the season before, and is never an alive Chopped one.
  item.myRoster.settings.eliminated=0;
  assert.deepEqual({...ctx.leaguePriorityData({previous:item})},{activeChopped:false,place:2,winPercentage:8.5/13});
  item.rosters[1].settings.wins=undefined;
  assert.equal(ctx.leaguePriorityData(item).place,null);
});

test('lineup suggestion summary visibly orders Alert, Points, Flex, then Review',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(section('function lineupSuggestionSummaryRows(counts) {','// ----------------------------------\n// PORTFOLIO SUMMARY'),ctx);
  const rows=ctx.lineupSuggestionSummaryRows({availability:1,points:2,flex:3,questionable:4});
  assert.deepEqual([...rows].map(row=>row[0]),['Alert','Points','Flex','Review']);
  assert.deepEqual([...rows].map(row=>row[3]),['availability','points','flex','questionable']);
});

test('lineup suggestion league cards sort by active Chopped, then place, then win percentage',()=>{
  const E=require('./nfl_player_exposure');
  const ctx=vm.createContext({
    globalThis:{NFL_PlayerExposure:E},
    leaguePriorityData:item=>item.priority,
    playoffStatus:()=>null
  });
  vm.runInContext(section('function playoffSortTier(','// ----------------------------------\n// PORTFOLIO SUMMARY'),ctx);
  const cards=[
    {item:{league:{name:'Best place normal'},priority:{activeChopped:false,place:1,winPercentage:.5}}},
    {item:{league:{name:'Alive Chopped'},priority:{activeChopped:true,place:9,winPercentage:.1}}},
    {item:{league:{name:'Second place'},priority:{activeChopped:false,place:2,winPercentage:.99}}},
    {item:{league:{name:'Better win percentage'},priority:{activeChopped:false,place:2,winPercentage:.8}}}
  ];
  assert.deepEqual([...ctx.sortSuggestionCardsByLeaguePriority(cards)].map(c=>c.item.league.name),
    ['Alive Chopped','Best place normal','Second place','Better win percentage']);
});
test('a player card league name has its type glyph, the short name with the full one as tooltip, and the trade symbol',()=>{
  const {ctx,host}=presentationFixture();
  ctx.globalThis={SCCLeagueTypeIcons:require('./league_type_icons.js')};
  const iconCalls=[],trades=[];
  ctx.prependLeagueTypeIcon=(el,id)=>{iconCalls.push([el.cls,id]);return null;};
  ctx.appendTradeIndicator=(el,trade)=>trades.push([el.cls,trade]);
  ctx.leagueData=[{league:{league_id:'L2',settings:{type:2}}}];
  ctx.leagueType=league=>league?.settings?.type===2?'Dynasty':'Redraft';
  vm.runInContext(section('function portfolioShortName(','function portfolioChoppedPlace('),ctx);
  const view=fs.readFileSync(require('node:path').join(__dirname,'player_card_view.js'),'utf8');
  const start=view.indexOf('function appendCardLeagueName('),end=view.indexOf('// What kind of league it is',start);
  assert.ok(start>=0&&end>start);
  vm.runInContext(view.slice(start,end),ctx);
  const trade={state:'open'};
  ctx.appendCardLeagueName(host,{id:'L1',name:'Fight Milk'},trade);
  assert.deepEqual(iconCalls,[['league-name-row','L1']]);
  assert.deepEqual(trades,[['league-name-row',trade]]);
  assert.equal(host.children.length,1);
  assert.equal(host.children[0].children[0].text,'Fight Milk');
  assert.equal(host.children[0].children[0].cls,'league-name-clip');
  ctx.appendCardLeagueName(host,{id:'L2',name:'Fight Milk 4 Dynasty League'},trade);
  assert.equal(host.children[1].children[0].text,'Fight Milk 4');
  assert.equal(host.children[1].children[0].title,'Fight Milk 4 Dynasty League');
});
test('By Player and By League alert league sorting use the same league priority',()=>{
  const E=require('./nfl_player_exposure');
  const ctx=vm.createContext({globalThis:{NFL_PlayerExposure:E}});
  vm.runInContext(section('function sortAlertLeagues(leagues) {','function appendAlertIdentity('),ctx);
  const rows=[
    {id:'a',name:'Regular first alphabetically',place:4,winPercentage:.8},
    {id:'b',name:'Active Chopped',activeChopped:true,place:8,winPercentage:.2},
    {id:'c',name:'Best regular',place:1,winPercentage:.5}
  ];
  assert.deepEqual([...ctx.sortAlertLeagues(rows)].map(x=>x.id),['b','c','a']);
});

test('lineup suggestions put availability first, then Points, Flex, and Questionable',()=>{
  const ctx=vm.createContext({Date});
  vm.runInContext(section('function sortLineupSuggestionsForDisplay(suggestions) {','function getLineupSuggestionCoverage('),ctx);
  const rows=[
    {id:'questionable',type:'questionable',kickoff:'2026-12-06T18:00:00Z'},
    {id:'flex',type:'flex',earlierKickoff:'2026-12-06T17:00:00Z'},
    {id:'points-small',type:'points',projectedGain:2},
    {id:'doubtful',type:'availability',availabilityReasons:['DOUBTFUL']},
    {id:'empty',type:'availability',reason:'EMPTY SLOT REPLACEMENT'},
    {id:'points-large',type:'points',projectedGain:7}
  ];
  assert.deepEqual([...ctx.sortLineupSuggestionsForDisplay(rows)].map(row=>row.id),
    ['empty','doubtful','points-large','points-small','flex','questionable']);
});

test('summary rows, compact dots and tags use distinct Alert, Points, Flex and Review colors',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(section('function lineupSuggestionSummaryRows(','// ----------------------------------\n// PORTFOLIO SUMMARY'),ctx);
  const rows=ctx.lineupSuggestionSummaryRows({availability:1,points:2,flex:3,questionable:4});
  assert.deepEqual([...rows].map(row=>[...row]),[
    ['Alert',1,'red','availability'],['Points',2,'green','points'],
    ['Flex',3,'purple','flex'],['Review',4,'orange','questionable']]);
  assert.equal(new Set(rows.map(row=>row[2])).size,4);
  // The league card dots come from these rows, so the colors cannot drift apart.
  assert.ok(source.includes('of lineupSuggestionSummaryRows(counts)) {'));
  assert.ok(source.includes('flex:["FLEX","purple"]')&&source.includes(': ["POINTS","green"]')&&source.includes('["SMALL GAIN","small-gain"]'));
});

test('a required-replacement chain stays together and sorts by its highest-priority member',()=>{
  const ctx=vm.createContext({Date});
  vm.runInContext(section('function sortLineupSuggestionsForDisplay(suggestions) {','function getLineupSuggestionCoverage('),ctx);
  const sort=rows=>[...ctx.sortLineupSuggestionsForDisplay(rows)].map(row=>row.id);
  const rows=[
    {id:'points-sunday',type:'points',projectedGain:8},
    {id:'replace',type:'availability',reason:'BYE REPLACEMENT',thursdayPrerequisite:true,chainKey:'c'},
    {id:'swap',type:'flex',earlierKickoff:'2026-12-18T01:15:00Z',deadlineDependent:true,chainKey:'c'},
    {id:'doubtful',type:'availability',availabilityReasons:['DOUBTFUL']}
  ];
  // The chain leads with an Out/Bye-level alert, so it outranks the Doubtful alert and Sunday Points.
  assert.deepEqual(sort(rows),['replace','swap','doubtful','points-sunday']);
  // A Doubtful alert is no longer pushed below a Sunday Points swap just because a chain exists.
  const doubtfulChain=rows.map(row=>row.id==='replace'?{...row,reason:'AVAILABILITY REPLACEMENT',availabilityReasons:['DOUBTFUL']}:row);
  assert.ok(sort(doubtfulChain).indexOf('doubtful')<sort(doubtfulChain).indexOf('points-sunday'));
});

test('an upgrade that waits for a FLEX swap is shown after the swap, not above it',()=>{
  const ctx=vm.createContext({Date});
  vm.runInContext(section('function sortLineupSuggestionsForDisplay(suggestions) {','function getLineupSuggestionCoverage('),ctx);
  const sort=rows=>[...ctx.sortLineupSuggestionsForDisplay(rows)].map(row=>row.id);
  const chain=[
    {id:'swap',type:'flex',earlierKickoff:'2026-12-18T01:15:00Z',chainKey:'k'},
    {id:'upgrade-after',type:'points',projectedGain:6,afterDeadlineFlex:true,chainKey:'k'}
  ];
  assert.deepEqual(sort([chain[0],chain[1],{id:'other',type:'points',projectedGain:3}]),['swap','upgrade-after','other']);
  assert.deepEqual(sort([chain[0],chain[1],{id:'other',type:'points',projectedGain:9}]),['other','swap','upgrade-after']);
});

test('equal Points gains are ordered by the earlier lock, and input is not mutated',()=>{
  const ctx=vm.createContext({Date});
  vm.runInContext(section('function sortLineupSuggestionsForDisplay(suggestions) {','function getLineupSuggestionCoverage('),ctx);
  const rows=[
    {id:'sunday',type:'points',projectedGain:3,outgoingKickoff:'2026-12-20T18:00:00Z',incomingKickoff:'2026-12-20T21:25:00Z'},
    {id:'thursday-incoming',type:'points',projectedGain:3,outgoingKickoff:'2026-12-20T18:00:00Z',incomingKickoff:'2026-12-18T01:15:00Z'},
    {id:'bigger',type:'points',projectedGain:3.5,outgoingKickoff:'2026-12-20T18:00:00Z'},
    {id:'unknown-kickoff',type:'points',projectedGain:3}
  ];
  const before=rows.map(row=>row.id);
  assert.deepEqual([...ctx.sortLineupSuggestionsForDisplay(rows)].map(row=>row.id),
    ['bigger','thursday-incoming','sunday','unknown-kickoff']);
  assert.deepEqual(rows.map(row=>row.id),before);
});

test('league cards rank title-contending leagues above consolation, toilet bowl and finished leagues',()=>{
  const ctx=vm.createContext({
    NFL_PlayerExposure:require('./nfl_player_exposure.js'),
    leaguePriorityData:item=>item.priority,
    playoffStatus:item=>item.playoff||null
  });
  vm.runInContext(section('function playoffSortTier(','function lineupSuggestionSummaryRows('),ctx);
  const card=(name,priority,playoff)=>({item:{name,priority:{activeChopped:false,place:null,winPercentage:null,...priority},playoff}});
  const order=cards=>[...ctx.sortSuggestionCardsByLeaguePriority(cards)].map(c=>c.item.name);
  const cards=[
    card('out',{place:1},{status:'eliminated'}),
    card('toilet',{place:2},{status:'consolation',bracketName:'Toilet bowl',shortLabel:'Toilet bowl'}),
    card('consolation',{place:3},{status:'consolation',bracketName:'Consolation',shortLabel:'Consolation'}),
    card('unknown',{place:4},{status:'unknown'}),
    card('no-module',{place:5},null),
    card('title-seed9',{place:9},{status:'championship'}),
    card('bye',{place:8},{status:'bye'}),
    card('chopped',{place:12,activeChopped:true},{status:'not_applicable'})
  ];
  assert.deepEqual(order(cards),['chopped','bye','title-seed9','unknown','no-module','consolation','toilet','out']);
  // Before playoffs everything shares one tier, so the existing place order is unchanged.
  const regular=[card('c',{place:3},{status:'regular'}),card('a',{place:1},{status:'regular'}),card('b',{place:2},null)];
  assert.deepEqual(order(regular),['a','b','c']);
});

test('Points changes shown as less than 2 get their own small gain dots, after the other points',()=>{
  const host={children:[],hidden:true,attrs:{},replaceChildren(){this.children=[];},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];}};
  const ctx=vm.createContext({CLEAR_GAIN:2,$:()=>host,append:(parent,tag,value,className)=>{parent.children.push({className});}});
  vm.runInContext(section('function formatPoints(','function ordinal('),ctx);
  vm.runInContext(section('function lineupSuggestionSummaryRows(','// ----------------------------------\n// PORTFOLIO SUMMARY'),ctx);
  const gain=(projectedGain,type='points')=>({type,projectedGain});
  assert.deepEqual([0.5,1.949,1.951,2,3].map(g=>ctx.isSmallGain(gain(g))),[true,true,false,false,false]);
  // Only Points can be small: replacing an OUT starter stays an Alert whatever it gains.
  assert.equal(ctx.isSmallGain(gain(0.5,'availability')),false);
  ctx.renderSectionSuggestionDots('x',[gain(0.8),gain(4),{type:'flex'},gain(1.2),{type:'availability'}]);
  assert.deepEqual(host.children.map(d=>d.className.split(' ')[1]),['red','green','small-gain','small-gain','purple']);
  assert.equal(host.attrs['aria-label'],'5 suggestions: 1 alerts, 3 points (2 small gains), 1 flex');
  // A small gain and a close call are the same distance.
  assert.match(source,/^const CLEAR_GAIN = 2;$/m);
  assert.equal(require('./close_calls.js').UNDER,2);
  assert.match(source,/^const SMALL_GAIN = 0\.5;$/m);
});

test('collapsed section headers get one small dot per suggestion in category order',()=>{
  const makeHost=()=>({children:[],hidden:true,attrs:{},replaceChildren(){this.children=[];},
    setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];}});
  const hosts={suggestionsSectionDots:makeHost(),thursdaySuggestionsSectionDots:makeHost()};
  const ctx=vm.createContext({$:id=>hosts[id],append:(parent,tag,value,className)=>{const el={tag,className};parent.children.push(el);return el;}});
  vm.runInContext(section('function lineupSuggestionSummaryRows(','// ----------------------------------\n// PORTFOLIO SUMMARY'),ctx);
  const make=(type,n)=>Array.from({length:n},()=>({type}));
  // Shuffled input: dots still come out Alert, Points, Flex, Review. 3 + 9 + 4 + 12 = 28.
  ctx.renderSectionSuggestionDots('suggestionsSectionDots',[...make('questionable',12),...make('points',9),...make('availability',3),...make('flex',4)]);
  const host=hosts.suggestionsSectionDots;
  assert.equal(host.children.length,28);
  assert.equal(host.hidden,false);
  assert.ok(host.children.every(dot=>dot.tag==='span'&&dot.className.startsWith('section-suggestion-dot ')));
  const colors=host.children.map(dot=>dot.className.split(' ')[1]);
  assert.deepEqual([...new Set(colors)],['red','green','purple','orange']);
  assert.deepEqual(['red','green','purple','orange'].map(c=>colors.filter(x=>x===c).length),[3,9,4,12]);
  assert.equal(host.attrs['aria-label'],'28 suggestions: 3 alerts, 9 points, 4 flex, 12 review');
  // Re-render replaces the dots (no accumulation), singular wording, unknown types ignored.
  ctx.renderSectionSuggestionDots('suggestionsSectionDots',[{type:'points'},{type:'mystery'}]);
  assert.equal(host.children.length,1);
  assert.equal(host.attrs['aria-label'],'1 suggestion: 1 points');
  // Empty input, or no input at all, hides the row and clears the label.
  ctx.renderSectionSuggestionDots('suggestionsSectionDots',[]);
  assert.equal(host.children.length,0);assert.equal(host.hidden,true);assert.equal(host.attrs['aria-label'],undefined);
  ctx.renderSectionSuggestionDots('thursdaySuggestionsSectionDots');
  assert.equal(hosts.thursdaySuggestionsSectionDots.hidden,true);
  // A missing host is ignored.
  assert.doesNotThrow(()=>ctx.renderSectionSuggestionDots('missing',make('flex',2)));
});

test('section dot markup, size and collapsed-only visibility are defined for both sections',()=>{
  const html=fs.readFileSync(require('node:path').join(__dirname,'index.html'),'utf8');
  assert.match(html,/id="thursdaySuggestionsSectionDots" class="section-suggestion-dots" role="img" hidden/);
  assert.match(html,/id="suggestionsSectionDots"\s+class="section-suggestion-dots" role="img" hidden/);
  assert.match(html,/\.section-suggestion-dot\{[^}]*width:5px;[^}]*height:5px/);
  assert.match(html,/\.dashboard-section\[open\] \.section-suggestion-dots\{display:none\}/);
  assert.match(html,/id="fridaySuggestionsSectionDots" class="section-suggestion-dots" role="img" hidden/);
  assert.match(html,/id="saturdaySuggestionsSectionDots" class="section-suggestion-dots" role="img" hidden/);
  assert.match(source,/renderSectionSuggestionDots\(\s*focus \? `\$\{focus\.key\}SuggestionsSectionDots` : "suggestionsSectionDots"/);
});
