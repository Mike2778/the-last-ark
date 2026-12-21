'use strict';
const assert = require('node:assert');
const C = require('../src/game-core.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };
const mk = (buildings, stored) => { const s = C.newState(0); Object.assign(s.buildings, buildings); s.energy.stored = stored || 0; return s; };

ok('production/consumption/net separated', () => {
  const e = C.energyInfo(mk({ solar: 2, miner: 1, lab: 1 }));
  assert.equal(e.production, 4); assert.equal(e.consumption, 3); assert.equal(e.net, 1);
});
ok('surplus charges storage, capped at capacity', () => {
  const s = mk({ solar: 1 }, 95); C.tick(s, 100); // +2/s
  assert.equal(s.energy.stored, s.energy.capacity); // 100, not 295
  assert.ok(s.energy.stored <= C.energyInfo(s).capacity);
});
ok('deficit drains storage first, production continues while stored > 0', () => {
  const s = mk({ solar: 1, miner: 5 }, 30); // net -3, powered 10s
  C.tick(s, 10);
  assert.equal(s.energy.stored, 0);
  assert.equal(s.resources.scrap, 5 * 0.5 * 10);
});
ok('storage empty + deficit = halt, energy/resources never negative', () => {
  const s = mk({ solar: 1, miner: 5, farm: 3 }, 0);
  C.tick(s, 10000);
  assert.equal(s.energy.stored, 0);
  assert.equal(s.resources.scrap, 0); assert.equal(s.resources.food, 10);
});
ok('partial powered period in long tick (analytic, not whole-period ratio)', () => {
  const s = mk({ solar: 0, miner: 1 }, 10); // net -1, powered exactly 10s of 100s
  C.tick(s, 100);
  assert.equal(s.resources.scrap, 0.5 * 10);
  assert.equal(s.energy.stored, 0);
});
ok('offline with deficit only gains for stored-energy duration', () => {
  const s = mk({ solar: 0, miner: 1 }, 90); s.lastTick = 0; // 90s of stored power (capacity 100)
  const back = C.deserialize(C.serialize(s), 8 * 3600 * 1000);
  assert.equal(back.resources.scrap, 0.5 * 90);
  assert.equal(back.energy.stored, 0);
});
ok('invalid dt is a no-op', () => {
  const s = mk({ solar: 1, miner: 1 }, 5);
  for (const dt of [0, -5, NaN, Infinity]) C.tick(s, dt);
  assert.equal(s.energy.stored, 5); assert.equal(s.resources.scrap, 0);
});
console.log(`\n${n} tests passed`);
