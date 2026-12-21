'use strict';
/* Demo 1.2 second review: client WebSocket connect race.
   Part 1 loads the real coop/coop.js in a vm with a fake DOM and
   fake WebSocket so event ordering is deterministic: connect twice,
   new socket opens/joins first, then the old socket's delayed
   open/message/close must not send, overwrite state, or show a
   false disconnect. Part 2 uses the real server: rapid reconnects
   leave exactly one effective connection per player. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert');
const { createServer } = require('../server/server.js');

let passed = 0;
function ok(name) { passed++; console.log('ok - ' + name); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadClient() {
  const els = {};
  const mk = () => ({
    hidden: false, disabled: false, textContent: '', innerHTML: '',
    value: '', onclick: null,
  });
  const sockets = [];
  class FakeWebSocket {
    constructor(url) {
      this.url = url; this.readyState = 0; // CONNECTING
      this.sent = []; this.closeCalls = 0;
      sockets.push(this);
    }
    send(s) { this.sent.push(s); }
    close() { this.closeCalls++; this.readyState = 3; } // onclose delayed
  }
  const sceneCalls = [];
  const store = {};
  const sandbox = {
    console,
    document: { getElementById: (id) => els[id] || (els[id] = mk()) },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = v; },
      removeItem: (k) => { delete store[k]; },
    },
    location: { protocol: 'http:', host: 'example.test' },
    navigator: {},
    confirm: () => true,
    WebSocket: FakeWebSocket,
    ArkScene: {
      init: (api) => { sandbox.__sceneSend = api.send; },
      onConnect: () => sceneCalls.push('connect'),
      onState: () => sceneCalls.push('state'),
      onPositions: () => sceneCalls.push('positions'),
      onDisconnect: () => sceneCalls.push('disconnect'),
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '..', 'coop', 'coop.js'), 'utf8'),
    sandbox);
  const click = (id) => {
    const el = els[id];
    if (el && !el.disabled && el.onclick) el.onclick(); // browser semantics
  };
  return { els, sockets, sandbox, sceneCalls, click,
    el: (id) => els[id] || (els[id] = mk()) };
}

function playingState(myId) {
  return {
    type: 'state',
    state: {
      status: 'playing',
      players: [
        { id: myId, nickname: 'A', online: true, ready: true },
        { id: 'partner', nickname: 'B', online: true, ready: true },
      ],
      game: {
        resources: { scrap: 5, food: 9, data: 0 },
        buildings: { solar: 1 }, playTimeSec: 3,
      },
    },
  };
}

function clientRace() {
  const { els, sockets, sandbox, sceneCalls } = loadClient();
  // Two consecutive connect() calls; old socket still CONNECTING.
  sandbox.connect({ type: 'create', nickname: 'old' });
  sandbox.connect({ type: 'join', code: 'NEW123', nickname: 'new' });
  assert.strictEqual(sockets.length, 2);
  const [oldSock, newSock] = sockets;
  assert.ok(oldSock.closeCalls >= 1,
    'creating a new connection closes/abandons the old socket');
  ok('second connect closes/abandons the previous socket');

  // New socket completes first and joins; world reaches playing.
  newSock.readyState = 1;
  newSock.onopen();
  assert.strictEqual(newSock.sent.length, 1);
  assert.strictEqual(JSON.parse(newSock.sent[0]).type, 'join');
  newSock.onmessage({ data: JSON.stringify(
    { type: 'joined', code: 'NEW123', playerId: 'p-new', token: 't-new' }) });
  newSock.onmessage({ data: JSON.stringify(playingState('p-new')) });
  assert.strictEqual(els.roomCode.textContent, 'NEW123');
  assert.strictEqual(els.lobby.hidden, true);
  assert.match(els.status.textContent, /合作进行中/);
  assert.strictEqual(els.scavenge.disabled, false);
  ok('new socket joins and reaches playing');

  // Old socket's delayed open must not send its stale request anywhere.
  oldSock.readyState = 1; // simulate the late open event
  oldSock.onopen();
  assert.strictEqual(oldSock.sent.length, 0, 'old socket sends nothing');
  assert.strictEqual(newSock.sent.length, 1,
    'old onopen must not send the stale request over the new socket');
  ok('delayed old onopen sends no stale request');

  // Old socket messages must not overwrite the new connection's state.
  oldSock.onmessage({ data: JSON.stringify(
    { type: 'joined', code: 'OLD999', playerId: 'p-old', token: 't-old' }) });
  oldSock.onmessage({ data: JSON.stringify(playingState('p-old')) });
  oldSock.onmessage({ data: JSON.stringify({ type: 'error', error: 'stale' }) });
  assert.strictEqual(els.roomCode.textContent, 'NEW123');
  assert.match(els.status.textContent, /合作进行中/);
  assert.strictEqual((els.lobbyMsg || {}).textContent || '', '');
  ok('old socket messages do not overwrite new state');

  // Old socket close must not show a false disconnect.
  oldSock.onclose();
  assert.match(els.status.textContent, /合作进行中/);
  assert.strictEqual(els.lobby.hidden, true);
  assert.strictEqual(els.scavenge.disabled, false);
  assert.ok(!sceneCalls.includes('disconnect'),
    'scene must not be told to disconnect by the old socket');
  ok('old socket close does not display a false disconnect');

  // New socket still operates: UI action + scene send go only to it.
  els.scavenge.onclick();
  sandbox.__sceneSend({ type: 'move', dx: 1, dy: 0 });
  const types = newSock.sent.map((s) => JSON.parse(s).type);
  assert.deepStrictEqual(types, ['join', 'action', 'move']);
  assert.strictEqual(oldSock.sent.length, 0);
  ok('new socket operates normally after old-socket events');

  // Current socket close still shows the real disconnect (unchanged flow).
  newSock.onclose();
  assert.match(els.status.textContent, /连接已断开/);
  assert.strictEqual(els.lobby.hidden, false);
  assert.ok(sceneCalls.includes('disconnect'));
  ok('current socket close still shows disconnect + unlocks lobby');
}

function rapidClicks() {
  const { sockets, click, el } = loadClient();
  el('nickname').value = 'A';
  click('create'); click('create'); click('create');
  const live = sockets.filter((s) => s.closeCalls === 0);
  assert.strictEqual(live.length, 1,
    'rapid create clicks leave exactly one effective connection, got ' +
    sockets.length + ' sockets / ' + live.length + ' live');
  ok('rapid create clicks leave one effective connection');

  const c2 = loadClient();
  c2.el('nickname').value = 'B'; c2.el('code').value = 'ABC123';
  c2.click('join'); c2.click('join'); c2.click('create');
  const live2 = c2.sockets.filter((s) => s.closeCalls === 0);
  assert.strictEqual(live2.length, 1);
  ok('rapid join/create clicks leave one effective connection');
}

/* --- Part 2: real server, rapid reconnect = one effective conn --- */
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
  waitFor(pred) {
    const i = this.queue.findIndex(pred);
    if (i >= 0) return Promise.resolve(this.queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      this.waiters.push({ pred, resolve });
      setTimeout(() => reject(new Error('timeout')), 5000).unref();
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

async function serverRapidReconnect() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark-client-race-'));
  const server = createServer({ dbPath: path.join(dir, 'rooms.db') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const all = [];
  try {
    const a = new Client(port); all.push(a);
    await a.send({ type: 'create', nickname: 'Alice' });
    const ja = await a.waitFor((m) => m.type === 'joined');
    const b = new Client(port); all.push(b);
    await b.send({ type: 'join', code: ja.code, nickname: 'Bob' });
    await b.waitFor((m) => m.type === 'joined');
    await a.send({ type: 'ready', ready: true });
    await b.send({ type: 'ready', ready: true });
    let s = await b.latestState();
    assert.strictEqual(s.status, 'playing');

    // Five rapid reconnects for A; keep every socket around.
    const stale = [a];
    let cur = a;
    for (let i = 0; i < 5; i++) {
      const next = new Client(port); all.push(next);
      await next.send({ type: 'reconnect', code: ja.code,
        playerId: ja.playerId, token: ja.token });
      await next.waitFor((m) => m.type === 'joined');
      stale.push(cur); cur = next;
    }
    await sleep(300);
    s = await b.latestState();
    assert.strictEqual(s.status, 'playing');
    assert.strictEqual(s.players.length, 2);
    assert.ok(s.players.every((p) => p.online));
    ok('rapid reconnects: still 2 players, both online, playing');

    // Only the newest socket can settle an action; stale ones cannot.
    const scrap0 = s.game.resources.scrap;
    stale.forEach((old, i) => {
      try {
        old.ws.send(JSON.stringify({ type: 'action',
          actionId: 'stale-sock-' + i, action: 'scavenge' }));
      } catch (e) { /* closed sockets throw/ignore */ }
    });
    await sleep(300);
    s = await b.latestState();
    if (s) assert.strictEqual(s.game.resources.scrap, scrap0,
      'stale sockets must not settle actions');
    await cur.send({ type: 'action', actionId: 'live-0001', action: 'scavenge' });
    const r = await cur.waitFor((m) => m.type === 'actionResult');
    assert.strictEqual(r.result.ok, true, JSON.stringify(r));
    s = await b.latestState();
    assert.strictEqual(s.game.resources.scrap, scrap0 + 1,
      'exactly one effective connection settles exactly once');
    ok('server keeps one effective connection per player after rapid reconnect');
  } finally {
    all.forEach((c) => c.close());
    await sleep(400); // let close handlers persist before store closes
    server.close();
    await sleep(100);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

(async () => {
  clientRace();
  rapidClicks();
  await serverRapidReconnect();
  console.log('\ncoop-client-race: ' + passed + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
