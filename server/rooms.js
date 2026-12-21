'use strict';
/* 《最后的方舟》coop phase 1: server-authoritative 2-player rooms.
   - Shared world state lives ONLY here; clients send intents.
   - Every intent is validated by the same pure core (src/game-core.js)
     that single-player uses, so gating/costs cannot be bypassed.
   - Concurrency: Node is single-threaded and each room processes
     messages through a serial queue, so two simultaneous builds can
     never both pass canAfford against the same resources.
   - Idempotency: every action carries a client-generated actionId;
     dedup key is (playerId, actionId), so both players may reuse
     the same actionId independently. Processed keys are persisted
     and replay the original result instead of applying twice,
     including after disconnect/retry and server restart. Transient
     rejections (not-playing / partner-offline) are NOT recorded, so
     the same actionId may be retried once the world resumes.
   - Identity: server issues playerId + 256-bit token; only the
     SHA-256 hash is stored. Nickname is display-only.
   Demo 1.3: research/explore/crisisAction/repairArk are wired through
   the same authoritative core + idempotency channel. storyChoice stays
   an explicit stub until the two-player confirm rule is approved. */
const crypto = require('node:crypto');
const Core = require('../src/game-core.js');
const Scene = require('./scene.js');
const World = require('./world-core.js');

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
const CODE_LEN = 8; // 31^8 ≈ 8.5e11, plus join rate-limiting in server.js
const MAX_PLAYERS = 2;
const ACTION_ID_KEEP = 500;

function randomCode() {
  const bytes = crypto.randomBytes(CODE_LEN);
  let s = '';
  for (let i = 0; i < CODE_LEN; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return s;
}
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}
function tokenMatches(token, hash) {
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(String(hash || ''), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function cleanNickname(n) {
  const s = String(n == null ? '' : n).replace(/[<>&"']/g, '').trim().slice(0, 16);
  return s || '幸存者';
}

class Room {
  constructor(code, saved) {
    this.code = code;
    this.createdAt = (saved && saved.createdAt) || Date.now();
    this.status = (saved && saved.status) || 'lobby'; // lobby|playing|paused|closed
    if (this.status === 'playing') this.status = 'paused'; // restored rooms start paused
    this.players = (saved && saved.players) || []; // {id,nickname,tokenHash,ready,online,lastSeen}
    this.players.forEach((p, i) => { p.online = false; p.ready = this.status === 'lobby' ? !!p.ready : true;
      p.pos = Scene.cleanPos(p.pos, i); p.lastMoveAt = 0; });
    this.game = (saved && saved.game) || Core.newState();
    // Demo 1.4-A world skeleton (§4.7: legacy rooms keep identity,
    // world resets with notice; incremental resources never convert)
    this.world = World.loadWorld(saved && saved.world);
    this.players.forEach((p) => World.ensurePlayer(this.world, p.id));
    this.lastWorldSnapshotAt = 0;
    // §4.2 world broadcast sync (runtime only, never serialized):
    // monotonic broadcast seq (independent of the persistent
    // eventSeq) + the last delta-broadcast public view as baseline.
    this.worldBroadcastSeq = 0;
    this.lastWorldPublic = null;
    this.seq = (saved && saved.seq) || 0;
    this.processed = new Map((saved && saved.processed) || []); // playerId:actionId -> result
    this.queue = Promise.resolve();
    this.conns = new Map(); // playerId -> connection (runtime only)
  }
  serialize() {
    return {
      code: this.code, createdAt: this.createdAt, status: this.status,
      players: this.players.map((p) => ({
        id: p.id, nickname: p.nickname, tokenHash: p.tokenHash,
        ready: p.ready, lastSeen: p.lastSeen,
        pos: { x: p.pos.x, y: p.pos.y, dir: p.pos.dir },
      })),
      game: this.game, world: this.world, seq: this.seq,
      processed: Array.from(this.processed.entries()).slice(-ACTION_ID_KEEP),
    };
  }
  publicState() {
    return {
      code: this.code, status: this.status, seq: this.seq,
      players: this.players.map((p, i) => ({
        id: p.id, nickname: p.nickname, ready: p.ready, online: !!p.online,
        slot: i, x: p.pos.x, y: p.pos.y, dir: p.pos.dir, moving: !!p.pos.moving,
      })),
      game: this.game,
      // No world view here: `state` is broadcast on actions and the
      // 1Hz legacy tick, so embedding the full world would re-send
      // it constantly. World sync is its own channel (§4.2): full
      // only on join/reconnect/resync/phase, deltas per world tick.
      catalog: CATALOG,
      crises: Core.crisisStatus(this.game),
    };
  }
  /* Full world snapshot message (§4.2: join/reconnect/resync/phase
     switch ONLY). Carries the current broadcast seq so the client
     can continue with the next delta; does not move the shared
     delta baseline (the other player may still need fields that
     changed since it, e.g. a newly joined player). The first full
     view of a room also seeds the baseline. */
  worldFullMessage(reason) {
    const world = World.publicWorld(this.world);
    if (!this.lastWorldPublic) this.lastWorldPublic = world;
    return { type: 'world', full: true, reason: reason || 'join',
      seq: this.worldBroadcastSeq, world, events: [] };
  }
  /* Per-tick incremental world message (§4.2 default): only fields
     changed since the last broadcast, with seq/baseSeq so clients
     can detect a lost delta and request resync. Returns null when
     nothing changed and there are no events (nothing to send). */
  worldDeltaMessage(events) {
    if (!this.lastWorldPublic) return this.worldFullMessage('join');
    const curr = World.publicWorld(this.world);
    const { delta, removed } = World.diffWorld(this.lastWorldPublic, curr);
    const ev = events || [];
    if (!Object.keys(delta).length && !removed.length && !ev.length) {
      return null;
    }
    const baseSeq = this.worldBroadcastSeq;
    this.worldBroadcastSeq++;
    this.lastWorldPublic = curr;
    const msg = { type: 'world', full: false,
      seq: this.worldBroadcastSeq, baseSeq, delta };
    if (removed.length) msg.removed = removed;
    if (ev.length) msg.events = ev;
    return msg;
  }
  bothOnline() {
    return this.players.length === MAX_PLAYERS && this.players.every((p) => p.online);
  }
  enqueue(fn) {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(() => {}, () => {});
    return run;
  }
}

/* Read-only catalog so clients can label shared-survival actions.
   Costs shown are base costs; the server/core remain authoritative. */
const CATALOG = {
  buildings: Object.entries(Core.BUILDINGS).map(([id, b]) => ({ id, name: b.name || id, cost: b.cost })),
  techs: Core.TECHS.map((t) => ({ id: t.id, name: t.name || t.id, cost: t.cost })),
  zones: Core.ZONES.map((z) => ({ id: z.id, name: z.name || z.id, cost: z.cost })),
  arkStages: Core.ARK_STAGES.map((a) => ({ id: a.id, name: a.name || a.id, cost: a.cost })),
  // Crisis action costs for client labels (repair-fault UI); the
  // core still validates and charges authoritatively.
  crisis: {
    faultRepairCost: (Core.BALANCE.crisis || {}).faultRepairCost || { scrap: 50 },
    emergencyHarvest: (Core.BALANCE.crisis || {}).emergencyHarvest || null,
  },
};

/* Enabled actions run through the authoritative core. Every handler
   validates availability first, so illegal/unlocked/unaffordable
   intents are rejected server-side; claimQuests after each settle. */
const ACTION_HANDLERS = {
  scavenge(room) {
    const amount = Core.scavenge(room.game);
    Core.claimQuests(room.game);
    return { ok: amount > 0, amount };
  },
  build(room, payload) {
    const id = String(payload.buildingId || '');
    const avail = Core.buildAvailable(room.game, id);
    if (!avail.ok) return { ok: false, reason: avail.reason };
    const ok = Core.build(room.game, id);
    if (ok) Core.claimQuests(room.game);
    return { ok };
  },
  // --- Demo 1.3 shared survival (P1) ---
  research(room, payload) {
    const id = String(payload.techId || '');
    const avail = Core.researchAvailable(room.game, id);
    if (!avail.ok) return { ok: false, reason: avail.reason, missing: avail.missing };
    const ok = Core.research(room.game, id);
    if (ok) Core.claimQuests(room.game);
    return { ok, techId: id };
  },
  explore(room, payload) {
    const id = String(payload.zoneId || '');
    const avail = Core.zoneAvailable(room.game, id);
    if (!avail.ok) return { ok: false, reason: avail.reason, missing: avail.missing };
    // Server-side seeded RNG inside core; clients never roll dice.
    const ok = Core.explore(room.game, id);
    if (ok) Core.claimQuests(room.game);
    return { ok, zoneId: id, event: ok ? room.game.lastEvent : null };
  },
  crisisAction(room, payload) {
    const id = String(payload.crisisId || '');
    if (id === 'repair-fault') {
      const buildingId = String(payload.buildingId || '');
      const ok = Core.repairFault(room.game, buildingId);
      return { ok, crisisId: id, buildingId, reason: ok ? null : 'cannot-repair' };
    }
    const r = Core.crisisAction(room.game, id);
    return { ...r, crisisId: id };
  },
  repairArk(room, payload) {
    const id = String(payload.stageId || '');
    const avail = Core.arkAvailable(room.game, id);
    if (!avail.ok) return { ok: false, reason: avail.reason, missing: avail.missing };
    const ok = Core.repairArk(room.game, id);
    if (ok) Core.claimQuests(room.game);
    return { ok, stageId: id };
  },
  // Story needs an approved two-player confirm rule; not half-built.
  storyChoice() { return { ok: false, reason: 'phase2-not-implemented' }; },
};

class RoomManager {
  constructor(store, opts) {
    this.store = store;
    this.rooms = new Map();
    this.ttlMs = (opts && opts.ttlMs) || 24 * 3600 * 1000;
    for (const row of store.loadAll()) {
      if (row.data && row.data.status !== 'closed') {
        this.rooms.set(row.code, new Room(row.code, row.data));
      }
    }
  }
  persist(room) { this.store.upsert(room.code, room.serialize()); }
  createRoom(nickname) {
    let code = randomCode();
    while (this.rooms.has(code)) code = randomCode();
    const room = new Room(code);
    const player = this._addPlayer(room, nickname);
    this.rooms.set(code, room);
    this.persist(room);
    return { room, player };
  }
  _addPlayer(room, nickname) {
    const token = crypto.randomBytes(32).toString('hex');
    const player = {
      id: crypto.randomBytes(8).toString('hex'),
      nickname: cleanNickname(nickname),
      tokenHash: hashToken(token), ready: false, online: false, lastSeen: Date.now(),
      pos: Scene.spawnFor(room.players.length), lastMoveAt: 0,
    };
    room.players.push(player);
    World.ensurePlayer(room.world, player.id);
    return { ...player, token }; // token returned once, never stored raw
  }
  joinRoom(code, nickname) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room || room.status === 'closed') return { error: 'room-not-found' };
    if (room.players.length >= MAX_PLAYERS) return { error: 'room-full' };
    const player = this._addPlayer(room, nickname);
    this.persist(room);
    return { room, player };
  }
  authenticate(code, playerId, token) {
    const room = this.rooms.get(String(code || '').toUpperCase().trim());
    if (!room || room.status === 'closed') return { error: 'room-not-found' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player || !tokenMatches(token, player.tokenHash)) return { error: 'bad-credentials' };
    return { room, player };
  }
  /* Returns {result, duplicate}. Dedup key = playerId + ':' + actionId:
     the same actionId from the other player is a distinct action.
     Legacy pre-review records keyed by bare actionId are still honoured
     as duplicates (never re-applied) after upgrade. */
  applyAction(room, player, actionId, action, payload) {
    if (typeof actionId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(actionId)) {
      return { result: { ok: false, reason: 'bad-action-id' }, duplicate: false };
    }
    const key = player.id + ':' + actionId;
    if (room.processed.has(key)) {
      return { result: room.processed.get(key), duplicate: true };
    }
    if (room.processed.has(actionId)) { // legacy record, player unknown
      return { result: room.processed.get(actionId), duplicate: true };
    }
    // Transient states: reject without consuming the actionId, so a
    // retry after reconnect/resume can still settle exactly once.
    if (room.status !== 'playing') {
      return { result: { ok: false, reason: 'not-playing', status: room.status }, duplicate: false };
    }
    if (!room.bothOnline()) {
      return { result: { ok: false, reason: 'partner-offline' }, duplicate: false };
    }
    const result = Object.prototype.hasOwnProperty.call(ACTION_HANDLERS, action)
      ? ACTION_HANDLERS[action](room, payload || {}, player)
      : { ok: false, reason: 'unknown-action' };
    room.processed.set(key, result);
    while (room.processed.size > ACTION_ID_KEEP) {
      room.processed.delete(room.processed.keys().next().value);
    }
    room.seq++;
    this.persist(room);
    return { result, duplicate: false };
  }
  /* Server tick: shared world advances ONLY while both players online
     and the game has started. Either player offline => paused. */
  tickAll(dtSec) {
    const changed = [];
    for (const room of this.rooms.values()) {
      if (room.status === 'playing' && room.bothOnline()) {
        Core.tick(room.game, dtSec);
        Core.claimQuests(room.game);
        room.seq++;
        // §4.2 tick/persistence separation: no sync write per tick;
        // persisted on actions, status change, disconnect and the
        // 15s world snapshot (worldTickAll).
        changed.push(room);
      }
    }
    return changed;
  }
  /* Demo 1.4-A world tick at 10Hz (server timer). Advances only
     while playing + both online (disconnect freezes the world).
     Returns rooms whose world changed (for incremental broadcast)
     plus critical events; persists ONLY on critical events
     (discovery/checkpoint) or the 15s snapshot, never per tick. */
  worldTickAll(dtSec, now) {
    now = now || Date.now();
    const changed = [];
    for (const room of this.rooms.values()) {
      if (room.status !== 'playing' || !room.bothOnline()) continue;
      const events = World.tick(room.world, dtSec,
        room.players.map((p) => ({ id: p.id, x: p.pos.x, y: p.pos.y,
          online: !!p.online })));
      let persisted = false;
      if (events.length) { this.persist(room); persisted = true; }
      if (now - room.lastWorldSnapshotAt >= World.SNAPSHOT_INTERVAL_MS) {
        room.lastWorldSnapshotAt = now;
        World.snapshot(room.world); // seq + boundary, same instant
        if (!persisted) this.persist(room);
      }
      changed.push({ room, events });
    }
    return changed;
  }
  closeRoom(room) {
    room.status = 'closed';
    for (const conn of room.conns.values()) conn.close(1000);
    room.conns.clear();
    this.rooms.delete(room.code);
    this.store.remove(room.code);
  }
  sweepExpired(now) {
    const t = now || Date.now();
    let removed = 0;
    for (const room of Array.from(this.rooms.values())) {
      const lastSeen = Math.max(room.createdAt, ...room.players.map((p) => p.lastSeen || 0));
      if (!room.players.some((p) => p.online) && t - lastSeen > this.ttlMs) {
        this.closeRoom(room); removed++;
      }
    }
    return removed;
  }
}

module.exports = { RoomManager, Room, ACTION_HANDLERS, MAX_PLAYERS, randomCode };
