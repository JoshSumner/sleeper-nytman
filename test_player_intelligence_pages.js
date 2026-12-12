"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {preparePages}=require("./prepare_command_center_pages.js");
test("default pages package disables intelligence and excludes raw JSON",()=>{
  const out=fs.mkdtempSync(path.join(os.tmpdir(),"intel-pages-"));
  const dest=path.join(out,"site");

  try {preparePages(process.cwd(),dest);assert.equal(JSON.parse(fs.readFileSync(path.join(dest,"player_intelligence_config.json"))).enabled,false);assert.equal(fs.existsSync(path.join(dest,"player_intelligence.json")),false);}
  finally {fs.rmSync(out,{recursive:true,force:true});}
});
test("enable fails closed when no published snapshot exists",()=>{
  const out=fs.mkdtempSync(path.join(os.tmpdir(),"intel-pages-"));
  const root=path.join(out,"root");fs.mkdirSync(root);
  fs.writeFileSync(path.join(root,"player_intelligence_enabled.json"),JSON.stringify({schemaVersion:1,enabled:true}));
  try {assert.throws(()=>preparePages(root,path.join(out,"site")),/without published snapshot/);}
  finally {fs.rmSync(out,{recursive:true,force:true});}
});
