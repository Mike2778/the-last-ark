'use strict';
/* PR #5 review-fix tests: ws protocol anomalies (raw sockets),
   Origin allowlist, room-creation rate limit + limiter cleanup,
   (playerId, actionId) idempotency, strong concurrency assertions,
   idempotency across server restart. Localhost only; NOT real
   devices / external network. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const assert = require('node:assert');
const WebSocket = require('ws');
const { createServer, resolveClientIp, parseTrustedProxies } = require('../server/server.js');
const { isOriginAllowed } = require('../server/ws.js');
const { RateLimiter } = require('../server/rate-limit.js');
const BALANCE = require('../src/balance.json');

let passed = 0;
function ok(name) { passed++; console.log('ok - ' + name); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(port, opts) {
    this.ws = new WebSocket('ws://127.0.0.1:' + port + '/ws', opts || {});
    this.queue = []; this.waiters = [];
    this.ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      const i = this.waiters.findIndex((w) => w.pred(m));
      if (i >= 0) this.waiters.splice(i, 1)[0].resolve(m); else this.queue.push(m);
    });
    this.opened = new Promise((res, rej) => { this.ws.on('open', res); this.ws.on('error', rej); });
    this.opened.catch(() => {});
  }
  async send(obj) { await this.opened; this.ws.send(JSON.stringify(obj)); }
  waitFor(pred, ms) {
    const i = this.queue.findIndex(pred);
    if (i >= 0) return Promise.resolve(this.queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      this.waiters.push({ pred, resolve });
      setTimeout(() => reject(new Error('timeout')), ms || 5000);
    });
  }
  async latestState() {
    await sleep(200);
    let s = null;
    this.queue = this.queue.filter((m) => { if (m.type === 'state') { s = m.state; return false; } return true; });
    return s;
  }
  close() { try { this.ws.close(); } catch (e) { /* ignore */ } }
}

/* --- raw socket helpers for protocol anomaly tests --- */
function frame(opcode, payload, opts) {
  opts = opts || {};
  const fin = opts.fin === false ? 0 : 0x80;
  const rsv = opts.rsv || 0;
  const mask = opts.masked === false ? null : crypto.randomBytes(4);
  const len = payload.length;
  let head;
  if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
  else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  head[0] = fin | rsv | opcode;
  if (!mask) return Buffer.concat([head, payload]);
  head[1] |= 0x80;
  const masked = Buffer.from(payload);
  for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i & 3];
  return Buffer.concat([head, mask, masked]);
}
function rawHandshake(port, extraHeaders) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1');
    const key = crypto.randomBytes(16).toString('base64');
    let buf = Buffer.alloc(0);
    sock.on('connect', () => {
      sock.write('GET /ws HTTP/1.1\r\nHost: 127.0.0.1:' + port + '\r\n' +
        'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
        'Sec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n' +
        (extraHeaders || '') + '\r\n');
    });
    sock.on('data', function onData(d) {
      buf = Buffer.concat([buf, d]);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx < 0) return;
      sock.removeListener('data', onData);
      resolve({ sock, statusLine: buf.subarray(0, idx).toString().split('\r\n')[0],
        rest: buf.subarray(idx + 4) });
    });
    sock.on('error', reject);
    setTimeout(() => reject(new Error('handshake timeout')), 5000);
  });
}
function readFrames(sock, initial, ms) {
  return new Promise((resolve) => {
    let buf = initial || Buffer.alloc(0);
    const frames = [];
    const timer = setTimeout(done, ms || 800);
    function done() { sock.removeListener('data', onData); resolve(frames); }
    function onData(d) {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) return;
        let len = buf[1] & 0x7f, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (buf.length < off + len) return;
        frames.push({ opcode: buf[0] & 0x0f, payload: buf.subarray(off, off + len) });
        buf = buf.subarray(off + len);
      }
    }
    sock.on('data', onData);
    sock.on('close', () => { clearTimeout(timer); done(); });
    if (buf.length) onData(Buffer.alloc(0));
  });
}
const closeCode = (frames) => {
  const f = frames.find((x) => x.opcode === 0x8);
  return f && f.payload.length >= 2 ? f.payload.readUInt16BE(0) : null;
};

async function main() {
  /* Origin policy unit checks */
  assert.strictEqual(isOriginAllowed('https://evil.example', 'ark.example.com', { production: true }), false);
  assert.strictEqual(isOriginAllowed('https://ark.example.com', 'ark.example.com', { production: true }), true);
  assert.strictEqual(isOriginAllowed('https://app.example.com', 'ark.example.com',
    { production: true, allowedOrigins: ['https://app.example.com'] }), true);
  assert.strictEqual(isOriginAllowed(undefined, 'ark.example.com', { production: true }), false);
  assert.strictEqual(isOriginAllowed(undefined, 'x', { production: false }), true);
  assert.strictEqual(isOriginAllowed('http://localhost:5173', '127.0.0.1:8080', { production: false }), true);
  assert.strictEqual(isOriginAllowed('not a url', 'x', { production: false }), false);
  ok('origin policy: prod rejects arbitrary/no origin, allows same-origin + allowlist');

  /* Trusted-proxy / X-Forwarded-For (Demo 1.2 review, P1) */
  const fakeReq = (peer, xff) => ({ socket: { remoteAddress: peer },
    headers: xff ? { 'x-forwarded-for': xff } : {} });
  // Direct deployment: no trusted proxies -> XFF is spoofable, ignored.
  assert.strictEqual(resolveClientIp(fakeReq('203.0.113.9', '198.51.100.1'), []),
    '203.0.113.9');
  assert.deepStrictEqual(parseTrustedProxies('*'), [], 'no trust-all switch');
  assert.strictEqual(resolveClientIp(fakeReq('203.0.113.9', '198.51.100.1'),
    parseTrustedProxies('*')), '203.0.113.9');
  // Untrusted peer claiming to be a proxy: ignored.
  assert.strictEqual(resolveClientIp(fakeReq('203.0.113.9', '198.51.100.1'),
    ['127.0.0.1']), '203.0.113.9');
  // Trusted loopback proxy: client is the XFF entry.
  assert.strictEqual(resolveClientIp(fakeReq('127.0.0.1', '198.51.100.1'),
    ['127.0.0.1']), '198.51.100.1');
  // CIDR-trusted proxy range + multi-hop: skip trusted hops from right.
  assert.strictEqual(resolveClientIp(
    fakeReq('172.17.0.2', '198.51.100.1, 172.17.0.3, 10.0.0.5'),
    ['172.16.0.0/12', '10.0.0.0/8']), '198.51.100.1');
  // Spoofed prepended entries cannot hide the real client: the first
  // untrusted hop from the right wins, not the leftmost claim.
  assert.strictEqual(resolveClientIp(
    fakeReq('127.0.0.1', '1.2.3.4, 198.51.100.7'), ['127.0.0.1']),
    '198.51.100.7');
  // Malformed chain / missing header fall back to the socket peer.
  assert.strictEqual(resolveClientIp(fakeReq('127.0.0.1', 'not-an-ip'),
    ['127.0.0.1']), '127.0.0.1');
  assert.strictEqual(resolveClientIp(fakeReq('::ffff:127.0.0.1', null),
    ['127.0.0.1']), '127.0.0.1');
  ok('trusted proxy: XFF honoured only from configured proxies, spoof-proof');

  /* Integration: behind a trusted proxy, create-limit buckets key on
     the forwarded client IP, so two real clients do not share quota
     while the same client is still limited. */
  {
    const pdir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark-proxy-'));
    const pserver = createServer({ dbPath: path.join(pdir, 'rooms.db'),
      trustedProxies: ['127.0.0.1'], createLimit: 1, createWindowMs: 60000 });
    await new Promise((r) => pserver.listen(0, '127.0.0.1', r));
    const pport = pserver.address().port;
    const mk = (xff) => new Client(pport, { headers: { 'x-forwarded-for': xff } });
    const c1 = mk('198.51.100.1');
    await c1.send({ type: 'create', nickname: 'P1' });
    await c1.waitFor((m) => m.type === 'joined');
    const c2 = mk('198.51.100.2'); // different client behind same proxy
    await c2.send({ type: 'create', nickname: 'P2' });
    await c2.waitFor((m) => m.type === 'joined');
    const c3 = mk('198.51.100.1'); // same client again: limited
    await c3.send({ type: 'create', nickname: 'P3' });
    const limited = await c3.waitFor((m) => m.type === 'error');
    assert.strictEqual(limited.error, 'rate-limited');
    c1.close(); c2.close(); c3.close(); await sleep(150);
    await new Promise((r) => pserver.close(r));
    fs.rmSync(pdir, { recursive: true, force: true });
    ok('trusted proxy integration: per-client create quota behind proxy');
  }

  /* RateLimiter expiry cleanup */
  const rl = new RateLimiter({ limit: 2, windowMs: 1000 });
  assert.strictEqual(rl.hit('1.2.3.4', 0), false);
  assert.strictEqual(rl.hit('1.2.3.4', 100), false);
  assert.strictEqual(rl.hit('1.2.3.4', 200), true);
  assert.strictEqual(rl.cleanup(5000), 1);
  assert.strictEqual(rl.size, 0);
  ok('rate limiter: over-limit flagged, expired IP records cleaned');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark-coop-review-'));
  const dbPath = path.join(dir, 'rooms.db');
  let server = createServer({ dbPath, production: true, allowedOrigins: ['https://app.example.com'] });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  let port = server.address().port;

  /* Origin enforcement on real upgrade */
  await assert.rejects(new Client(port, { origin: 'https://evil.example' }).opened);
  ok('production upgrade from arbitrary website origin rejected (403)');
  const noOrigin = new Client(port);
  await assert.rejects(noOrigin.opened);
  ok('production upgrade without Origin rejected by default');
  const allowed = new Client(port, { origin: 'https://app.example.com' });
  await allowed.opened; allowed.close();
  const sameOrigin = new Client(port, { origin: 'http://127.0.0.1:' + port });
  await sameOrigin.opened; sameOrigin.close();
  ok('allowlisted and same-origin upgrades accepted in production');
  await new Promise((res) => server.close(res));

  /* Main flow server (dev origins) with tight create limit */
  server = createServer({ dbPath, createLimit: 3, createWindowMs: 600000 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;

  /* Protocol anomalies via raw sockets */
  {
    const { sock, statusLine } = await rawHandshake(port);
    assert.match(statusLine, /101/);
    sock.write(frame(0x1, Buffer.from('{"type":"create","nickname":"Raw"}'), { masked: false }));
    const frames = await readFrames(sock);
    assert.strictEqual(closeCode(frames), 1002);
    sock.destroy();
    ok('unmasked client frame -> close 1002');
  }
  {
    const { sock, rest } = await rawHandshake(port);
    sock.write(frame(0x9, Buffer.from('hi'))); // ping -> pong
    const frames = await readFrames(sock, rest, 600);
    const pong = frames.find((f) => f.opcode === 0x0a);
    assert.ok(pong && pong.payload.toString() === 'hi');
    sock.destroy();
    ok('ping control frame answered with pong echoing payload');
  }
  {
    const { sock, rest } = await rawHandshake(port);
    const msg = Buffer.from(JSON.stringify({ type: 'create', nickname: 'Frag' }));
    sock.write(frame(0x1, msg.subarray(0, 10), { fin: false }));
    sock.write(frame(0x0, msg.subarray(10)));
    const frames = await readFrames(sock, rest, 1000);
    const texts = frames.filter((f) => f.opcode === 0x1).map((f) => f.payload.toString());
    assert.ok(texts.some((t) => t.includes('"joined"')), texts.join('|'));
    sock.destroy();
    ok('fragmented text message reassembled and handled');
  }
  {
    const { sock } = await rawHandshake(port);
    sock.write(frame(0x2, Buffer.from([1, 2, 3]))); // binary
    assert.strictEqual(closeCode(await readFrames(sock)), 1003);
    sock.destroy();
    ok('binary frame -> close 1003 (JSON text only)');
  }
  {
    const { sock } = await rawHandshake(port);
    sock.write(frame(0x1, Buffer.from([0xff, 0xfe, 0xfd]))); // invalid UTF-8
    assert.strictEqual(closeCode(await readFrames(sock)), 1007);
    sock.destroy();
    ok('invalid UTF-8 text frame -> close 1007');
  }
  {
    const { sock } = await rawHandshake(port);
    sock.write(frame(0x1, Buffer.alloc(64 * 1024 + 1, 0x61))); // oversized
    assert.strictEqual(closeCode(await readFrames(sock, null, 1500)), 1009);
    sock.destroy();
    ok('payload over 64KiB cap -> close 1009');
  }
  {
    const { sock } = await rawHandshake(port);
    sock.write(frame(0x1, Buffer.from('x'), { rsv: 0x40 })); // RSV1 without extension
    assert.strictEqual(closeCode(await readFrames(sock)), 1002);
    sock.destroy();
    ok('RSV bit set without negotiated extension -> close 1002');
  }
  {
    const { sock } = await rawHandshake(port);
    sock.write(frame(0x9, Buffer.from('x'), { fin: false })); // fragmented control
    assert.strictEqual(closeCode(await readFrames(sock)), 1002);
    sock.destroy();
    ok('fragmented control frame -> close 1002');
  }
  {
    // Bad handshake: missing Sec-WebSocket-Key
    const status = await new Promise((resolve, reject) => {
      const sock = net.connect(port, '127.0.0.1', () => {
        sock.write('GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\n' +
          'Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\n\r\n');
      });
      sock.on('data', (d) => { resolve(d.toString().split('\r\n')[0]); sock.destroy(); });
      sock.on('error', reject);
      setTimeout(() => reject(new Error('timeout')), 5000);
    });
    assert.match(status, /400/);
    ok('handshake without Sec-WebSocket-Key -> HTTP 400');
  }

  /* Room creation rate limit (limit 3; fragmented create above used 1) */
  const creators = [];
  let rateLimitedSeen = false;
  for (let i = 0; i < 5 && !rateLimitedSeen; i++) {
    const cl = new Client(port);
    await cl.send({ type: 'create', nickname: 'C' + i });
    const m = await cl.waitFor((x) => x.type === 'joined' || x.type === 'error');
    if (m.type === 'error') { assert.strictEqual(m.error, 'rate-limited'); rateLimitedSeen = true; }
    creators.push(cl);
  }
  assert.ok(rateLimitedSeen, 'create limit never triggered');
  creators.forEach((cl) => cl.close());
  ok('room creation frequency limit enforced per IP');

  /* Fresh server for gameplay assertions (clean limits + clean DB) */
  await sleep(200);
  await new Promise((res) => server.close(res));
  const db2 = path.join(dir, 'rooms2.db');
  server = createServer({ dbPath: db2 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;

  const a = new Client(port);
  await a.send({ type: 'create', nickname: 'Alice' });
  const joinedA = await a.waitFor((m) => m.type === 'joined');
  const b = new Client(port);
  await b.send({ type: 'join', code: joinedA.code, nickname: 'Bob' });
  const joinedB = await b.waitFor((m) => m.type === 'joined');
  await a.send({ type: 'ready', ready: true });
  await b.send({ type: 'ready', ready: true });
  let s = await a.latestState();
  assert.strictEqual(s.status, 'playing');

  /* Same actionId from BOTH players: distinct actions, both settle */
  const clicks0 = s.game.clicks;
  await Promise.all([
    a.send({ type: 'action', actionId: 'shared-id-0001', action: 'scavenge' }),
    b.send({ type: 'action', actionId: 'shared-id-0001', action: 'scavenge' }),
  ]);
  const ra = await a.waitFor((m) => m.type === 'actionResult' && m.actionId === 'shared-id-0001');
  const rb = await b.waitFor((m) => m.type === 'actionResult' && m.actionId === 'shared-id-0001');
  assert.strictEqual(ra.result.ok, true); assert.strictEqual(ra.duplicate, false);
  assert.strictEqual(rb.result.ok, true); assert.strictEqual(rb.duplicate, false);
  s = await a.latestState();
  assert.strictEqual(s.game.clicks - clicks0, 2);
  ok('same actionId from two players settles twice (player-scoped dedup)');

  /* Same player retry after disconnect/reconnect: no double settle */
  b.close(); await sleep(300);
  const b2 = new Client(port);
  await b2.send({ type: 'reconnect', code: joinedA.code, playerId: joinedB.playerId, token: joinedB.token });
  await b2.waitFor((m) => m.type === 'joined');
  s = await b2.latestState();
  const clicks1 = s.game.clicks;
  await b2.send({ type: 'action', actionId: 'shared-id-0001', action: 'scavenge' });
  const rRetry = await b2.waitFor((m) => m.type === 'actionResult' && m.actionId === 'shared-id-0001');
  assert.strictEqual(rRetry.duplicate, true);
  s = await b2.latestState();
  assert.strictEqual(s.game.clicks, clicks1);
  ok('disconnect + reconnect + same actionId retry does not re-settle');

  /* Strong concurrency: exactly enough scrap for ONE miner (15).
     Both build simultaneously -> exactly one succeeds, scrap
     deducted exactly once, miner count +1, never negative.
     Quests pre-claimed in test setup to isolate resource math. */
  const room = server.arkManager.rooms.get(joinedA.code);
  room.game.resources.scrap = 15;
  room.game.resources.food = 10;
  room.game.buildings.miner = 0;
  for (const q of BALANCE.quests) room.game.questsDone[q.id] = true;
  server.arkManager.persist(room);
  await Promise.all([
    a.send({ type: 'action', actionId: 'race-build-a1', action: 'build', payload: { buildingId: 'miner' } }),
    b2.send({ type: 'action', actionId: 'race-build-b1', action: 'build', payload: { buildingId: 'miner' } }),
  ]);
  const rba = await a.waitFor((m) => m.type === 'actionResult' && m.actionId === 'race-build-a1');
  const rbb = await b2.waitFor((m) => m.type === 'actionResult' && m.actionId === 'race-build-b1');
  assert.strictEqual([rba, rbb].filter((r) => r.result.ok).length, 1,
    JSON.stringify([rba.result, rbb.result]));
  s = await a.latestState();
  assert.strictEqual(s.game.buildings.miner, 1);
  assert.ok(s.game.resources.scrap >= 0 && s.game.resources.scrap < 1,
    'scrap after race: ' + s.game.resources.scrap);
  ok('concurrent build race: exactly one succeeds, cost deducted once');

  /* Concurrent duplicate from same player (double-tap / retry storm) */
  const clicks2 = s.game.clicks;
  await Promise.all([
    a.send({ type: 'action', actionId: 'storm-id-0001', action: 'scavenge' }),
    a.send({ type: 'action', actionId: 'storm-id-0001', action: 'scavenge' }),
    a.send({ type: 'action', actionId: 'storm-id-0001', action: 'scavenge' }),
  ]);
  await sleep(400);
  s = await a.latestState();
  assert.strictEqual(s.game.clicks - clicks2, 1);
  ok('same-player concurrent duplicate actionId settles exactly once');

  /* Restart: idempotency records survive, replay does not re-settle */
  const scrapBefore = room.game.resources.scrap;
  a.close(); b2.close(); await sleep(200);
  await new Promise((res) => server.close(res));
  server = createServer({ dbPath: db2 });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  port = server.address().port;
  const a2 = new Client(port);
  await a2.send({ type: 'reconnect', code: joinedA.code, playerId: joinedA.playerId, token: joinedA.token });
  await a2.waitFor((m) => m.type === 'joined');
  const b3 = new Client(port);
  await b3.send({ type: 'reconnect', code: joinedA.code, playerId: joinedB.playerId, token: joinedB.token });
  await b3.waitFor((m) => m.type === 'joined');
  s = await a2.latestState();
  assert.strictEqual(s.status, 'playing');
  const clicks3 = s.game.clicks;
  await a2.send({ type: 'action', actionId: 'storm-id-0001', action: 'scavenge' });
  const rAfter = await a2.waitFor((m) => m.type === 'actionResult' && m.actionId === 'storm-id-0001');
  assert.strictEqual(rAfter.duplicate, true);
  s = await a2.latestState();
  assert.strictEqual(s.game.clicks, clicks3);
  assert.ok(Math.abs(s.game.resources.scrap - scrapBefore) < 2); // miner tick only
  ok('idempotency record survives server restart, replay not re-settled');

  a2.close(); b3.close();
  await sleep(200);
  await new Promise((res) => server.close(res));
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('\n' + passed + ' coop review tests passed');
}

main().catch((e) => { console.error(e); process.exit(1); });
