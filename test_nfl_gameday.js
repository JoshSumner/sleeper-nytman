const test=require('node:test');const assert=require('node:assert/strict');const {windowFor}=require('./nfl_gameday_games');const {getChannel,names}=require('./nfl_gameday_channels');const {load,points}=require('./nfl_gameday_starters');
test('All weekly windows and boundaries',()=>{for(const [date,w] of [['2026-12-04T01:00:00Z','Thursday'],['2026-12-06T15:00:00Z','International'],['2026-12-06T18:00:00Z','Early'],['2026-12-06T21:00:00Z','Late'],['2026-12-06T22:00:00Z','Late'],['2026-12-06T22:01:00Z','Other'],['2026-12-07T01:00:00Z','SundayNight'],['2026-12-08T01:00:00Z','Monday'],['2026-12-05T18:00:00Z','Other'],['2026-09-13T17:00:00Z','Early']])assert.equal(windowFor(date),w);});
test('all channel mappings',()=>{assert.equal(Object.keys(names).length,32);for(const t of Object.keys(names))for(const n of ['ABC','CBS','NBC','FOX'])assert.ok(Number.isFinite(getChannel(t,n)));assert.equal(getChannel('JAC','CBS'),546);});
test('missing and zero scores',()=>{assert.equal(points({players_points:{a:0}},'a'),0);assert.equal(points({},'a'),null);});
test('GameDay stadium weather classification',()=>{
  const {conditions}=require('./nfl_gameday_games');

  const details=type=>({
    venue:{stadium_details:{type}},
    weather:{
      description:'Heavy Intensity Rain',
      temperature_low:55,
      temperature_high:68,
      wind_speed:15
    }
  });

  for(const type of ['dome','indoor','indoors']){
    assert.equal(conditions(details(type)),'Dome');
  }

  assert.equal(
    conditions(details('retractable_dome')),
    'Retractable Dome · Roof Status Unknown'
  );

  assert.equal(
    conditions(details('outdoor')),
    'Heavy Intensity Rain · Forecast 55–68°F · Wind 15 mph'
  );

  assert.equal(
    conditions(details(undefined)),
    'Stadium Type Unknown'
  );

  assert.equal(
    conditions(details('unknown')),
    'Stadium Type Unknown'
  );

  assert.equal(
    conditions(details(' RETRACTABLE_DOME ')),
    'Retractable Dome · Roof Status Unknown'
  );

  const unavailable=details('outdoor');
  unavailable.weather={
    description:null,
    temperature_low:null,
    temperature_high:null,
    wind_speed:null
  };

  assert.equal(conditions(unavailable),'Weather unavailable');
});
test('failed league retains prior entries',async()=>{const league={league_id:'l',name:'League'};const match={roster_id:1,starters:['p'],players:['p'],players_points:{p:4}};const get=async path=>{if(path==='/v1/user/u')return {user_id:'u'};if(path.includes('/leagues/'))return [league];if(path.endsWith('/rosters'))return [{owner_id:'u',roster_id:1,players:['p']}];throw Error('failed');};const r=await load(get,'u',2026,13,async()=>({p:{team:'MIN',full_name:'Player'}}),{entries:[{league,match}],opponentEntries:[]});assert.equal(r.failed,1);assert.equal(r.loaded,0);assert.deepEqual(r.stale,['l']);assert.equal(r.players[0].leagues[0].points,4);});
test('unified exposure ranks starts, excludes reserve and taxi, preserves PPR and league scores',async()=>{
 const {exposure}=require('./nfl_gameday_starters');const league={league_id:'l',name:'Actual league'};
 const mine={roster_id:1,owner_id:'u',players:['a','b','c','d'],reserve:['c'],taxi:['d']};
 const get=async path=>path==='/v1/user/u'?{user_id:'u'}:path.includes('/leagues/')?[league]:path.endsWith('/rosters')?[mine,{roster_id:2,owner_id:'v'}]:path.endsWith('/users')?[{user_id:'v',display_name:'Not username'}]:[{roster_id:1,matchup_id:1,players:mine.players,starters:['a'],players_points:{a:9}},{roster_id:2,matchup_id:1,starters:['a'],players_points:{a:7}}];
 const r=await load(get,'u',2026,13,async()=>Object.fromEntries(mine.players.map(id=>[id,{team:'MIN',full_name:id}])));const x=exposure(r,{a:{stats:{pts_ppr:0}}});
 assert.deepEqual(x.players.map(p=>p.id),['a','b']);assert.equal(x.players[0].mine.length,1);assert.equal(x.players[0].opponents.length,1);assert.equal(x.players[0].ppr,0);assert.equal(x.players[0].mine[0].points,9);assert.equal(x.players[0].opponents[0].opponent,'Username unavailable');assert.equal(x.players[1].bench.length,1);assert.equal(x.players[1].ppr,null);
});

test('opponent username resolves by owner ID and is deduplicated across leagues',async()=>{
 let calls=0;const get=async path=>{
 if(path==='/v1/user/u')return {user_id:'u'};
 if(path==='/v1/user/v'){calls++;return {user_id:'v',username:'actualuser'};}
 if(path.includes('/leagues/'))return [{league_id:'l',name:'League A'},{league_id:'m',name:'League B'}];
 if(path.endsWith('/rosters'))return [{roster_id:1,owner_id:'u',players:['a']},{roster_id:2,owner_id:'v'}];
 if(path.endsWith('/users'))return [{user_id:'v',display_name:'Not username'}];
 return [{roster_id:1,matchup_id:1,players:['a'],starters:['a']},{roster_id:2,matchup_id:1,starters:['a'],players_points:{a:7}}];};
 const r=await load(get,'u',2026,13,async()=>({a:{team:'MIN',full_name:'A'}}));
 assert.equal(calls,1);assert.equal(r.opponents[0].leagues.length,2);assert.ok(r.opponents[0].leagues.every(l=>l.opponent==='@actualuser'));assert.deepEqual(r.issues,[]);
});

test('channel visibility requires resolved approved username and mapped network',()=>{
 const {visibleChannels}=require('./nfl_gameday_channels');
 for(const u of ['nytman',' CODEINEDREAMER ']){
  for(const n of ['ABC','CBS','NBC','FOX'])assert.equal(visibleChannels(u,n,'JAX','CHI').length,2);
  for(const n of ['AMZN','ESPN','NFLN','',null,'FOX/ESPN'])assert.deepEqual(visibleChannels(u,n,'JAX','CHI'),[]);
 }
 for(const u of [null,'','other','nytman2'])assert.deepEqual(visibleChannels(u,'FOX','JAX','CHI'),[]);
 assert.deepEqual(visibleChannels('nytman','FOX','JAX','CHI'),[{team:'JAX',number:1021},{team:'CHI',number:1019}]);
});

test("NBC simulcast uses NBC channels only for approved users", () => {
 const {visibleChannels}=require("./nfl_gameday_channels");
 assert.deepEqual(visibleChannels("nytman","NBC/Peacock","HOU","PIT"),[{team:"HOU",number:1251},{team:"PIT",number:1376}]);
 assert.deepEqual(visibleChannels("other","NBC/Peacock","HOU","PIT"),[]);
});

test('MNM.1 shared exposure ordering ignores personal-start and bench tie breakers',()=>{
 const E=require('./nfl_player_exposure');
 const row={id:'l',name:'League',points:0};
 const a={id:'a',name:'Alpha',mine:[],opponents:[row,row],bench:[],position:'QB',team:'MIN',ppr:0};
 const z={id:'z',name:'Zulu',mine:[row,row],opponents:[],bench:[row,row,row],position:'RB',team:'MIN',ppr:-1};
 const b={id:'b',name:'Bench',mine:[],opponents:[],bench:[row,row,row,row],position:'WR',team:'MIN',ppr:null};
 const html=E.render([z,b,a],{open:new Set(['player-a'])});
 assert.equal(html.count,'3 players · 4 combined starts');
 assert.ok(html.body.indexOf('Alpha')<html.body.indexOf('Zulu'));
 assert.ok(html.body.indexOf('Zulu')<html.body.indexOf('Bench</strong>'));
 assert.match(html.body,/data-id="player-a" open/);
 assert.match(html.body,/0\.00/);assert.match(html.body,/-1\.00/);assert.match(html.body,/—/);
 assert.match(html.body,/pos-qb/);assert.match(html.body,/pos-rb/);
});
test('MNM.1 shared status badges prioritize active designations and withhold empty practice',()=>{
 const E=require('./nfl_player_exposure');
 const report={injury_status:'UNVERIFIED',injury:'Knee',days:[{status:'UNVERIFIED',candidate_status:'LP',date:'2026-12-03'}]};
 for(const [raw,code,kind] of [['Questionable','Q','status-q'],['Doubtful','D','status-red'],['Out','O','status-red'],['Injured Reserve','IR','status-red']]){
  const badge=E.injuryBadge(raw,report);assert.match(badge,new RegExp(kind));assert.ok(badge.endsWith('>'+code+'</span>'));assert.doesNotMatch(badge,/status-practice/);
 }
 assert.match(E.injuryBadge('Healthy',report),/status-practice/);
 assert.equal(E.injuryBadge('',{days:[{status:'UPCOMING'}]}),'');
 assert.equal(E.injuryBadge('',null),'');
 const html=E.render([{id:'a',name:'<script>',team:'MIN',position:'WR',mine:[],opponents:[],bench:[],ppr:null}],{practice:()=>report}).body;
 assert.match(html,/&lt;script&gt;/);assert.match(html,/Unverified · Beta/);assert.match(html,/Knee/);assert.match(html,/gd-practice-LP/);
});
test('MNM.1 public package includes shared exposure assets',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mnm-pages-'));
 try{const site=path.join(dir,'site');const files=require('./prepare_command_center_pages').preparePages(__dirname,site);for(const name of ['nfl_player_exposure.js','player_exposure.css']){assert.ok(files.includes(name));assert.deepEqual(fs.readFileSync(path.join(site,name)),fs.readFileSync(path.join(__dirname,name)));}}finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('UI-POLISH.1 position precedes name and injury indicator',()=>{
 const E=require('./nfl_player_exposure');
 const p={id:'1',name:'Example',position:'WR',team:'MIN',mine:[],opponents:[],bench:[]};
 const html=E.render([p],{designation:()=> 'Questionable'}).body;
 assert.ok(html.indexOf('</strong>')<html.indexOf('status-q'));
 assert.ok(html.indexOf('pos-wr')<html.indexOf('<strong>'));
});

test('UI-POLISH.1 records use standings, ties, chopped exclusion and missing data',()=>{
 const E=require('./nfl_player_exposure');const mine={roster_id:1,settings:{wins:5,losses:4,ties:1,fpts:100}};const rival={roster_id:2,settings:{wins:5,losses:4,ties:1,fpts:101}};
 const r=E.teamRecord({},mine,[mine,rival]);assert.deepEqual(r,{record:'5-4-1',rank:2});assert.equal(E.teamRecord({settings:{type:3}},mine,[mine]),null);assert.equal(E.teamRecord({}, {settings:{}},[]),null);assert.equal(E.rankColor(11),'portfolio-rank-bottom');
 const p={id:'1',name:'Example',position:'WR',team:'MIN',mine:[{name:'League',teamRecord:r,points:0}],opponents:[],bench:[]};assert.match(E.render([p]).body,/<span class="league-name-clip" title="League">League<\/span> <span class="exposure-record portfolio-rank-elite">\(5-4-1\)/);
});


test('shared league priority puts active Chopped first, then place and winning percentage',()=>{
 const E=require('./nfl_player_exposure');
 const leagues=[
  {id:'low',name:'Low place',place:8,winPercentage:.9},
  {id:'chopped-out',name:'Eliminated Chopped',activeChopped:false,place:1,winPercentage:1},
  {id:'pct',name:'Higher win percentage',place:3,winPercentage:.8},
  {id:'chopped-live',name:'Active Chopped',activeChopped:true,place:9,winPercentage:.2},
  {id:'place',name:'Better place',place:2,winPercentage:.4},
  {id:'tie-a',name:'Alpha tie',place:3,winPercentage:.6},
  {id:'tie-b',name:'Beta tie',place:3,winPercentage:.6}
 ];
 const ordered=[...leagues].sort(E.compareLeaguePriority).map(x=>x.id);
 assert.deepEqual(ordered,['chopped-live','chopped-out','place','pct','tie-a','tie-b','low']);
});
test('Player Exposure sorts lineup status before shared league priority',()=>{
 const E=require('./nfl_player_exposure');
 const leagues=[
  {id:'bench-top',name:'Bench top',status:'Bench',place:1,winPercentage:1},
  {id:'taxi-best',name:'Taxi best',status:'Taxi',activeChopped:true,place:1,winPercentage:1},
  {id:'start-low',name:'Starter low',status:'Starting',place:5,winPercentage:.2},
  {id:'start-chopped',name:'Starter Chopped',status:'Starting',activeChopped:true,place:8,winPercentage:.1},
  {id:'bench-next',name:'Bench next',status:'Bench',place:2,winPercentage:.5},
  {id:'ir',name:'IR',status:'IR',place:1,winPercentage:1}
 ];
 assert.deepEqual(leagues.sort(E.compareExposureLeagues).map(x=>x.id),
  ['start-chopped','start-low','bench-top','bench-next','ir','taxi-best']);
});
