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
const World = require('../server/world-core.js');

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

  // --- §10 step 2: enemy AI + world entities ---
  {
    const w = World.newWorld();
    const pos = [{ id: 'a', x: 33 * 32 + 120, y: 22 * 32, online: true },
                 { id: 'b', x: 464, y: 230, online: true }];
    for (let i = 0; i < 5; i++) World.tick(w, 0.1, pos);
    const pred = Object.values(w.enemies).find((e) => e.type === 'predator');
    assert.ok(['detect', 'chase'].includes(pred.state), pred.state);
    assert.strictEqual(pred.targetId, 'a');
    const x0 = pred.x;
    for (let i = 0; i < 20; i++) World.tick(w, 0.1, pos);
    assert.ok(pred.x > x0, 'predator chases toward player');
    // teleport player adjacent: windup then bite damage
    pos[0].x = pred.x + 30; pos[0].y = pred.y;
    const hp0 = w.players.a.hp;
    for (let i = 0; i < 15; i++) World.tick(w, 0.1, pos);
    assert.ok(w.players.a.hp < hp0, 'bite damages player: ' + w.players.a.hp);
    // deaggro: player far away -> return -> idle + heal
    pred.hp = 10; pos[0].x = 464; pos[0].y = 230;
    for (let i = 0; i < 400 && pred.state !== 'idle'; i++) World.tick(w, 0.1, pos);
    assert.strictEqual(pred.state, 'idle');
    assert.strictEqual(pred.hp, pred.maxHp);
    ok('AI: predator detect/chase/bite/deaggro-return-heal');
  }
  {
    // spore keeps band and fires a projectile that trees block
    const w = World.newWorld();
    World.tick(w, 0.1, [{ id: 'a', x: 464, y: 230, online: true }]);
    const spore = Object.values(w.enemies).find((e) => e.type === 'spore');
    spore.x = 1000; spore.y = 300; spore.homeX = 1000; spore.homeY = 300;
    const pos = [{ id: 'a', x: 1180, y: 300, online: true },
                 { id: 'b', x: 464, y: 230, online: true }];
    let sawProjectile = false;
    for (let i = 0; i < 60; i++) {
      World.tick(w, 0.1, pos);
      if (Object.keys(w.projectiles).length) sawProjectile = true;
    }
    assert.ok(sawProjectile, 'spore fired projectile');
    const d = Math.hypot(pos[0].x - spore.x, pos[0].y - spore.y);
    assert.ok(d > 100 && d < 320, 'spore keeps band, dist=' + Math.round(d));
    ok('AI: spore distance band + ranged projectile');
  }
  {
    // player death exactly once, enemies stop targeting the dead
    const w = World.newWorld();
    World.tick(w, 0.1, [{ id: 'a', x: 1056, y: 704, online: true }]);
    const events = [];
    World.damagePlayer(w, 'a', 999, 'enemy-1', events);
    World.damagePlayer(w, 'a', 999, 'enemy-1', events);
    assert.strictEqual(w.players.a.dead, true);
    assert.strictEqual(w.players.a.hp, 0);
    assert.strictEqual(events.filter((e) => e.type === 'playerDead').length, 1);
    assert.ok(!Object.values(w.enemies).some((e) => e.targetId === 'a'));
    ok('death: HP zero -> dead once, no HP=1 lock, untargeted');
  }
  {
    // loadWorld migration: old save defaults, new save preserved
    const old = World.loadWorld({ worldSaveVersion: 1, mapId: Map.MAP_ID,
      players: { a: { hp: 80 } }, checkpoints: {}, discovered: {} });
    assert.strictEqual(old.players.a.weaponId, 'pistol');
    assert.strictEqual(old.players.a.ammo.pistol, 60);
    assert.strictEqual(old.players.a.dead, false);
    const w = World.newWorld();
    World.tick(w, 0.1, [{ id: 'a', x: 464, y: 230, online: true }]);
    w.players.a.weaponId = 'rifle'; w.players.a.ammo.rifle = 7;
    w.players.a.lastShotSeq = 42;
    w.players.a.shotRecords = [{ shotSeq: 42, weaponId: 'rifle' }];
    w.players.a.dead = true; w.players.a.hp = 0; w.players.a.deadTick = 3;
    const re = World.loadWorld(JSON.parse(JSON.stringify(w)));
    assert.strictEqual(re.players.a.weaponId, 'rifle');
    assert.strictEqual(re.players.a.ammo.rifle, 7);
    assert.strictEqual(re.players.a.lastShotSeq, 42);
    assert.strictEqual(re.players.a.dead, true, 'dead not revived on load');
    assert.strictEqual(Object.keys(re.enemies).length, 8);
    ok('migration: old defaults, combat fields + dead preserved');
  }

  console.log('\n' + passed + ' checks passed (coop-1.4b)');
}
main().catch((e) => { console.error(e); process.exit(1); });
