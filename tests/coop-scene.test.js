'use strict';
/* Demo 1.2 scene integration: real server + two real WebSocket
   clients. Covers both entering, mutual movement visibility,
   simultaneous movement, collision/bounds, disconnect stop,
   reconnect restore, illegal movement rejection, server-validated
   facility interaction + idempotency, mobile controls presence.
   (Chrome dual-page + real-device checks reported separately.) */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert');
const { createServer } = require('../server/server.js');
const Map = require('../coop/scene-map.js');

let passed = 0;
function ok(name) { passed++; console.log('ok - ' + name); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(port) {
    this.ws = new WebSocket('ws://127.0.0.1:' + port + '/ws');
    this.queue = []; this.waiters = [];
    this.lastState = null; this.lastPositions = null;
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'state') this.lastState = m.state;
      if (m.type === 'positions') this.lastPositions = m.players;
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
      this.waiters.push({ pred, resolve });
      setTimeout(() => reject(new Error('timeout')), timeoutMs || 6000);
    });
  }
  posOf(id) {
    const list = this.lastPositions || (this.lastState && this.lastState.players);
    return list && list.find((p) => p.id === id);
  }
  close() { try { this.ws.close(); } catch (e) { /* ignore */ } }
}

/* Drive a player toward a waypoint by sending direction intents,
   exactly like the real client (server owns the position). */
async function drive(client, myId, tx, ty, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < (timeoutMs || 12000)) {
    const p = client.posOf(myId);
    if (!p) { await sleep(80); continue; }
    const dx = tx - p.x, dy = ty - p.y;
    if (Math.hypot(dx, dy) < 8) break;
    const m = Math.hypot(dx, dy);
    await client.send({ type: 'move', dx: dx / m, dy: dy / m });
    await sleep(70);
  }
  await client.send({ type: 'move', dx: 0, dy: 0 });
  await sleep(200);
  return client.posOf(myId);
}

async function main() {
  // map geometry unit checks
  assert.ok(Map.collides(416, 100), 'ark footprint solid');
  assert.ok(!Map.collides(Map.SPAWNS[0].x, Map.SPAWNS[0].y));
  assert.ok(!Map.collides(Map.SPAWNS[1].x, Map.SPAWNS[1].y));
  assert.strictEqual(Map.FACILITIES.length, 5);
  ok('map: 5 facilities solid, spawns walkable');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark-scene-'));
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
    await sleep(300);
    assert.strictEqual(b.lastState.status, 'playing');
    const pa0 = b.posOf(ja.playerId), pb0 = b.posOf(jb.playerId);
    assert.ok(pa0 && pb0 && pa0.slot === 0 && pb0.slot === 1);
    assert.ok(Math.abs(pa0.x - pb0.x) > 40, 'distinct spawns');
    ok('1. both players enter scene at distinct spawns');

    // 2. A moves right, B sees it
    for (let i = 0; i < 8; i++) { await a.send({ type: 'move', dx: 1, dy: 0 }); await sleep(70); }
    await a.send({ type: 'move', dx: 0, dy: 0 }); await sleep(250);
    const pa1 = b.posOf(ja.playerId);
    assert.ok(pa1.x > pa0.x + 30, 'B sees A move right: ' + pa0.x + '->' + pa1.x);
    ok('2. A moves, B sees A move');

    // 3. B moves left, A sees it
    for (let i = 0; i < 8; i++) { await b.send({ type: 'move', dx: -1, dy: 0 }); await sleep(70); }
    await b.send({ type: 'move', dx: 0, dy: 0 }); await sleep(250);
    const pb1 = a.posOf(jb.playerId);
    assert.ok(pb1.x < pb0.x - 30, 'A sees B move left');
    ok('3. B moves, A sees B move');

    // 4. simultaneous movement, no overwrite
    const paS = a.posOf(ja.playerId), pbS = a.posOf(jb.playerId);
    await Promise.all([
      (async () => { for (let i = 0; i < 8; i++) { await a.send({ type: 'move', dx: 0, dy: 1 }); await sleep(70); } })(),
      (async () => { for (let i = 0; i < 8; i++) { await b.send({ type: 'move', dx: 0, dy: 1 }); await sleep(70); } })(),
    ]);
    await a.send({ type: 'move', dx: 0, dy: 0 });
    await b.send({ type: 'move', dx: 0, dy: 0 });
    await sleep(300);
    const pa2 = b.posOf(ja.playerId), pb2 = b.posOf(jb.playerId);
    assert.ok(pa2.y > paS.y + 25 && pb2.y > pbS.y + 25, 'both moved down');
    assert.notStrictEqual(pa2.x, pb2.x);
    ok('4. simultaneous movement, positions not overwritten');

    // 5. collision: drive A up into the ark hull, must stop outside
    await drive(a, ja.playerId, pa2.x, 60, 10000);
    const paC = b.posOf(ja.playerId);
    assert.ok(!Map.collides(paC.x, paC.y), 'not inside collider');
    assert.ok(paC.y > 160, 'stopped at ark wall, y=' + paC.y.toFixed(0));
    // bounds: unit-level
    assert.ok(Map.collides(2, 300) && Map.collides(Map.PIXEL_W - 2, 300));
    ok('5. collision with building + map bounds effective');

    // 8. illegal movement: client coordinates + overspeed vector
    const before = b.posOf(ja.playerId);
    await a.send({ type: 'move', x: 700, y: 500, dx: 0, dy: 0 });
    const rej = await a.waitFor((m) => m.type === 'moveRejected');
    assert.strictEqual(rej.reason, 'client-position-rejected');
    await sleep(200);
    assert.ok(Math.abs(b.posOf(ja.playerId).x - before.x) < 2, 'no teleport');
    await a.send({ type: 'move', dx: 100, dy: 0 }); // overspeed intent
    await sleep(250);
    const afterFast = b.posOf(ja.playerId);
    assert.ok(afterFast.x - before.x <= Map.SPEED * 0.12 + 2,
      'speed capped: moved ' + (afterFast.x - before.x).toFixed(1));
    await a.send({ type: 'move', dx: 0, dy: 0 });
    ok('8. illegal teleport rejected, overspeed clamped by server');

    // interact too far rejected
    await a.send({ type: 'interact', facilityId: 'warehouse', actionId: 'scene-far-01' });
    const far = await a.waitFor((m) => m.type === 'interactResult');
    assert.strictEqual(far.result.ok, false);
    assert.strictEqual(far.result.reason, 'too-far');
    ok('facility interact too far rejected server-side');

    // 9. walk A to solar, interact = server-validated scavenge, idempotent
    let p = a.posOf(ja.playerId);
    await drive(a, ja.playerId, p.x, 262);
    await drive(a, ja.playerId, 240, 262);
    p = await drive(a, ja.playerId, 240, 150);
    assert.ok(Map.nearFacility(p.x, p.y, 'solar'), 'A at solar apron ' + JSON.stringify(p));
    const clicksBefore = b.lastState.game.clicks;
    await a.send({ type: 'interact', facilityId: 'solar', actionId: 'scene-solar-1' });
    const ir = await a.waitFor((m) => m.type === 'interactResult');
    assert.strictEqual(ir.result.ok, true, JSON.stringify(ir.result));
    await sleep(250);
    assert.strictEqual(b.lastState.game.clicks, clicksBefore + 1);
    await a.send({ type: 'interact', facilityId: 'solar', actionId: 'scene-solar-1' });
    const ir2 = await a.waitFor((m) => m.type === 'interactResult');
    assert.strictEqual(ir2.result.duplicate, true);
    await sleep(200);
    assert.strictEqual(b.lastState.game.clicks, clicksBefore + 1, 'no double settle');
    ok('9. solar interact server-validated + duplicate actionId ignored');

    // warehouse info for B
    p = b.posOf(jb.playerId);
    await drive(b, jb.playerId, p.x, 262);
    await drive(b, jb.playerId, 600, 262);
    p = await drive(b, jb.playerId, 600, 150);
    assert.ok(Map.nearFacility(p.x, p.y, 'warehouse'));
    await b.send({ type: 'interact', facilityId: 'warehouse', actionId: 'scene-wh-001' });
    const wh = await b.waitFor((m) => m.type === 'interactResult');
    assert.strictEqual(wh.result.ok, true);
    assert.ok(wh.result.resources && typeof wh.result.resources.scrap === 'number');
    ok('warehouse interact returns shared resources snapshot');

    // 6. disconnect: avatar offline + stopped, world paused, A cannot move
    const pbBefore = a.posOf(jb.playerId);
    b.close();
    await sleep(400);
    assert.strictEqual(a.lastState.status, 'paused');
    const pbOff = a.posOf(jb.playerId);
    assert.strictEqual(pbOff.online, false);
    assert.strictEqual(pbOff.moving, false);
    const paBefore = a.posOf(ja.playerId);
    await a.send({ type: 'move', dx: 1, dy: 0 });
    const pausedRej = await a.waitFor((m) => m.type === 'moveRejected');
    assert.strictEqual(pausedRej.reason, 'world-paused');
    await sleep(200);
    assert.ok(Math.abs(a.posOf(ja.playerId).x - paBefore.x) < 2);
    ok('6. disconnect stops avatar, pauses world, movement rejected');

    // 7. reconnect: position restored, online, playing
    const b2 = new Client(port);
    await b2.send({ type: 'reconnect', code: ja.code, playerId: jb.playerId, token: jb.token });
    await b2.waitFor((m) => m.type === 'joined');
    await sleep(350);
    assert.strictEqual(a.lastState.status, 'playing');
    const pbBack = a.posOf(jb.playerId);
    assert.strictEqual(pbBack.online, true);
    assert.ok(Math.abs(pbBack.x - pbBefore.x) < 3 && Math.abs(pbBack.y - pbBefore.y) < 3,
      'position restored');
    ok('7. reconnect restores avatar position and resumes');
    a.close(); b2.close(); await sleep(300);
  } finally {
    server.close();
  }

  // 10. mobile controls present, touch targets >= 48px (static check;
  // real viewport behaviour is covered by the Chrome dual-page test)
  const html = fs.readFileSync(path.join(__dirname, '..', 'coop', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'coop', 'coop.css'), 'utf8');
  assert.ok(html.includes('id="joystick"') && html.includes('id="interactBtn"'));
  assert.ok(html.includes('id="scene"'));
  assert.ok(/#joystick\{[^}]*width:112px/.test(css));
  assert.ok(/#interactBtn\{[^}]*width:104px/.test(css));
  ok('10. mobile joystick + interact button present, >=48px targets');

  console.log(passed + ' coop scene tests passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
