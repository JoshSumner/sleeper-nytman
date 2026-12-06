const test=require('node:test');const assert=require('node:assert/strict');const {windowFor}=require('./nfl_gameday_games');const {getChannel,names}=require('./nfl_gameday_channels');const {load,points}=require('./nfl_gameday_starters');
test('Sunday windows and exclusions',()=>{assert.equal(windowFor('2026-12-06T18:00:00Z'),'Early');assert.equal(windowFor('2026-12-06T22:00:00Z'),'Late');assert.equal(windowFor('2026-12-06T22:01:00Z'),null);assert.equal(windowFor('2026-12-05T18:00:00Z'),null);});
test('all channel mappings',()=>{assert.equal(Object.keys(names).length,32);for(const t of Object.keys(names))for(const n of ['ABC','CBS','NBC','FOX'])assert.ok(Number.isFinite(getChannel(t,n)));assert.equal(getChannel('JAC','CBS'),546);});
test('missing and zero scores',()=>{assert.equal(points({players_points:{a:0}},'a'),0);assert.equal(points({},'a'),null);});
test('GameDay stadium weather classification',()=>{
  const {conditions}=require('./nfl_gameday_games');

  const details=type=>({
    venue:{stadium_details:{type}},
    weather:{
      description:'Heavy Intensity Rain',
      temperature_low:55,
      temperature_high:68,
      wind_speed:15
    }
  });

  for(const type of ['dome','indoor','indoors']){
    assert.equal(conditions(details(type)),'Dome');
  }

  assert.equal(
    conditions(details('retractable_dome')),
    'Retractable Dome · Roof Status Unknown'
  );

  assert.equal(
    conditions(details('outdoor')),
    'Heavy Intensity Rain · Forecast 55–68°F · Wind 15 mph'
  );

  assert.equal(
    conditions(details(undefined)),
    'Stadium Type Unknown'
  );

  assert.equal(
    conditions(details('unknown')),
    'Stadium Type Unknown'
  );

  assert.equal(
    conditions(details(' RETRACTABLE_DOME ')),
    'Retractable Dome · Roof Status Unknown'
  );

  const unavailable=details('outdoor');
  unavailable.weather={
    description:null,
    temperature_low:null,
    temperature_high:null,
    wind_speed:null
  };

  assert.equal(conditions(unavailable),'Weather unavailable');
});
test('failed league retains prior entries',async()=>{const league={league_id:'l',name:'League'};const match={roster_id:1,starters:['p'],players:['p'],players_points:{p:4}};const get=async path=>{if(path==='/v1/user/u')return {user_id:'u'};if(path.includes('/leagues/'))return [league];if(path.endsWith('/rosters'))return [{owner_id:'u',roster_id:1,players:['p']}];throw Error('failed');};const r=await load(get,'u',2026,13,async()=>({p:{team:'MIN',full_name:'Player'}}),{entries:[{league,match}],opponentEntries:[]});assert.equal(r.failed,1);assert.equal(r.loaded,0);assert.deepEqual(r.stale,['l']);assert.equal(r.players[0].leagues[0].points,4);});
