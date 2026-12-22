/* Monday matchup presentation model. Never adds starter points to matchup totals. */
(function(root){
  'use strict';
  const BestBall = typeof module==='object'&&module.exports ? require('./best_ball') : root.SCCBestBall;
  const number = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) ? Number(v) : null;
  const signed = v => v === null ? 'Unavailable' : `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
  const active = p => !p.out && (p.gameState === 'Scheduled' || p.gameState === 'Live');
  const sum = players => { const values = players.map(p=>number(p.points)); return {value:values.some(v=>v!==null)?values.reduce((n,v)=>n+(v??0),0):players.length?null:0, partial:values.includes(null)}; };
  // Best ball: Monday points count only past the score they replace, so tonight's
  // gain is the total now minus the best lineup without tonight's players.
  function bestBallTonight(team,players){
    if(!team) return {value:null,partial:false};
    const ids=new Set(players.map(p=>p.id));
    const total=list=>BestBall.bestLineup(team.slots,list).total;
    return {value:Number((total(team.players)-total(team.players.filter(p=>!ids.has(p.id)))).toFixed(2)),partial:players.some(p=>!p.out&&p.gameState!=='Scheduled'&&number(p.points)===null)};
  }
  function bestBallProjected(team,players,projection){
    if(!team) return null;
    const waiting=new Map(players.map(p=>[p.id,p.out?0:number(projection(p.id))]));
    if([...waiting.values()].includes(null)) return null;
    return BestBall.bestLineup(team.slots,team.players.map(p=>waiting.has(p.id)?{...p,points:waiting.get(p.id)}:p)).total;
  }
  // The lowest score any one of these players needs for the trailing side to lead.
  function soloNeed(players,target){
    const needs=players.filter(p=>number(p.bar)!==null&&number(p.without)!==null)
      .map(p=>({name:p.name,need:(Math.floor((target-p.without+p.bar)*100+1e-6)+1)/100}));
    if(!needs.length) return null;
    const need=Math.min(...needs.map(n=>n.need));
    const names=needs.filter(n=>n.need===need).map(n=>n.name);
    return {need,names:names.length>2?'Any one player':names.join(' or ')};
  }
  function bestBallChallenge(margin,ma,oa,mine,theirs){
    const mineTrails=margin<=0, trailing=mineTrails?ma:oa, other=mineTrails?oa:ma;
    if(margin!==0&&!trailing.length) return null;
    if(margin===0) return 'Tied. The next points that crack a lineup take the lead.';
    const solo=soloNeed(trailing,mineTrails?theirs:mine);
    const lead=`${mineTrails?'You trail':'Opponent trails'} by ${Math.abs(margin).toFixed(2)}.`;
    if(!solo) return lead;
    return `${lead} ${solo.names} alone ${trailing.length>1?'would need':'needs'} ${solo.need.toFixed(2)} to take the lead${other.length?` if ${mineTrails?'their':'your'} score holds`:''}.`;
  }
  function evaluate(m, projection){
    const mine=m.myMonday||[], theirs=m.opponentMonday||[], all=[...mine,...theirs];
    const a=number(m.myPoints), b=number(m.opponentPoints), margin=a===null||b===null?null:Number((a-b).toFixed(8));
    const pregame=all.length>0&&all.every(p=>p.gameState==='Scheduled');
    const final=all.length>0&&all.every(p=>p.gameState==='Final');
    const unknown=all.some(p=>!['Scheduled','Live','Final'].includes(p.gameState));
    const ma=mine.filter(active), oa=theirs.filter(active);
    const projected=pregame&&!m.bestBall?all.map(p=>number(projection(p.id))):[];
    const bestMine=m.bestBall&&pregame?bestBallProjected(m.bestBall.mine,mine,projection):null, bestTheirs=m.bestBall&&pregame?bestBallProjected(m.bestBall.opponent,theirs,projection):null;
    const projectedMargin=m.bestBall?(bestMine!==null&&bestTheirs!==null?Number((bestMine-bestTheirs).toFixed(2)):null):pregame&&margin!==null&&!projected.includes(null)?margin+projected.slice(0,mine.length).reduce((x,y)=>x+y,0)-projected.slice(mine.length).reduce((x,y)=>x+y,0):null;
    const needed=margin===null?null:(Math.floor(Math.abs(margin)*100+1e-7)+1)/100;
    let challenge='Current totals or game state unavailable.', status='Data unavailable';
    if(margin!==null&&!unknown){
      if(final){status=margin>0?'Won':margin<0?'Lost':'Tied';challenge=`${status} on current totals, subject to scoring corrections.`;}
      else if(margin<0&&!ma.length){status='Likely Lost';challenge='No active starters remaining. Scoring reversal needed.';}
      else if(margin>0&&!oa.length){status='Likely Won';challenge='Opponent has no active starters remaining. Negative points or corrections could change the result.';}
      else {status=pregame?'Upcoming':'Competitive';
        const best=m.bestBall?bestBallChallenge(margin,ma,oa,a,b):null;
        if(best) challenge=best;
        else if(margin<0) challenge=`Need ${needed.toFixed(2)} more ${oa.length?'net ':''}points ${oa.length?'than your opponent ':''}to take the lead.`;
        else if(margin===0) challenge='Tied. Need a positive net scoring change to take the lead.';
        else if(!ma.length) challenge=`Opponent needs ${needed.toFixed(2)} more points to take the lead.`;
        else if(pregame&&ma.length===1&&oa.length===1&&margin>=0.01) challenge=`${ma[0].name} can be outscored by up to ${(Math.floor(margin*100+1e-7)/100-0.01).toFixed(2)} points and you remain ahead (assuming hundredth-point scoring).`;
        else challenge=`Protect your ${margin.toFixed(2)}-point lead.`;
      }
    }
    const basis=projectedMargin??margin;
    let section=null;
    if(!final&&basis!==null&&!(margin< -3&&!ma.length&&!unknown)){
      if(Math.abs(basis)<=20) section='watch';
      else if(Math.abs(basis)<=40||(basis<0?ma.length:oa.length)>=2) section='long';
    } else if(!final&&basis===null) section='watch';
    const factors=[];
    if(basis!==null) factors.push([60,Math.max(0,1-Math.abs(basis)/20)]);
    if(Number.isInteger(m.myRank)&&m.myRank>=1&&m.myRank<=m.leagueSize&&m.leagueSize>1) factors.push([30,1-(m.myRank-1)/(m.leagueSize-1)]);
    if(typeof m.myRecord==='string'&&/^\d+-\d+(?:-\d+)?$/.test(m.myRecord)){const [w,l,t=0]=m.myRecord.split('-').map(Number);if(w+l+t>0) factors.push([10,(w+t/2)/(w+l+t)]);}
    const priority=factors.length?100*factors.reduce((n,[w,v])=>n+w*v,0)/factors.reduce((n,[w])=>n+w,0):0;
    return {...m,margin,pregame,final,projectedMargin,challenge,status,section,priority,myTonight:m.bestBall?bestBallTonight(m.bestBall.mine,mine):sum(mine),opponentTonight:m.bestBall?bestBallTonight(m.bestBall.opponent,theirs):sum(theirs),bar:margin===null?0:Math.min(50,Math.abs(margin)/40*50)};
  }
  const key=m=>JSON.stringify([String(m.leagueId),String(m.myRosterId),String(m.opponentRosterId),String(m.matchupId??'')]);
  function leagueOf(id){try{const v=JSON.parse(id);return Array.isArray(v)&&v[0]!=null?String(v[0]):null;}catch(_){return null;}}
  // One tracked entry per league. A league whose opponent or matchup id changed
  // keeps its section and place. Entries without a model stay tracked but get a
  // card only when their league is in `unavailable` (its request failed), so
  // filtered or no-longer-relevant leagues never show an empty card.
  function watchlist(models,previous=[],{unavailable=[]}={}){
    const byLeague=new Map(models.map(m=>[String(m.leagueId),m]));
    const failed=new Set([...unavailable].map(String));
    const entries=Array.isArray(previous)?previous.filter(e=>e&&typeof e.id==='string'&&['watch','long'].includes(e.section)):[];
    const seen=new Set(); const result=[];
    for(const e of entries){
      const league=leagueOf(e.id);if(league===null||seen.has(league)) continue;
      seen.add(league);const m=byLeague.get(league);result.push(m?{...e,id:key(m)}:e);
    }
    for(const m of [...models].sort((a,b)=>b.priority-a.priority||String(a.leagueName).localeCompare(String(b.leagueName))||key(a).localeCompare(key(b)))){
      const league=String(m.leagueId);if(m.section&&!seen.has(league)){seen.add(league);result.push({id:key(m),section:m.section});}
    }
    const cards=result.map(e=>{const leagueId=leagueOf(e.id);return {section:e.section,model:byLeague.get(leagueId),id:e.id,leagueId};}).filter(c=>c.model||failed.has(c.leagueId));
    return {entries:result, cards};
  }
  function available(now,schedule){
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',weekday:'short',hour:'numeric',hourCycle:'h23'}).formatToParts(now);
    const day=parts.find(p=>p.type==='weekday').value, hour=Number(parts.find(p=>p.type==='hour').value);
    return day==='Mon'||(day==='Tue'&&(hour<6||[...(schedule?.values?.()||[])].some(g=>['Scheduled','Live'].includes(g.state)&&new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',weekday:'short'}).format(new Date(g.date))==='Mon'&&now-new Date(g.date)<48*3600000&&now>=new Date(g.date))));
  }
  const api={number,signed,evaluate,key,watchlist,available};
  if(typeof module==='object'&&module.exports) module.exports=api; else root.MondayMatchupView=api;
})(globalThis);
