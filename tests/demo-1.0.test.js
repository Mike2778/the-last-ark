'use strict';
/* Demo 1.0: pixel-map zones, story choices, logs, early/mid content,
   route differentiation, new crises, and the 0.9 fixes (fractional
   clicks, storm dedupe, bypass audit, post-win freeze). All tests run
   the real core logic except the frozen-build md5 check at the end. */
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../src/game-core.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };
const rich = () => { const s = C.newState(0);
  s.resources = { scrap: 999999, food: 999999, data: 999999 }; return s; };

ok('map zones: 10 zones with map/desc/danger/route, distinct positions', () => {
  assert.equal(C.ZONES.length, 10);
  const pos = new Set();
  for (const z of C.ZONES) {
    assert.ok(z.map && z.map.icon && z.map.terrain, z.id);
    assert.ok(z.desc && z.route && typeof z.danger === 'number', z.id);
    const k = z.map.x + ',' + z.map.y;
    assert.ok(!pos.has(k), 'duplicate map cell ' + k); pos.add(k);
    assert.ok(z.map.x >= 0 && z.map.x < 8 && z.map.y >= 0 && z.map.y < 5, z.id);
  }
  for (const id of ['dock', 'desert', 'research', 'underground'])
    assert.ok(C.ZONES.some((z) => z.id === id), id);
});

ok('new zones gated in core: research needs lab quest, underground needs bridge quest', () => {
  const s = rich();
  assert.equal(C.explore(s, 'research', 0, () => 0), false);
  assert.equal(C.explore(s, 'underground', 0, () => 0), false);
  s.explored = { dock: 1, reactor: 1, ruins: 1 };
  assert.equal(C.explore(s, 'research', 0, () => 0), false); // q_lab not done
  s.questsDone.q_lab = true;
  assert.equal(C.explore(s, 'research', 0, () => 0), true);
  assert.equal(C.explore(s, 'underground', 0, () => 0), false); // q_bridge not done
  s.questsDone.q_bridge = true;
  assert.equal(C.explore(s, 'underground', 0, () => 0), true);
});

ok('story: trigger-gated, choice has real cost/effect, cannot re-decide', () => {
  const s = C.newState(0); s.resources.food = 100;
  assert.equal(C.storyAvailable(s).length, 0);
  assert.equal(C.chooseStory(s, 'st_crash', 'medic').ok, false); // locked
  s.questsDone.q1 = true;
  assert.deepEqual(C.storyAvailable(s).map((c) => c.id), ['st_crash']);
  const foodBefore = s.resources.food;
  assert.equal(C.chooseStory(s, 'st_crash', 'medic').ok, true);
  assert.equal(s.resources.food, foodBefore - 10);
  assert.equal(s.storyFlags.medic, true);
  assert.ok(C.techEffects(s).foodUse < 1); // persistent modifier applies
  assert.equal(C.chooseStory(s, 'st_crash', 'engineer').ok, false); // decided
  assert.equal(C.chooseStory(s, 'nope', 'x').ok, false);
});

ok('story: unaffordable choice rejected, free alternative still works (no dead end)', () => {
  const s = C.newState(0); s.questsDone.q_farm = true; s.resources.scrap = 0;
  assert.equal(C.chooseStory(s, 'st_water', 'expand').reason, 'unaffordable');
  assert.equal(C.chooseStory(s, 'st_water', 'ration').ok, true);
  assert.ok(C.techEffects(s).foodUse < 1);
});

ok('story: crew choice and logs unlock by exploration', () => {
  const s = rich(); s.explored.dock = 1;
  assert.equal(C.logsUnlocked(s).length, 1);
  const crewBefore = s.crew;
  assert.equal(C.chooseStory(s, 'st_signal', 'ally').ok, true);
  assert.equal(s.crew, crewBefore + 1);
  s.explored.reactor = 1; s.explored.ruins = 1;
  assert.equal(C.logsUnlocked(s).length, 3);
});

ok('early/mid quest chain: deterministic gates, random conditions only optional', () => {
  const ids = C.QUESTS.map((q) => q.id);
  for (const id of ['q_scavenge', 'q_miners', 'q_wasteland', 'q_battery', 'q_research', 'q_underground'])
    assert.ok(ids.includes(id), id);
  // No main-chain quest may require an optional (random-dependent) quest:
  const optional = new Set(C.QUESTS.filter((q) => q.optional).map((q) => q.id));
  for (const q of C.QUESTS) if (!q.optional)
    for (const r of q.requires) assert.ok(!optional.has(r), q.id + ' requires optional ' + r);
  // any/all condition DSL:
  const s = C.newState(0); s.buildings.miner = 3;
  assert.equal(C.checkCondition(s, C.QUESTS.find((q) => q.id === 'q_scavenge').condition), true);
});

ok('tech tier 4: three branches, tradeoff effect is real', () => {
  const s = rich(); s.buildings = { solar: 10, miner: 5, farm: 3, lab: 5, battery: 0, engine: 0 };
  s.tech = { survival1: 1, survival2: 1, survival3: 1, industrial1: 1, industrial2: 1,
    industrial3: 1, energy1: 1, energy2: 1, energy3: 1 };
  const consBefore = C.energyInfo(s).consumption;
  const scrapBefore = C.rates(s).scrap;
  assert.equal(C.research(s, 'industrial4'), true);
  assert.ok(C.rates(s).scrap > scrapBefore);            // benefit
  assert.ok(C.energyInfo(s).consumption > consBefore);  // cost
  assert.equal(C.research(s, 'survival4'), true);
  assert.equal(C.research(s, 'energy4'), true);
  assert.equal(Object.keys(s.tech).length, 12);
});

ok('crisis: solar flare warning/active cuts solar, radiation raises food use', () => {
  const s = C.newState(0); s.buildings.solar = 5;
  s.crises.nextFlareAt = s.playTimeSec + 60;
  assert.ok(C.crisisStatus(s).some((c) => c.id === 'solar-flare-warning'));
  const prodBefore = C.energyInfo(s).production;
  s.crises.flareUntil = s.playTimeSec + 100;
  assert.ok(C.crisisStatus(s).some((c) => c.id === 'solar-flare' && c.recovery));
  assert.ok(C.energyInfo(s).production < prodBefore * 0.5);
  const r = C.newState(0); r.explored.reactor = 1; r.resources.food = 1000;
  assert.equal(C.radiationActive(r), true);
  assert.ok(C.crisisStatus(r).some((c) => c.id === 'radiation'));
  r.storyFlags.shielded = true;
  assert.equal(C.radiationActive(r), false); // story choice is a recovery path
});

ok('crisis actions: emergency harvest and load-shed tradeoff', () => {
  const s = C.newState(0); s.buildings.farm = 1; s.energy.stored = 80; s.resources.food = 0;
  assert.equal(C.crisisAction(s, 'emergency-harvest').ok, true);
  assert.equal(s.resources.food, 120); assert.equal(s.energy.stored, 30);
  assert.equal(C.crisisAction(s, 'emergency-harvest').ok, false); // not enough stored
  const t = C.newState(0); t.buildings.miner = 2; t.buildings.solar = 5;
  const cons = C.energyInfo(t).consumption, rate = C.rates(t).scrap;
  assert.equal(C.crisisAction(t, 'load-shed').ok, true);
  assert.ok(C.energyInfo(t).consumption < cons);
  assert.ok(C.rates(t).scrap < rate); // tradeoff, not free
  assert.equal(C.crisisAction(t, 'load-shed').ok, true);
  assert.equal(t.loadShed, false);
});

ok('0.9 fix: fractional clicks accumulate, never round up', () => {
  const { clickPlan } = require('../scripts/simulate.js');
  let carry = 0, total = 0; const perStep = [];
  for (let i = 0; i < 10; i++) {
    const p = clickPlan(0.5, 5, carry); carry = p.carry;
    perStep.push(p.clicks); total += p.clicks;
  }
  assert.deepEqual(perStep, [2, 3, 2, 3, 2, 3, 2, 3, 2, 3]); // avg 2.5/step = 0.5/s
  assert.equal(total, 25);
  assert.equal(clickPlan(0.2, 5, 0).clicks, 1);
  assert.equal(clickPlan(0, 5, 0).clicks, 0);
});

ok('0.9 fix: event storm does not stack on active storm nor retrigger scheduled storm', () => {
  const zone = C.ZONES.find((z) => z.id === 'desert');
  const totalW = zone.events.reduce((a, e) => a + e.weight, 0);
  let acc = 0, stormRoll = 0;
  for (const e of zone.events) { if (e.id === 'ev_storm') { stormRoll = (acc + 1) / totalW; break; } acc += e.weight; }
  const s = rich(); s.explored.dock = 1; s.playTimeSec = 1000;
  s.crises.stormUntil = 1100; s.crises.nextStormAt = 1150; // storm active, next imminent
  assert.equal(C.explore(s, 'desert', 0, () => stormRoll), true);
  assert.equal(s.lastEvent.eventId, 'ev_storm');
  assert.equal(s.crises.stormUntil, 1100); // not extended/stacked
  const s2 = rich(); s2.explored.dock = 1; s2.playTimeSec = 1000;
  s2.crises.stormUntil = 0; s2.crises.nextStormAt = 1010; // scheduled storm imminent
  assert.equal(C.explore(s2, 'desert', 0, () => stormRoll), true);
  assert.ok(s2.crises.stormUntil > 1000);
  assert.ok(s2.crises.nextStormAt >= s2.crises.stormUntil + 1500,
    'scheduled storm pushed past min gap: ' + s2.crises.nextStormAt);
});

ok('0.9 fix: bypass audit — rich fresh save still cannot skip anything', () => {
  const s = rich();
  assert.equal(C.build(s, 'engine'), false);
  assert.equal(C.build(s, 'lab'), false);
  assert.equal(C.explore(s, 'ark', 0, () => 0), false);
  assert.equal(C.explore(s, 'underground', 0, () => 0), false);
  assert.equal(C.research(s, 'industrial4'), false);
  assert.equal(C.repairArk(s, 'launchReady'), false);
  assert.equal(C.chooseStory(s, 'st_launch', 'together').ok, false);
  assert.equal(C.launchArk(s), false);
  assert.equal(s.won, false);
  // Tampered save claiming victory without an engine is not won:
  const tampered = JSON.stringify({ saveVersion: 9, resources: { scrap: 1, food: 1, data: 1 },
    buildings: { solar: 1, miner: 0, farm: 0, lab: 0, engine: 0 },
    explored: {}, questsDone: {}, clicks: 0, startedAt: 0, lastTick: 0, won: true });
  const r = C.parseSave(tampered, 0);
  assert.equal(r.ok, true); assert.equal(r.state.won, false);
});

ok('0.9 fix: post-win state frozen (no build/explore/research/scavenge/tick production)', () => {
  const s = rich();
  s.explored = { dock: 1, reactor: 1, ruins: 1, comms: 1, bridge: 1, ark: 1 };
  s.buildings = { solar: 10, miner: 5, farm: 3, lab: 5, battery: 0, engine: 0 };
  s.tech = { energy1: 1, energy2: 1, energy3: 1, industrial1: 1, industrial2: 1, survival1: 1, survival2: 1 };
  s.questsDone = { q3: 1, q_tech: 1, q_ark_all: 1 };
  for (const id of ['power', 'navigation', 'lifeSupport', 'launchReady'])
    assert.equal(C.repairArk(s, id), true, id);
  s.playTimeSec = 12345;
  assert.equal(C.build(s, 'engine'), true);
  assert.equal(s.won, true); assert.equal(s.wonAt, 12345);
  const scrap = s.resources.scrap;
  assert.equal(C.build(s, 'miner'), false);
  assert.equal(C.explore(s, 'wasteland', 99999999, () => 0), false);
  assert.equal(C.research(s, 'survival3'), false);
  assert.equal(C.scavenge(s), 0);
  assert.equal(C.crisisAction(s, 'load-shed').ok, false);
  C.tick(s, 3600);
  assert.equal(s.resources.scrap, scrap); // production frozen after win
});

ok('save v10: v9 migrates keeping story defaults; v10 round-trip keeps story/flags', () => {
  const v9 = JSON.stringify({ saveVersion: 9, resources: { scrap: 77, food: 5, data: 3 },
    buildings: { solar: 2, miner: 1, farm: 0, lab: 0, engine: 0 },
    energy: { stored: 10, capacity: 100 }, explored: { dock: 1 },
    questsDone: { q1: true }, clicks: 4, startedAt: 0, lastTick: 0, won: false });
  const r = C.parseSave(v9, 0);
  assert.equal(r.ok, true); assert.equal(r.migratedFrom, 9);
  assert.equal(r.state.saveVersion, 10);
  assert.deepEqual(r.state.story, {}); assert.equal(r.state.loadShed, false);
  const s = rich(); s.questsDone.q1 = true;
  C.chooseStory(s, 'st_crash', 'engineer');
  s.loadShed = true;
  const back = C.deserialize(C.serialize(s), 0);
  assert.equal(back.saveVersion, 10);
  assert.equal(back.story.st_crash, 'engineer');
  assert.equal(back.storyFlags.engineer, true);
  assert.equal(back.loadShed, true);
});

ok('simulation: routes/seeds/frequencies win, balanced within 4-6h', () => {
  const { simulate } = require('../scripts/simulate.js');
  const balanced = simulate({});
  assert.equal(balanced.won, true, JSON.stringify(balanced));
  assert.ok(balanced.hours >= 4 && balanced.hours <= 6, 'hours=' + balanced.hours);
  assert.ok(balanced.stageAt[3] >= 240, 'stage3 too fast: ' + balanced.stageAt[3]);
  for (const opts of [{ clicksPerSec: 0 }, { clicksPerSec: 0.2 }, { clicksPerSec: 2 },
    { route: 'survival' }, { route: 'industrial' }, { route: 'energy' },
    { storyChoice: 'last' }, { seed: 7 }, { seed: 99 }]) {
    const r = simulate(opts);
    assert.equal(r.won, true, JSON.stringify(opts) + ' ' + JSON.stringify(r));
  }
});

ok('frozen builds untouched incl. 0.9 (static md5 check)', () => {
  const md5 = (p) => crypto.createHash('md5')
    .update(fs.readFileSync(path.join(__dirname, '..', p))).digest('hex');
  assert.equal(md5('build/demo-0.7.html'), '19438a81c92870e8f664af21f47fff26');
  assert.equal(md5('build/demo-0.8.html'), 'c9d7e98ee3c0b45007e4b074f23a08f6');
  assert.equal(md5('build/demo-0.9.html'), '58daa6ff556e5ffbfd94a2d99a883403');
});

console.log(`\n${n} tests passed`);
