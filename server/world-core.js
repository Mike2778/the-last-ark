'use strict';
/* Demo 1.4-A world state core (plan §3/§4): pure logic, no I/O.
   Server-authoritative skeleton only — players' HP/energy,
   checkpoints, shared discovery markers, resource-node placeholder
   state, tick clock and the snapshot/event-log boundary fields.
   Combat (1.4-B), downed/rescue (1.4-C), gathering (1.4-D) and
   consoles/Boss (1.4-E) are deliberately NOT implemented here.
   Deterministic: clock/RNG are injectable; tick() takes dt. */
const Map = require('./world-map.js');

const WORLD_SAVE_VERSION = 1; // independent of legacy saveVersion (§4.7)
const TICK_HZ = 10;
const SNAPSHOT_INTERVAL_MS = 15000;

function newPlayerState() {
  return { hp: 100, maxHp: 100, energy: 100, maxEnergy: 100,
    checkpointId: 'medical-bay', downed: false };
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
    w.players[pid] = s;
  }
  return w;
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
  return JSON.parse(JSON.stringify({
    worldSaveVersion: world.worldSaveVersion, mapId: world.mapId,
    tick: world.tick, timeSec: Math.floor(world.timeSec),
    players: world.players, checkpoints: world.checkpoints,
    discovered: world.discovered, resourceNodes: world.resourceNodes,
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
  diffWorld, applyWorldDelta };
