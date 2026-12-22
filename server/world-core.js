'use strict';
/* Demo 1.4-A world state core (plan §3/§4): pure logic, no I/O.
   Server-authoritative skeleton only — players' HP/energy,
   checkpoints, shared discovery markers, resource-node placeholder
   state, tick clock and the snapshot/event-log boundary fields.
   Combat (1.4-B), downed/rescue (1.4-C), gathering (1.4-D) and
   consoles/Boss (1.4-E) are deliberately NOT implemented here.
   Deterministic: clock/RNG are injectable; tick() takes dt. */
const Map = require('./world-map.js');
const Balance = require('./world-balance.js');
const Enemies = require('./enemies.js');

const WORLD_SAVE_VERSION = 1; // independent of legacy saveVersion (§4.7)
const TICK_HZ = 10;
const SNAPSHOT_INTERVAL_MS = 15000;

function newPlayerState() {
  return { hp: Balance.PLAYER_HP, maxHp: Balance.PLAYER_HP,
    energy: 100, maxEnergy: 100, checkpointId: 'medical-bay',
    downed: false, dead: false, deadTick: null,
    weaponId: 'pistol',
    ammo: { pistol: Balance.WEAPONS.pistol.initialAmmo,
            rifle: Balance.WEAPONS.rifle.initialAmmo },
    lockEnemyId: null, lockBlockedSinceTick: null,
    lastShotTick: 0, lastShotAtSec: -99, lastSwitchAtSec: -99,
    lastShotSeq: 0, shotRecords: [] };
}
function rngNext(world) {
  // Deterministic LCG; state lives in the snapshot (plan §4.1).
  world.rngState = (Math.imul(world.rngState || 123456789, 1103515245) +
    12345) >>> 0;
  return world.rngState / 4294967296;
}
function newWorld() {
  const nodes = {};
  for (const n of Map.RESOURCE_NODES) nodes[n.id] = { available: true };
  return {
    worldSaveVersion: WORLD_SAVE_VERSION,
    mapId: Map.MAP_ID,
    tick: 0, timeSec: 0,
    players: {},               // playerId -> newPlayerState()
    checkpoints: { 'medical-bay': true }, // activated checkpoint ids
    discovered: {},            // pointId -> {by, tick} shared markers
    resourceNodes: nodes,      // placeholder state (gathering = 1.4-D)
    enemies: {}, projectiles: {}, drops: {},
    enemiesSpawned: false, spawnState: {},
    nextEnemySeq: 1, nextProjectileSeq: 1, nextDropSeq: 1,
    rngState: 123456789,
    snapshotSeq: 0,
    eventSeq: 0,               // last allocated persistent-event seq
    lastAppliedEventSeq: 0,    // snapshot recovery boundary (§4.2)
    notice: null,              // one-shot migration/reset notice
  };
}
/* §4.7 migration: absent/legacy world -> fresh world + notice;
   incompatible/corrupt -> safe reset of the world part only.
   Never converts legacy incremental resources, never throws. */
function loadWorld(saved) {
  if (!saved || typeof saved !== 'object') {
    const w = newWorld();
    w.notice = '玩法已更新，世界已重置';
    return w;
  }
  if (saved.worldSaveVersion !== WORLD_SAVE_VERSION ||
      saved.mapId !== Map.MAP_ID ||
      !saved.players || typeof saved.players !== 'object' ||
      !saved.checkpoints || !saved.discovered) {
    const w = newWorld();
    w.notice = '世界存档不兼容，已安全重置';
    return w;
  }
  const w = newWorld();
  w.tick = Number.isFinite(saved.tick) ? saved.tick : 0;
  w.timeSec = Number.isFinite(saved.timeSec) ? saved.timeSec : 0;
  w.snapshotSeq = Number.isFinite(saved.snapshotSeq) ? saved.snapshotSeq : 0;
  w.eventSeq = Number.isFinite(saved.eventSeq) ? saved.eventSeq : 0;
  w.lastAppliedEventSeq = Number.isFinite(saved.lastAppliedEventSeq)
    ? saved.lastAppliedEventSeq : 0;
  for (const id of Object.keys(saved.checkpoints)) {
    if (Map.pointById(id)) w.checkpoints[id] = true;
  }
  for (const id of Object.keys(saved.discovered)) {
    if (Map.pointById(id)) w.discovered[id] = saved.discovered[id];
  }
  for (const pid of Object.keys(saved.players)) {
    const p = saved.players[pid] || {};
    const s = newPlayerState();
    if (Number.isFinite(p.hp)) s.hp = Math.max(0, Math.min(s.maxHp, p.hp));
    if (Number.isFinite(p.energy)) {
      s.energy = Math.max(0, Math.min(s.maxEnergy, p.energy));
    }
    if (Map.pointById(p.checkpointId)) s.checkpointId = p.checkpointId;
    // 1.4-B combat fields: field-by-field migration (plan §4.3).
    // Old saves get defaults; valid new values are preserved;
    // one corrupt field falls back alone.
    if (p.weaponId === 'pistol' || p.weaponId === 'rifle') {
      s.weaponId = p.weaponId;
    }
    if (p.ammo && typeof p.ammo === 'object') {
      for (const wid of ['pistol', 'rifle']) {
        const v = p.ammo[wid];
        if (Number.isFinite(v)) {
          s.ammo[wid] = Math.max(0, Math.min(
            Balance.WEAPONS[wid].maxAmmo, Math.floor(v)));
        }
      }
    }
    s.dead = p.dead === true || s.hp <= 0;
    if (s.dead) {
      s.hp = 0;
      s.deadTick = Number.isInteger(p.deadTick) && p.deadTick >= 0
        ? p.deadTick : w.tick;
    } else s.deadTick = null;
    if (typeof p.lockEnemyId === 'string') s.lockEnemyId = p.lockEnemyId;
    if (Number.isInteger(p.lastShotTick) && p.lastShotTick >= 0) {
      s.lastShotTick = p.lastShotTick;
    }
    if (Number.isFinite(p.lastShotAtSec)) s.lastShotAtSec = p.lastShotAtSec;
    if (Number.isFinite(p.lastSwitchAtSec)) {
      s.lastSwitchAtSec = p.lastSwitchAtSec;
    }
    if (Number.isInteger(p.lastShotSeq) && p.lastShotSeq >= 0) {
      s.lastShotSeq = p.lastShotSeq;
    }
    if (Array.isArray(p.shotRecords)) {
      s.shotRecords = p.shotRecords.filter((r) => r &&
        Number.isInteger(r.shotSeq) && r.shotSeq > 0 &&
        typeof r.weaponId === 'string')
        .slice(-Balance.SHOT_RECORD_KEEP);
    }
    w.players[pid] = s;
  }
  // Entities: validate per entity; a bad entity is dropped alone,
  // never a whole-world reset (plan §4.3).
  const cleanEntity = (e, fields) => e && typeof e === 'object' &&
    fields.every((f) => Number.isFinite(e[f]));
  if (saved.enemies && typeof saved.enemies === 'object') {
    for (const [id, e] of Object.entries(saved.enemies)) {
      if (cleanEntity(e, ['x', 'y', 'hp']) && Balance.ENEMIES[e.type]) {
        w.enemies[id] = Object.assign(
          Enemies.createEnemy(id, { type: e.type, x: e.x, y: e.y,
            id: e.spawnId || 'restored' }, w.tick), e, { id });
      }
    }
  }
  if (saved.projectiles && typeof saved.projectiles === 'object') {
    for (const [id, pr] of Object.entries(saved.projectiles)) {
      if (cleanEntity(pr, ['x', 'y', 'vx', 'vy'])) {
        w.projectiles[id] = Object.assign({ id }, pr);
      }
    }
  }
  if (saved.drops && typeof saved.drops === 'object') {
    for (const [id, d] of Object.entries(saved.drops)) {
      if (cleanEntity(d, ['x', 'y']) && typeof d.itemType === 'string') {
        w.drops[id] = Object.assign({ id }, d);
      }
    }
  }
  w.enemiesSpawned = saved.enemiesSpawned === true ||
    Object.keys(w.enemies).length > 0;
  if (saved.spawnState && typeof saved.spawnState === 'object') {
    w.spawnState = JSON.parse(JSON.stringify(saved.spawnState));
  }
  for (const k of ['nextEnemySeq', 'nextProjectileSeq', 'nextDropSeq']) {
    if (Number.isInteger(saved[k]) && saved[k] > 0) w[k] = saved[k];
  }
  if (Number.isFinite(saved.rngState)) w.rngState = saved.rngState >>> 0;
  for (const pid of Object.keys(w.players)) {
    const lock = w.players[pid].lockEnemyId;
    if (lock && (!w.enemies[lock] || w.enemies[lock].state === 'dead')) {
      w.players[pid].lockEnemyId = null;
    }
  }
  return w;
}
function spawnEnemyAt(world, spawn) {
  const id = 'enemy-' + (world.nextEnemySeq++);
  const e = Enemies.createEnemy(id, spawn, world.tick);
  world.enemies[id] = e;
  world.spawnState[spawn.id] = { enemyId: id, respawnTick: null };
  return e;
}
function ensureEnemies(world, positions) {
  if (!world.enemiesSpawned) {
    world.enemiesSpawned = true;
    for (const spawn of Map.ENEMY_SPAWNS) {
      if (Object.keys(world.enemies).length >= Balance.MAX_ENEMIES) break;
      spawnEnemyAt(world, spawn);
    }
    return;
  }
  // Respawn: 60s after death, only with no player in aggro range.
  const alive = Object.values(world.enemies)
    .filter((e) => e.state !== 'dead').length;
  if (alive >= Balance.MAX_ENEMIES) return;
  for (const spawn of Map.ENEMY_SPAWNS) {
    const st = world.spawnState[spawn.id];
    if (!st || st.enemyId || !st.respawnTick ||
        world.tick < st.respawnTick) continue;
    const near = (positions || []).some((p) => Math.hypot(
      p.x - spawn.x, p.y - spawn.y) <= Balance.ENEMIES[spawn.type].aggroRange);
    if (!near) spawnEnemyAt(world, spawn);
  }
}
/* Player damage/death settlement (plan §6.1): HP to zero enters
   dead exactly once; no HP=1 lock, no revive in 1.4-B. */
function damagePlayer(world, playerId, amount, sourceEnemyId, events) {
  const p = world.players[playerId];
  if (!p || p.dead || p.hp <= 0) return false;
  p.hp = Math.max(0, p.hp - amount);
  events.push({ type: 'playerHurt', playerId, damage: amount,
    hp: p.hp, sourceEnemyId: sourceEnemyId || null });
  if (p.hp <= 0) {
    p.dead = true; p.deadTick = world.tick; p.lockEnemyId = null;
    for (const e of Object.values(world.enemies)) {
      if (e.targetId === playerId) {
        e.targetId = null;
        if (e.state !== 'dead') Enemies.setState(e, 'return', world.tick);
      }
    }
    events.push({ eventSeq: ++world.eventSeq, type: 'playerDead',
      playerId, deadTick: p.deadTick, checkpointId: p.checkpointId,
      sourceEnemyId: sourceEnemyId || null });
  }
  return true;
}
function stepProjectiles(world, positions, dt, events) {
  for (const pr of Object.values(world.projectiles)) {
    pr.x += pr.vx * dt; pr.y += pr.vy * dt;
    let dead = world.tick - pr.bornTick >= pr.ttlTicks;
    if (!dead && Map.collides(pr.x, pr.y, 2)) dead = true; // trees block
    if (!dead) {
      for (const p of positions || []) {
        const wp = world.players[p.id];
        if (!wp || wp.dead || p.online === false) continue;
        if (Math.hypot(p.x - pr.x, p.y - pr.y) <=
            Map.PLAYER_RADIUS + Balance.ENEMIES.spore.projectileRadius) {
          damagePlayer(world, p.id, pr.damage, pr.ownerId, events);
          dead = true; break;
        }
      }
    }
    if (dead) delete world.projectiles[pr.id];
  }
}
function cleanupCorpses(world) {
  for (const e of Object.values(world.enemies)) {
    if (e.state === 'dead' && e.deadTick != null &&
        world.tick - e.deadTick >= Balance.CORPSE_SEC * 10) {
      delete world.enemies[e.id];
    }
  }
}
function ensurePlayer(world, playerId) {
  if (!world.players[playerId]) world.players[playerId] = newPlayerState();
  return world.players[playerId];
}
/* One world tick. positions: [{id,x,y,online}]. Discovery and
   checkpoint activation are server-settled by proximity; each new
   discovery/activation is a critical event (eventSeq allocated,
   returned for immediate persistence by the caller). dt is clamped
   so a stalled timer cannot fast-forward the world. */
function tick(world, dtSec, positions) {
  const dt = Math.max(0, Math.min(Number(dtSec) || 0, 0.5));
  world.tick++;
  world.timeSec += dt;
  const events = [];
  const posSnapshot = JSON.parse(JSON.stringify(positions || []));
  for (const p of posSnapshot) ensurePlayer(world, p.id);
  ensureEnemies(world, posSnapshot);
  events.push(...Enemies.stepEnemies({
    world, positions: posSnapshot, dt, rng: () => rngNext(world),
    onPlayerDamage: (pid, amount, enemy) =>
      damagePlayer(world, pid, amount, enemy.id, events),
    onProjectile: (enemy, target) => {
      if (Object.keys(world.projectiles).length >=
          Balance.MAX_PROJECTILES) return;
      const b = Balance.ENEMIES.spore;
      const ang = Math.atan2(target.y - enemy.y, target.x - enemy.x);
      const id = 'proj-' + (world.nextProjectileSeq++);
      world.projectiles[id] = { id, x: enemy.x, y: enemy.y,
        vx: Math.cos(ang) * b.projectileSpeed,
        vy: Math.sin(ang) * b.projectileSpeed, damage: b.damage,
        ownerId: enemy.id, bornTick: world.tick,
        ttlTicks: Math.round(b.projectileTtlSec * 10) };
    },
  }));
  stepProjectiles(world, posSnapshot, dt, events);
  cleanupCorpses(world);
  try { require('./combat.js').refreshLocks(world, posSnapshot); }
  catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  for (const p of positions || []) {
    if (!p.online) continue;
    ensurePlayer(world, p.id);
    for (const point of Map.POINTS) {
      const d = Math.hypot(p.x - point.x, p.y - point.y);
      if (d > Map.DISCOVER_RANGE) continue;
      if (!world.discovered[point.id]) {
        world.discovered[point.id] = { by: p.id, tick: world.tick };
        events.push({ eventSeq: ++world.eventSeq, type: 'discovered',
          pointId: point.id, by: p.id });
      }
      if (point.kind === 'checkpoint') {
        const ps = world.players[p.id];
        if (!world.checkpoints[point.id] || ps.checkpointId !== point.id) {
          world.checkpoints[point.id] = true;
          ps.checkpointId = point.id;
          events.push({ eventSeq: ++world.eventSeq,
            type: 'checkpoint', pointId: point.id, by: p.id });
        }
      }
    }
  }
  return events;
}
/* Consistent snapshot copy (§4.2): deep copy taken inside the room
   serial queue; snapshotSeq increments monotonically and
   lastAppliedEventSeq is read in the same critical section, so the
   copy and its recovery boundary always describe the same instant. */
function snapshot(world) {
  world.snapshotSeq++;
  world.lastAppliedEventSeq = world.eventSeq;
  return JSON.parse(JSON.stringify(world));
}
/* Public (broadcast) view. Deep-copied so a retained broadcast
   baseline can never alias live state. This full view is sent ONLY
   on join/reconnect, client resync, or phase switch (§4.2); the
   per-tick broadcast is the field delta below. */
function publicWorld(world) {
  const players = {};
  for (const [id, p] of Object.entries(world.players)) {
    const copy = Object.assign({}, p);
    delete copy.shotRecords; // private idempotency records
    players[id] = copy;
  }
  const roundEntities = (obj) => {
    const out = {};
    for (const [id, e] of Object.entries(obj || {})) {
      out[id] = Object.assign({}, e,
        { x: Math.round(e.x), y: Math.round(e.y) });
      if (Number.isFinite(e.facing)) {
        out[id].facing = Math.round(e.facing * 1000) / 1000;
      }
    }
    return out;
  };
  return JSON.parse(JSON.stringify({
    worldSaveVersion: world.worldSaveVersion, mapId: world.mapId,
    tick: world.tick, timeSec: Math.floor(world.timeSec),
    players, checkpoints: world.checkpoints,
    discovered: world.discovered, resourceNodes: world.resourceNodes,
    enemies: roundEntities(world.enemies),
    projectiles: roundEntities(world.projectiles),
    drops: roundEntities(world.drops),
    notice: world.notice,
  }));
}
/* §4.2 incremental broadcast: nested field diff between two public
   views. Only actually-changed fields appear (e.g. one player's hp,
   one newly discovered point); unchanged subtrees are omitted
   entirely, never re-sent. Deleted keys are reported as paths in
   `removed` so reconstruction stays exact. Arrays are values. */
function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function diffWorld(prev, curr) {
  const delta = {}, removed = [];
  (function walk(p, c, path, out) {
    for (const key of Object.keys(c)) {
      const pv = p ? p[key] : undefined, cv = c[key];
      if (isPlainObject(cv) && isPlainObject(pv)) {
        const sub = {};
        walk(pv, cv, path.concat(key), sub);
        if (Object.keys(sub).length) out[key] = sub;
      } else if (JSON.stringify(pv) !== JSON.stringify(cv)) {
        out[key] = JSON.parse(JSON.stringify(cv));
      }
    }
    if (p) for (const key of Object.keys(p)) {
      if (!Object.prototype.hasOwnProperty.call(c, key)) {
        removed.push(path.concat(key));
      }
    }
  })(prev || {}, curr || {}, [], delta);
  return { delta, removed };
}
/* Reconstruct the current public view from a cached full view plus
   one delta. Pure: the base is not mutated. The browser client
   applies the identical merge (coop/coop.js); tests prove both
   players reconstruct the server view from full + deltas. */
function applyWorldDelta(base, delta, removed) {
  const out = JSON.parse(JSON.stringify(base || {}));
  (function merge(dst, src) {
    for (const key of Object.keys(src || {})) {
      if (isPlainObject(src[key]) && isPlainObject(dst[key])) {
        merge(dst[key], src[key]);
      } else {
        dst[key] = JSON.parse(JSON.stringify(src[key]));
      }
    }
  })(out, delta);
  for (const path of removed || []) {
    let node = out;
    for (let i = 0; i < path.length - 1 && node; i++) node = node[path[i]];
    if (node) delete node[path[path.length - 1]];
  }
  return out;
}
module.exports = { WORLD_SAVE_VERSION, TICK_HZ, SNAPSHOT_INTERVAL_MS,
  newWorld, loadWorld, ensurePlayer, tick, snapshot, publicWorld,
  diffWorld, applyWorldDelta, damagePlayer, rngNext, ensureEnemies,
  newPlayerState };
