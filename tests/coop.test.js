'use strict';
/* Coop phase-1 integration test: real server + two real WebSocket
   clients on localhost (simulated two devices, NOT real phones). */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert');
const { createServer } = require('../server/server.js');

let passed = 0;
function ok(name) { passed++; console.log('ok - ' + name); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(port) {
    this.ws = new WebSocket('ws://127.0.0.1:' + port + '/ws');
    this.queue = []; this.waiters = [];
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      const i = this.waiters.findIndex((w) => w.pred(m));
      if (i >= 0) this.waiters.splice(i, 1)[0].resolve(m);
      else this.queue.push(m);
    };
    this.opened = new Promise((res, rej) => {
      this.ws.onopen = res; this.ws.onerror = rej;
    });
  }
  async send(obj) { await this.opened; this.ws.send(JSON.stringify(obj)); }
  waitFor(pred, timeoutMs) {
    const i = this.queue.findIndex(pred);
    if (i >= 0) return Promise.resolve(this.queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      this.waiters.push(w);
      setTimeout(() => reject(new Error('timeout waiting for message')), timeoutMs || 5000);
    });
  }
  state() { return this.waitFor((m) => m.type === 'state').then((m) => m.state); }
  async latestState() {
    await sleep(150);
    let s = null;
    this.queue = this.queue.filter((m) => {
      if (m.type === 'state') { s = m.state; return false; }
      return true;
    });
    return s;
  }
  close() { try { this.ws.close(); } catch (e) { /* ignore */ } }
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark-coop-'));
  const dbPath = path.join(dir, 'rooms.db');
  let server = createServer({ dbPath });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  // A creates, B joins with invite code
  const a = new Client(port);
  await a.send({ type: 'create', nickname: 'Alice' });
  const joinedA = await a.waitFor((m) => m.type === 'joined');
  assert.match(joinedA.code, /^[A-Z2-9]{8}$/);
  assert.ok(joinedA.token.length >= 32);
  ok('A creates room, gets 8-char invite code + server token');
  let s = await a.state();
  assert.strictEqual(s.players.length, 1);
  assert.strictEqual(s.status, 'lobby');

  const bad = new Client(port);
  await bad.send({ type: 'join', code: 'ZZZZZZZZ', nickname: 'Eve' });
  const badErr = await bad.waitFor((m) => m.type === 'error');
  assert.strictEqual(badErr.error, 'room-not-found');
  bad.close();
  ok('illegal invite code rejected');

  const b = new Client(port);
  await b.send({ type: 'join', code: joinedA.code, nickname: 'Bob' });
  const joinedB = await b.waitFor((m) => m.type === 'joined');
  s = await b.state();
  assert.strictEqual(s.players.length, 2);
  assert.ok(s.players.every((p) => p.online));
  ok('B joins, both online status correct');

  const c = new Client(port);
  await c.send({ type: 'join', code: joinedA.code, nickname: 'Carol' });
  const fullErr = await c.waitFor((m) => m.type === 'error');
  assert.strictEqual(fullErr.error, 'room-full');
  c.close();
  ok('third player rejected (room-full)');

  // Ready gate: action before start must fail
  await a.send({ type: 'action', actionId: 'early-action-1', action: 'scavenge' });
  let r = await a.waitFor((m) => m.type === 'actionResult');
  assert.strictEqual(r.result.ok, false);
  ok('action before both-ready start rejected');

  await a.send({ type: 'ready', ready: true });
  await b.send({ type: 'ready', ready: true });
  s = await a.latestState();
  assert.strictEqual(s.status, 'playing');
  ok('both ready -> playing');

  // Idempotency: same actionId twice, scrap increases once
  const scrap0 = s.game.resources.scrap;
  await a.send({ type: 'action', actionId: 'scavenge-once-1', action: 'scavenge' });
  r = await a.waitFor((m) => m.type === 'actionResult' && m.actionId === 'scavenge-once-1');
  assert.strictEqual(r.result.ok, true);
  const gained = r.result.amount;
  await a.send({ type: 'action', actionId: 'scavenge-once-1', action: 'scavenge' });
  r = await a.waitFor((m) => m.type === 'actionResult' && m.actionId === 'scavenge-once-1');
  assert.strictEqual(r.duplicate, true);
  s = await a.latestState();
  // tick production may add a little; duplicate must not add `gained` again
  assert.ok(s.game.resources.scrap - scrap0 < gained * 2,
    'scrap delta ' + (s.game.resources.scrap - scrap0) + ' vs single gain ' + gained);
  ok('duplicate actionId applied once only');

  // Concurrent builds: both try to spend the same scrap; at most one
  // solar panel can be bought beyond affordability, resources never < 0.
  const solar0 = s.game.buildings.solar;
  await Promise.all([
    a.send({ type: 'action', actionId: 'build-a-0001', action: 'build', payload: { buildingId: 'solar' } }),
    b.send({ type: 'action', actionId: 'build-b-0001', action: 'build', payload: { buildingId: 'solar' } }),
  ]);
  await sleep(300);
  s = await a.latestState();
  assert.ok(s.game.resources.scrap >= 0);
  assert.ok(s.game.buildings.solar >= solar0);
  ok('concurrent builds serialized, resources never negative');

  // Client cannot directly set resources / unknown actions rejected
  await a.send({ type: 'action', actionId: 'cheat-000001', action: 'setResources', payload: { scrap: 99999 } });
  r = await a.waitFor((m) => m.type === 'actionResult' && m.actionId === 'cheat-000001');
  assert.strictEqual(r.result.ok, false);
  ok('unknown/direct-edit action rejected by server');

  // Demo 1.3: explore wired, but locked zones rejected server-side
  await a.send({ type: 'action', actionId: 'phase2-00001', action: 'explore', payload: { zoneId: 'wasteland' } });
  r = await a.waitFor((m) => m.type === 'actionResult' && m.actionId === 'phase2-00001');
  assert.strictEqual(r.result.ok, false);
  assert.strictEqual(r.result.reason, 'locked');
  ok('locked explore zone rejected by server (Demo 1.3)');

  // Disconnect pauses shared world
  const playBefore = (await a.latestState()).game.playTimeSec;
  b.close();
  await sleep(1600); // >1 server tick
  s = await a.latestState();
  assert.strictEqual(s.status, 'paused');
  assert.strictEqual(s.game.playTimeSec, playBefore);
  assert.strictEqual(s.players.find((p) => p.id === joinedB.playerId).online, false);
  ok('disconnect pauses shared world (playTime frozen)');

  // Wrong token cannot hijack the seat
  const eve = new Client(port);
  await eve.send({ type: 'reconnect', code: joinedA.code, playerId: joinedB.playerId, token: 'wrong' });
  const eveErr = await eve.waitFor((m) => m.type === 'error');
  assert.strictEqual(eveErr.error, 'bad-credentials');
  eve.close();
  ok('reconnect with wrong token rejected');

  // Real B reconnects with server-issued token, world resumes
  const b2 = new Client(port);
  await b2.send({ type: 'reconnect', code: joinedA.code, playerId: joinedB.playerId, token: joinedB.token });
  await b2.waitFor((m) => m.type === 'joined');
  s = await b2.latestState();
  assert.strictEqual(s.status, 'playing');
  ok('token reconnect restores seat and resumes world');

  // Persistence: restart server on same DB, room restored paused
  const scrapBefore = s.game.resources.scrap;
  a.close(); b2.close();
  await sleep(200);
  await new Promise((res) => server.close(res));
  server = createServer({ dbPath });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const port2 = server.address().port;
  const a2 = new Client(port2);
  await a2.send({ type: 'reconnect', code: joinedA.code, playerId: joinedA.playerId, token: joinedA.token });
  await a2.waitFor((m) => m.type === 'joined');
  s = await a2.latestState();
  assert.strictEqual(s.players.length, 2);
  assert.ok(Math.abs(s.game.resources.scrap - scrapBefore) < 5);
  ok('room saved and restored after server restart (' + server.arkStore.kind + ')');

  // Host closes room: state removed, code no longer joinable
  await a2.send({ type: 'closeRoom' });
  await sleep(300);
  assert.strictEqual(server.arkManager.rooms.size, 0);
  const late = new Client(port2);
  await late.send({ type: 'join', code: joinedA.code, nickname: 'Late' });
  const lateErr = await late.waitFor((m) => m.type === 'error');
  assert.strictEqual(lateErr.error, 'room-not-found');
  late.close(); a2.close();
  ok('closed room leaves no running state, code dead');

  await new Promise((res) => server.close(res));
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('\n' + passed + ' coop tests passed');
}

main().catch((e) => { console.error(e); process.exit(1); });
