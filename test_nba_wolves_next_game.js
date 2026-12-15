'use strict';
// WOLVES.1 tests. The NBA feed fixture below is built from the field names the NBA site's own code
// uses (leagueSchedule.gameDates[].games[], broadcasters.homeTvBroadcasters, ...). It has NOT been
// compared with a live response; see DEVELOPMENT_LOG.md WOLVES.1 limitations.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const mod=require('./nba_wolves_next_game.js');
const {run}=require('./collect_wolves_next_game.js');

const NOW=new Date('2026-12-15T00:00:00Z');
const bc=(display,abbr)=>({broadcasterId:1,broadcastDisplay:display,...(abbr?{broadcasterAbbreviation:abbr}:{})});
const tm=(tri,name,wins=0,losses=0)=>({teamId:1,teamName:name,teamCity:'X',teamTricode:tri,wins,losses});
function game(id,tip,away,home,extra={}){return {gameId:id,gameStatus:1,gameDateTimeUTC:tip,postponedStatus:'N',arenaName:'Delta Center',arenaCity:'Salt Lake City',arenaState:'UT',awayTeam:away,homeTeam:home,broadcasters:{nationalBroadcasters:[],awayTvBroadcasters:[],homeTvBroadcasters:[]},...extra};}
function feed(games,seasonYear='2026-27'){return {leagueSchedule:{seasonYear,gameDates:[{gameDate:'x',games}]}};}
const MIN_AT_UTA=game('0022600300','2026-12-19T03:00:00Z',tm('MIN','Timberwolves',16,8),tm('UTA','Jazz',9,14),{broadcasters:{nationalBroadcasters:[],awayTvBroadcasters:[bc('FanDuel Sports Network North','FDSN North')],homeTvBroadcasters:[bc('KJZZ')]}});
const MIN_V_PHX=game('0022600310','2026-12-22T01:00:00Z',tm('PHX','Suns'),tm('MIN','Timberwolves'),{arenaName:'Target Center',arenaCity:'Minneapolis',broadcasters:{nationalBroadcasters:[bc('NBA TV')],awayTvBroadcasters:[bc('Arizona Family','AZFamily')],homeTvBroadcasters:[bc('FanDuel Sports Network North','FDSN North')]}});
const PAST=game('0022600200','2026-12-10T01:00:00Z',tm('LAL','Lakers'),tm('MIN','Timberwolves'),{gameStatus:3});
const OTHER=game('0022600301','2026-12-19T03:00:00Z',tm('BOS','Celtics'),tm('NYK','Knicks'));
const snapshot=()=>mod.extractUpcoming(feed([PAST,OTHER,MIN_V_PHX,MIN_AT_UTA]),{now:NOW});
const flat=s=>s.replace(/\s/g,' ');

test('extractUpcoming keeps only future MIN games in tip-off order with local and national TV',()=>{
  const s=snapshot();
  assert.equal(s.schemaVersion,1);assert.equal(s.team,'MIN');assert.equal(s.seasonYear,'2026-27');assert.equal(s.sleeperSeason,2026);
  assert.deepEqual(s.games.map(g=>g.gameId),['0022600300','0022600310']);
  const g=s.games[0];
  assert.equal(g.tipoff,'2026-12-19T03:00:00.000Z');
  assert.deepEqual(g.broadcasts.home,[{label:'KJZZ',name:null}]);
  assert.deepEqual(g.broadcasts.away,[{label:'FDSN North',name:'FanDuel Sports Network North'}]);
  assert.deepEqual(s.games[1].broadcasts.national,[{label:'NBA TV',name:null}]);
  assert.equal(mod.validateData(s).ok,true);
});
test('extractUpcoming limits the list and excludes final games',()=>{
  const many=Array.from({length:8},(_,i)=>game('g'+i,new Date(NOW.getTime()+(i+1)*864e5).toISOString(),tm('MIN','Timberwolves'),tm('LAL','Lakers')));
  assert.equal(mod.extractUpcoming(feed(many),{now:NOW}).games.length,5);
  assert.deepEqual(mod.extractUpcoming(feed([PAST]),{now:NOW}).games,[]);
});
test('missing broadcaster object is unknown (null), empty lists are empty',()=>{
  const noObj=game('a','2026-12-20T00:00:00Z',tm('MIN','Timberwolves'),tm('LAL','Lakers'));delete noObj.broadcasters;
  const s=mod.extractUpcoming(feed([noObj,MIN_V_PHX]),{now:NOW});
  assert.equal(s.games[0].broadcasts,null);
  assert.equal(mod.validateData(s).ok,true);
  const empty=mod.extractUpcoming(feed([game('b','2026-12-20T00:00:00Z',tm('MIN','Timberwolves'),tm('LAL','Lakers'))]),{now:NOW});
  assert.deepEqual(empty.games[0].broadcasts,{national:[],away:[],home:[]});
});
test('extractUpcoming fails loudly on malformed feeds',()=>{
  assert.throws(()=>mod.extractUpcoming({}),/no gameDates/);
  assert.throws(()=>mod.extractUpcoming({leagueSchedule:{seasonYear:'2026-27',gameDates:[]}}),/no gameDates/);
  assert.throws(()=>mod.extractUpcoming(feed([MIN_AT_UTA],'2026')),/seasonYear/);
  assert.throws(()=>mod.extractUpcoming(feed([OTHER])),/no MIN games/);
  const bad=game('x','not a date',tm('MIN','Timberwolves'),tm('LAL','Lakers'));
  assert.throws(()=>mod.extractUpcoming(feed([bad,MIN_AT_UTA]),{now:NOW}),/failed validation/);
});
test('validateData rejects unsupported or damaged snapshots',()=>{
  const ok=snapshot();
  assert.equal(mod.validateData({schemaVersion:1,generatedAt:null,games:[]}).ok,true);
  for(const bad of [null,[],{...ok,schemaVersion:2},{...ok,games:'x'},{...ok,generatedAt:'nope'},{...ok,sleeperSeason:null},{...ok,games:[{...ok.games[0],gameId:5}]},{...ok,games:[{...ok.games[0],home:{code:'?'}}]},{...ok,games:[{...ok.games[0],broadcasts:{national:[],away:[]}}]}])
    assert.equal(mod.validateData(bad).ok,false);
});
test('pickNext returns the first game still in the future',()=>{
  const s=snapshot();
  assert.equal(mod.pickNext(s,NOW).gameId,'0022600300');
  assert.equal(mod.pickNext(s,new Date('2026-12-19T03:00:00Z')).gameId,'0022600310');
  assert.equal(mod.pickNext(s,new Date('2026-12-30T00:00:00Z')),null);
});
test('Sleeper records match by teams, side and date, including provider abbreviations',()=>{
  const g=snapshot().games[0];
  const sched={9:[{game_id:'a',date:'2026-12-18',status:'pre_game',home:{team:'UTA',record:'9-14'},away:{team:'MIN',record:'16-8'}},{game_id:'b',date:'2026-12-18',home:{team:'BOS',record:'1-1'},away:{team:'NY',record:'2-2'}}]};
  assert.deepEqual(mod.sleeperRecords(sched,g),{away:'16-8',home:'9-14'});
  assert.deepEqual(mod.sleeperRecords([{date:'2026-12-19',home:{team:'UTAH',record:'9-14'},away:{team:'MIN',record:'16-8'}}],g),{away:'16-8',home:'9-14'});
  assert.equal(mod.sleeperRecords([{date:'2026-12-25',home:{team:'UTA',record:'9-14'},away:{team:'MIN',record:'16-8'}}],g),null);
  assert.equal(mod.sleeperRecords([{date:'2026-12-18',home:{team:'MIN',record:'9-14'},away:{team:'UTA',record:'16-8'}}],g),null,'side must match');
  assert.equal(mod.sleeperRecords([{date:'2026-12-17',home:{team:'UTA',record:'1-1'},away:{team:'MIN',record:'1-1'}},{date:'2026-12-19',home:{team:'UTA',record:'2-2'},away:{team:'MIN',record:'2-2'}}],g),null,'ambiguous matches are rejected');
  assert.equal(mod.sleeperRecords([{date:'2026-12-18',home:{team:'UTA',record:'bad'},away:{team:'MIN',record:null}}],g),null);
  assert.equal(mod.sleeperRecords(null,g),null);
  const gs=mod.normalizeGame(game('z','2026-12-19T03:00:00Z',tm('MIN','Timberwolves'),tm('GSW','Warriors')));
  assert.deepEqual(mod.sleeperRecords([{date:'2026-12-18',home:{team:'GS',record:'12-10'},away:{team:'MIN',record:'16-8'}}],gs),{away:'16-8',home:'12-10'});
});
test('fallback records treat 0-0 and old snapshots as unknown',()=>{
  const g=snapshot().games[0],ph=snapshot().games[1];
  assert.deepEqual(mod.fallbackRecords(g,NOW.toISOString(),NOW),{away:'16-8',home:'9-14',source:'nba'});
  assert.deepEqual(mod.fallbackRecords(ph,NOW.toISOString(),NOW),{away:null,home:null,source:null});
  assert.deepEqual(mod.fallbackRecords(g,'2026-12-01T00:00:00Z',NOW),{away:null,home:null,source:null});
});
test('formatWhen uses the viewer time zone',()=>{
  const w=mod.formatWhen('2026-12-19T03:00:00Z','America/Chicago');
  assert.equal(w.day,'Fri, Dec 18');assert.equal(flat(w.time),'9:00 PM CST');
  assert.equal(flat(mod.formatWhen('2026-12-19T03:00:00Z','America/Denver').time),'8:00 PM MST');
  assert.equal(mod.formatWhen('2026-12-19T03:00:00Z','Not/AZone'),null);
});
test('renders option A with logos, records, kickoff and local channels',()=>{
  const g=snapshot().games[0];
  const html=flat(mod.renderSection({kind:'ready',game:g,generatedAt:NOW.toISOString(),records:{away:'16-8',home:'9-14',source:'sleeper'}},{zone:'America/Chicago',now:NOW}));
  for(const text of ['Timberwolves · Next Game','Fri, Dec 18 · 9:00 PM CST','Delta Center · Salt Lake City','MIN · AWAY TV','UTA · HOME TV','KJZZ','FDSN North','FanDuel Sports Network North','16-8','9-14','Records: Sleeper.','WHERE TO WATCH','alt="Timberwolves logo"','alt="Jazz logo"','team_logos/nba/min.png','team_logos/nba/uta.png'])
    assert.ok(html.includes(text),text);
  assert.ok(!html.includes('NATIONAL TV'));
  assert.ok(!/<details[^>]* open/.test(html));
  assert.ok(/<details[^>]* open/.test(mod.renderSection({kind:'loading'},{open:true})));
});
test('renders national channels, logo fallbacks and missing TV or records without inventing data',()=>{
  const phx=snapshot().games[1];
  const html=flat(mod.renderSection({kind:'ready',game:phx,generatedAt:NOW.toISOString(),records:{away:null,home:null,source:null}},{now:NOW}));
  assert.ok(html.includes('NATIONAL TV')&&html.includes('NBA TV'));
  assert.ok(html.includes('data-alts="https://sleepercdn.com/images/team_logos/nba/pho.png"'));
  assert.ok(html.includes('Record unavailable')&&html.includes('Records unavailable.'));
  const unknownTv=mod.normalizeGame(game('q','2026-12-20T00:00:00Z',tm('MIN','Timberwolves'),tm('LAL','Lakers')));unknownTv.broadcasts=null;
  assert.ok(mod.renderSection({kind:'ready',game:unknownTv,records:{}},{now:NOW}).includes('TV listing not published yet.'));
});
test('escapes feed text and flags stale snapshots',()=>{
  const evil=mod.normalizeGame(game('e','2026-12-20T00:00:00Z',tm('MIN','Timberwolves'),tm('LAL','Lakers'),{arenaName:'<b>Arena</b>',broadcasters:{nationalBroadcasters:[bc('<img src=x onerror=alert(1)>')],awayTvBroadcasters:[],homeTvBroadcasters:[]}}));
  const html=mod.renderSection({kind:'ready',game:evil,generatedAt:'2026-12-01T00:00:00Z',records:{}},{now:NOW});
  assert.ok(!html.includes('<img src=x')&&!html.includes('<b>Arena'));
  assert.ok(html.includes('&lt;img src=x')&&html.includes('&lt;b&gt;Arena'));
  assert.ok(html.includes('Schedule data is 14 days old.'));
});
test('non-ready states are distinct and never show a game',()=>{
  const texts=['loading','failed','pending','none'].map(kind=>mod.renderSection({kind,message:'HTTP 404'},{}));
  assert.ok(texts[0].includes('Loading Timberwolves schedule'));
  assert.ok(texts[1].includes('unavailable (HTTP 404). Select Refresh to retry.'));
  assert.ok(texts[2].includes('has not been published yet'));
  assert.ok(texts[3].includes('No upcoming Timberwolves games are scheduled.'));
  assert.equal(new Set(texts).size,4);
  for(const t of texts)assert.ok(!t.includes('<article'));
});

function tmp(){return fs.mkdtempSync(path.join(os.tmpdir(),'wolves-'));}
test('collector writes a validated snapshot atomically from a feed file',async()=>{
  const dir=tmp();
  try{
    const input=path.join(dir,'feed.json'),output=path.join(dir,'out.json');
    fs.writeFileSync(input,JSON.stringify(feed([MIN_AT_UTA,MIN_V_PHX])));
    const s=await run({input,output,now:NOW});
    assert.equal(s.games.length,2);
    assert.deepEqual(JSON.parse(fs.readFileSync(output,'utf8')),s);
    assert.deepEqual(fs.readdirSync(dir).sort(),['feed.json','out.json']);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('collector keeps the previous file when the feed is bad or unreachable',async()=>{
  const dir=tmp();
  try{
    const output=path.join(dir,'out.json'),input=path.join(dir,'bad.json');
    fs.writeFileSync(output,'KEEP');fs.writeFileSync(input,JSON.stringify({leagueSchedule:{}}));
    await assert.rejects(run({input,output,now:NOW}),/no gameDates/);
    await assert.rejects(run({output,now:NOW,fetchImpl:async()=>({ok:false,status:403})}),/HTTP 403/);
    await assert.rejects(run({output,now:NOW,fetchImpl:async()=>{throw new Error('offline');}}),/offline/);
    await assert.rejects(run({input,now:NOW}),/--output is required/);
    assert.equal(fs.readFileSync(output,'utf8'),'KEEP');
    const ok=await run({output,now:NOW,fetchImpl:async()=>({ok:true,status:200,json:async()=>feed([MIN_AT_UTA])})});
    assert.equal(ok.games.length,1);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('shipped placeholder snapshot is valid and empty',()=>{
  const data=JSON.parse(fs.readFileSync(path.join(__dirname,'wolves_next_game.json'),'utf8'));
  assert.equal(mod.validateData(data).ok,true);assert.equal(data.generatedAt,null);assert.deepEqual(data.games,[]);
});
test('GameDay page places the card at the bottom and loads modules in order',()=>{
  const html=fs.readFileSync(path.join(__dirname,'gameday.html'),'utf8');
  const at=s=>html.indexOf(s);
  assert.ok(at('id="windows"')>0&&at('id="wolves"')>at('id="windows"')&&at('class="note"')>at('id="wolves"'));
  assert.ok(at('nba_wolves_next_game.js')>at('gameday.js')&&at('gameday_wolves.js')>at('nba_wolves_next_game.js'));
});
test('Pages packaging publishes the Wolves modules and snapshot unchanged',()=>{
  const dir=tmp();
  try{
    const site=path.join(dir,'site');
    const files=require('./prepare_command_center_pages').preparePages(__dirname,site);
    for(const name of ['wolves_next_game.json','nba_wolves_next_game.js','gameday_wolves.js']){
      assert.ok(files.includes(name),name);
      assert.deepEqual(fs.readFileSync(path.join(site,name)),fs.readFileSync(path.join(__dirname,name)));
    }
    assert.ok(!files.includes('collect_wolves_next_game.js'));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

// Runs the real browser glue against a fake document so state transitions can be asserted.
async function harness(routes){
  const host={html:'',set innerHTML(v){this.html=v;},get innerHTML(){return this.html;},querySelector:()=>({open:false,addEventListener(){}})};
  let clicks=null;
  const refresh={addEventListener:(type,fn)=>{clicks=fn;}};
  const calls=[];
  const fetchStub=async(url)=>{calls.push(url);const r=routes(url);if(r instanceof Error)throw r;return r;};
  const ctx=vm.createContext({document:{getElementById:id=>id==='wolves'?host:null,querySelector:s=>s==='.screen-head .refresh'?refresh:null},fetch:fetchStub,Intl,AbortController,setTimeout,clearTimeout,Date,Error});
  ctx.globalThis=ctx;ctx.NBA_WolvesNextGame=mod;
  vm.runInContext(fs.readFileSync(path.join(__dirname,'gameday_wolves.js'),'utf8'),ctx);
  const settle=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));};
  await settle();
  return {host,calls,refresh:async()=>{clicks();await settle();}};
}
const ok=data=>({ok:true,status:200,json:async()=>data});
const bad=status=>({ok:false,status,json:async()=>({})});
function liveSnapshot(){
  const now=new Date(),tip=new Date(now.getTime()+2*864e5).toISOString();
  const g=game('live1',tip,tm('MIN','Timberwolves',16,8),tm('UTA','Jazz',9,14),{broadcasters:{nationalBroadcasters:[],awayTvBroadcasters:[bc('FanDuel Sports Network North','FDSN North')],homeTvBroadcasters:[bc('KJZZ')]}});
  const snap=mod.extractUpcoming(feed([g]),{now});
  const et=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(tip));
  return {snap,sleeper:{1:[{date:et,home:{team:'UTA',record:'10-14'},away:{team:'MIN',record:'17-8'}}]}};
}
test('browser glue shows Sleeper records and KJZZ for the next game',async()=>{
  const {snap,sleeper}=liveSnapshot();
  const h=await harness(url=>url.startsWith('./wolves')?ok(snap):url.includes('/schedule/nba/regular/2026')?ok(sleeper):bad(404));
  const html=flat(h.host.html);
  assert.ok(html.includes('KJZZ')&&html.includes('17-8')&&html.includes('10-14')&&html.includes('Records: Sleeper.'));
  assert.ok(!html.includes('16-8'));
  assert.deepEqual(h.calls,['./wolves_next_game.json','https://api.sleeper.app/schedule/nba/regular/2026']);
});
test('browser glue falls back to feed records when Sleeper fails, and keeps data when a refresh fails',async()=>{
  const {snap}=liveSnapshot();
  let jsonFails=false;
  const h=await harness(url=>url.startsWith('./wolves')?(jsonFails?bad(500):ok(snap)):new Error('offline'));
  assert.ok(flat(h.host.html).includes('Records: NBA schedule feed (Sleeper unavailable).')&&h.host.html.includes('16-8'));
  jsonFails=true;
  await h.refresh();
  assert.ok(h.host.html.includes('KJZZ'),'previous game stays visible after a failed refresh');
});
test('browser glue reports pending, none and failed states and never requests Sleeper without a game',async()=>{
  const placeholder=JSON.parse(fs.readFileSync(path.join(__dirname,'wolves_next_game.json'),'utf8'));
  const pending=await harness(url=>ok(placeholder));
  assert.ok(pending.host.html.includes('has not been published yet'));
  assert.deepEqual(pending.calls,['./wolves_next_game.json']);
  const none=await harness(()=>ok({...placeholder,generatedAt:new Date().toISOString(),seasonYear:'2026-27',sleeperSeason:2026}));
  assert.ok(none.host.html.includes('No upcoming Timberwolves games'));
  assert.deepEqual(none.calls,['./wolves_next_game.json']);
  const failed=await harness(()=>bad(404));
  assert.ok(failed.host.html.includes('unavailable (HTTP 404)'));
  const damaged=await harness(()=>ok({schemaVersion:9,games:[]}));
  assert.ok(damaged.host.html.includes('Unsupported schedule file version'));
});
