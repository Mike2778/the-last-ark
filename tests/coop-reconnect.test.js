'use strict';
/* Demo 1.2 phase-1: reconnect race integration tests.
   Real server + real WebSocket clients on localhost.
   Covers: old socket replaced by reconnect, its late close must not
   mark the player offline or pause the world; the replaced socket
   cannot execute actions; rapid consecutive reconnects; duplicate
   actionId across reconnect settles exactly once; full
   online -> disconnect pause -> reconnect resume flow. */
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
    this.queue = []; this.waiters = []; this.closed = false;
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      const i = this.waiters.findIndex((w) => w.pred(m));
      if (i >= 0) this.waiters.splice(i, 1)[0].resolve(m);
      else this.queue.push(m);
    };
    this.ws.onclose = () => { this.closed = true; };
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
      setTimeout(() => reject(new Error('timeout')), timeoutMs || 5000);
    });
  }
  async latestState() {
    await sleep(200);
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark-race-'));
  const server = createServer({ dbPath: path.join(dir, 'rooms.db') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const a = new Client(port);
    await a.send({ type: 'create', nickname: 'Alice' });
    const ja = await a.waitFor((m) => m.type === 'joined');
    const b = new Client(port);
    await b.send({ type: 'join', code: ja.code, nickname: 'Bob' });
    const jb = await b.waitFor((m) => m.type === 'joined');
    await a.send({ type: 'ready', ready: true });
    await b.send({ type: 'ready', ready: true });
    let s = await b.latestState();
    assert.strictEqual(s.status, 'playing');
    assert.ok(s.players.every((p) => p.online));
    ok('both online, world playing');

    // A reconnects on a NEW socket while old socket still open.
    const a2 = new Client(port);
    await a2.send({ type: 'reconnect', code: ja.code, playerId: ja.playerId, token: ja.token });
    await a2.waitFor((m) => m.type === 'joined');
    await sleep(300); // old socket close event fires server-side here
    s = await b.latestState();
    assert.strictEqual(s.status, 'playing', 'late old close must not pause');
    assert.ok(s.players.every((p) => p.online), 'A still online via new socket');
    ok('replaced old socket late close does not mark player offline / pause');

    // Old socket cannot execute operations anymore.
    const scrapBefore = s.game.resources.scrap;
    if (!a.closed) {
      try { a.ws.send(JSON.stringify({ type: 'action', actionId: 'old-sock-1', action: 'scavenge' })); } catch (e) {}
      await sleep(250);
    }
    s = await b.latestState();
    if (s) assert.strictEqual(s.game.resources.scrap, scrapBefore);
    ok('replaced old socket cannot execute game actions');

    // Rapid consecutive reconnects: only the last socket is live.
    let cur = a2;
    for (let i = 0; i < 5; i++) {
      const next = new Client(port);
      await next.send({ type: 'reconnect', code: ja.code, playerId: ja.playerId, token: ja.token });
      await next.waitFor((m) => m.type === 'joined');
      cur = next;
      await sleep(60);
    }
    await sleep(300);
    s = await b.latestState();
    assert.strictEqual(s.status, 'playing');
    assert.ok(s.players.every((p) => p.online));
    ok('rapid consecutive reconnects keep player online, world playing');

    // Duplicate actionId across reconnect settles exactly once.
    await cur.send({ type: 'action', actionId: 'race-dup-01', action: 'scavenge' });
    const r1 = await cur.waitFor((m) => m.type === 'actionResult');
    assert.strictEqual(r1.duplicate, false);
    const cur2 = new Client(port);
    await cur2.send({ type: 'reconnect', code: ja.code, playerId: ja.playerId, token: ja.token });
    await cur2.waitFor((m) => m.type === 'joined');
    await cur2.send({ type: 'action', actionId: 'race-dup-01', action: 'scavenge' });
    const r2 = await cur2.waitFor((m) => m.type === 'actionResult');
    assert.strictEqual(r2.duplicate, true);
    s = await b.latestState();
    assert.strictEqual(s.game.clicks, 1, 'scavenge settled once');
    ok('duplicate actionId after reconnect does not double-settle');

    // Genuine disconnect pauses; reconnect resumes.
    cur2.close();
    await sleep(300);
    s = await b.latestState();
    assert.strictEqual(s.status, 'paused');
    assert.strictEqual(s.players.find((p) => p.id === ja.playerId).online, false);
    ok('genuine disconnect pauses shared world');
    const a3 = new Client(port);
    await a3.send({ type: 'reconnect', code: ja.code, playerId: ja.playerId, token: ja.token });
    await a3.waitFor((m) => m.type === 'joined');
    await sleep(250);
    s = await b.latestState();
    assert.strictEqual(s.status, 'playing');
    assert.ok(s.players.every((p) => p.online));
    ok('reconnect resumes world, both online');
    a3.close(); b.close(); await sleep(300);
    void jb;
  } finally {
    server.close();
  }
  console.log(passed + ' reconnect-race tests passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
