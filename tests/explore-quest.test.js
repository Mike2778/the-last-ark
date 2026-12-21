'use strict';
const assert = require('node:assert');
const C = require('../src/game-core.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };

ok('zone prerequisite chain locks later zones', () => {
  const s = C.newState(0); s.resources.food = 999;
  assert.equal(C.zoneAvailable(s, 'reactor').reason, 'locked');
  assert.equal(C.explore(s, 'reactor'), false);
  assert.equal(C.explore(s, 'dock'), true);
  assert.equal(C.zoneAvailable(s, 'reactor').ok, true);
});
ok('quest prerequisites: q2 cannot claim before its chain (1.0 chain)', () => {
  const s = C.newState(0); s.buildings.miner = 1; // q2 condition met, chain not
  assert.deepEqual(C.claimQuests(s), []);
  s.resources.scrap = 30; s.clicks = 40; s.explored.dock = 1;
  assert.deepEqual(C.claimQuests(s), ['q1', 'q_scavenge', 'q_dock', 'q2']); // chain resolves in one pass
});
ok('condition DSL types', () => {
  const s = C.newState(0); s.clicks = 5; s.explored.dock = 2;
  assert.equal(C.checkCondition(s, { type: 'clicks', gte: 5 }), true);
  assert.equal(C.checkCondition(s, { type: 'explored', zone: 'dock', gte: 3 }), false);
  assert.equal(C.checkCondition(s, { type: 'nope', gte: 0 }), false);
});
ok('repeatable + cooldown + maxCompletions structure works', () => {
  const z = C.ZONES.find((x) => x.id === 'dock');
  const backup = { ...z };
  Object.assign(z, { repeatable: true, maxCompletions: 2, cooldownSec: 60 });
  try {
    const s = C.newState(0);
    assert.equal(C.explore(s, 'dock', 0), true);
    assert.equal(C.zoneAvailable(s, 'dock', 1000).reason, 'cooldown');
    assert.equal(C.explore(s, 'dock', 61000), true);
    assert.equal(C.zoneAvailable(s, 'dock', 999999).reason, 'completed');
    assert.equal(s.explored.dock, 2);
  } finally { Object.assign(z, backup); }
});
ok('balance data carries extensible fields', () => {
  for (const z of C.ZONES) for (const k of ['requires', 'repeatable', 'maxCompletions', 'cooldownSec', 'events'])
    assert.ok(k in z, z.id + '.' + k);
  for (const q of C.QUESTS) { assert.ok(Array.isArray(q.requires)); assert.ok(q.condition.type); }
});
console.log(`\n${n} tests passed`);
