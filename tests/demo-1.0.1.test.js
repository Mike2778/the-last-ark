'use strict';
/* Demo 1.0.1 acceptance fixes. Real core-logic tests except the
   static source checks and frozen-build md5 check at the end. */
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../src/game-core.js');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };

ok('emergency harvest has a cooldown (no battery-to-food spam)', () => {
  const s = C.newState(0);
  s.buildings.farm = 1; s.buildings.battery = 10; s.energy.stored = 1100;
  assert.equal(C.crisisAction(s, 'emergency-harvest').ok, true);
  const again = C.crisisAction(s, 'emergency-harvest');
  assert.equal(again.ok, false); assert.equal(again.reason, 'cooldown');
  assert.ok(again.readyInSec > 0 && again.readyInSec <= 300);
  let clicks = 1;
  for (let i = 0; i < 50; i++) if (C.crisisAction(s, 'emergency-harvest').ok) clicks++;
  assert.equal(clicks, 1, 'spam clicks must not convert the whole battery');
  s.playTimeSec += 300;
  assert.equal(C.crisisAction(s, 'emergency-harvest').ok, true, 'ready after cooldown');
});

ok('emergency harvest clamps stored to real capacity', () => {
  const s = C.newState(0);
  s.buildings.farm = 1; s.energy.stored = 99999; // tampered / stale
  assert.equal(C.crisisAction(s, 'emergency-harvest').ok, true);
  assert.equal(s.energy.stored, 50, 'capacity 100 - cost 50, not 99999 - 50');
});

ok('single tick jump capped at offline limit (sleep/background)', () => {
  const s = C.newState(0);
  s.buildings.solar = 10; s.buildings.miner = 10;
  C.tick(s, 24 * 3600);
  assert.equal(s.playTimeSec, 8 * 3600);
  assert.equal(s.resources.scrap, 10 * 0.5 * 8 * 3600);
});

ok('migrate sanitizes unknown zones/quests/story, caps crew + stored', () => {
  const raw = JSON.stringify({ saveVersion: 10,
    resources: { scrap: 1, food: 1, data: 1 }, buildings: { solar: 1 },
    energy: { stored: 99999, capacity: 99999 },
    explored: { nope: 5, dock: 2 }, questsDone: { nope: true, q1: true },
    crew: 999, story: { st_crash: 'bogus' }, crises: { harvestReadyAt: 123 } });
  const r = C.parseSave(raw, 0);
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.explored, { dock: 2 });
  assert.deepEqual(r.state.questsDone, { q1: true });
  assert.equal(r.state.crew, 10);
  assert.deepEqual(r.state.story, {});
  assert.equal(r.state.energy.stored, 100);
  assert.equal(r.state.crises.harvestReadyAt, 123);
});

ok('rich fresh state cannot bypass gates (build/explore/tech/ark)', () => {
  const s = C.newState(0);
  s.resources = { scrap: 1e9, food: 1e9, data: 1e9 };
  assert.equal(C.build(s, 'engine'), false);
  assert.equal(C.explore(s, 'ark', 0), false);
  assert.equal(C.research(s, 'survival4'), false);
  assert.equal(C.repairArk(s, 'launchReady'), false);
  assert.equal(s.won, false);
});

ok('repeatable exploration EV decays below cost (no infinite farm)', () => {
  for (const z of C.ZONES.filter((x) => x.repeatable)) {
    const pool = z.events.filter((e) => !e.once);
    const tot = pool.reduce((a, e) => a + e.weight, 0);
    const evFood = pool.reduce((a, e) => a + e.weight / tot *
      (((e.reward || {}).food || 0) - ((e.loss || {}).food || 0)), 0);
    const scaleAt50 = 1 / (1 + 50 * z.diminishing);
    const netFood = -z.cost.food + scaleAt50 * (((z.reward || {}).food || 0) + evFood);
    assert.ok(netFood < 0, z.id + ' net food at 50 completions: ' + netFood);
  }
});

ok('no dead end: broke + foodless + faulted can always scavenge back', () => {
  const s = C.newState(0);
  s.resources = { scrap: 0, food: 0, data: 0 };
  s.faults.solar = 1;
  for (let i = 0; i < 100; i++) C.scavenge(s);
  assert.ok(s.resources.scrap >= 50, 'scrap to repair solar: ' + s.resources.scrap);
  assert.equal(C.repairFault(s, 'solar'), true);
});

ok('story modifiers exported for UI effect preview', () => {
  assert.ok(C.STORY_MODS && C.STORY_MODS.medic.foodUse === 0.9);
  for (const ch of C.STORY) for (const c of ch.choices)
    if (c.effect.flag && c.effect.flag !== 'ally' && c.effect.flag !== 'beacon' &&
        c.effect.flag !== 'together' && c.effect.flag !== 'secret')
      assert.ok(C.STORY_MODS[c.effect.flag], ch.id + '/' + c.id + ' flag has modifier');
});

ok('static: map select-not-explore, safe storage, viewport zoom allowed', () => {
  const root = path.join(__dirname, '..');
  const main = fs.readFileSync(path.join(root, 'src/main.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  assert.ok(main.includes('data-map-zone'), 'map cells must select, not explore');
  assert.ok(/dataset\.mapZone\) selectedZone/.test(main),
    'map cell click must only select, not explore');
  assert.ok(main.includes('catch (e)'), 'storage access must be guarded');
  assert.ok(!index.includes('user-scalable=no'), 'pinch zoom must not be disabled');
  assert.ok(index.includes('Demo 1.0.1'));
});

ok('frozen builds untouched incl. 1.0 (static md5 check)', () => {
  const md5 = (p) => crypto.createHash('md5')
    .update(fs.readFileSync(path.join(__dirname, '..', p))).digest('hex');
  assert.equal(md5('build/demo-0.7.html'), '19438a81c92870e8f664af21f47fff26');
  assert.equal(md5('build/demo-0.8.html'), 'c9d7e98ee3c0b45007e4b074f23a08f6');
  assert.equal(md5('build/demo-0.9.html'), '58daa6ff556e5ffbfd94a2d99a883403');
  assert.equal(md5('build/demo-1.0.html'), '708255a569717ac148e8f1eeb3bfca6b');
});

console.log(`\n${n} tests passed`);
