'use strict';
/* 《最后的方舟》coop phase-1 server: HTTP static + WebSocket rooms.
   WebSocket via the `ws` library (npm install first).
   Run: node server/server.js  (PORT, ARK_DB, NODE_ENV,
   ARK_ALLOWED_ORIGINS, ARK_ALLOW_NO_ORIGIN, ARK_MAX_ROOMS env)
   Single-player is untouched: this server only serves coop/ + src assets
   read-only and never writes the single-player save. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createWebSocketServer } = require('./ws.js');
const { RateLimiter } = require('./rate-limit.js');
const { openStore } = require('./store.js');
const { RoomManager } = require('./rooms.js');
const Scene = require('./scene.js');

const ROOT = path.join(__dirname, '..');
const STATIC = {
  '/': ['coop/index.html', 'text/html; charset=utf-8'],
  '/coop.js': ['coop/coop.js', 'text/javascript; charset=utf-8'],
  '/coop.css': ['coop/coop.css', 'text/css; charset=utf-8'],
  '/scene-map.js': ['coop/scene-map.js', 'text/javascript; charset=utf-8'],
  '/scene.js': ['coop/scene.js', 'text/javascript; charset=utf-8'],
  '/healthz': null,
};

function createServer(opts) {
  opts = opts || {};
  const store = openStore(opts.dbPath || process.env.ARK_DB ||
    path.join(__dirname, 'data', 'rooms.db'));
  const manager = new RoomManager(store, opts);
  // Per-IP sliding-window limits; expired records are pruned on hit
  // and by the sweep timer so neither map grows unbounded.
  const joinLimiter = new RateLimiter({   // invite-code guessing guard
    limit: opts.joinLimit || 20, windowMs: opts.joinWindowMs || 60000 });
  const createLimiter = new RateLimiter({ // mass room-creation guard
    limit: opts.createLimit || 10, windowMs: opts.createWindowMs || 600000 });
  const maxRooms = opts.maxRooms || Number(process.env.ARK_MAX_ROOMS || 1000);
  const wss = createWebSocketServer(opts);
  let liveConns = 0;
  const maxConns = opts.maxConns || 2000;
  function send(conn, obj) { conn.send(JSON.stringify(obj)); }
  function broadcast(room) {
    const msg = JSON.stringify({ type: 'state', state: room.publicState() });
    for (const conn of room.conns.values()) conn.send(msg);
  }
  function broadcastPositions(room) {
    const msg = JSON.stringify({ type: 'positions',
      players: room.publicState().players });
    for (const conn of room.conns.values()) conn.send(msg);
  }
  function refreshStatus(room) {
    if (room.status === 'lobby' && room.players.length === 2 &&
        room.players.every((p) => p.ready && p.online)) {
      room.status = 'playing';
    } else if (room.status === 'playing' && !room.bothOnline()) {
      room.status = 'paused';
    } else if (room.status === 'paused' && room.bothOnline()) {
      room.status = 'playing';
    }
    manager.persist(room);
  }

  const server = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0];
    if (url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, rooms: manager.rooms.size, store: store.kind }));
    }
    const entry = STATIC[url];
    if (!entry || req.method !== 'GET') { res.writeHead(404); return res.end('not found'); }
    fs.readFile(path.join(ROOT, entry[0]), (err, data) => {
      if (err) { res.writeHead(500); return res.end('error'); }
      res.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  });

  server.on('upgrade', (req, socket, head) => {
    if ((req.url || '').split('?')[0] !== '/ws') { socket.destroy(); return; }
    if (liveConns >= maxConns) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (conn) => {
      liveConns++;
      const ip = req.socket.remoteAddress || 'unknown';
      let session = null; // {room, player}
      let msgCount = 0, windowStart = Date.now();

      // A session is current only while this socket is the one bound
      // to the player. Reconnect replaces the binding BEFORE the old
      // socket's close event fires; that late close (and any late
      // message from the replaced socket) must not mark the player
      // offline or execute operations (Demo 1.2 reconnect race fix).
      function isCurrent() {
        return !!session && !session.superseded &&
          session.room.conns.get(session.player.id) === conn;
      }
      function bind(room, player) {
        const old = room.conns.get(player.id);
        if (old && old !== conn) {
          if (old.arkSession) old.arkSession.superseded = true;
          old.close(4000); // one live socket per player
        }
        session = { room, player, superseded: false };
        conn.arkSession = session;
        room.conns.set(player.id, conn);
        player.online = true; player.lastSeen = Date.now();
        refreshStatus(room); broadcast(room); broadcastPositions(room);
      }
      conn.on('message', (text) => {
        const now = Date.now();
        let m;
        try { m = JSON.parse(text); } catch (e) {
          return send(conn, { type: 'error', error: 'bad-json' });
        }
        if (!m || typeof m.type !== 'string') {
          return send(conn, { type: 'error', error: 'bad-message' });
        }
        if (now - windowStart > 10000) { windowStart = now; msgCount = 0; }
        if (++msgCount > (m.type === 'move' ? 600 : 100)) {
          return send(conn, { type: 'error', error: 'rate-limited' });
        }
        if (m.type === 'create') {
          if (session) return send(conn, { type: 'error', error: 'already-in-room' });
          if (createLimiter.hit(ip)) return send(conn, { type: 'error', error: 'rate-limited' });
          if (manager.rooms.size >= maxRooms) return send(conn, { type: 'error', error: 'server-full' });
          const { room, player } = manager.createRoom(m.nickname);
          send(conn, { type: 'joined', code: room.code, playerId: player.id, token: player.token });
          bind(room, room.players[0]);
          return;
        }
        if (m.type === 'join') {
          if (session) return send(conn, { type: 'error', error: 'already-in-room' });
          if (joinLimiter.hit(ip)) return send(conn, { type: 'error', error: 'rate-limited' });
          const r = manager.joinRoom(m.code, m.nickname);
          if (r.error) return send(conn, { type: 'error', error: r.error });
          send(conn, { type: 'joined', code: r.room.code, playerId: r.player.id, token: r.player.token });
          bind(r.room, r.room.players[r.room.players.length - 1]);
          return;
        }
        if (m.type === 'reconnect') {
          if (session) return send(conn, { type: 'error', error: 'already-in-room' });
          if (joinLimiter.hit(ip)) return send(conn, { type: 'error', error: 'rate-limited' });
          const r = manager.authenticate(m.code, m.playerId, m.token);
          if (r.error) return send(conn, { type: 'error', error: r.error });
          send(conn, { type: 'joined', code: r.room.code, playerId: r.player.id, reconnected: true });
          bind(r.room, r.player);
          return;
        }
        if (!session) return send(conn, { type: 'error', error: 'not-in-room' });
        if (!isCurrent()) return send(conn, { type: 'error', error: 'superseded' });
        const { room, player } = session;
        player.lastSeen = Date.now();
        if (m.type === 'move') {
          const r = Scene.applyMove(room, player, m, now);
          if (!r.ok) {
            if (r.reason !== 'move-rate-limited') {
              send(conn, { type: 'moveRejected', reason: r.reason });
            }
            return;
          }
          if (r.stopped) manager.persist(room); // save resting position
          broadcastPositions(room);
          return;
        }
        if (m.type === 'interact') {
          room.enqueue(() => {
            if (!isCurrent()) return send(conn, { type: 'error', error: 'superseded' });
            const result = Scene.applyInteract(manager, room, player, m);
            send(conn, { type: 'interactResult', result });
            broadcast(room);
          });
          return;
        }
        if (m.type === 'ready') {
          player.ready = !!m.ready;
          refreshStatus(room); broadcast(room);
          return;
        }
        if (m.type === 'action') {
          room.enqueue(() => {
            if (!isCurrent()) { // replaced while queued: never settle
              return send(conn, { type: 'error', error: 'superseded' });
            }
            const { result, duplicate } = manager.applyAction(
              room, player, m.actionId, m.action, m.payload);
            send(conn, { type: 'actionResult', actionId: m.actionId, result, duplicate });
            broadcast(room);
          });
          return;
        }
        if (m.type === 'closeRoom') {
          if (room.players[0].id !== player.id) {
            return send(conn, { type: 'error', error: 'only-host-can-close' });
          }
          broadcast(room);
          manager.closeRoom(room);
          session = null;
          return;
        }
        if (m.type === 'leave') { conn.close(1000); return; }
        send(conn, { type: 'error', error: 'unknown-type' });
      });
      conn.on('close', () => {
        liveConns = Math.max(0, liveConns - 1);
        if (!session) return;
        const { room, player } = session;
        const wasCurrent = isCurrent();
        session = null;
        // Late close of a replaced socket: the player already lives
        // on a newer connection — do not touch online/status.
        if (!wasCurrent) return;
        room.conns.delete(player.id);
        player.online = false; player.lastSeen = Date.now();
        Scene.stopPlayer(player); // avatar stops, shows offline
        manager.persist(room);
        if (room.status !== 'closed' && manager.rooms.has(room.code)) {
          refreshStatus(room); // playing -> paused while anyone offline
          broadcast(room); broadcastPositions(room);
        }
      });
    });
  });

  const tickTimer = setInterval(() => {
    for (const room of manager.tickAll(1)) broadcast(room);
  }, 1000);
  const sweepTimer = setInterval(() => {
    manager.sweepExpired();
    joinLimiter.cleanup(); createLimiter.cleanup();
  }, 60000);
  const pingTimer = setInterval(() => {
    for (const room of manager.rooms.values()) {
      for (const conn of room.conns.values()) {
        if (!conn.isAlive) { conn.terminate(); continue; } // dead socket
        conn.isAlive = false; conn.ping();
      }
    }
  }, 30000);
  server.on('close', () => {
    clearInterval(tickTimer); clearInterval(sweepTimer); clearInterval(pingTimer);
    wss.close(); store.close();
  });
  server.arkManager = manager;
  server.arkRateLimiters = { join: joinLimiter, create: createLimiter };
  server.arkStore = store;
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  createServer().listen(port, () => {
    console.log('The Last Ark coop server on http://localhost:' + port +
      '  (ws: /ws, health: /healthz)');
  });
}

module.exports = { createServer };
