'use strict';
// WOLVES.1A tests. wolves_fixtures/espn_min_schedule_sample.json is a trimmed copy of a real ESPN
// Timberwolves schedule response saved by the owner on 2026-12-14; the other fixtures are synthetic.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const mod=require('./nba_wolves_next_game.js');
const {run,fetchFeed}=require('./collect_wolves_next_game.js');

const REAL=JSON.parse(fs.readFileSync(path.join(__dirname,'wolves_fixtures','espn_min_schedule_sample.json'),'utf8'));
const NOW=new Date('2026-12-15T04:30:00Z');
const flat=s=>s.replace(/\s/g,' ');
const snapshot=(over={})=>mod.extractUpcoming(REAL,{now:NOW,...over});
// The sample holds one game in progress at NOW; most tests look at upcoming games only.
const real=over=>{const s=snapshot(over);return {...s,games:s.games.filter(g=>Date.parse(g.tipoff)>NOW.getTime())};};

// Synthetic ESPN-shaped builders.
const logos=c=>[{href:`https://a.espncdn.com/i/teamlogos/nba/500/${c}.png`,rel:['full','default']},{href:`https://a.espncdn.com/i/teamlogos/nba/500-dark/${c}.png`,rel:['full','dark']}];
const comp=(abbr,name,homeAway)=>({homeAway,team:{abbreviation:abbr,shortDisplayName:name,logos:logos(abbr.toLowerCase())}});
const bc=(market,type,name)=>({market:{type:market},type:{shortName:type},media:{shortName:name}});
function ev(id,date,away,home,{status='STATUS_SCHEDULED',broadcasts=[],timeValid=true,venue}={}){
  return {id,date,timeValid,competitions:[{date,timeValid,venue:venue||{fullName:'Delta Center',address:{city:'Salt Lake City',state:'UT'}},competitors:[comp(home[0],home[1],'home'),comp(away[0],away[1],'away')],broadcasts,status:{type:{name:status}}}]};
}
const feed=(events,over={})=>({team:{abbreviation:'MIN',recordSummary:'19-7'},season:{year:2027,displayName:'2026-27'},events,...over});
const MIN=['MIN','Timberwolves'];

test('real ESPN data: upcoming games keep tip-off order and only the in-progress game is added',()=>{
  const s=real();
  assert.equal(s.schemaVersion,2);assert.equal(s.team,'MIN');assert.equal(s.seasonYear,'2026-27');assert.equal(s.sleeperSeason,2026);
  assert.equal(s.games.length,5);
  assert.deepEqual(s.games.map(g=>g.tipoff),['2026-12-17T02:30:00.000Z','2026-12-19T01:00:00.000Z','2026-12-22T01:00:00.000Z','2026-12-24T01:00:00.000Z','2026-12-28T01:30:00.000Z']);
  assert.ok(s.games.every(g=>g.status==='STATUS_SCHEDULED'&&g.timeKnown===true));
  const all=snapshot();
  assert.equal(all.games.length,6);
  assert.equal(all.games[0].status,'STATUS_IN_PROGRESS');
  assert.equal(mod.validateData(s).ok,true);
  assert.equal(real({limit:10}).games.length,7);
});
test('real ESPN data: first game has national, away TV and streaming, home streaming and the Wolves record',()=>{
  const g=real().games[0];
  assert.equal(g.away.code,'LAL');assert.equal(g.home.code,'MIN');
  assert.equal(g.home.record,'19-7');assert.equal(g.away.record,null);
  assert.deepEqual(g.broadcasts,{
    national:[{label:'ESPN',kind:'tv'}],
    away:[{label:'Spectrum Sports Net',kind:'tv'},{label:'Spectrum Sports Net +',kind:'streaming'}],
    home:[{label:'DAZN MIN',kind:'streaming'}]
  });
  assert.deepEqual(g.arena,{name:'Target Center',city:'Minneapolis',state:'MN'});
  assert.ok(g.away.logo.startsWith('https://a.espncdn.com/')&&g.away.logo.includes('500-dark'));
});
test('real ESPN data: local stations, streaming-only and empty listings',()=>{
  const games=real({limit:10}).games;
  const phx=games.find(g=>g.away.code==='PHX'),mil=games.find(g=>g.home.code==='MIL'),gs=games.find(g=>g.home.code==='GSW'),chi=games.find(g=>g.home.code==='CHI'),uta=games.find(g=>g.away.code==='UTA');
  assert.deepEqual(phx.broadcasts.home,[{label:'KPHE',kind:'tv'},{label:'KPHO',kind:'tv'}]);
  assert.deepEqual(phx.broadcasts.away,[{label:'Suns Live',kind:'streaming'},{label:"Arizona's Family CBS5",kind:'tv'}]);
  assert.deepEqual(mil.broadcasts.home,[{label:'MyMi',kind:'tv'},{label:'Bucks App',kind:'streaming'}]);
  assert.equal(gs.home.code,'GSW','ESPN GS is stored as the canonical GSW');
  assert.deepEqual(gs.broadcasts,{national:[],away:[{label:'DAZN MIN',kind:'streaming'}],home:[]});
  assert.deepEqual(chi.broadcasts,{national:[],away:[],home:[]});
  assert.equal(uta.home.code,'MIN');
  assert.deepEqual(uta.broadcasts.away,[{label:'KJZZ',kind:'tv'},{label:'Jazz+',kind:'streaming'}]);
});
test('real ESPN data renders option A with local call letters, streaming and national tiles',()=>{
  const games=real({limit:10}).games;
  const lal=flat(mod.renderSection({kind:'ready',game:games[0],generatedAt:NOW.toISOString(),records:{away:'15-11',home:'19-7',source:'sleeper'}},{zone:'America/Chicago',now:NOW}));
  for(const t of ['Timberwolves · Next Game','Wed, Dec 16 · 8:30 PM CST','Target Center · Minneapolis','LAL · AWAY TV','Spectrum Sports Net','Also streaming: Spectrum Sports Net +','MIN · HOME STREAMING','DAZN MIN','NATIONAL TV','ESPN','15-11','19-7','Records: Sleeper.','WHERE TO WATCH','alt="Lakers logo"','a.espncdn.com/i/teamlogos/nba/500-dark/lal.png','team_logos/nba/lal.png'])
    assert.ok(lal.includes(t),t);
  const utah=flat(mod.renderSection({kind:'ready',game:games.find(g=>g.away.code==='UTA'),generatedAt:NOW.toISOString(),records:{}},{now:NOW}));
  assert.ok(utah.includes('UTA · AWAY TV')&&utah.includes('>KJZZ<')&&utah.includes('Also streaming: Jazz+'));
  assert.ok(utah.includes('team_logos/nba/uta.png')&&utah.includes('data-alts="https://sleepercdn.com/images/team_logos/nba/utah.png"'.replace('data-alts="','')));
  assert.ok(!utah.includes('NATIONAL'));
});
test('extractUpcoming handles synthetic edge cases',()=>{
  const g=ev('1','2026-12-20T00:00:00Z',MIN,['UTAH','Jazz'],{broadcasts:[bc('Home','TV','KJZZ-TV'),bc('Home','TV','KJZZ-TV'),bc('Home','Radio','KSL'),bc('Elsewhere','TV','X'),bc('National','Streaming','Prime Video'),{market:{type:'Home'},type:{shortName:'TV'},media:{}}]});
  const s=mod.extractUpcoming(feed([g]),{now:NOW});
  assert.deepEqual(s.games[0].broadcasts,{national:[{label:'Prime Video',kind:'streaming'}],away:[],home:[{label:'KJZZ',kind:'tv'}]});
  const noList=ev('2','2026-12-21T00:00:00Z',MIN,['LAL','Lakers']);delete noList.competitions[0].broadcasts;
  assert.equal(mod.extractUpcoming(feed([noList]),{now:NOW}).games[0].broadcasts,null);
  const tba=ev('3','2026-12-22T00:00:00Z',MIN,['LAL','Lakers'],{timeValid:false});
  assert.equal(mod.extractUpcoming(feed([tba]),{now:NOW}).games[0].timeKnown,false);
  const statuses=['STATUS_IN_PROGRESS','STATUS_FINAL','STATUS_POSTPONED','STATUS_CANCELED'].map((st,i)=>ev('s'+i,'2026-12-25T00:00:00Z',MIN,['LAL','Lakers'],{status:st}));
  assert.deepEqual(mod.extractUpcoming(feed(statuses),{now:NOW}).games,[]);
  assert.deepEqual(mod.extractUpcoming(feed([ev('p','2026-12-01T00:00:00Z',MIN,['LAL','Lakers'])]),{now:NOW}).games,[],'past scheduled games are not upcoming');
});
test('extractUpcoming fails loudly on malformed feeds',()=>{
  assert.throws(()=>mod.extractUpcoming({}),/no events/);
  assert.throws(()=>mod.extractUpcoming(feed([])),/no events/);
  assert.throws(()=>mod.extractUpcoming(feed([ev('1','2026-12-20T00:00:00Z',MIN,['LAL','Lakers'])],{team:{abbreviation:'LAL'}})),/not for MIN/);
  assert.throws(()=>mod.extractUpcoming(feed([ev('1','2026-12-20T00:00:00Z',MIN,['LAL','Lakers'])],{season:{}})),/season year/);
  assert.throws(()=>mod.extractUpcoming(feed([ev('1','not a date',MIN,['LAL','Lakers']),ev('2','2026-12-20T00:00:00Z',MIN,['LAL','Lakers'])]),{now:NOW}),/failed validation/);
  assert.throws(()=>mod.extractUpcoming(feed([ev('1','2026-12-20T00:00:00Z',['BOS','Celtics'],['LAL','Lakers'])]),{now:NOW}),/failed validation/);
});
test('logos must come from ESPN or are dropped, and validateData rejects damaged snapshots',()=>{
  const g=ev('1','2026-12-20T00:00:00Z',MIN,['LAL','Lakers']);
  g.competitions[0].competitors[0].team.logos=[{href:'https://evil.example/x.png',rel:['full','dark']}];
  const s=mod.extractUpcoming(feed([g]),{now:NOW});
  assert.equal(s.games[0].home.logo,null);
  const ok=real();
  assert.equal(mod.validateData({schemaVersion:2,generatedAt:null,games:[]}).ok,true);
  const bad=[null,[],{...ok,schemaVersion:1},{...ok,games:'x'},{...ok,generatedAt:'nope'},{...ok,sleeperSeason:null},{...ok,games:[{...ok.games[0],gameId:5}]},{...ok,games:[{...ok.games[0],home:{code:'?'}}]},{...ok,games:[{...ok.games[0],home:{...ok.games[0].home,logo:'https://evil.example/x.png'}}]},{...ok,games:[{...ok.games[0],home:{...ok.games[0].home,record:'lots'}}]},{...ok,games:[{...ok.games[0],broadcasts:{national:[],away:[]}}]},{...ok,games:[{...ok.games[0],broadcasts:{national:[{label:'X',kind:'radio'}],away:[],home:[]}}]}];
  for(const b of bad)assert.equal(mod.validateData(b).ok,false);
});
test('pickNext returns the first game still in the future',()=>{
  const s=real();
  assert.equal(mod.pickNext(s,NOW).tipoff,'2026-12-17T02:30:00.000Z');
  assert.equal(mod.pickNext(s,new Date('2026-12-17T02:30:00Z')).tipoff,'2026-12-19T01:00:00.000Z');
  assert.equal(mod.pickNext(s,new Date('2027-01-30T00:00:00Z')),null);
});
test('Sleeper records match by teams, side and date, including provider abbreviations',()=>{
  const lal=real().games[0];
  const sched={9:[{game_id:'a',date:'2026-12-16',status:'pre_game',home:{team:'MIN',record:'19-7'},away:{team:'LAL',record:'15-11'}},{game_id:'b',date:'2026-12-16',home:{team:'BOS',record:'1-1'},away:{team:'NY',record:'2-2'}}]};
  assert.deepEqual(mod.sleeperRecords(sched,lal),{away:'15-11',home:'19-7'});
  assert.equal(mod.sleeperRecords([{date:'2026-12-25',home:{team:'MIN',record:'1-1'},away:{team:'LAL',record:'1-1'}}],lal),null);
  assert.equal(mod.sleeperRecords([{date:'2026-12-16',home:{team:'LAL',record:'1-1'},away:{team:'MIN',record:'1-1'}}],lal),null,'side must match');
  assert.equal(mod.sleeperRecords([{date:'2026-12-15',home:{team:'MIN',record:'1-1'},away:{team:'LAL',record:'1-1'}},{date:'2026-12-17',home:{team:'MIN',record:'2-2'},away:{team:'LAL',record:'2-2'}}],lal),null,'ambiguous matches are rejected');
  assert.equal(mod.sleeperRecords([{date:'2026-12-16',home:{team:'MIN',record:'bad'},away:{team:'LAL',record:null}}],lal),null);
  assert.equal(mod.sleeperRecords(null,lal),null);
  const uta=real({limit:10}).games.find(g=>g.away.code==='UTA');
  assert.deepEqual(mod.sleeperRecords([{date:'2027-02-07',home:{team:'MIN',record:'30-10'},away:{team:'UTAH',record:'20-20'}}],uta),{away:'20-20',home:'30-10'});
  const gs=real({limit:10}).games.find(g=>g.home.code==='GSW');
  assert.deepEqual(mod.sleeperRecords([{date:'2026-12-27',home:{team:'GS',record:'12-10'},away:{team:'MIN',record:'19-8'}}],gs),{away:'19-8',home:'12-10'});
});
test('fallback records use only the Timberwolves record and only while fresh',()=>{
  const g=real().games[0];
  assert.deepEqual(mod.fallbackRecords(g,NOW.toISOString(),NOW),{away:null,home:'19-7',source:'espn'});
  assert.deepEqual(mod.fallbackRecords(g,'2026-12-01T00:00:00Z',NOW),{away:null,home:null,source:null});
});
test('formatWhen uses the viewer time zone',()=>{
  const w=mod.formatWhen('2026-12-19T03:00:00Z','America/Chicago');
  assert.equal(w.day,'Fri, Dec 18');assert.equal(flat(w.time),'9:00 PM CST');
  assert.equal(flat(mod.formatWhen('2026-12-19T03:00:00Z','America/Denver').time),'8:00 PM MST');
  assert.equal(mod.formatWhen('2026-12-19T03:00:00Z','Not/AZone'),null);
});
test('rendering shows unknowns honestly, hides time when unconfirmed, escapes text and flags stale data',()=>{
  const tba=mod.extractUpcoming(feed([ev('3','2026-12-22T00:00:00Z',MIN,['LAL','Lakers'],{timeValid:false,venue:{fullName:'<b>Arena</b>',address:{}}})]),{now:NOW}).games[0];
  const html=flat(mod.renderSection({kind:'ready',game:tba,generatedAt:'2026-12-01T00:00:00Z',records:{}},{now:NOW}));
  assert.ok(html.includes('Time to be announced')&&!/ PM /.test(html.split('class="kickoff"')[1].slice(0,60)));
  assert.ok(html.includes('Record unavailable')&&html.includes('Records unavailable.')&&html.includes('TV listing not published yet.'));
  assert.ok(html.includes('&lt;b&gt;Arena')&&!html.includes('<b>Arena'));
  assert.ok(html.includes('Schedule data is 14 days old.'));
  const evil=mod.extractUpcoming(feed([ev('4','2026-12-23T00:00:00Z',MIN,['LAL','Lakers'],{broadcasts:[bc('National','TV','<img src=x onerror=alert(1)>')]})]),{now:NOW}).games[0];
  const h2=mod.renderSection({kind:'ready',game:evil,records:{}},{now:NOW});
  assert.ok(!h2.includes('<img src=x')&&h2.includes('&lt;img src=x'));
  assert.ok(!/<details[^>]* open/.test(html));
  assert.ok(/<details[^>]* open/.test(mod.renderSection({kind:'loading'},{open:true})));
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

test('a game that has tipped off stays visible alongside the next game',async()=>{
  const s=real(),tip=Date.parse(s.games[0].tipoff),at=minutes=>new Date(tip+minutes*6e4);
  for(const m of [0,3,209])assert.equal(mod.pickStarted(s,at(m)).gameId,s.games[0].gameId);
  for(const m of [-1,210])assert.equal(mod.pickStarted(s,at(m)),null);
  assert.equal(mod.pickStarted({games:[{...s.games[0],timeKnown:false}]},at(3)),null,'unconfirmed tip-off is never treated as started');
  const html=flat(mod.renderSection({kind:'ready',started:s.games[0],game:s.games[1],startedRecords:{},records:{}},{now:at(3)}));
  assert.equal(html.split('<article').length-1,2);
  assert.ok(html.indexOf('Current game')<html.indexOf('Next game')&&html.includes('Timberwolves · Games'));
  const only=mod.renderSection({kind:'ready',started:s.games[0],game:null},{now:at(3)});
  assert.equal(only.split('<article').length-1,1);
});
test('a refresh during a game keeps it in the snapshot without using an upcoming slot',()=>{
  const live=ev('now','2026-12-15T04:27:00Z',MIN,['LAL','Lakers'],{status:'STATUS_IN_PROGRESS'});
  const later=ev('later','2026-12-20T00:00:00Z',MIN,['LAL','Lakers']);
  assert.deepEqual(mod.extractUpcoming(feed([live,later]),{now:NOW,limit:1}).games.map(g=>g.gameId),['now','later']);
});
test('browser glue shows the started game and the next one with Sleeper records',async()=>{
  const now=Date.now(),iso=ms=>new Date(now+ms).toISOString();
  const snap=mod.extractUpcoming(feed([ev('a',iso(-3*6e4),MIN,['LAL','Lakers'],{status:'STATUS_IN_PROGRESS'}),ev('b',iso(2*864e5),MIN,['UTAH','Jazz'])]),{now:new Date(now)});
  const et=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
  const sleeper=[{date:et(snap.games[0].tipoff),home:{team:'LAL',record:'11-12'},away:{team:'MIN',record:'21-9'}},{date:et(snap.games[1].tipoff),home:{team:'UTA',record:'10-14'},away:{team:'MIN',record:'22-9'}}];
  const h=await harness(url=>url.startsWith('./wolves')?ok(snap):ok(sleeper));
  for(const text of ['Current game','Next game','11-12','21-9','10-14','22-9'])assert.ok(h.host.html.includes(text),text);
});

function tmp(){return fs.mkdtempSync(path.join(os.tmpdir(),'wolves-'));}
test('collector writes a validated snapshot atomically from a feed file',async()=>{
  const dir=tmp();
  try{
    const output=path.join(dir,'out.json');
    const s=await run({input:path.join(__dirname,'wolves_fixtures','espn_min_schedule_sample.json'),output,now:NOW});
    assert.equal(s.games.length,6);
    assert.deepEqual(JSON.parse(fs.readFileSync(output,'utf8')),s);
    assert.deepEqual(fs.readdirSync(dir),['out.json']);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('collector reports HTTP errors with a body snippet, retries server errors, and keeps the previous file',async()=>{
  const dir=tmp();
  try{
    const output=path.join(dir,'out.json'),badInput=path.join(dir,'bad.json');
    fs.writeFileSync(output,'KEEP');fs.writeFileSync(badInput,JSON.stringify({events:[]}));
    const sleep=async()=>{};
    let calls=0;
    await assert.rejects(run({output,now:NOW,sleep,fetchImpl:async()=>{calls++;return {ok:false,status:403,text:async()=>'Access   Denied\nReference #18'};}}),/HTTP 403: Access Denied Reference #18/);
    assert.equal(calls,1,'client errors are not retried');
    calls=0;
    await assert.rejects(run({output,now:NOW,sleep,fetchImpl:async()=>{calls++;return {ok:false,status:503,text:async()=>''};}}),/HTTP 503/);
    assert.equal(calls,3);
    calls=0;
    await assert.rejects(run({output,now:NOW,sleep,fetchImpl:async()=>{calls++;throw new Error('offline');}}),/offline/);
    assert.equal(calls,3);
    await assert.rejects(run({input:badInput,output,now:NOW}),/no events/);
    await assert.rejects(run({input:badInput,now:NOW}),/--output is required/);
    assert.equal(fs.readFileSync(output,'utf8'),'KEEP');
    calls=0;
    const ok=await run({output,now:NOW,sleep,fetchImpl:async()=>{calls++;return calls<3?{ok:false,status:500,text:async()=>''}:{ok:true,status:200,json:async()=>REAL};}});
    assert.equal(ok.games.length,6);assert.equal(calls,3);
    assert.equal(await fetchFeed({sleep,fetchImpl:async()=>({ok:true,json:async()=>({x:1})})}).then(v=>v.x),1);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
// The refresh workflow commits real data over the placeholder, so tests
// build the "not published yet" state from the shipped file's shape.
function placeholderSnapshot(){
  const shipped=JSON.parse(fs.readFileSync(path.join(__dirname,'wolves_next_game.json'),'utf8'));
  return {...shipped,generatedAt:null,games:[]};
}
test('shipped snapshot is valid (placeholder or refreshed data)',()=>{
  const data=JSON.parse(fs.readFileSync(path.join(__dirname,'wolves_next_game.json'),'utf8'));
  assert.equal(mod.validateData(data).ok,true);
  if(data.generatedAt===null)assert.deepEqual(data.games,[]);
  assert.equal(mod.validateData(placeholderSnapshot()).ok,true);
});
test('GameDay page places the card at the bottom and loads modules in order',()=>{
  const html=fs.readFileSync(path.join(__dirname,'gameday.html'),'utf8');
  const at=s=>html.indexOf(s);
  assert.ok(at('id="windows"')>0&&at('id="wolves"')>at('id="windows"')&&at('class="note"')>at('id="wolves"'));
  assert.ok(at('nba_wolves_next_game.js')>at('gameday.js')&&at('gameday_wolves.js')>at('nba_wolves_next_game.js'));
  assert.ok(html.includes('ESPN schedule feed')&&!html.includes('NBA schedule feed'));
});
test('Pages packaging publishes the Wolves modules and snapshot unchanged, but not fixtures or the collector',()=>{
  const dir=tmp();
  try{
    const site=path.join(dir,'site');
    const files=require('./prepare_command_center_pages').preparePages(__dirname,site);
    for(const name of ['wolves_next_game.json','nba_wolves_next_game.js','gameday_wolves.js']){
      assert.ok(files.includes(name),name);
      assert.deepEqual(fs.readFileSync(path.join(site,name)),fs.readFileSync(path.join(__dirname,name)));
    }
    assert.ok(!files.includes('collect_wolves_next_game.js'));
    assert.ok(!files.some(f=>f.startsWith('wolves_fixtures')));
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
  const snap=mod.extractUpcoming(feed([ev('live1',tip,MIN,['UTAH','Jazz'],{broadcasts:[bc('Home','TV','KJZZ-TV'),bc('Away','Streaming','DAZN MIN')]})]),{now});
  const et=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(tip));
  return {snap,sleeper:{1:[{date:et,home:{team:'UTA',record:'10-14'},away:{team:'MIN',record:'20-7'}}]}};
}
test('browser glue shows Sleeper records and KJZZ for the next game',async()=>{
  const {snap,sleeper}=liveSnapshot();
  const h=await harness(url=>url.startsWith('./wolves')?ok(snap):url.includes('/schedule/nba/regular/2026')?ok(sleeper):bad(404));
  const html=flat(h.host.html);
  assert.ok(html.includes('KJZZ')&&html.includes('20-7')&&html.includes('10-14')&&html.includes('Records: Sleeper.'));
  assert.ok(!html.includes('19-7'));
  assert.deepEqual(h.calls,['./wolves_next_game.json','https://api.sleeper.app/schedule/nba/regular/2026']);
});
test('browser glue falls back to the ESPN Timberwolves record when Sleeper fails, and keeps data when a refresh fails',async()=>{
  const {snap}=liveSnapshot();
  let jsonFails=false;
  const h=await harness(url=>url.startsWith('./wolves')?(jsonFails?bad(500):ok(snap)):new Error('offline'));
  assert.ok(flat(h.host.html).includes('Records: ESPN schedule feed (Sleeper unavailable).')&&h.host.html.includes('19-7'));
  jsonFails=true;
  await h.refresh();
  assert.ok(h.host.html.includes('KJZZ'),'previous game stays visible after a failed refresh');
});
test('browser glue reports pending, none, failed and old-version states and never requests Sleeper without a game',async()=>{
  const placeholder=placeholderSnapshot();
  const pending=await harness(()=>ok(placeholder));
  assert.ok(pending.host.html.includes('has not been published yet'));
  assert.deepEqual(pending.calls,['./wolves_next_game.json']);
  const none=await harness(()=>ok({...placeholder,generatedAt:new Date().toISOString(),seasonYear:'2026-27',sleeperSeason:2026}));
  assert.ok(none.host.html.includes('No upcoming Timberwolves games'));
  assert.deepEqual(none.calls,['./wolves_next_game.json']);
  const failed=await harness(()=>bad(404));
  assert.ok(failed.host.html.includes('unavailable (HTTP 404)'));
  const old=await harness(()=>ok({...placeholder,schemaVersion:1}));
  assert.ok(old.host.html.includes('Unsupported schedule file version'));
});
