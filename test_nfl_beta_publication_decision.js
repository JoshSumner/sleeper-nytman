"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateBetaPublication } = require("./nfl_beta_publication_decision.js");
const fs = require("node:fs");
const { NFL_TEAMS } = require("./nfl_sleeper_schedule_validation.js");
function fixture() {
  const period = {season:2026,week:13,season_type:"REG"};
  const game = {game_id:"g",sleeper_game_id:"s",home_team:"SF",away_team:"ARI",kickoff:"2026-12-06T18:00:00Z",game_state:"SCHEDULED"};
  const observation = {...period,team:"SF",game_id:"g",player:"Example Player",position:"WR",practice_date:"2026-12-04",status:"LP"};
  const event = {...observation,observations:[observation],production_eligible:false,sleeper_id:"1",candidate_ids:["1"],identity_status:"MATCHED"};
  const candidate = {...period,generated_at:"2026-12-05T00:00:00Z",staging_only:true,production_verified:0,schedule_source:"Sleeper",games:[game],teams_without_games:NFL_TEAMS.filter(t=>!["SF","ARI"].includes(t)),team_calendars:Object.fromEntries(["SF","ARI"].map(team=>[team,{team,game_id:"g",reports:[{date:"2026-12-04",practice_report_expected:true}]}])),events:[event]};
  const published=structuredClone(candidate); published.generated_at="2026-12-04T23:00:00Z"; published.events=[];
  const options={expectedPeriod:period,now:Date.parse("2026-12-05T00:01:00Z"),schedule:{...period,games:[structuredClone(game)]},roster:{"1":{team:"SF",position:"WR",full_name:"Example Player"}}};
  return {candidate,published,options};
}
function run(f) {return evaluateBetaPublication(f.candidate,Buffer.from(JSON.stringify(f.published)),f.options);}
test("qualifying update remains dry run",()=>{const r=run(fixture());assert.equal(r.decision,"DRY_RUN",JSON.stringify(r));assert.equal(r.eligible,false);assert.match(r.baseline_sha256,/^[a-f0-9]{64}$/);});
for(const [name,mutate,code] of [
 ["missing game",f=>f.candidate.games=[],"SCHEDULE_MISMATCH"],
 ["invalid status",f=>f.candidate.events[0].status="INVALID","INVALID_PARTICIPATION"],
 ["wrong player",f=>f.candidate.events[0].sleeper_id="999","IDENTITY_MISMATCH"],
 ["missing roster",f=>delete f.options.roster,"MISSING_ROSTER"],
 ["wrong calendar",f=>f.candidate.team_calendars.SF.reports=[],"INVALID_EVENT_CALENDAR"]
]) test(name,()=>{const f=fixture();mutate(f);const r=run(f);assert.equal(r.decision,"BLOCK");assert.equal(r.code,code,JSON.stringify(r));});
test("next week remains blocked",()=>{const f=fixture();f.published.week=12;assert.equal(run(f).decision,"BLOCK");});
test("timestamp only change skips",()=>{const f=fixture();f.published.events=structuredClone(f.candidate.events);assert.equal(run(f).decision,"SKIP");});
