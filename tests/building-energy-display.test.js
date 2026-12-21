'use strict';
/* Regression: Demo 0.8 building cards must display energyProduction /
   energyConsumption (balance.json fields), never the removed 0.7 `energy`
   field (which rendered "能源 undefined"). Also guards build/ sync. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../src/game-core.js');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };

ok('every building shows its production/consumption, no undefined', () => {
  for (const id in C.BUILDINGS) {
    const b = C.BUILDINGS[id];
    const text = C.buildingEnergyText(b);
    assert.ok(!/undefined|NaN/.test(text), id + ': ' + text);
    if (b.energyProduction > 0) assert.ok(text.includes('产能 +' + b.energyProduction + '/s'), id + ': ' + text);
    if (b.energyConsumption > 0) assert.ok(text.includes('耗能 -' + b.energyConsumption + '/s'), id + ': ' + text);
    if (!b.energyProduction && !b.energyConsumption && !b.storageCapacity) assert.equal(text, '能源 0/s', id);
    if (b.storageCapacity) assert.ok(text.includes('储能 +' + b.storageCapacity), id + ': ' + text);
  }
  assert.equal(C.buildingEnergyText(C.BUILDINGS.solar), '产能 +2/s');
  assert.equal(C.buildingEnergyText(C.BUILDINGS.miner), '耗能 -1/s');
  assert.equal(C.buildingEnergyText(C.BUILDINGS.engine), '耗能 -5/s');
});

ok('combined production + consumption + storage building', () => {
  assert.equal(
    C.buildingEnergyText({ energyProduction: 3, energyConsumption: 1, storageCapacity: 50 }),
    '产能 +3/s · 耗能 -1/s · 储能 +50');
  assert.equal(C.buildingEnergyText({}), '能源 0/s');
  assert.equal(C.buildingEnergyText(null), '能源 0/s');
});

ok('UI source has no legacy building-config field references', () => {
  const main = read('src/main.js');
  assert.ok(!/\bb\.energy\b/.test(main), 'src/main.js still reads b.energy');
  assert.ok(!/\.check\b/.test(main), 'src/main.js still reads legacy quest .check');
  assert.ok(main.includes('C.buildingEnergyText(b)'), 'building card must use buildingEnergyText');
});

ok('build/demo-1.0.1.html and build/index.html are in sync with src/', () => {
  let expected = read('src/index.html');
  expected = expected.replace('<link rel="stylesheet" href="style.css">',
    '<style>\n' + read('src/style.css') + '\n</style>');
  expected = expected.replace(
    '<script src="balance.js"></script><script src="game-core.js"></script><script src="main.js"></script>',
    '<script>\n' + read('src/balance.js') + '\n</script>\n<script>\n' + read('src/game-core.js') +
    '\n</script>\n<script>\n' + read('src/main.js') + '\n</script>');
  for (const f of ['build/demo-1.0.1.html', 'build/index.html']) {
    const built = read(f);
    assert.equal(built, expected, f + ' out of sync with src/ (run npm run build:demo)');
    assert.ok(!/\bb\.energy\b/.test(built), f + ' still reads b.energy');
    assert.ok(built.includes('buildingEnergyText'), f + ' missing buildingEnergyText');
  }
});

console.log(`\n${n} tests passed`);
