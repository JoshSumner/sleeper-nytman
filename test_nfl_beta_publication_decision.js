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

function rolloverFixture() {
  const f = fixture();
  f.published.week = 12;
  const game = f.candidate.games[0];
  game.game_id = game.sleeper_game_id;
  for (const calendar of Object.values(f.candidate.team_calendars)) calendar.game_id = game.game_id;
  for (const event of f.candidate.events) {
    event.game_id = game.game_id;
    for (const observation of event.observations) observation.game_id = game.game_id;
  }
  f.options.schedule.games = [structuredClone(game)];
  f.options.weeklySchedule = {...f.options.expectedPeriod, source:"Sleeper", game_count:1,
    games:[{...game,canonical_game_id:"2026:REG:13:ARI:SF"}]};
  return f;
}
test("consecutive week with validated transition remains dry run",()=>{const r=run(rolloverFixture());assert.equal(r.decision,"DRY_RUN",JSON.stringify(r));assert.equal(r.eligible,false);});
test("next week without reports is held",()=>{const f=rolloverFixture();f.candidate.events=[];assert.equal(run(f).code,"NEXT_WEEK_REPORTS_UNAVAILABLE");});
test("next week with stale candidate is blocked",()=>{const f=rolloverFixture();f.options.now+=3*3600000;assert.equal(run(f).decision,"BLOCK");});
test("skipped week is blocked",()=>{const f=rolloverFixture();f.published.week=11;assert.equal(run(f).decision,"BLOCK");});
test("transition schedule disagreement is blocked",()=>{const f=rolloverFixture();f.options.weeklySchedule.games[0].kickoff="2026-12-06T20:00:00Z";assert.equal(run(f).code,"TRANSITION_SCHEDULE_MISMATCH");});
test("baseline recheck rejects concurrent change",()=>{const {matchesPublishedBaseline}=require("./nfl_beta_publication_decision.js");const f=fixture();const r=run(f);const bytes=Buffer.from(JSON.stringify(f.published));assert.equal(matchesPublishedBaseline(r,bytes),true);assert.equal(matchesPublishedBaseline(r,Buffer.concat([bytes,Buffer.from("\n")])),false);assert.equal(matchesPublishedBaseline({...r,decision:"SKIP"},bytes),false);});

test("equivalent kickoff offsets are accepted",()=>{const f=fixture();f.candidate.games[0].kickoff="2026-12-06T13:00:00-05:00";assert.equal(run(f).decision,"DRY_RUN");});
test("different kickoff instant is blocked",()=>{const f=fixture();f.candidate.games[0].kickoff="2026-12-06T13:01:00-05:00";assert.equal(run(f).code,"SCHEDULE_MISMATCH");});
test("invalid kickoff is blocked",()=>{const f=fixture();f.candidate.games[0].kickoff="invalid";assert.equal(run(f).decision,"BLOCK");});

test("accepts aggregate event without redundant reporting period", () => {
  const f = fixture();
  for (const key of ["season", "week", "season_type"]) delete f.candidate.events[0][key];
  assert.equal(run(f).decision, "DRY_RUN");
});
test("rejects explicit conflicting aggregate reporting period", () => {
  for (const [key, value] of [["season", 2025], ["week", 12], ["season_type", "POST"], ["week", null]]) {
    const f = fixture();
    f.candidate.events[0][key] = value;
    assert.equal(run(f).code, "EVENT_PERIOD_MISMATCH");
  }
});
test("rejects missing or conflicting observation reporting context", () => {
  for (const missing of [true, false]) {
    const f = fixture();
    const event = f.candidate.events[0];
    for (const key of ["season", "week", "season_type"]) delete event[key];
    if (missing) delete event.observations[0].week;
    else event.observations[0].week = 12;
    assert.equal(run(f).decision, "BLOCK");
  }
});

// The published event has two sources, of which one calls the practice an estimate, so it
// has no status. In the next collection of the same week the sources agree again.
function keptConflictFixture() {
  const { mergeStagingSnapshots } = require("./nfl_staging_preservation.js");
  const f = fixture(), [fresh] = f.candidate.events, agreed = { ...fresh, calendar_status: "EXPECTED_DATE", verification_status: "UNVERIFIED_PERIOD", participation_agrees: true, observations: [{ ...fresh.observations[0], estimated: false }] };
  f.published.events = [{ ...structuredClone(agreed), status: null, verification_status: "CONFLICT", participation_agrees: false,
    observations: [{ ...fresh.observations[0], estimated: false }, { ...fresh.observations[0], estimated: true }] }];
  f.candidate.events = [agreed];
  f.candidate = mergeStagingSnapshots(f.published, f.candidate);
  return f;
}
test("a conflict kept from earlier in the week does not block the other reports, and the page shows the status as estimated", () => {
  const f = keptConflictFixture(), [event] = f.candidate.events;
  assert.deepEqual([event.status, event.preservation_status, event.verification_status, event.participation_agrees], [null, "CONFLICT", "UNVERIFIED_PERIOD", true]);
  const result = run(f);
  assert.equal(result.decision, "DRY_RUN", JSON.stringify(result));
  // The event itself stays without a status. Its reports differ only on the estimate.
  const { buildStagingPracticeCard } = require("./nfl_staging_practice_adapter.js");
  const card = buildStagingPracticeCard({player_id:"1",name:"Example Player",team:"SF"}, f.candidate, f.options.expectedPeriod, f.options.now);
  assert.deepEqual(card.days.map(day => [day.date, day.status, day.candidate_status, day.estimated]), [["2026-12-04", "UNVERIFIED", "LP", true]]);
});
test("two different statuses during the week are a conflict too", () => {
  const f = keptConflictFixture(), [event] = f.candidate.events;
  for (const observation of [...event.prior_observations, ...event.observations]) observation.estimated = false;
  event.prior_observations[0].status = "FP";
  assert.equal(run(f).decision, "DRY_RUN");
});
for (const [name, mutate] of [
  ["without any conflict", event => { delete event.preservation_status; delete event.prior_observations; }],
  ["marked as kept, without its evidence", event => { delete event.prior_observations; }],
  ["marked as kept, where all evidence agrees", event => { for (const observation of event.prior_observations) observation.estimated = false; }],
  ["with the evidence, but not marked as kept", event => { event.preservation_status = "REFRESHED"; }],
  ["where the player's identity changed", event => { event.conflict_details.identity = true; }],
  ["that is missing instead of null", event => { delete event.status; }]
]) test(`no status is blocked: ${name}`, () => {
  const f = keptConflictFixture();
  mutate(f.candidate.events[0]);
  assert.equal(run(f).code, "INVALID_PARTICIPATION");
});
