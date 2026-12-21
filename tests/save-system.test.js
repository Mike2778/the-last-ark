'use strict';
const assert = require('node:assert');
const C = require('../src/game-core.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };

const v7 = JSON.stringify({ version: 7, resources: { scrap: 50, food: 20, data: 5 },
  buildings: { solar: 2, miner: 1, farm: 0, lab: 0, engine: 0 },
  explored: { dock: true }, questsDone: { q1: true }, clicks: 9,
  startedAt: 0, lastTick: 0, won: false });

ok('new state carries saveVersion 10', () => {
  const s = C.newState(0); assert.equal(s.saveVersion, 10); assert.equal(s.version, 10);
  assert.deepEqual(s.energy, { stored: 0, capacity: 100 });
});
ok('v7 save migrates to v10 without losing progress', () => {
  const r = C.parseSave(v7, 0);
  assert.equal(r.ok, true); assert.equal(r.migratedFrom, 7);
  assert.equal(r.state.saveVersion, 10);
  assert.equal(r.state.resources.scrap, 50);
  assert.equal(r.state.buildings.solar, 2);
  assert.equal(r.state.explored.dock, 1); // boolean -> count
  assert.equal(r.state.questsDone.q1, true);
  assert.equal(r.state.energy.capacity, 100);
});
ok('migration does not mutate input / clamps negatives', () => {
  const raw = JSON.parse(v7); raw.resources.scrap = -99; raw.buildings.miner = -3;
  const s = C.migrateSave(raw, 0);
  assert.equal(s.resources.scrap, 0); assert.equal(s.buildings.miner, 0);
  assert.equal(raw.resources.scrap, -99);
});
ok('unsupported versions rejected (too old / future)', () => {
  assert.equal(C.parseSave('{"version":1,"resources":{},"buildings":{}}').ok, false);
  assert.equal(C.parseSave('{"saveVersion":99,"resources":{},"buildings":{}}').ok, false);
  assert.equal(C.deserialize('{bad json'), null);
});
ok('corrupt primary recovers from backup', () => {
  const good = C.serialize(Object.assign(C.newState(0), { clicks: 42 }));
  const r = C.recoverSave('{corrupt!!!', good, 0);
  assert.equal(r.source, 'backup'); assert.equal(r.state.clicks, 42); assert.ok(r.error);
});
ok('both corrupt -> fresh state, no throw', () => {
  const r = C.recoverSave('nope', null, 0);
  assert.equal(r.source, 'new'); assert.equal(r.state.saveVersion, 10);
});
ok('offline boundary: 0s, negative clock, exactly 8h, beyond 8h', () => {
  const base = () => { const s = C.newState(0); s.buildings.miner = 1; s.lastTick = 1000; return C.serialize(s); };
  assert.equal(C.deserialize(base(), 1000).resources.scrap, 0);
  assert.equal(C.deserialize(base(), 0).resources.scrap, 0); // clock went backwards
  assert.equal(C.deserialize(base(), 1000 + 8 * 3600 * 1000).resources.scrap, 0.5 * 8 * 3600);
  assert.equal(C.deserialize(base(), 1000 + 100 * 3600 * 1000).resources.scrap, 0.5 * 8 * 3600);
});
console.log(`\n${n} tests passed`);
