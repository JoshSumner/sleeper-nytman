"use strict";
const test = require("node:test"); const assert = require("node:assert/strict");
const adapter = require("./player_intelligence_preview.js");
const base = {schemaVersion:1,prototypeOnly:true,reviewOnly:true,publicationAllowed:false,season:2026,week:14,players:{"11604":{summary:"Example supplemental report.",sources:[]}}};
const period = {season:2026,week:14};
test("accepts correctly keyed current review-only record",()=>assert.equal(adapter.select(base,"11604",period).summary,"Example supplemental report."));
test("rejects stale period",()=>assert.equal(adapter.select(base,"11604",{season:2026,week:15}),null));
test("rejects missing player",()=>assert.equal(adapter.select(base,"999",period),null));
test("rejects publication enabled",()=>assert.equal(adapter.select({...base,publicationAllowed:true},"11604",period),null));
test("rejects non-prototype",()=>assert.equal(adapter.select({...base,prototypeOnly:false},"11604",period),null));
test("rejects invalid summaries",()=>assert.equal(adapter.select({...base,players:{"11604":{summary:"",sources:[]}}},"11604",period),null));
test("allows Bluesky post URL only",()=>{assert.ok(adapter.safeUrl("https://bsky.app/profile/test.bsky.social/post/123"));assert.equal(adapter.safeUrl("javascript:alert(1)"),null);assert.equal(adapter.safeUrl("https://evil.example/post/123"),null);});

test("accepts only explicitly publishable snapshot in public mode",()=>{
  const pub={...base,prototypeOnly:false,reviewOnly:false,publicationAllowed:true};
  assert.ok(adapter.select(pub,"11604",period,"public"));
  assert.equal(adapter.select(base,"11604",period,"public"),null);
  assert.equal(adapter.select(pub,"11604",period,"preview"),null);
});
