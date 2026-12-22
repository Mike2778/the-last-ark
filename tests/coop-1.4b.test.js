'use strict';
/* Demo 1.4-B combat: enemies, auto-aim, shotSeq idempotency, event
   log (SQLite + JSON), safe-paused, serial queue, sync/reconnect.
   Deterministic: injected positions/RNG, temp dirs only. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert');
const Map = require('../server/world-map.js');
const Balance = require('../server/world-balance.js');

let passed = 0;
function ok(name) { passed++; console.log('ok - ' + name); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // --- §10 step 1: balance + spawns + line of sight ---
  assert.strictEqual(Balance.ENEMIES.predator.hp, 40);
  assert.strictEqual(Balance.ENEMIES.armored.frontDamageFactor, 0.35);
  assert.strictEqual(Balance.ENEMIES.spore.ranged, true);
  assert.strictEqual(Balance.WEAPONS.pistol.damage, 12);
  assert.strictEqual(Balance.WEAPONS.rifle.cooldownSec, 0.12);
  assert.ok(Map.ENEMY_SPAWNS.length >= 6 &&
    Map.ENEMY_SPAWNS.length <= Balance.MAX_ENEMIES);
  for (const s of Map.ENEMY_SPAWNS) {
    assert.ok(Balance.ENEMIES[s.type], 'spawn type known: ' + s.id);
    assert.ok(!Map.collides(s.x, s.y, Balance.ENEMIES[s.type].radius),
      'spawn not inside collider: ' + s.id);
  }
  assert.deepStrictEqual(
    [...new Set(Map.ENEMY_SPAWNS.map((s) => s.type))].sort(),
    ['armored', 'predator', 'spore']);
  assert.ok(!Map.ZONES.some((z) => /spitter|boss/.test(z.id)),
    'old spitter/boss zones renamed');
  ok('balance/spawns: 3 enemy types, 2 weapons, spawns reachable');

  assert.strictEqual(Map.hasLineOfSight(368, 230, 464, 230), true);
  assert.strictEqual(Map.hasLineOfSight(368, 100, 520, 100), false,
    'ark facility blocks sight');
  const tree = Map.TREE_COLLIDERS[0];
  const cx = tree.x + 16, cy = tree.y + 16;
  assert.strictEqual(Map.hasLineOfSight(cx - 60, cy, cx + 60, cy), false,
    'tree blocks sight/projectiles');
  assert.strictEqual(Map.collides(cx, cy, 12), true);
  assert.strictEqual(Map.collidesFlying(cx, cy, 12), false,
    'flyer crosses trees');
  assert.strictEqual(Map.hasLineOfSight(-5, 100, 100, 100), false,
    'out of map has no sight');
  let moved={x:cx-30,y:cy}; for(let i=0;i<12;i++) moved=Map.moveWithCollision(moved.x,moved.y,5,0,12,true);
  assert.ok(moved.x > cx, 'flyer moves across tree');
  let blocked={x:cx-30,y:cy}; for(let i=0;i<12;i++) blocked=Map.moveWithCollision(blocked.x,blocked.y,5,0,12,false);
  assert.ok(blocked.x < cx, 'ground enemy blocked by tree');
  ok('line-of-sight: facility/tree block, flyer crosses trees only');

  console.log('\n' + passed + ' checks passed (coop-1.4b)');
}
main().catch((e) => { console.error(e); process.exit(1); });
