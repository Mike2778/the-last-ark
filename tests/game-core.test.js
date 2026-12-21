'use strict';
const assert = require('node:assert');
const C = require('../src/game-core.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };

ok('new state defaults', () => { const s = C.newState(0); assert.equal(s.resources.food, 10); assert.equal(C.energyBalance(s), 2); });
ok('production ticks', () => { const s = C.newState(0); s.buildings.miner = 2; C.tick(s, 10); assert.equal(s.resources.scrap, 10); });
ok('energy deficit halts production (no negative)', () => { const s = C.newState(0); s.buildings.miner = 5; assert.ok(C.energyBalance(s) < 0); C.tick(s, 100); assert.equal(s.resources.scrap, 0); });
ok('build pays cost / rejects unaffordable', () => { const s = C.newState(0); assert.equal(C.build(s, 'miner'), false); s.resources.scrap = 15; assert.equal(C.build(s, 'miner'), true); assert.equal(s.resources.scrap, 0); });
ok('explore once only, costs food', () => { const s = C.newState(0); assert.equal(C.explore(s, 'dock'), true); assert.equal(s.resources.scrap, 20); assert.equal(C.explore(s, 'dock'), false); assert.equal(C.explore(s, 'bridge'), false); });
ok('quests claim once', () => { const s = C.newState(0); s.resources.scrap = 30; assert.deepEqual(C.claimQuests(s), ['q1']); assert.deepEqual(C.claimQuests(s), []); });
ok('save round-trip + offline capped 8h', () => {
  const s = C.newState(0); s.buildings.miner = 1; s.lastTick = 0;
  const back = C.deserialize(C.serialize(s), 100 * 3600 * 1000);
  assert.equal(back.resources.scrap, 0.5 * 8 * 3600);
});
ok('corrupt / old-version save rejected', () => { assert.equal(C.deserialize('{bad'), null); assert.equal(C.deserialize('{"version":1}'), null); });
ok('engine locked until ark repaired (no bypass)', () => { const s = C.newState(0); s.resources.scrap = 999999; s.resources.data = 999999; assert.equal(C.build(s, 'engine'), false); assert.equal(s.won, false); });
console.log(`\n${n} tests passed`);
