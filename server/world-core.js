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
/* Public (broadcast) view: full skeleton state is small (<1KiB);
   incremental field deltas arrive with combat in 1.4-B. */
function publicWorld(world) {
  return {
    worldSaveVersion: world.worldSaveVersion, mapId: world.mapId,
    tick: world.tick, timeSec: Math.floor(world.timeSec),
    players: world.players, checkpoints: world.checkpoints,
    discovered: world.discovered, resourceNodes: world.resourceNodes,
    notice: world.notice,
  };
}
module.exports = { WORLD_SAVE_VERSION, TICK_HZ, SNAPSHOT_INTERVAL_MS,
  newWorld, loadWorld, ensurePlayer, tick, snapshot, publicWorld };
