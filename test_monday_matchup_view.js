'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const V=require('./monday_matchup_view');
const M=require('./monday_night_miracles');
const player=(id,state='Scheduled',points=null)=>({id,name:id,gameState:state,points});
const m=(overrides={})=>({leagueId:'1',leagueName:'Royal Rumble',myRosterId:1,opponentRosterId:2,matchupId:4,myPoints:121.88,opponentPoints:113.60,myMonday:[player('Barner')],opponentMonday:[player('Lamb')],myRank:3,leagueSize:12,myRecord:'8-4',...overrides});
const evalM=(overrides={},projection=()=>null)=>V.evaluate(m(overrides),projection);
test('pregame margin, fixed scale and individual challenge',()=>{
 const v=evalM({},id=>id==='Barner'?10:19.37);assert.equal(v.margin,8.28);assert.ok(Math.abs(v.bar-10.35)<1e-9);assert.ok(v.challenge.includes('8.27'));assert.equal(v.projectedMargin.toFixed(2),'-1.09');assert.equal(v.status,'Upcoming');
});
test('live uses authoritative totals, not added Monday points, and never shows projected margin',()=>{
 const v=evalM({myPoints:131.68,opponentPoints:126,myMonday:[player('Barner','Live',9.8)],opponentMonday:[player('Lamb','Live',12.4)]},()=>{throw Error('live projection must not be fetched')});assert.equal(v.margin,5.68);assert.equal(v.myTonight.value,9.8);assert.equal(v.opponentTonight.value,12.4);assert.equal(v.projectedMargin,null);assert.equal(v.status,'Competitive');
});
test('missing scores and negative scoring are distinct from zero',()=>{
 for(const x of [null,undefined,'','  ',false,NaN,Infinity])assert.equal(V.number(x),null);
 const v=evalM({myPoints:null,myMonday:[player('a','Live',-2),player('b','Live',null)],opponentMonday:[player('c','Live',0)]});assert.equal(v.margin,null);assert.deepEqual(v.myTonight,{value:-2,partial:true});assert.deepEqual(v.opponentTonight,{value:0,partial:false});assert.equal(V.signed(-2),'-2.00');assert.equal(V.signed(null),'Unavailable');assert.equal(v.status,'Data unavailable');
 assert.equal(M.pointsToWin(null,10),null);assert.equal(M.pointsToWin(0,10),10.01);
});
test('trailing with both active, opponent only and scoring reversal',()=>{
 assert.match(evalM({myPoints:90,opponentPoints:98.5}).challenge,/8\.51 more net points/);
 assert.match(evalM({myPoints:105.2,opponentPoints:100,myMonday:[]}).challenge,/Opponent needs 5\.21/);
 const v=evalM({myPoints:90,opponentPoints:100,myMonday:[player('a','Final',5)],opponentMonday:[player('b','Live',5)]});assert.equal(v.status,'Likely Lost');assert.equal(v.section,null);
});
test('final outcomes, ties and large negative margin',()=>{
 for(const [a,b,status] of [[10,5,'Won'],[5,10,'Lost'],[5,5,'Tied']]){const v=evalM({myPoints:a,opponentPoints:b,myMonday:[player('a','Final',0)],opponentMonday:[player('b','Final',0)]});assert.equal(v.status,status);assert.equal(v.section,null);}
 assert.equal(evalM({myPoints:0,opponentPoints:90}).bar,50);
 assert.equal(evalM({myPoints:5,opponentPoints:5}).bar,0);
});
test('multiple games with mixed states and incomplete points',()=>{
 const v=evalM({myMonday:[player('a','Final',-4),player('b','Scheduled',null)],opponentMonday:[player('c','Live',0)]});assert.equal(v.pregame,false);assert.equal(v.final,false);assert.equal(v.projectedMargin,null);assert.deepEqual(v.myTonight,{value:-4,partial:true});
 const u=evalM({myMonday:[player('a','Unknown',null)],opponentMonday:[player('b','Final',0)]});assert.equal(u.status,'Data unavailable');assert.equal(u.final,false);
});
test('classification includes opponents comeback and respects exact 20/40 boundaries',()=>{
 assert.equal(evalM({myPoints:120,opponentPoints:100}).section,'watch');assert.equal(evalM({myPoints:140,opponentPoints:100}).section,'long');assert.equal(evalM({myPoints:140.01,opponentPoints:100}).section,null);assert.equal(evalM({myPoints:141,opponentPoints:100,opponentMonday:[player('b'),player('c')]}).section,'long');
});
test('priority weights normalized when rank or record unavailable',()=>{
 const v=evalM({myPoints:100,opponentPoints:100,myRank:1,leagueSize:12,myRecord:'8-4'});assert.ok(Math.abs(v.priority-(90+10*8/12))<1e-9);
 assert.equal(evalM({myPoints:100,opponentPoints:100,myRank:null,myRecord:'—',leagueSize:1}).priority,100);
});
test('watchlist retains section and order across live refresh and JSON reload',()=>{
 const a=evalM({leagueId:'a',myPoints:100,opponentPoints:100}),b=evalM({leagueId:'b',myPoints:70,opponentPoints:100});const initial=V.watchlist([b,a]);assert.deepEqual(initial.cards.map(c=>c.section),['watch','long']);
 const b2=evalM({leagueId:'b',myPoints:100,opponentPoints:100}),a2=evalM({leagueId:'a',myPoints:20,opponentPoints:100,myMonday:[player('a','Final',0)],opponentMonday:[player('b','Final',0)]});const c=evalM({leagueId:'c',myPoints:100,opponentPoints:100});
 const updated=V.watchlist([b2,c,a2],JSON.parse(JSON.stringify(initial.entries)));assert.deepEqual(updated.cards.map(e=>[e.model.leagueId,e.section]),[['a','watch'],['b','long'],['c','watch']]);assert.equal(updated.cards[0].model.status,'Lost');
 const filtered=V.watchlist([b2],updated.entries);assert.deepEqual(filtered.cards.map(e=>e.model.leagueId),['b']);assert.deepEqual(filtered.entries,updated.entries);
 assert.deepEqual(V.watchlist([b2,c,a2],filtered.entries).cards.map(e=>e.model.leagueId),['a','b','c']);
});
test('only a failed league gets a card without data',()=>{
 const a=evalM({leagueId:'a',myPoints:100,opponentPoints:100}),b=evalM({leagueId:'b',myPoints:100,opponentPoints:100});const {entries}=V.watchlist([a,b]);
 const cards=V.watchlist([b],entries,{unavailable:['a','untracked']}).cards;assert.deepEqual(cards.map(e=>[e.leagueId,Boolean(e.model)]),[['a',false],['b',true]]);
});
test('a changed opponent keeps one entry per league, its section and its place',()=>{
 const a=evalM({leagueId:'a',myPoints:100,opponentPoints:100}),b=evalM({leagueId:'b',myPoints:99,opponentPoints:100});const {entries}=V.watchlist([a,b]);
 const a2=evalM({leagueId:'a',opponentRosterId:9,matchupId:7,myPoints:100,opponentPoints:160});
 const next=V.watchlist([a2,b],[...entries,{id:V.key(evalM({leagueId:'a',opponentRosterId:5})),section:'long'},{id:'not json',section:'watch'}]);
 assert.deepEqual(next.cards.map(e=>[e.model.leagueId,e.section]),[['a','watch'],['b','watch']]);assert.equal(next.entries.length,2);assert.equal(next.entries[0].id,V.key(a2));
});
test('availability covers Central Tuesday 6AM cutoff, DST and unfinished Monday games',()=>{
 const at=s=>new Date(s);assert.equal(V.available(at('2026-12-07T05:59:00Z')),false);assert.equal(V.available(at('2026-12-07T06:00:00Z')),true);assert.equal(V.available(at('2026-12-08T11:59:59Z')),true);assert.equal(V.available(at('2026-12-08T12:00:00Z')),false);assert.equal(V.available(at('2026-09-08T10:59:59Z')),true);assert.equal(V.available(at('2026-09-08T11:00:00Z')),false);
 const schedule=new Map([['SEA',{state:'Live',date:'2026-12-08T01:15:00Z'}]]);assert.equal(V.available(at('2026-12-08T12:01:00Z'),schedule),true);schedule.get('SEA').state='Final';assert.equal(V.available(at('2026-12-08T12:01:00Z'),schedule),false);
});
test('matchup builder preserves missing totals, deduplicates and carries validated game metadata',()=>{
 const a={roster_id:1,matchup_id:4,points:null,starters:['1','1'],players_points:{1:-2}},b={roster_id:2,matchup_id:4,points:'',starters:[]};const progress={quarter:'2',time_remaining:'05:21'};
 const v=M.buildMatchup({league:{league_id:'1',name:'x'},mine:a,records:[a,b],myRoster:null,getPlayer:()=>({team:'SEA',position:'WR'}),getGame:()=>({id:'g',date:'2026-12-08T01:15:00Z',state:'Live',opponent:'DAL',home:true,progress})});assert.equal(v.myPoints,null);assert.equal(v.opponentPoints,null);assert.equal(v.pointsNeeded,null);assert.equal(v.myMonday.length,1);assert.deepEqual(v.myMonday[0].progress,progress);assert.equal(v.myMonday[0].points,-2);assert.equal(v.matchupId,4);
});
test('production packages exact matchup assets',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');const root=fs.mkdtempSync(path.join(os.tmpdir(),'mnm23-'));
 try{const destination=path.join(root,'site');const files=require('./prepare_command_center_pages').preparePages(__dirname,destination);for(const name of ['monday_matchup_view.js','monday_matchup.css','scc-mnm-logo.webp']){assert.ok(files.includes(name));assert.deepEqual(fs.readFileSync(path.join(destination,name)),fs.readFileSync(path.join(__dirname,name)));}}finally{fs.rmSync(root,{recursive:true,force:true});}
});
