/* Monday matchup presentation model. Never adds starter points to matchup totals. */
(function(root){
  'use strict';
  const number = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) ? Number(v) : null;
  const signed = v => v === null ? 'Unavailable' : `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
  const active = p => p.gameState === 'Scheduled' || p.gameState === 'Live';
  const sum = players => { const values = players.map(p=>number(p.points)); return {value:values.some(v=>v!==null)?values.reduce((n,v)=>n+(v??0),0):players.length?null:0, partial:values.includes(null)}; };
  function evaluate(m, projection){
    const mine=m.myMonday||[], theirs=m.opponentMonday||[], all=[...mine,...theirs];
    const a=number(m.myPoints), b=number(m.opponentPoints), margin=a===null||b===null?null:Number((a-b).toFixed(8));
    const pregame=all.length>0&&all.every(p=>p.gameState==='Scheduled');
    const final=all.length>0&&all.every(p=>p.gameState==='Final');
    const unknown=all.some(p=>!['Scheduled','Live','Final'].includes(p.gameState));
    const ma=mine.filter(active), oa=theirs.filter(active);
    const projected=pregame?all.map(p=>number(projection(p.id))):[];
    const projectedMargin=pregame&&margin!==null&&!projected.includes(null)?margin+projected.slice(0,mine.length).reduce((x,y)=>x+y,0)-projected.slice(mine.length).reduce((x,y)=>x+y,0):null;
    const needed=margin===null?null:(Math.floor(Math.abs(margin)*100+1e-7)+1)/100;
    let challenge='Current totals or game state unavailable.', status='Data unavailable';
    if(margin!==null&&!unknown){
      if(final){status=margin>0?'Won':margin<0?'Lost':'Tied';challenge=`${status} on current totals, subject to scoring corrections.`;}
      else if(margin<0&&!ma.length){status='Likely Lost';challenge='No active starters remaining. Scoring reversal needed.';}
      else if(margin>0&&!oa.length){status='Likely Won';challenge='Opponent has no active starters remaining. Negative points or corrections could change the result.';}
      else {status=pregame?'Upcoming':'Competitive';
        if(margin<0) challenge=`Need ${needed.toFixed(2)} more ${oa.length?'net ':''}points ${oa.length?'than your opponent ':''}to take the lead.`;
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
    return {...m,margin,pregame,final,projectedMargin,challenge,status,section,priority,myTonight:sum(mine),opponentTonight:sum(theirs),bar:margin===null?0:Math.min(50,Math.abs(margin)/40*50)};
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
