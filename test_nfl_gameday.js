const test=require('node:test');const assert=require('node:assert/strict');const {windowFor}=require('./nfl_gameday_games');const {getChannel,names}=require('./nfl_gameday_channels');const {load,points}=require('./nfl_gameday_starters');
test('GAMEDAY-LIVE.1 every kickoff has a day; only Sunday is split',()=>{
 for(const [date,w] of [
  ['2026-11-26T17:30:00Z','Thursday'],['2026-12-04T01:00:00Z','Thursday'],['2026-12-25T18:00:00Z','Friday'],['2026-12-05T18:00:00Z','Saturday'],
  ['2026-12-06T14:30:00Z','SundayMorning'],['2026-12-06T18:00:00Z','Early'],['2026-09-13T17:00:00Z','Early'],['2026-12-06T21:05:00Z','Late'],
  ['2026-12-06T22:01:00Z','Late'],['2026-12-07T01:20:00Z','SundayNight'],['2026-12-08T01:00:00Z','Monday'],['2026-12-09T01:00:00Z','Tuesday'],['2026-09-10T00:20:00Z','Wednesday']
 ])assert.equal(windowFor(date),w,date);
 assert.throws(()=>windowFor('nope'));
});
function game(id,kickoff,extra={}){return {sleeper_game_id:id,kickoff,window:windowFor(kickoff),away_team:'SF',home_team:'KC',game_state:'SCHEDULED',details:{team_records:{away:'13-1-0',home:'9-5-0'},spread:{SF:-3,KC:3,updated_at:1}},...extra};}
test('GAMEDAY-LIVE.1 top game needs two winning records and a spread of 3.5 or less',()=>{
 const G=require('./nfl_gameday_games');
 const make=(away,home,spread)=>G.isTopGame(game('a','2026-12-27T21:25:00Z',{details:{team_records:{away,home},spread}}));
 assert.deepEqual(G.spreadOf(game('a','2026-12-27T21:25:00Z')),{team:'SF',points:3});
 assert.equal(make('13-1-0','9-5-0',{SF:-3,KC:3}),true);
 assert.equal(make('8-5-1','9-5-0',{SF:3.5,KC:-3.5}),true);
 assert.equal(make('13-1-0','9-5-0',{SF:-4,KC:4}),false);
 assert.equal(make('13-1-0','7-7-0',{SF:-1,KC:1}),false);
 for(const bad of [null,undefined,{},{SF:-3},{SF:-3,KC:4},{SF:'-3',KC:'3'}])assert.equal(make('13-1-0','9-5-0',bad),false);
 assert.equal(make(null,'9-5-0',{SF:-1,KC:1}),false);
});
test('GAMEDAY-LIVE.1 windows report live, next, upcoming and final, and open on the right one',()=>{
 const G=require('./nfl_gameday_games');const final={game_state:'FINAL'};
 const states=(games,now)=>Object.fromEntries(G.summarize(games,Date.parse(now)).map(w=>[w.key,w.status]));
 const week=[game('t','2026-12-25T01:15:00Z'),game('f2','2026-12-25T20:30:00Z'),game('f1','2026-12-25T18:00:00Z'),game('l','2026-12-27T21:25:00Z')];
 let list=G.summarize(week,Date.parse('2026-12-24T20:00:00Z'));
 assert.deepEqual(list.map(w=>[w.key,w.status,w.games.length]),[['Thursday','next',1],['Friday','upcoming',2],['Late','upcoming',1]]);
 assert.equal(G.defaultWindow(list),'Thursday');
 assert.deepEqual(list[1].games.map(g=>g.sleeper_game_id),['f1','f2']);
 // Kicked off but not refreshed yet still counts as on now; Friday becomes next.
 assert.deepEqual(states(week,'2026-12-25T02:00:00Z'),{Thursday:'live',Friday:'next',Late:'upcoming'});
 // Between two Friday games the day is next again, not finished.
 Object.assign(week[0],final);Object.assign(week[2],final);
 assert.deepEqual(states(week,'2026-12-25T20:00:00Z'),{Thursday:'final',Friday:'next',Late:'upcoming'});
 week.forEach(g=>Object.assign(g,final));
 list=G.summarize(week,Date.parse('2026-12-29T20:00:00Z'));
 assert.ok(list.every(w=>w.status==='final'));assert.equal(G.defaultWindow(list),'Late');
 assert.equal(G.defaultWindow(G.summarize([],0)),null);
});
test('GAMEDAY-LIVE.1 countdown',()=>{
 const {countdown}=require('./nfl_gameday_games');const m=60000;
 assert.equal(countdown(315*m,0),'5h 15m');assert.equal(countdown((2*1440+185)*m,0),'2d 3h');assert.equal(countdown(9*m,0),'9m');assert.equal(countdown(1,0),'1m');
});
test('GAMEDAY-LIVE.2 closed rows show dots only; opened league rows show the glyph for both sides',()=>{
 const E=require('./nfl_player_exposure');
 const row=id=>({id,name:'L-'+id,points:0,opponent:'@foe'}),count=(html,re)=>(html.match(re)||[]).length;
 const p={id:'1',name:'Example',position:'WR',team:'SF',mine:['none','eliminated','championship'].map(row),opponents:['championship','placement','none'].map(row),bench:[row('bye')]};
 const {body}=E.render([p],{stake:l=>l.id==='none'?'':l.id});
 const [closed,detail]=body.slice(body.indexOf('<summary>')).split('</summary>');
 assert.doesNotMatch(closed,/stake-glyph/);
 assert.deepEqual(['own','bench','against'].map(k=>count(closed,new RegExp('exposure-dot '+k,'g'))),[3,1,3]);
 assert.ok(closed.lastIndexOf('dot own')<closed.indexOf('dot bench')&&closed.lastIndexOf('dot bench')<closed.indexOf('dot against'));
 assert.match(closed,/aria-label="3 my starts, 1 my bench, 3 opponent starts"/);
 const [mine,theirs]=detail.split('OPPONENT STARTING LINEUPS');
 assert.equal(count(mine,/role="img" aria-label="Title"/g),1);assert.equal(count(mine,/aria-label="Out"/g),1);assert.equal(count(mine,/exposure-dot own/g),1);
 assert.equal(count(theirs,/role="img" aria-label="Title"/g),1);assert.equal(count(theirs,/aria-label="5th place"/g),1);assert.equal(count(theirs,/exposure-dot against/g),1);
 // The legend explains the glyphs in use, including ones only opponents have.
 const legend=body.slice(0,body.indexOf('<details'));
 for(const key of ['championship','placement','eliminated'])assert.match(legend,new RegExp('legend-stake playoff-'+key));
 assert.doesNotMatch(legend,/playoff-bye/);
 // Not in the playoffs: exactly the markup other callers get.
 assert.equal(E.render([p],{stake:()=>''}).body,E.render([p]).body);
});
test('GAMEDAY-LIVE.2A my leagues are one box: starts, then bench with a dark green dot',()=>{
 const E=require('./nfl_player_exposure');
 const row=id=>({id,name:'L-'+id,points:id==='b1'?7:0,opponent:'@foe',teamRecord:{record:'9-5',rank:1}});
 const p={id:'1',name:'Example',position:'WR',team:'SF',mine:[row('a')],opponents:[row('c')],bench:[row('b1'),row('b2')]};
 const options={myLeaguesBox:true,stake:()=>'championship'},html=E.render([p],options).body;
 const box=html.slice(html.indexOf('<section'),html.indexOf('</section>'));
 assert.match(box,/exposure-mine pos-wr/);assert.match(box,/My leagues<\/strong><span>1 starting · 2 bench</);
 assert.equal((box.match(/exposure-dot bench" role="img" aria-label="Bench"/g)||[]).length,2);assert.equal((box.match(/stake-glyph/g)||[]).length,1);
 assert.ok(box.indexOf('L-a')<box.indexOf('L-b1'));assert.match(box,/L-b1.*\(9-5\).*7\.00/);assert.doesNotMatch(box,/L-c/);
 assert.ok(html.indexOf('OPPONENT STARTING LINEUPS')>html.indexOf('</section>'));
 const benchOnly=E.render([{...p,mine:[],opponents:[]}],options).body;
 assert.match(benchOnly,/<span>2 bench</);assert.doesNotMatch(benchOnly,/Bench exposure only/);
 assert.doesNotMatch(E.render([{...p,mine:[],bench:[]}],options).body,/exposure-mine/);
 // Other callers keep the plain list.
 assert.match(E.render([p]).body,/MY STARTING LINEUPS/);assert.doesNotMatch(E.render([p]).body,/exposure-mine/);
});
test('GAMEDAY-LIVE.1A playoff opponents come from the bracket, not matchup_id',async()=>{
 const rows=[{roster_id:1,matchup_id:null,players:['a'],starters:['a']},{roster_id:2,matchup_id:null,players:['b'],starters:['b']},{roster_id:3,matchup_id:null,players:['c'],starters:['c']}];
 const get=async path=>path==='/v1/user/u'?{user_id:'u'}:path.includes('/leagues/')?[{league_id:'l',name:'L'}]:path.endsWith('/rosters')?[{roster_id:1,owner_id:'u',players:['a']},{roster_id:2,owner_id:'v',players:['b']},{roster_id:3,owner_id:'w',players:['c']}]:path.endsWith('/users')?[{user_id:'w',username:'foe'}]:rows;
 const dir=async()=>({a:{team:'SF'},b:{team:'SF'},c:{team:'KC'}});
 const ids=r=>r.opponents.map(p=>p.id);
 assert.deepEqual(ids(await load(get,'u',2026,16,dir)),[]);
 const known=await load(get,'u',2026,16,dir,null,()=>'3');
 assert.deepEqual(ids(known),['c']);assert.equal(known.opponents[0].leagues[0].opponent,'@foe');
 rows[0].matchup_id=rows[1].matchup_id=1;
 assert.deepEqual(ids(await load(get,'u',2026,16,dir,null,()=>'3')),['c']);
 assert.deepEqual(ids(await load(get,'u',2026,16,dir,null,()=>null)),[]);
 assert.deepEqual(ids(await load(get,'u',2026,16,dir)),['b']);
 const missing=await load(get,'u',2026,16,dir,null,()=>'9');assert.equal(missing.opponentFailed,1);assert.equal(missing.issues.length,1);
});
test('GAMEDAY-LIVE.1A every channel code Sleeper uses has a named logo; others stay text',()=>{
 const {networkHtml}=require('./nfl_network_logos');
 for(const [code,name] of Object.entries({CBS:'CBS',FOX:'FOX',ABC:'ABC',ESPN:'ESPN',Netflix:'Netflix',AMZN:'Prime Video',NFLN:'NFL Network',PEAK:'Peacock','NBC/Peacock':'NBC','CBS/Paramount+':'CBS'})){
  assert.match(networkHtml(code),/<svg/);assert.ok(networkHtml(code).includes(`role="img" aria-label="${name}"`),code);
 }
 assert.equal(networkHtml('A&B'),'A&amp;B');assert.equal(networkHtml('toString'),'toString');assert.equal(networkHtml(null),'Network unavailable');
});
test('GAMEDAY-LIVE.1B stacked names drop the team and keep every dot',()=>{
 const E=require('./nfl_player_exposure');const row={id:'l',name:'L',points:0};
 const p={id:'1',name:'Amon-Ra St. Brown',position:'WR',team:'DET',mine:[row],opponents:[row,row],bench:[row]};
 const head=x=>x.body.split('</summary>')[0].split('<summary>')[1];
 const html=head(E.render([p],{stackedName:true,stake:()=>'championship',designation:()=>'Questionable'}));
 assert.match(html,/exposure-first">Amon-Ra<.*exposure-last">St\. Brown<\/strong><span class="exposure-status/);
 assert.doesNotMatch(html,/>[^<]*DET|starter-count/);assert.match(html,/aria-label="DET, 1 my starts, 1 my bench, 2 opponent starts"/);
 assert.match(html,/exposure-dot own.*exposure-dot bench.*exposure-dot against.*exposure-dot against/);
 assert.match(head(E.render([{...p,name:'Mononym'}],{stackedName:true})),/exposure-name"><span class="exposure-last-line"><strong class="exposure-last">Mononym</);
 assert.match(head(E.render([p])),/<strong>Amon-Ra St\. Brown<\/strong>.*· DET/);
});
test('GAMEDAY-LIVE.1 glyph words match the playoff filter tiles',()=>{
 const E=require('./nfl_player_exposure'),P=require('./playoff_status');
 // TITLE-GAMES.1: plus the two games of finals week, which have no tile.
 assert.deepEqual(Object.fromEntries(Object.entries(E.STAKES).map(([k,v])=>[k,v[0]])),{first:'Playing for 1st',third:'Playing for 3rd',...P.TILE_LABELS});
 assert.match(E.stakeGlyph('third'),/class="stake-glyph playoff-third stake-game".*aria-label="Playing for 3rd"/);
 assert.doesNotMatch(E.stakeGlyph('championship'),/stake-game/);
});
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
    'Heavy Intensity Rain, 55 to 68°F, wind 15 mph'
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
 for(const u of ['nytman',' CODEINEDREAMER ','wheresbaldo69','WheresBaldo69']){
  for(const n of ['ABC','CBS','NBC','FOX'])assert.equal(visibleChannels(u,n,'JAX','CHI').length,2);
  for(const n of ['AMZN','ESPN','NFLN','',null,'FOX/ESPN'])assert.deepEqual(visibleChannels(u,n,'JAX','CHI'),[]);
 }
 for(const u of [null,'','other','nytman2','wheresbaldo','wheresbaldo690'])assert.deepEqual(visibleChannels(u,'FOX','JAX','CHI'),[]);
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
