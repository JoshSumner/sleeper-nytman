(() => {
const channels={ARI:[151,461,1250,970],ATL:[281,504,1408,998],BAL:[259,549,1301,1001],BUF:[250,544,1332,1092],CAR:[284,510,1312,1047],CHI:[258,506,1353,1019],CIN:[228,553,1352,1099],CLE:[228,570,1345,1046],DAL:[229,478,1291,913],DEN:[147,413,1283,917],DET:[311,605,1316,1044],GB:[205,530,1329,1052],HOU:[176,433,1251,966],IND:[280,593,1391,1098],JAX:[249,546,1392,1021],KC:[146,414,1261,1010],LV:[175,443,1266,986],LAR:[102,409,1236,979],LAC:[102,409,1236,979],MIA:[274,529,1396,1075],MIN:[168,517,1205,952],NE:[219,512,1308,1030],NYG:[195,516,1358,1057],NYJ:[195,516,1358,1057],NO:[233,603,1317,1096],PHI:[276,497,1309,1089],PIT:[288,416,1376,1064],SF:[128,462,1242,981],SEA:[157,440,1227,910],TB:[230,592,1326,1087],TEN:[253,594,1387,1100],WAS:[247,598,1378,1085]};
const names={ARI:'Cardinals',ATL:'Falcons',BAL:'Ravens',BUF:'Bills',CAR:'Panthers',CHI:'Bears',CIN:'Bengals',CLE:'Browns',DAL:'Cowboys',DEN:'Broncos',DET:'Lions',GB:'Packers',HOU:'Texans',IND:'Colts',JAX:'Jaguars',KC:'Chiefs',LV:'Raiders',LAR:'Rams',LAC:'Chargers',MIA:'Dolphins',MIN:'Vikings',NE:'Patriots',NYG:'Giants',NYJ:'Jets',NO:'Saints',PHI:'Eagles',PIT:'Steelers',SF:'49ers',SEA:'Seahawks',TB:'Buccaneers',TEN:'Titans',WAS:'Commanders'};
const validator = typeof module === 'object' && module.exports ? require('./nfl_sleeper_schedule_validation.js') : globalThis.NFL_SleeperScheduleValidation;
function getChannel(team, network) {
  const code = validator.normalizeTeam(team);
  const name = String(network).trim().toUpperCase();
  const index = ['ABC','CBS','NBC','FOX'].indexOf(name === 'NBC/PEACOCK' ? 'NBC' : name);
  return code && index >= 0 ? channels[code][index] : null;
}
function visibleChannels(username, network, away, home) {
  if (!['nytman','codeinedreamer','wheresbaldo69'].includes(String(username ?? '').trim().toLowerCase())) return [];
  return [away, home].map(team => ({team, number:getChannel(team,network)})).filter(x => Number.isInteger(x.number) && x.number > 0);
}
const api = {getChannel, visibleChannels, names: Object.freeze(names)};
if (typeof module === 'object' && module.exports) module.exports = api;
else globalThis.NFL_GameDayChannels = api;
})();
