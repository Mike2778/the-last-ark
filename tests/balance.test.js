'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const C = require('../src/game-core.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };

ok('balance.json is valid and complete', () => {
  const b = JSON.parse(fs.readFileSync(__dirname + '/../src/balance.json', 'utf8'));
  for (const k of ['starting', 'energy', 'offlineCapHours', 'buildings', 'zones']) assert.ok(b[k] !== undefined, k);
  for (const id in b.buildings) {
    assert.ok(b.buildings[id].cost, id + ' cost');
    assert.equal(typeof b.buildings[id].energyProduction, 'number', id);
    assert.equal(typeof b.buildings[id].energyConsumption, 'number', id);
  }
});
ok('generated balance.js in sync with balance.json', () => {
  const js = fs.readFileSync(__dirname + '/../src/balance.js', 'utf8');
  const json = JSON.parse(fs.readFileSync(__dirname + '/../src/balance.json', 'utf8'));
  const embedded = JSON.parse(js.slice(js.indexOf('ArkBalance = ') + 13, js.lastIndexOf('; }')));
  assert.deepEqual(embedded, json);
});
ok('core actually reads balance values', () => {
  assert.equal(C.BUILDINGS.miner.cost.scrap, C.BALANCE.buildings.miner.cost.scrap);
  assert.equal(C.newState(0).resources.food, C.BALANCE.starting.resources.food);
  assert.equal(C.ZONES.length, C.BALANCE.zones.length);
});
console.log(`\n${n} tests passed`);
