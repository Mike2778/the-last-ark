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
const Combat = require('../server/combat.js');
const Scene = require('../server/scene.js');
const { openStore } = require('../server/store.js');
const { RoomManager } = require('../server/rooms.js');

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

  // --- §10 step 3: auto-aim + fire settlement ---
  function combatWorld() {
    const w = World.newWorld();
    World.tick(w, 0.1, [{ id: 'a', x: 464, y: 230, online: true },
                        { id: 'b', x: 500, y: 230, online: true }]);
    // isolate: park all enemies far away, place one predator near a
    for (const e of Object.values(w.enemies)) { e.x = 1400; e.y = 1000; }
    const pred = Object.values(w.enemies).find((e) => e.type === 'predator');
    pred.x = 600; pred.y = 230; pred.state = 'idle';
    return { w, pred, posA: { id: 'a', x: 464, y: 230, online: true } };
  }
  {
    const { w, pred, posA } = combatWorld();
    Combat.refreshLocks(w, [posA]);
    assert.strictEqual(w.players.a.lockEnemyId, pred.id);
    const ammo0 = w.players.a.ammo.pistol;
    let r = Combat.settleFire(w, 'a', { shotSeq: 1, weaponId: 'pistol' }, posA, () => 0.5);
    assert.strictEqual(r.ok, true);
    assert.strictEqual(w.players.a.ammo.pistol, ammo0 - 1);
    assert.strictEqual(pred.hp, 28);
    // duplicate replay: no double damage/ammo
    r = Combat.settleFire(w, 'a', { shotSeq: 1, weaponId: 'pistol' }, posA, () => 0.5);
    assert.strictEqual(r.duplicate, true);
    assert.strictEqual(pred.hp, 28);
    // gap rejected, not consumed; cooldown temporary reject same seq
    r = Combat.settleFire(w, 'a', { shotSeq: 3, weaponId: 'pistol' }, posA, () => 0.5);
    assert.strictEqual(r.reason, 'shot-seq-gap');
    r = Combat.settleFire(w, 'a', { shotSeq: 2, weaponId: 'pistol' }, posA, () => 0.5);
    assert.strictEqual(r.reason, 'cooldown');
    assert.strictEqual(w.players.a.lastShotSeq, 1);
    w.timeSec += 1;
    r = Combat.settleFire(w, 'a', { shotSeq: 2, weaponId: 'pistol' }, posA, () => 0.5);
    assert.strictEqual(r.ok, true, 'same seq succeeds after cooldown');
    ok('fire: lock/hit/ammo, duplicate replay, gap+cooldown seq rules');
  }
  {
    const { w, pred, posA } = combatWorld();
    pred.hp = 10;
    const r = Combat.settleFire(w, 'a', { shotSeq: 1, weaponId: 'pistol' }, posA, () => 0.1);
    assert.strictEqual(r.record.killed, true);
    assert.strictEqual(pred.state, 'dead');
    assert.strictEqual(Object.keys(w.drops).length, 1);
    const drop = Object.values(w.drops)[0];
    assert.ok(drop.id.startsWith('drop-') && drop.sourceEnemyId === pred.id);
    // second player same tick: target dead, no ammo spent
    w.timeSec += 1;
    const ammoB = w.players.b.ammo.pistol;
    const r2 = Combat.settleFire(w, 'b', { shotSeq: 1, weaponId: 'pistol' },
      { id: 'b', x: 500, y: 230, online: true }, () => 0.1);
    assert.strictEqual(r2.ok, false);
    assert.strictEqual(w.players.b.ammo.pistol, ammoB);
    assert.strictEqual(Object.keys(w.drops).length, 1, 'drop only once');
    ok('kill: death+drop once, second shooter not charged');
  }
  {
    // armored front arc incl. angle wrap
    const { w, posA } = combatWorld();
    const arm = Object.values(w.enemies).find((e) => e.type === 'armored');
    arm.x = 600; arm.y = 230; arm.state = 'idle';
    arm.facing = Math.PI; // facing the player (west)
    assert.strictEqual(Combat.damageFactor(arm, posA), 0.35);
    assert.strictEqual(Combat.damageFactor(arm, { x: 700, y: 230 }), 1);
    assert.strictEqual(Combat.damageFactor(arm, { x: 600, y: 330 }), 1);
    arm.facing = 350 * Math.PI / 180;
    const a10 = { x: arm.x + 100 * Math.cos(10 * Math.PI / 180),
                  y: arm.y + 100 * Math.sin(10 * Math.PI / 180) };
    assert.strictEqual(Combat.damageFactor(arm, a10), 0.35, 'wrap-around front');
    ok('armored: front x0.35, side/back full, angle wrap');
  }
  {
    // switch target/weapon + threat priority
    const { w, pred, posA } = combatWorld();
    const pred2 = Object.values(w.enemies)
      .filter((e) => e.type === 'predator')[1];
    pred2.x = 650; pred2.y = 230; pred2.state = 'chase'; pred2.targetId = 'a';
    Combat.refreshLocks(w, [posA]);
    assert.strictEqual(w.players.a.lockEnemyId, pred2.id, 'threat first');
    const sw = Combat.switchTarget(w, 'a', posA);
    assert.strictEqual(sw.ok, true);
    assert.notStrictEqual(w.players.a.lockEnemyId, pred2.id);
    const wpn = Combat.switchWeapon(w, 'a', 'rifle', posA);
    assert.strictEqual(wpn.ok, true);
    const r = Combat.settleFire(w, 'a', { shotSeq: 1, weaponId: 'rifle' }, posA, () => 0.5);
    assert.strictEqual(r.reason, 'cooldown', 'switch common cooldown');
    w.timeSec += 1;
    assert.strictEqual(Combat.settleFire(w, 'a',
      { shotSeq: 1, weaponId: 'rifle' }, posA, () => 0.5).ok, true);
    ok('aim: threat priority, switch target/weapon, common cooldown');
  }

  // --- §10 step 4: event log both backends + rooms + safe-paused ---
  for (const forceJson of [false, true]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const dbPath = path.join(dir, 'rooms.db');
    let store = openStore(dbPath, { forceJson });
    const kind = store.kind;
    store.appendEvent('ROOM1', { eventSeq: 1, type: 'shot', playerId: 'a',
      shotSeq: 1, weaponId: 'pistol', ammoAfter: 59 });
    store.appendEvent('ROOM1', { eventSeq: 2, type: 'shot', playerId: 'a',
      shotSeq: 2, weaponId: 'pistol', ammoAfter: 58 });
    // duplicate append returns existing, no double write
    store.appendEvent('ROOM1', { eventSeq: 2, type: 'shot', playerId: 'a',
      shotSeq: 2, weaponId: 'pistol', ammoAfter: 58 });
    let loaded = store.loadEvents('ROOM1', 0);
    assert.strictEqual(loaded.corrupt, null, kind);
    assert.strictEqual(loaded.events.length, 2, kind);
    // boundary: archived <=1 truncated, retained from 2 is legal
    store.truncateEvents('ROOM1', 1);
    loaded = store.loadEvents('ROOM1', 1);
    assert.strictEqual(loaded.corrupt, null, kind + ' archive boundary');
    assert.deepStrictEqual(loaded.events.map((e) => e.eventSeq), [2]);
    store.close();
    // corrupt the retained (last, confirmed) record -> safe pause data
    store = openStore(dbPath, { forceJson });
    if (kind === 'sqlite') {
      store._db.prepare("UPDATE room_events SET payload='{}' WHERE code='ROOM1'")
        .run();
    } else {
      const f = store._eventFile('ROOM1');
      const lines = fs.readFileSync(f, 'utf8').trim().split('\n');
      const rec = JSON.parse(lines[lines.length - 1]);
      rec.payload.ammoAfter = 999; // crc now wrong, newline-terminated
      lines[lines.length - 1] = JSON.stringify(rec);
      fs.writeFileSync(f, lines.join('\n') + '\n');
    }
    loaded = store.loadEvents('ROOM1', 1);
    assert.ok(loaded.corrupt, kind + ' last confirmed record corrupt detected');
    store.close();
    ok('event log ' + kind + ': append/dup/boundary/corrupt-last-record');
  }
  {
    // JSON unterminated tail = interrupted write, truncated safely
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    store.appendEvent('R2', { eventSeq: 1, type: 'discovered', pointId: 'x' });
    fs.appendFileSync(store._eventFile('R2'), '{"eventSeq":2,"type":"shot"');
    const loaded = store.loadEvents('R2', 0);
    assert.strictEqual(loaded.corrupt, null);
    assert.strictEqual(loaded.events.length, 1);
    store.close();
    ok('event log json: unterminated tail truncated, not corruption');
  }
  {
    // P1-1: JSON truncate rename + parent-dir fsync; injected
    // failures must throw (never report success) and rename failure
    // leaves the original log intact.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    store.appendEvent('R3', { eventSeq: 1, type: 'shot', playerId: 'a', shotSeq: 1 });
    store.appendEvent('R3', { eventSeq: 2, type: 'shot', playerId: 'a', shotSeq: 2 });
    const realRename = fs.renameSync;
    fs.renameSync = () => { throw Object.assign(new Error('injected rename'),
      { code: 'EIO' }); };
    try {
      assert.throws(() => store.truncateEvents('R3', 1), /injected rename/);
    } finally { fs.renameSync = realRename; }
    assert.deepStrictEqual(
      store.loadEvents('R3', 0).events.map((e) => e.eventSeq), [1, 2],
      'rename failure keeps original events');
    assert.strictEqual(fs.existsSync(store._eventFile('R3') + '.tmp'), false,
      'temp file cleaned after failure');
    const realFsync = fs.fsyncSync;
    let fsyncCalls = 0;
    fs.fsyncSync = (fd) => {
      fsyncCalls++;
      if (fsyncCalls === 2) {
        throw Object.assign(new Error('injected dir fsync'), { code: 'EIO' });
      }
      return realFsync(fd);
    };
    try {
      assert.throws(() => store.truncateEvents('R3', 1),
        /injected dir fsync/, 'parent-dir fsync failure is reported');
    } finally { fs.fsyncSync = realFsync; }
    assert.strictEqual(fsyncCalls, 4,
      'tmp+dir fsync, then restore tmp+dir fsync after post-rename failure');
    assert.deepStrictEqual(
      store.loadEvents('R3', 0).events.map((e) => e.eventSeq), [1, 2],
      'post-rename dir-fsync failure restores previous log content');
    // Healthy path still truncates and is readable afterwards.
    store.truncateEvents('R3', 1);
    assert.deepStrictEqual(
      store.loadEvents('R3', 1).events.map((e) => e.eventSeq), [2]);
    // Retained log legally starts above 1 after archival: appending
    // the next event must not be misread as a sequence gap.
    store.appendEvent('R3', { eventSeq: 3, type: 'shot', playerId: 'a', shotSeq: 3 });
    assert.deepStrictEqual(
      store.loadEvents('R3', 1).events.map((e) => e.eventSeq), [2, 3]);
    store.close();
    ok('P1-1 truncate: rename+dir fsync, injected failures throw, original kept');
  }
  {
    // P1-2: only a clearly unavailable node:sqlite module falls
    // back to JSON; corruption/permission/init errors surface and
    // must not silently create a split JSON backend.
    const unavailable = [
      Object.assign(new Error("Cannot find module 'node:sqlite'"),
        { code: 'MODULE_NOT_FOUND' }),
      Object.assign(new Error('No such built-in module: node:sqlite'),
        { code: 'ERR_UNKNOWN_BUILTIN_MODULE' }),
    ];
    for (const err of unavailable) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
      const store = openStore(path.join(dir, 'rooms.db'),
        { _loadSqlite: () => { throw err; } });
      assert.strictEqual(store.kind, 'json-fallback', err.code);
      store.close();
    }
    const dirMissingApi = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const missingApi = openStore(path.join(dirMissingApi, 'rooms.db'),
      { _loadSqlite: () => ({}) });
    assert.strictEqual(missingApi.kind, 'json-fallback',
      'missing DatabaseSync is module-unavailable');
    missingApi.close();

    const initFailures = [
      () => ({ DatabaseSync: class {
        constructor() {
          throw Object.assign(new Error('unable to open database file'),
            { code: 'SQLITE_CANTOPEN' });
        }
      } }),
      () => ({ DatabaseSync: class {
        constructor() {
          throw Object.assign(new Error('permission denied'),
            { code: 'EACCES' });
        }
      } }),
      () => { throw new Error('unexpected loader failure'); },
      () => { throw Object.assign(new Error("Cannot find module 'other'"),
        { code: 'MODULE_NOT_FOUND' }); },
    ];
    for (const load of initFailures) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
      const dbPath = path.join(dir, 'rooms.db');
      assert.throws(() => openStore(dbPath, { _loadSqlite: load }),
        (e) => e.code === 'SQLITE_INIT_FAILED');
      assert.strictEqual(fs.existsSync(path.join(dir, 'rooms.json')), false,
        'no split JSON rooms file');
      assert.strictEqual(fs.existsSync(path.join(dir, 'rooms-events')), false,
        'no split JSON events dir');
    }
    // Real corrupt database file: explicit failure, no JSON split.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const dbPath = path.join(dir, 'rooms.db');
    fs.writeFileSync(dbPath, 'this is not a sqlite database'.repeat(20));
    assert.throws(() => openStore(dbPath),
      (e) => e.code === 'SQLITE_INIT_FAILED');
    assert.strictEqual(fs.existsSync(path.join(dir, 'rooms.json')), false);
    assert.strictEqual(fs.existsSync(path.join(dir, 'rooms-events')), false);
    ok('P1-2 openStore: module-unavailable falls back, init failures surface');
  }
  function playingRoom(store) {
    const manager = new RoomManager(store);
    const { room, player } = manager.createRoom('Alice');
    const joined = manager.joinRoom(room.code, 'Bob');
    room.players.forEach((pl) => { pl.online = true; pl.ready = true; });
    room.status = 'playing';
    return { manager, room, a: room.players[0], b: room.players[1] };
  }
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'));
    const { manager, room, a, b } = playingRoom(store);
    // place a predator in front of a
    await room.enqueue(() => manager._worldTickRoom(room, 0.1, Date.now()));
    {
        const pred = Object.values(room.world.enemies)
          .find((e) => e.type === 'predator');
        pred.x = a.pos.x + 120; pred.y = a.pos.y; pred.state = 'idle';
        for (const e of Object.values(room.world.enemies)) {
          if (e !== pred) { e.x = 1400; e.y = 1000; }
        }
        const fire = () => room.enqueue(() => manager.applyCombat(room, a,
          { type: 'fire', shotSeq: 1, weaponId: 'pistol' }));
        const r1 = await fire();
        assert.strictEqual(r1.result.ok, true, JSON.stringify(r1.result));
        const hpAfter = pred.hp;
        const r2 = await fire(); // retry same seq
        assert.strictEqual(r2.result.duplicate, true);
        assert.strictEqual(pred.hp, hpAfter, 'no double damage on retry');
        // forged fields rejected
        const forged = await room.enqueue(() => manager.applyCombat(room, a,
          { type: 'fire', shotSeq: 2, weaponId: 'pistol', damage: 999 }));
        assert.strictEqual(forged.result.reason, 'forged-field');
        // restart: new manager over same store replays log, seq kept
        const manager2 = new RoomManager(store);
        const room2 = manager2.rooms.get(room.code);
        assert.strictEqual(room2.world.players[a.id].lastShotSeq, 1);
        assert.strictEqual(room2.safePaused, null);
        store.close();
        ok('rooms: fire logged once, retry duplicate, forged rejected, restart keeps seq');
    }
  }
  {
    // death + safe-paused server gates, zero side effects
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    const { manager, room, a } = playingRoom(store);
    room.world.players[a.id].dead = true;
    room.world.players[a.id].hp = 0;
    const pos0 = { ...a.pos }; const moveAt = a.lastMoveAt;
    let r = Scene.applyMove(room, a, { dx: 1, dy: 0 }, Date.now() + 1000);
    assert.strictEqual(r.reason, 'player-dead');
    assert.deepStrictEqual({ ...a.pos }, pos0);
    assert.strictEqual(a.lastMoveAt, moveAt);
    r = Scene.applyInteract(manager, room, a, { facilityId: 'solar' });
    assert.strictEqual(r.reason, 'player-dead');
    const fireR = manager.applyCombat(room, a,
      { type: 'fire', shotSeq: 1, weaponId: 'pistol' });
    assert.strictEqual(fireR.result.reason, 'player-dead');
    assert.strictEqual(room.world.players[a.id].lastShotSeq, 0);
    // missing world player = safe reject (not default alive)
    delete room.world.players[a.id];
    assert.strictEqual(Scene.applyMove(room, a, { dx: 1, dy: 0 }).reason,
      'no-world-player');
    // safe-paused blocks everything, status untouched
    room.world.players[a.id] = World.newPlayerState();
    manager._enterSafePaused(room, { failureType: 'crc',
      corruptEventSeq: 5, snapshotBoundary: 4 });
    assert.strictEqual(room.status, 'playing');
    assert.strictEqual(Scene.applyMove(room, a, { dx: 1, dy: 0 }).reason,
      'log-corrupt-safe-pause');
    assert.strictEqual(manager.applyCombat(room, a,
      { type: 'fire', shotSeq: 1, weaponId: 'pistol' }).result.reason,
      'log-corrupt-safe-pause');
    assert.strictEqual(manager._worldTickRoom(room, 0.1, Date.now()), null,
      'tick frozen while safe-paused');
    // persisted across restart, reconnect does not clear it
    const manager2 = new RoomManager(store);
    assert.ok(manager2.rooms.get(room.code).safePaused,
      'safePaused survives restart');
    store.close();
    ok('gates: dead/missing/safe-paused reject move+interact+fire, no side effects');
  }
  {
    // P0 code-review fix: missing/invalid world structure must never
    // default to alive at any entry point, and rejection is inert.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    const { manager, room, a } = playingRoom(store);
    const world0 = room.world;
    const players0 = world0.players;
    const wp0 = players0[a.id];
    wp0.lockEnemyId = 'enemy-keep';
    const variants = [
      ['room missing', null],
      ['world missing', { ...room, world: undefined }],
      ['world invalid', { ...room, world: [] }],
      ['players missing', { ...room, world: { ...world0, players: undefined } }],
      ['players invalid', { ...room, world: { ...world0, players: [] } }],
      ['player state invalid',
        { ...room, world: { ...world0, players: { [a.id]: 'alive' } } }],
      // Incomplete authoritative state must not read as alive:
      // undefined dead / missing hp used to pass the gate.
      ...[{}, { hp: 100 }, { dead: false },
        { hp: '100', dead: false }, { hp: 100, dead: 'no' },
        { hp: NaN, dead: false }, { hp: Infinity, dead: false },
        { hp: null, dead: false }, { hp: 100, dead: null },
      ].map((wp) => ['player state incomplete ' + JSON.stringify(wp),
        { ...room, world: { ...world0, players: { [a.id]: wp } } }]),
    ];
    for (const [name, badRoom] of variants) {
      const posBefore = { ...a.pos };
      const moveAtBefore = a.lastMoveAt;
      const wpBefore = JSON.stringify(wp0);
      assert.strictEqual(Combat.entryGate(badRoom, a.id),
        'no-world-state', name);
      assert.strictEqual(
        Scene.applyMove(badRoom, a, { dx: 1, dy: 0 }, Date.now() + 1000).reason,
        'no-world-state', name + ' move');
      assert.strictEqual(
        Scene.applyInteract(manager, badRoom, a,
          { facilityId: 'solar', actionId: 'bad-world' }).reason,
        'no-world-state', name + ' interact');
      for (const msg of [
        { type: 'fire', shotSeq: 1, weaponId: 'pistol' },
        { type: 'switchTarget' },
        { type: 'switchWeapon', weaponId: 'rifle' },
      ]) {
        const r = manager.applyCombat(badRoom, a, msg);
        assert.strictEqual(r.result.reason, 'no-world-state',
          name + ' ' + msg.type);
        assert.strictEqual(r.result.lastShotSeq, 0,
          name + ' ' + msg.type + ' reports no consumed seq');
      }
      assert.deepStrictEqual({ ...a.pos }, posBefore, name + ' pos inert');
      assert.strictEqual(a.lastMoveAt, moveAtBefore, name + ' budget inert');
      assert.strictEqual(JSON.stringify(wp0), wpBefore,
        name + ' ammo/lock/weapon/seq inert');
    }
    store.close();
    ok('P0 gate: room/world/players missing or invalid reject all entries inertly');
  }
  {
    // P1: direct `action` channel obeys the same death gate.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    const { manager, room, a } = playingRoom(store);
    room.game.resources = { scrap: 10, food: 10, data: 10 };
    const snapshot = () => JSON.stringify({
      processed: [...room.processed.keys()], seq: room.seq,
      game: room.game, world: room.world });
    const before = snapshot();
    room.world.players[a.id].dead = true;
    room.world.players[a.id].hp = 0;
    const deadBefore = snapshot();
    const storedBefore = JSON.stringify(store.loadAll());
    let r = manager.applyAction(room, a, 'dead-act-1', 'scavenge', {});
    assert.strictEqual(r.result.ok, false);
    assert.strictEqual(r.result.reason, 'player-dead');
    assert.strictEqual(r.duplicate, false);
    assert.strictEqual(snapshot(), deadBefore,
      'dead action: no processed/seq/game/world change');
    assert.strictEqual(JSON.stringify(store.loadAll()), storedBefore,
      'dead action: nothing persisted');
    // Missing/invalid world state rejects the same way.
    delete room.world.players[a.id];
    const missingBefore = snapshot();
    r = manager.applyAction(room, a, 'dead-act-2', 'scavenge', {});
    assert.strictEqual(r.result.reason, 'no-world-player');
    assert.strictEqual(snapshot(), missingBefore);
    room.world.players[a.id] = {};
    r = manager.applyAction(room, a, 'dead-act-3', 'scavenge', {});
    assert.strictEqual(r.result.reason, 'no-world-state');
    assert.strictEqual(room.processed.size, 0);
    // Rejection did not consume the actionId: once alive again the
    // same id settles (exactly once) instead of replaying a refusal.
    room.world.players[a.id] = World.newPlayerState();
    r = manager.applyAction(room, a, 'dead-act-1', 'scavenge', {});
    assert.strictEqual(r.duplicate, false);
    assert.strictEqual(room.processed.size, 1);
    void before;
    store.close();
    ok('P1 action gate: dead/missing/invalid reject inertly, id not consumed');
  }
  {
    // serial queue: worldTickAll enqueues only, no sync mutation
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'));
    const { manager, room } = playingRoom(store);
    const tick0 = room.world.tick;
    const jobs = manager.worldTickAll(0.1, Date.now());
    assert.strictEqual(room.world.tick, tick0, 'no mutation outside queue');
    await Promise.all(jobs);
    assert.strictEqual(room.world.tick, tick0 + 1);
    // coalescing: many enqueue calls while queued -> one tick
    const jobs2 = [];
    for (let i = 0; i < 5; i++) jobs2.push(...manager.enqueueWorldTicks(0.1));
    await Promise.all(jobs2);
    assert.strictEqual(room.world.tick, tick0 + 2, 'ticks coalesced');
    store.close();
    ok('serial queue: timer enqueues only, ticks coalesce');
  }
  {
    // P1: one tick's critical events commit all-or-nothing on
    // both backends; a failing second event leaves no partial
    // batch in the log.
    for (const forceJson of [false, true]) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
      const store = openStore(path.join(dir, 'rooms.db'), { forceJson });
      const kind = store.kind;
      store.appendEvents('B1', [
        { eventSeq: 1, type: 'discovered', pointId: 'x' },
        { eventSeq: 2, type: 'checkpoint', pointId: 'x' }]);
      assert.deepStrictEqual(
        store.loadEvents('B1', 0).events.map((e) => e.eventSeq), [1, 2], kind);
      // Second event invalid/conflicting -> first must not land.
      assert.throws(() => store.appendEvents('B1', [
        { eventSeq: 3, type: 'discovered', pointId: 'y' },
        { eventSeq: 2, type: 'checkpoint', pointId: 'y' }]), /consecutive/, kind);
      assert.throws(() => store.appendEvents('B1', [
        { eventSeq: 3, type: 'discovered', pointId: 'y' },
        { eventSeq: 4, type: '' }]), /invalid event/, kind);
      assert.deepStrictEqual(
        store.loadEvents('B1', 0).events.map((e) => e.eventSeq), [1, 2],
        kind + ' rejected batch left nothing');
      if (kind === 'sqlite') {
        // Force the SECOND insert to fail inside the transaction.
        store._db.exec('CREATE TRIGGER fail_seq4 BEFORE INSERT ON ' +
          "room_events WHEN NEW.event_seq=4 BEGIN " +
          "SELECT RAISE(ABORT,'injected second-event failure'); END");
        assert.throws(() => store.appendEvents('B1', [
          { eventSeq: 3, type: 'discovered', pointId: 'y' },
          { eventSeq: 4, type: 'checkpoint', pointId: 'y' }]),
          /injected second-event/, kind);
        store._db.exec('DROP TRIGGER fail_seq4');
      } else {
        // Force the atomic commit (rename) to fail.
        const realRename = fs.renameSync;
        fs.renameSync = () => { throw Object.assign(
          new Error('injected batch rename'), { code: 'EIO' }); };
        try {
          assert.throws(() => store.appendEvents('B1', [
            { eventSeq: 3, type: 'discovered', pointId: 'y' },
            { eventSeq: 4, type: 'checkpoint', pointId: 'y' }]),
            /injected batch rename/, kind);
        } finally { fs.renameSync = realRename; }
      }
      assert.deepStrictEqual(
        store.loadEvents('B1', 0).events.map((e) => e.eventSeq), [1, 2],
        kind + ' failed batch rolled back fully');
      // Healthy batch still commits after the failure.
      store.appendEvents('B1', [
        { eventSeq: 3, type: 'discovered', pointId: 'y' },
        { eventSeq: 4, type: 'checkpoint', pointId: 'y' }]);
      assert.deepStrictEqual(
        store.loadEvents('B1', 0).events.map((e) => e.eventSeq),
        [1, 2, 3, 4], kind);
      store.close();
      ok('P1 batch atomicity ' + kind +
        ': second-event failure leaves no partial batch');
    }
  }
  {
    // P1 rooms level: a tick producing two critical events whose
    // batch commit fails restores memory, writes nothing, and a
    // restart replays nothing from that tick.
    for (const forceJson of [false, true]) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
      const store = openStore(path.join(dir, 'rooms.db'), { forceJson });
      const { manager, room, a } = playingRoom(store);
      const point = Map.pointById('ruin-safe-room');
      a.pos = { x: point.x, y: point.y };
      room.players[1].pos = { x: point.x, y: point.y };
      const worldBefore = JSON.stringify(room.world);
      const realAppend = store.appendEvents.bind(store);
      let batchSize = 0;
      store.appendEvents = (code, events) => {
        batchSize = events.length;
        // Simulate the second event failing mid-commit: the real
        // backends guarantee nothing lands (proven above); here
        // verify rooms treats the batch as one unit.
        throw Object.assign(new Error('injected tick batch failure'),
          { code: 'EIO' });
      };
      const r = manager._worldTickRoom(room, 0.1, Date.now());
      assert.ok(batchSize >= 2,
        store.kind + ' tick produced discovered+checkpoint batch');
      assert.deepStrictEqual(r.events, []);
      assert.strictEqual(JSON.stringify(room.world), worldBefore,
        store.kind + ' memory restored to pre-tick');
      assert.deepStrictEqual(store.loadEvents(room.code, 0).events, [],
        store.kind + ' no partial tick events in log');
      store.appendEvents = realAppend;
      // Restart from disk: replay sees no partial tick.
      store.close();
      const store2 = openStore(path.join(dir, 'rooms.db'), { forceJson });
      const manager2 = new RoomManager(store2);
      const room2 = manager2.rooms.get(room.code);
      assert.strictEqual(room2.world.eventSeq, 0, store2.kind);
      assert.deepStrictEqual(room2.world.discovered, {}, store2.kind);
      assert.strictEqual(room2.safePaused, null, store2.kind);
      // The same tick can now commit cleanly as one batch.
      room2.players.forEach((pl) => { pl.online = true; });
      room2.status = 'playing';
      room2.players[0].pos = { x: point.x, y: point.y };
      room2.players[1].pos = { x: point.x, y: point.y };
      const r2 = manager2._worldTickRoom(room2, 0.1, Date.now());
      const committed =
        r2.events.filter((e) => Number.isInteger(e.eventSeq));
      assert.ok(committed.length >= 2, store2.kind);
      // Snapshot archiving may truncate the log afterwards; the
      // committed batch is reflected in world seq + discovery.
      assert.strictEqual(room2.world.eventSeq,
        committed[committed.length - 1].eventSeq, store2.kind);
      assert.ok(room2.world.discovered[point.id], store2.kind);
      assert.strictEqual(
        store2.loadEvents(room.code, room2.world.lastAppliedEventSeq)
          .corrupt, null, store2.kind);
      store2.close();
      ok('P1 tick batch ' + store2.kind +
        ': failure restores memory, restart replays nothing partial');
    }
  }


  {
    // P1-1 (4th review): JSON rename succeeds but parent-dir fsync
    // fails. The commit must not be reported as plain failure while
    // the file already holds the new batch: previous content is
    // restored+verified (committed=false, caller rollback is safe),
    // or, if restore cannot be verified, committed=true so the
    // caller keeps memory and safe-pauses. Restart must agree.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    store.appendEvent('R4', { eventSeq: 1, type: 'discovered', pointId: 'x' });
    const realFsync = fs.fsyncSync;
    let fsyncCalls = 0;
    fs.fsyncSync = (fd) => {
      fsyncCalls++;
      if (fsyncCalls === 2) throw Object.assign(
        new Error('injected dir fsync after rename'), { code: 'EIO' });
      return realFsync(fd);
    };
    let err = null;
    try {
      store.appendEvents('R4', [
        { eventSeq: 2, type: 'discovered', pointId: 'y' },
        { eventSeq: 3, type: 'checkpoint', pointId: 'y' }]);
    } catch (e) { err = e; } finally { fs.fsyncSync = realFsync; }
    assert.ok(err && err.committed === false,
      'restored post-rename failure reports committed=false');
    assert.strictEqual(err.phase, 'post-rename-restored');
    assert.deepStrictEqual(
      store.loadEvents('R4', 0).events.map((e) => e.eventSeq), [1],
      'visible log restored to pre-batch content');
    // Healthy retry of the same batch commits cleanly.
    store.appendEvents('R4', [
      { eventSeq: 2, type: 'discovered', pointId: 'y' },
      { eventSeq: 3, type: 'checkpoint', pointId: 'y' }]);
    assert.deepStrictEqual(
      store.loadEvents('R4', 0).events.map((e) => e.eventSeq), [1, 2, 3]);
    store.close();
    ok('P1-1 json post-rename fsync fail: restored, committed=false, retry ok');
  }
  {
    // Restore itself fails -> LOG_COMMIT_UNCONFIRMED committed=true,
    // and the replaced log (not the old one) is what restart sees.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    store.appendEvent('R5', { eventSeq: 1, type: 'discovered', pointId: 'x' });
    const realFsync = fs.fsyncSync, realRename = fs.renameSync;
    let fsyncCalls = 0, renameCalls = 0;
    fs.fsyncSync = (fd) => {
      fsyncCalls++;
      if (fsyncCalls === 2) throw Object.assign(
        new Error('injected dir fsync after rename'), { code: 'EIO' });
      return realFsync(fd);
    };
    fs.renameSync = (a, b) => {
      renameCalls++;
      if (renameCalls === 2) throw Object.assign(
        new Error('injected restore rename'), { code: 'EIO' });
      return realRename(a, b);
    };
    let err = null;
    try {
      store.appendEvents('R5', [
        { eventSeq: 2, type: 'discovered', pointId: 'y' }]);
    } catch (e) { err = e; } finally {
      fs.fsyncSync = realFsync; fs.renameSync = realRename;
    }
    assert.ok(err && err.code === 'LOG_COMMIT_UNCONFIRMED' &&
      err.committed === true, 'unrestorable replace reports committed=true');
    assert.deepStrictEqual(
      store.loadEvents('R5', 0).events.map((e) => e.eventSeq), [1, 2],
      'replaced log stays visible, never misreported as uncommitted');
    store.close();
    const store2 = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    assert.deepStrictEqual(
      store2.loadEvents('R5', 0).events.map((e) => e.eventSeq), [1, 2],
      'restart replays the committed batch');
    store2.close();
    ok('P1-1 json unrestorable replace: committed=true, restart consistent');
  }
  {
    // Rooms level, restored path: tick batch rename ok, dir fsync
    // fails once -> memory rolled back AND log restored, restart
    // replays nothing, no safe-pause.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    const { manager, room, a } = playingRoom(store);
    const point = Map.pointById('ruin-safe-room');
    a.pos = { x: point.x, y: point.y };
    room.players[1].pos = { x: point.x, y: point.y };
    const worldBefore = JSON.stringify(room.world);
    const realFsync = fs.fsyncSync;
    let fsyncCalls = 0;
    fs.fsyncSync = (fd) => {
      fsyncCalls++;
      if (fsyncCalls === 2) throw Object.assign(
        new Error('injected tick dir fsync'), { code: 'EIO' });
      return realFsync(fd);
    };
    let r;
    try { r = manager._worldTickRoom(room, 0.1, Date.now()); }
    finally { fs.fsyncSync = realFsync; }
    assert.deepStrictEqual(r.events, []);
    assert.strictEqual(room.safePaused, null);
    assert.strictEqual(JSON.stringify(room.world), worldBefore,
      'memory rolled back only because log was restored');
    assert.deepStrictEqual(store.loadEvents(room.code, 0).events, []);
    store.close();
    const store2 = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    const room2 = new RoomManager(store2).rooms.get(room.code);
    assert.strictEqual(room2.world.eventSeq, 0);
    assert.deepStrictEqual(room2.world.discovered, {});
    assert.strictEqual(room2.safePaused, null);
    store2.close();
    ok('P1-1 tick post-rename fsync fail: memory+log both restored, restart clean');
  }
  {
    // Rooms level, committed path: restore also fails -> ticked
    // world is KEPT (not rolled back), room safe-pauses, restart
    // replays the same events and stays safe-paused.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    const { manager, room, a } = playingRoom(store);
    const point = Map.pointById('ruin-safe-room');
    a.pos = { x: point.x, y: point.y };
    room.players[1].pos = { x: point.x, y: point.y };
    // Ensure a previous (empty) log file exists so restore must
    // rename the old content back, which we then make fail.
    store.appendEvent(room.code,
      { eventSeq: 1, type: 'discovered', pointId: 'seed' });
    store.truncateEvents(room.code, 1);
    const realFsync = fs.fsyncSync, realRename = fs.renameSync;
    let fsyncCalls = 0, renameCalls = 0;
    fs.fsyncSync = (fd) => {
      fsyncCalls++;
      if (fsyncCalls === 2) throw Object.assign(
        new Error('injected tick dir fsync'), { code: 'EIO' });
      return realFsync(fd);
    };
    fs.renameSync = (x, y) => {
      renameCalls++;
      if (renameCalls === 2) throw Object.assign(
        new Error('injected restore rename'), { code: 'EIO' });
      return realRename(x, y);
    };
    let r;
    try { r = manager._worldTickRoom(room, 0.1, Date.now()); }
    finally { fs.fsyncSync = realFsync; fs.renameSync = realRename; }
    assert.deepStrictEqual(r.events, []);
    assert.ok(room.safePaused &&
      room.safePaused.failureType === 'commit-unconfirmed',
      'committed-but-unconfirmed tick safe-pauses');
    assert.ok(room.world.discovered[point.id],
      'ticked world kept, not rolled back over replaced log');
    assert.ok(store.loadEvents(room.code, 0).events.length >= 2);
    store.close();
    const store2 = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    const room2 = new RoomManager(store2).rooms.get(room.code);
    assert.ok(room2.world.discovered[point.id],
      'restart replays committed tick events');
    assert.ok(room2.safePaused, 'restart stays safe-paused');
    store2.close();
    ok('P1-1 tick commit-unconfirmed: world kept, safe-paused, restart consistent');
  }
  {
    // P1 (5th review): restore rename succeeds and visible content
    // is the old log, but the restore parent-dir fsync ALSO fails.
    // Visible content alone must not yield committed=false: without
    // directory durability a power loss could resurrect the new
    // log after the caller rolled memory back.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    store.appendEvent('R6', { eventSeq: 1, type: 'discovered', pointId: 'x' });
    const realFsync = fs.fsyncSync;
    let fsyncCalls = 0;
    fs.fsyncSync = (fd) => {
      fsyncCalls++;
      // 1=new tmp, 2=dir after rename (fail), 3=restore tmp,
      // 4=dir after restore rename (fail again).
      if (fsyncCalls === 2 || fsyncCalls === 4) throw Object.assign(
        new Error('injected dir fsync #' + fsyncCalls), { code: 'EIO' });
      return realFsync(fd);
    };
    let err = null;
    try {
      store.appendEvents('R6', [
        { eventSeq: 2, type: 'discovered', pointId: 'y' }]);
    } catch (e) { err = e; } finally { fs.fsyncSync = realFsync; }
    assert.strictEqual(fsyncCalls, 4);
    assert.ok(err && err.code === 'LOG_COMMIT_UNCONFIRMED' &&
      err.committed === true,
      'restore dir-fsync failure must not report committed=false');
    assert.deepStrictEqual(
      store.loadEvents('R6', 0).events.map((e) => e.eventSeq), [1],
      'visible content is old log, yet commit stays unconfirmed');
    store.close();
    const store2 = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    assert.deepStrictEqual(
      store2.loadEvents('R6', 0).events.map((e) => e.eventSeq), [1],
      'restart sees a coherent log, never a misreported commit');
    store2.close();
    ok('P1 json restore dir-fsync fail: committed=true despite old content');
  }
  {
    // Rooms level, same double dir-fsync failure during tick:
    // world is KEPT and room safe-pauses (no blind rollback), and
    // restart keeps both the ticked world and the safe-pause.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
    const store = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    const { manager, room, a } = playingRoom(store);
    const point = Map.pointById('ruin-safe-room');
    a.pos = { x: point.x, y: point.y };
    room.players[1].pos = { x: point.x, y: point.y };
    store.appendEvent(room.code,
      { eventSeq: 1, type: 'discovered', pointId: 'seed' });
    store.truncateEvents(room.code, 1);
    const realFsync = fs.fsyncSync;
    let fsyncCalls = 0;
    fs.fsyncSync = (fd) => {
      fsyncCalls++;
      if (fsyncCalls === 2 || fsyncCalls === 4) throw Object.assign(
        new Error('injected tick dir fsync #' + fsyncCalls),
        { code: 'EIO' });
      return realFsync(fd);
    };
    let r;
    try { r = manager._worldTickRoom(room, 0.1, Date.now()); }
    finally { fs.fsyncSync = realFsync; }
    assert.strictEqual(fsyncCalls, 4);
    assert.deepStrictEqual(r.events, []);
    assert.ok(room.safePaused &&
      room.safePaused.failureType === 'commit-unconfirmed',
      'double dir-fsync failure safe-pauses instead of rolling back');
    assert.ok(room.world.discovered[point.id],
      'ticked world kept when restore durability is unconfirmed');
    store.close();
    const store2 = openStore(path.join(dir, 'rooms.db'), { forceJson: true });
    const room2 = new RoomManager(store2).rooms.get(room.code);
    assert.ok(room2.world.discovered[point.id],
      'restart keeps ticked world, not treated as uncommitted');
    assert.ok(room2.safePaused, 'restart stays safe-paused');
    store2.close();
    ok('P1 tick restore dir-fsync fail: world kept, safe-paused, restart consistent');
  }


  {
    // P1-2 (4th review): duplicate detection compares the FULL
    // payload on both backends. Same eventSeq+type with different
    // payload, and same (playerId,shotSeq) with different payload,
    // are LOG_CORRUPT conflicts; a conflicting batch writes nothing.
    for (const forceJson of [false, true]) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
      const store = openStore(path.join(dir, 'rooms.db'), { forceJson });
      const kind = store.kind;
      store.appendEvents('D1', [
        { eventSeq: 1, type: 'discovered', pointId: 'A' },
        { eventSeq: 2, type: 'shot', playerId: 'a', shotSeq: 1,
          damage: 12, targetId: 'e1' }]);
      // Exact re-append (key order aside) is an idempotent duplicate.
      store.appendEvent('D1',
        { type: 'discovered', pointId: 'A', eventSeq: 1 });
      store.appendEvent('D1', { eventSeq: 2, type: 'shot',
        targetId: 'e1', damage: 12, shotSeq: 1, playerId: 'a' });
      // Same seq + same type, different payload -> conflict.
      assert.throws(() => store.appendEvent('D1',
        { eventSeq: 1, type: 'discovered', pointId: 'B' }),
        (e) => e.code === 'LOG_CORRUPT' &&
          e.info.failureType === 'duplicate-conflict', kind);
      // Same shot identity, different payload -> conflict.
      assert.throws(() => store.appendEvent('D1',
        { eventSeq: 3, type: 'shot', playerId: 'a', shotSeq: 1,
          damage: 99, targetId: 'e1' }),
        (e) => e.code === 'LOG_CORRUPT', kind);
      // Conflicting batch: first event is new, second conflicts by
      // shot identity -> neither may land.
      assert.throws(() => store.appendEvents('D1', [
        { eventSeq: 3, type: 'discovered', pointId: 'y' },
        { eventSeq: 4, type: 'shot', playerId: 'a', shotSeq: 1,
          damage: 99, targetId: 'e2' }]),
        (e) => e.code === 'LOG_CORRUPT', kind);
      // Conflicting batch by seq: conflict first, new event second.
      assert.throws(() => store.appendEvents('D1', [
        { eventSeq: 2, type: 'shot', playerId: 'a', shotSeq: 1,
          damage: 99, targetId: 'e1' },
        { eventSeq: 3, type: 'discovered', pointId: 'y' }]),
        (e) => e.code === 'LOG_CORRUPT', kind);
      assert.deepStrictEqual(
        store.loadEvents('D1', 0).events.map((e) => e.eventSeq), [1, 2],
        kind + ' conflict batches left no partial events');
      // Healthy append still works after conflicts.
      store.appendEvent('D1', { eventSeq: 3, type: 'discovered', pointId: 'y' });
      assert.deepStrictEqual(
        store.loadEvents('D1', 0).events.map((e) => e.eventSeq), [1, 2, 3],
        kind);
      store.close();
      ok('P1-2 duplicate full-payload ' + kind +
        ': same seq/type diff payload conflicts, no partial batch');
    }
  }

  console.log('\n' + passed + ' checks passed (coop-1.4b)');
}
main().catch((e) => { console.error(e); process.exit(1); });
