(() => {
"use strict";
const {names,getChannel}=NFL_GameDayChannels;
const games=[
['CAR','MIN',6,8,'3:25 PM','CBS','Dome',0,0,'Upcoming',[['Justin Jefferson','WR · MIN','North Star Dynasty',0],['Justin Jefferson','WR · MIN','Sunday Redraft',0],['T.J. Hockenson','TE · MIN','North Star Dynasty',0]]],
['PHI','SF',9,8,'3:25 PM','FOX','61°F · Clear',0,0,'Upcoming',[['Example starter','WR · PHI','Sunday Redraft',0]]],
['KC','DEN',8,7,'3:05 PM','CBS','38°F · Cloudy',0,0,'Upcoming',[]],
['LAR','SEA',7,6,'3:05 PM','FOX','46°F · Rain',0,0,'Upcoming',[]],
['BUF','BAL',9,8,'12:00 PM','CBS','41°F · Cloudy',14,10,'Q2 · 5:42',[['Example starter','QB · BUF','Sunday Redraft',12.4]]],
['GB','DET',8,8,'12:00 PM','FOX','Dome',7,14,'Q2',[]],
['HOU','IND',7,6,'12:00 PM','CBS','Dome',10,7,'Q2',[]],
['CHI','PIT',7,5,'12:00 PM','CBS','35°F · Cloudy',3,7,'Q2',[]],
['MIA','NE',6,6,'12:00 PM','CBS','43°F · Clear',0,10,'Q2',[]],
['JAX','TEN',5,4,'12:00 PM','CBS','55°F · Clear',7,3,'Q2',[]],
['NYG','WAS',3,5,'12:00 PM','FOX','48°F · Cloudy',0,7,'Q2',[]]];
const tv='<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 3 4 4 4-4M8 23h8"/></svg>';
const roof='<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 20V13a9 9 0 0 1 18 0v7zM3 16h18"/></svg>';
const arrow='<span class="chev" aria-hidden="true"></span>';
const reload='<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5 9a8 8 0 0 1 14-3l1 6M4 12l1 6a8 8 0 0 0 14-3"/></svg>';
const logo=t=>`<div class="logo"><b>${t}</b><img src="https://sleepercdn.com/images/team_logos/nfl/${t.toLowerCase()}.png" alt="${names[t]} logo" onload="this.previousElementSibling.hidden=true" onerror="this.hidden=true"></div>`;
const ch=(t,n)=>`<span class="channel">${tv}${getChannel(t,n) ?? "—"}</span>`;
const record=w=>`${w}-${11-w}`;
const team=(t,w)=>`<div class="team">${logo(t)}<div class="team-name">${names[t]}</div><div class="record">${record(w)}</div></div>`;
const weather=s=>`<span class="conditions">${s==='Dome'?roof:''}${s}</span>`;
function rank(a,b){return Number(b.includes('MIN'))-Number(a.includes('MIN'))||(b[2]+b[3])-(a[2]+a[3])||Math.abs(a[2]-a[3])-Math.abs(b[2]-b[3])||a[0].localeCompare(b[0]);}
function card(g,i,style){const [a,h,aw,hw,time,n,wx,as,hs,state,players]=g;const fav=a==='MIN'||h==='MIN';const pre=state==='Upcoming';const meta=`<div class="meta"><span class="rank">#${i+1}${fav?' · Vikings priority':''}</span><span class="game-state ${pre?'':'live'}">${state}</span></div>`;const score=`<span class="score"><span class="away-score">${as}</span> – <span class="home-score">${hs}</span></span>`;const grid=`<div class="channel-grid"><div><span class="channel-team">${a}</span>${ch(a,n)}</div><div><span class="channel-team">${h}</span>${ch(h,n)}</div></div>`;let content;
if(style==='a')content=`${meta}<div class="scoreline">${score}</div><div class="teams">${team(a,aw)}<div class="center-meta"><div class="vs">AT</div><div class="kickoff">${time} CT</div>${weather(wx)}</div>${team(h,hw)}</div><div class="channel-section"><div class="channel-label">${n} · TV CHANNELS</div>${grid}</div>`;
if(style==='b')content=`${meta}<div class="teams">${team(a,aw)}<div>${score}<div class="conditions">AT</div></div>${team(h,hw)}</div><div class="broadcast"><div class="kickoff">${time} CT · ${n}</div>${weather(wx)}</div><div class="channel-grid"><div><span class="channel-team">${a} · TV CHANNEL</span>${ch(a,n)}</div><div><span class="channel-team">${h} · TV CHANNEL</span>${ch(h,n)}</div></div>`;
if(style==='c')content=`${meta}<div class="scoreboard"><div class="scoreboard-head"><span>AWAY / HOME</span><span>SCORE</span><span>TV · ${n}</span></div>${[[a,aw,as,'away'],[h,hw,hs,'home']].map(([t,w,s,k])=>`<div class="team-row">${logo(t)}<div><div class="team-name">${names[t]}</div><div class="record">${record(w)}</div></div><div class="score ${k}-score">${s}</div>${ch(t,n)}</div>`).join('')}</div><div class="game-footer"><span class="kickoff">${time} CT</span>${weather(wx)}</div>`;
return `<article class="game ${fav?'favorite':''}" data-team="${a}" data-pre="${pre}" data-away="${as}" data-home="${hs}"><div class="game-top">${content}</div><details class="starters" ><summary><span>My Starters <span class="starter-count">· ${new Set(players.map(p=>p[0])).size} ${new Set(players.map(p=>p[0])).size===1?"player":"players"} · ${new Set(players.map(p=>p[2])).size} ${new Set(players.map(p=>p[2])).size===1?"league":"leagues"}</span></span>${arrow}</summary><div class="starter-list">${players.length?groupPlayers(players):'<div class="empty">No starting players in this game.</div>'}</div></details></article>`;}

function groupPlayers(players){return [...new Set(players.map(p=>p[0]))].map(name=>{const rows=players.filter(p=>p[0]===name);return `<div class="player-group"><strong>${name} <span class="record">${rows[0][1]}</span></strong>${rows.map(([p,sub,l,pts])=>`<div class="starter"><span class="league">${l}</span><span class="pts" data-points="${pts}">${pts.toFixed(2)}</span></div>`).join('')}</div>`}).join('')}
const win=(name,arr,desc,open,style)=>`<details class="window" ${open?'open':''}><summary class="section-toggle"><div><span class="section-title">${name} Window Games</span><span class="section-description">${arr.length} games in this window · ${desc}</span></div>${arrow}</summary><div class="games">${[...arr].sort(rank).map((g,i)=>card(g,i,style)).join('')}</div></details>`;
document.getElementById('windows').innerHTML=win('Early',games.slice(4),'12:00 PM CT',false,'b')+win('Late',games.slice(0,4),'3:00–4:00 PM CT',false,'b');
try {document.getElementById('username').value=localStorage.getItem('sleeper_command_center_username')||'';} catch (_) {}
let refreshed=false;document.querySelectorAll('.refresh').forEach(btn=>btn.addEventListener('click',()=>{refreshed=!refreshed;document.querySelectorAll('.screen').forEach(screen=>{screen.querySelector('.status').textContent=refreshed?'Demo refresh · Simulated score update':'Demo data · Scores reset';screen.querySelectorAll('.game').forEach(g=>{const active=g.dataset.pre==='false';const fav=g.dataset.team==='CAR';const simulate=refreshed&&(active||fav);g.querySelector('.away-score').textContent=Number(g.dataset.away)+(simulate?7:0);g.querySelector('.home-score').textContent=Number(g.dataset.home)+(simulate?3:0);const state=g.querySelector('.game-state');if(fav){state.textContent=refreshed?'Q1 · 8:16':'Upcoming';state.classList.toggle('live',refreshed)}g.querySelectorAll('.pts').forEach((p,i)=>{p.textContent=(Number(p.dataset.points)+(simulate?(fav?[6.4,5.4,2.2][i]:3.1):0)).toFixed(2)})})})}));

})();
