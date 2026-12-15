#!/usr/bin/env node
'use strict';
// WOLVES.1: builds wolves_next_game.json from the NBA league schedule feed.
// Usage: node collect_wolves_next_game.js [--output wolves_next_game.json] [--input feed.json] [--now ISO]
// An existing output file is replaced only after the new snapshot passes validation; any failure
// exits non-zero and leaves the previous file untouched.
const fs=require('node:fs');
const path=require('node:path');
const {FEED_URL,extractUpcoming,validateData}=require('./nba_wolves_next_game.js');

async function fetchFeed(fetchImpl=globalThis.fetch){
  const response=await fetchImpl(FEED_URL,{headers:{'accept':'application/json','user-agent':'sleeper-command-center-schedule-refresh (+https://github.com)'},signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw new Error(`NBA schedule feed returned HTTP ${response.status}`);
  return response.json();
}
async function run({output,input=null,now=new Date(),fetchImpl}={}){
  if(!output)throw new Error('--output is required');
  const feed=input?JSON.parse(fs.readFileSync(input,'utf8')):await fetchFeed(fetchImpl);
  const snapshot=extractUpcoming(feed,{now});
  const check=validateData(snapshot);
  if(!check.ok)throw new Error('Built snapshot failed validation: '+check.reason);
  const temp=path.join(path.dirname(path.resolve(output)),`.${path.basename(output)}.tmp`);
  fs.writeFileSync(temp,JSON.stringify(snapshot,null,2)+'\n');
  fs.renameSync(temp,output);
  return snapshot;
}
function arg(name){const i=process.argv.indexOf(name);return i>=0?process.argv[i+1]:undefined;}
if(require.main===module){
  run({output:arg('--output'),input:arg('--input')||null,now:arg('--now')?new Date(arg('--now')):new Date()})
    .then(s=>console.log(`Wrote ${s.games.length} upcoming ${s.team} games (${s.seasonYear}).`))
    .catch(e=>{console.error('Collection failed: '+e.message);process.exit(1);});
}
module.exports={run,fetchFeed};
