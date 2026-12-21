'use strict';
/* Demo 1.4-A world skeleton: forest map definition, world core,
   independent cameras, server-authoritative discovery/checkpoints,
   tick/persistence separation, legacy save migration (§4.7).
   Combat/gathering/consoles are later stages and must NOT exist. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert');
const Map = require('../server/world-map.js');
const World = require('../server/world-core.js');
const Render = require('../coop/world-render.js');
const { createServer } = require('../server/server.js');

let passed = 0;
function ok(name) { passed++; console.log('ok - ' + name); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // --- map definition ---
  assert.strictEqual(Map.W, 48); assert.strictEqual(Map.H, 36);
  assert.ok(Map.TREES.length > 80, 'forest trees: ' + Map.TREES.length);
  assert.ok(!Map.collides(Map.SPAWNS[0].x, Map.SPAWNS[0].y));
  assert.ok(!Map.collides(Map.SPAWNS[1].x, Map.SPAWNS[1].y));
  for (const p of Map.POINTS) {
    assert.ok(!Map.collides(p.x, p.y), 'POI reachable: ' + p.id);
  }
  assert.strictEqual(Map.CHECKPOINTS.length, 2);
  assert.strictEqual(Map.RESOURCE_NODES.length, 4);
  assert.ok(Map.collides(416, 100), 'ark footprint still solid (1.3 base)');
  assert.ok(Map.nearFacility(240, 150, 'solar'), 'solar interact preserved');
  ok('map: 48x36 forest, POIs reachable, 1.3 base preserved');

  // client loads the SAME bytes the server requires (§3)
  const serverBytes = fs.readFileSync(
    path.join(__dirname, '..', 'server', 'world-map.js'), 'utf8');
  assert.ok(serverBytes.includes('ArkWorldMap'));
  const indexHtml = fs.readFileSync(
    path.join(__dirname, '..', 'coop', 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('world-map.js') &&
    indexHtml.includes('world-render.js'));
  ok('map: unique module, client served same file');

  // --- world core ---
  const w = World.newWorld();
  assert.strictEqual(w.worldSaveVersion, 1);
  assert.strictEqual(w.checkpoints['medical-bay'], true);
  let events = World.tick(w, 0.1, [
    { id: 'a', x: Map.SPAWNS[0].x, y: Map.SPAWNS[0].y, online: true },
    { id: 'b', x: 40 * 32, y: 26 * 32, online: true }]);
  assert.ok(w.discovered['medical-bay'] && w.discovered['ruin-safe-room']);
  assert.strictEqual(w.checkpoints['ruin-safe-room'], true);
  assert.strictEqual(w.players.b.checkpointId, 'ruin-safe-room');
  assert.ok(events.length >= 3 && events.every((e) => e.eventSeq > 0));
  const seqAfter = w.eventSeq;
  events = World.tick(w, 0.1, [
    { id: 'b', x: 40 * 32, y: 26 * 32, online: true }]);
  assert.strictEqual(events.length, 0, 'discovery idempotent');
  assert.strictEqual(w.eventSeq, seqAfter);
  World.tick(w, 99, []); // dt clamped
  assert.ok(w.timeSec < 1, 'dt clamped: ' + w.timeSec);
  ok('world-core: discovery/checkpoint server-settled, idempotent, dt clamp');

  const snap = World.snapshot(w);
  assert.strictEqual(snap.snapshotSeq, w.snapshotSeq);
  assert.strictEqual(snap.lastAppliedEventSeq, w.eventSeq);
  snap.players.b.hp = 1;
  assert.notStrictEqual(w.players.b.hp, 1, 'snapshot is a copy');
  ok('world-core: snapshot copy + lastAppliedEventSeq boundary');

  // --- migration (§4.7) ---
  const legacy = World.loadWorld(null);
  assert.ok(legacy.notice && legacy.worldSaveVersion === 1);
  const corrupt = World.loadWorld({ worldSaveVersion: 99, mapId: 'x' });
  assert.ok(corrupt.notice && corrupt.tick === 0);
  const restored = World.loadWorld(JSON.parse(JSON.stringify(w)));
  assert.strictEqual(restored.checkpoints['ruin-safe-room'], true);
  assert.strictEqual(restored.players.b.checkpointId, 'ruin-safe-room');
  ok('migration: legacy/corrupt safe reset with notice, valid restores');

  // --- independent cameras ---
  const camA = Render.cameraFor({ x: 400, y: 300 }, 384, 512, Map);
  const camB = Render.cameraFor({ x: 1300, y: 900 }, 384, 512, Map);
  assert.ok(camB.x > camA.x + 500 && camB.y > camA.y + 300,
    'cameras independent');
  assert.strictEqual(Render.cameraFor({ x: 0, y: 0 }, 384, 512, Map).x, 0);
  const arrow = Render.teammateArrow(
    { x: 400, y: 300 }, { x: 1300, y: 300, online: true, nickname: 'B' },
    384, 512);
  assert.ok(arrow && arrow.dist === 900 && arrow.x > 300);
  assert.strictEqual(Render.teammateArrow(
    { x: 400, y: 300 }, { x: 450, y: 320, online: true }, 384, 512), null);
  ok('camera: dual-device independent + off-screen teammate arrow');

  // --- live server: world broadcast, pause freeze, persistence ---
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14a-'));
  const server = createServer({ dbPath: path.join(dir, 'rooms.db') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const mk = () => {
    const c = { queue: [], waiters: [], lastWorld: null, lastState: null };
    c.ws = new WebSocket('ws://127.0.0.1:' + port + '/ws');
    c.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'world') c.lastWorld = m.world;
      if (m.type === 'state') c.lastState = m.state;
      const i = c.waiters.findIndex((x) => x.pred(m));
      if (i >= 0) c.waiters.splice(i, 1)[0].resolve(m); else c.queue.push(m);
    };
    c.opened = new Promise((res, rej) => {
      c.ws.onopen = res; c.ws.onerror = rej;
    });
    c.send = async (o) => { await c.opened; c.ws.send(JSON.stringify(o)); };
    c.waitFor = (pred) => {
      const i = c.queue.findIndex(pred);
      if (i >= 0) return Promise.resolve(c.queue.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        c.waiters.push({ pred, resolve });
        setTimeout(() => reject(new Error('timeout')), 6000);
      });
    };
    return c;
  };
  try {
    const a = mk(), b = mk();
    await a.send({ type: 'create', nickname: 'Alice' });
    const ja = await a.waitFor((m) => m.type === 'joined');
    await b.send({ type: 'join', code: ja.code, nickname: 'Bob' });
    await b.waitFor((m) => m.type === 'joined');
    await a.send({ type: 'ready', ready: true });
    await b.send({ type: 'ready', ready: true });
    await sleep(600);
    assert.ok(a.lastWorld && b.lastWorld, 'world broadcast received');
    assert.strictEqual(a.lastWorld.mapId, 'fluorescent-forest-v1');
    assert.ok(a.lastWorld.tick > 0, 'world ticking at 10Hz: ' + a.lastWorld.tick);
    assert.ok(a.lastWorld.discovered['medical-bay'],
      'spawn checkpoint discovered server-side');
    assert.deepStrictEqual(a.lastWorld.discovered, b.lastWorld.discovered);
    ok('live: world tick + shared discovery broadcast to both');

    // tick/persistence separation: count store writes over ~1.2s of
    // pure world ticking (no actions); must be far below tick count
    let writes = 0;
    const store = server.arkStore;
    const origUpsert = store.upsert.bind(store);
    store.upsert = (...args) => { writes++; return origUpsert(...args); };
    const tickBefore = a.lastWorld.tick;
    await sleep(1200);
    store.upsert = origUpsert;
    assert.ok(a.lastWorld.tick - tickBefore >= 8, 'ticks advanced');
    assert.ok(writes <= 2, 'no per-tick persist, writes=' + writes);
    ok('live: tick/persistence separation (writes=' + writes + ')');

    // disconnect freezes world tick
    b.ws.close();
    await sleep(400);
    const frozenTick = a.lastWorld.tick;
    await sleep(700);
    assert.strictEqual(a.lastWorld.tick, frozenTick, 'world frozen offline');
    ok('live: disconnect pauses world tick');

    // no 1.4-B actions exist yet
    const room = server.arkManager.rooms.get(ja.code);
    assert.ok(room.world && room.serialize().world.worldSaveVersion === 1);
    a.ws.close();
    await sleep(400); // let close handlers persist before store closes
  } finally {
    await new Promise((r) => server.close(r));
  }
  console.log('\n' + passed + ' tests passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
