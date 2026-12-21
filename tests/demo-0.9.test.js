'use strict';
/* Demo 0.9 systems: quest gating, events, tech, crises, ark, save v9.
   All tests run the real core logic (not static checks), except the last
   one which verifies the frozen 0.7/0.8 builds by md5. */
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../src/game-core.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };
const rich = () => { const s = C.newState(0);
  s.resources = { scrap: 999999, food: 999999, data: 999999 }; return s; };

ok('five quest stages exist and chain is locked in order', () => {
  const stages = new Set(C.QUESTS.map((q) => q.stage));
  assert.deepEqual([...stages].sort(), [1, 2, 3, 4, 5]);
  const s = rich(); s.buildings.engine = 0;
  // Even with infinite resources, later quests cannot claim out of order:
  // q4 needs q_ark_all, which needs the whole chain.
  const claimed = C.claimQuests(s);
  assert.ok(!claimed.includes('q4') && !claimed.includes('q_ark_all'));
});

ok('bottom-layer gating: rich fresh save cannot bypass to win', () => {
  const s = rich();
  assert.equal(C.build(s, 'engine'), false);          // ark not repaired
  assert.equal(C.build(s, 'lab'), false);             // quest/zone gate
  assert.equal(C.build(s, 'farm'), false);            // q2 gate
  assert.equal(C.explore(s, 'ark', 0, () => 0), false);
  assert.equal(C.explore(s, 'comms', 0, () => 0), false);
  assert.equal(C.repairArk(s, 'launchReady'), false);
  assert.equal(C.repairArk(s, 'navigation'), false);  // prev stage gate
  assert.equal(C.research(s, 'energy3'), false);      // tech chain gate
  assert.equal(C.research(s, 'survival1'), false);    // needs lab
  assert.equal(C.launchArk(s), false);
  assert.equal(s.won, false);
});

ok('building cost grows with count', () => {
  const s = C.newState(0);
  const first = C.buildingCost(s, 'miner').scrap;
  s.buildings.miner = 5;
  assert.ok(C.buildingCost(s, 'miner').scrap > first);
});

ok('exploration events: injected RNG is deterministic, all 6 types exist', () => {
  const types = new Set();
  C.ZONES.forEach((z) => z.events.forEach((e) => types.add(e.type)));
  assert.deepEqual([...types].sort(),
    ['damage', 'environment', 'resource', 'ruins', 'survivor', 'tech']);
  const run = () => { const s = rich(); C.explore(s, 'dock', 0, () => 0); return s.lastEvent.eventId; };
  assert.equal(run(), run());
  const s = rich(); C.explore(s, 'dock', 0, () => 0.999);
  assert.ok(s.lastEvent && s.lastEvent.type);
});

ok('once-only event rewards cannot be farmed repeatedly', () => {
  const s = rich(); s.explored.dock = 1;
  // Force the survivor event (once) via a rigged pool roll sequence:
  // first wasteland explore with rng landing in survivor band, then again.
  const zone = C.ZONES.find((z) => z.id === 'wasteland');
  const total = zone.events.reduce((a, e) => a + e.weight, 0);
  let acc = 0, survivorRoll = 0;
  for (const e of zone.events) { if (e.id === 'ev_survivor') { survivorRoll = (acc + 1) / total; break; } acc += e.weight; }
  const crewBefore = s.crew;
  assert.equal(C.explore(s, 'wasteland', 0, () => survivorRoll), true);
  assert.equal(s.crew, crewBefore + 1);
  assert.equal(s.eventsSeen.ev_survivor, true);
  // Same roll again: survivor is out of the pool, crew must not grow.
  assert.equal(C.explore(s, 'wasteland', 61000, () => survivorRoll), true);
  assert.equal(s.crew, crewBefore + 1);
  assert.notEqual(s.lastEvent.eventId, 'ev_survivor');
});

ok('damage event faults a facility; repair restores it', () => {
  const s = rich(); s.explored.dock = 1; s.buildings.miner = 2;
  const zone = C.ZONES.find((z) => z.id === 'wasteland');
  const total = zone.events.reduce((a, e) => a + e.weight, 0);
  let acc = 0, dmgRoll = 0;
  for (const e of zone.events) { if (e.id === 'ev_damage') { dmgRoll = (acc + 1) / total; break; } acc += e.weight; }
  const seq = [dmgRoll, 0]; // event roll, then fault target roll
  C.explore(s, 'wasteland', 0, () => seq.shift());
  assert.equal(s.lastEvent.type, 'damage');
  const faulted = Object.keys(s.faults).filter((k) => s.faults[k] > 0);
  assert.equal(faulted.length, 1);
  assert.ok(C.effectiveCount(s, faulted[0]) < s.buildings[faulted[0]]);
  assert.equal(C.repairFault(s, faulted[0]), true);
  assert.equal(s.faults[faulted[0]], 0);
});

ok('tech tree: 3 branches, prerequisites, real effects', () => {
  assert.deepEqual([...new Set(C.TECHS.map((t) => t.branch))].sort(),
    ['energy', 'industrial', 'survival']);
  const s = rich(); s.buildings.lab = 1; s.buildings.miner = 2; s.buildings.farm = 2;
  const scrapBefore = C.rates(s).scrap, foodBefore = C.rates(s).food;
  assert.equal(C.research(s, 'industrial2'), false); // chain locked
  assert.equal(C.research(s, 'industrial1'), true);
  assert.ok(C.rates(s).scrap > scrapBefore);
  assert.equal(C.research(s, 'survival1'), true);
  assert.ok(C.rates(s).food > foodBefore);
  assert.equal(C.research(s, 'energy1'), true);
  assert.ok(C.energyInfo(s).production > 2); // solar 1 x1.5
  assert.equal(C.research(s, 'energy1'), false); // already researched
});

ok('crises: food shortage weakens scavenge, never soft-locks', () => {
  const s = C.newState(0); s.resources.food = 0;
  const ids = C.crisisStatus(s).map((c) => c.id);
  assert.ok(ids.includes('food-shortage'));
  const gain = C.scavenge(s);
  assert.ok(gain > 0 && gain < C.BALANCE.scavengeAmount);
  // Production still runs so the player can recover:
  s.buildings.miner = 1; const before = s.resources.scrap;
  C.tick(s, 10); assert.ok(s.resources.scrap > before);
});

ok('crises: energy outage + storm warning/active with recovery text', () => {
  const s = C.newState(0); s.buildings.miner = 5; s.energy.stored = 0;
  let st = C.crisisStatus(s);
  assert.ok(st.some((c) => c.id === 'energy-outage' && c.recovery));
  s.buildings.miner = 0; s.crises.nextStormAt = s.playTimeSec + 60;
  st = C.crisisStatus(s);
  assert.ok(st.some((c) => c.id === 'dust-storm-warning'));
  s.crises.stormUntil = s.playTimeSec + 100;
  st = C.crisisStatus(s);
  assert.ok(st.some((c) => c.id === 'dust-storm' && c.level === 'active'));
  const prodStorm = C.energyInfo(s).production;
  s.crises.stormUntil = 0;
  assert.ok(C.energyInfo(s).production > prodStorm); // solar halved in storm
});

ok('ark four stages in order, then engine launch wins', () => {
  const s = rich();
  s.explored = { dock: 1, reactor: 1, ruins: 1, comms: 1, bridge: 1, ark: 1 };
  s.buildings = { solar: 10, miner: 5, farm: 3, lab: 5, battery: 0, engine: 0 };
  s.tech = { energy1: true, energy2: true, energy3: true, industrial1: true,
    industrial2: true, survival1: true, survival2: true };
  s.questsDone = { q3: true, q_tech: true, q_ark_all: true };
  assert.equal(C.repairArk(s, 'navigation'), false); // power first
  for (const id of ['power', 'navigation', 'lifeSupport', 'launchReady'])
    assert.equal(C.repairArk(s, id), true, id);
  assert.equal(C.launchArk(s), false); // engine not built yet
  assert.equal(C.build(s, 'engine'), true);
  assert.equal(s.won, true);
  assert.equal(C.build(s, 'engine'), false); // maxCount 1
});

ok('save v10 round-trip keeps tech/ark/faults/events; v8 migrates', () => {
  const s = rich(); s.tech.industrial1 = true; s.ark.power = true;
  s.faults.miner = 1; s.buildings.miner = 3; s.eventsSeen.ev_survivor = true;
  s.crew = 2; s.playTimeSec = 1234;
  const back = C.deserialize(C.serialize(s), 0);
  assert.equal(back.saveVersion, 10);
  assert.equal(back.tech.industrial1, true);
  assert.equal(back.ark.power, true);
  assert.equal(back.faults.miner, 1);
  assert.equal(back.eventsSeen.ev_survivor, true);
  assert.equal(back.crew, 2);
  const v8 = JSON.stringify({ saveVersion: 8, resources: { scrap: 77, food: 5, data: 3 },
    buildings: { solar: 2, miner: 1, farm: 0, lab: 0, engine: 0 },
    energy: { stored: 10, capacity: 100 }, explored: { dock: 1 },
    questsDone: { q1: true }, clicks: 4, startedAt: 0, lastTick: 0, won: false });
  const r = C.parseSave(v8, 0);
  assert.equal(r.ok, true); assert.equal(r.migratedFrom, 8);
  assert.equal(r.state.saveVersion, 10);
  assert.equal(r.state.resources.scrap, 77);
  assert.deepEqual(r.state.tech, {}); assert.deepEqual(r.state.ark, {});
});

ok('simulation: balanced bot finishes within 4-6h, no soft-lock', () => {
  const { simulate } = require('../scripts/simulate.js');
  const r = simulate({});
  assert.equal(r.won, true, JSON.stringify(r));
  assert.ok(r.hours >= 4 && r.hours <= 6, 'hours=' + r.hours);
  const nc = simulate({ clicksPerSec: 0 });
  assert.equal(nc.won, true, JSON.stringify(nc));
});

ok('frozen builds untouched (static md5 check)', () => {
  const md5 = (p) => crypto.createHash('md5')
    .update(fs.readFileSync(path.join(__dirname, '..', p))).digest('hex');
  assert.equal(md5('build/demo-0.7.html'), '19438a81c92870e8f664af21f47fff26');
  assert.equal(md5('build/demo-0.8.html'), 'c9d7e98ee3c0b45007e4b074f23a08f6');
});

console.log(`\n${n} tests passed`);
