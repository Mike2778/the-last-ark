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

  // --- incremental broadcast diff (§4.2, PR #9 P1) ---
  const baseView = World.publicWorld(w);
  const noChange = World.diffWorld(baseView, World.publicWorld(w));
  assert.deepStrictEqual(noChange.delta, {}, 'unchanged -> empty delta');
  assert.deepStrictEqual(noChange.removed, []);
  const changedView = JSON.parse(JSON.stringify(baseView));
  changedView.tick += 1;
  changedView.players.b.hp = 73;
  changedView.discovered['forest-heart'] = { by: 'a', tick: 9 };
  delete changedView.notice;
  const d1 = World.diffWorld(baseView, changedView);
  assert.deepStrictEqual(Object.keys(d1.delta).sort(),
    ['discovered', 'players', 'tick'],
    'only changed fields sent: ' + JSON.stringify(d1.delta));
  assert.deepStrictEqual(d1.delta.players, { b: { hp: 73 } },
    'nested: only the changed subfield, not the whole player');
  assert.deepStrictEqual(d1.removed, [['notice']]);
  assert.deepStrictEqual(
    World.applyWorldDelta(baseView, d1.delta, d1.removed), changedView,
    'full + delta reconstructs the exact current view');
  ok('delta: unchanged fields omitted, nested diff, exact reconstruction');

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

  // --- client delta ordering (PR #9 second review P2) ---
  // Load the real coop/coop.js in a vm (same pattern as
  // coop-client-race) so ordering is tested against shipped code,
  // not a reimplementation.
  {
    const vm = require('node:vm');
    const els = {};
    const mkEl = () => ({ hidden: false, disabled: false,
      textContent: '', innerHTML: '', value: '', onclick: null });
    const sockets = [];
    class FakeWebSocket {
      constructor(url) {
        this.url = url; this.readyState = 1; this.sent = [];
        sockets.push(this);
      }
      send(s) { this.sent.push(JSON.parse(s)); }
      close() { this.readyState = 3; }
    }
    const sandbox = {
      console,
      document: { getElementById: (id) => els[id] || (els[id] = mkEl()) },
      localStorage: { getItem: () => null, setItem: () => {},
        removeItem: () => {} },
      location: { protocol: 'http:', host: 'example.test' },
      navigator: {}, confirm: () => true,
      WebSocket: FakeWebSocket,
      ArkScene: { init: () => {}, onConnect: () => {},
        onWorld: () => {}, onState: () => {}, onPositions: () => {},
        onDisconnect: () => {} },
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(
      path.join(__dirname, '..', 'coop', 'coop.js'), 'utf8'), sandbox);
    sandbox.connect({ type: 'create', nickname: 'A' });
    const sock = sockets[0];
    const deliver = (m) =>
      sock.onmessage({ data: JSON.stringify(m) });
    const resyncs = () =>
      sock.sent.filter((s) => s.type === 'worldResync').length;
    deliver({ type: 'joined', code: 'ABC123', playerId: 'p-a',
      token: 't' });

    // No full baseline yet: a delta cannot apply, one resync.
    deliver({ type: 'world', full: false, seq: 0, baseSeq: -1,
      delta: { tick: 0 }, removed: [], events: [] });
    assert.strictEqual(resyncs(), 1, 'no baseline -> resync');
    assert.strictEqual(sandbox.worldCache, null);

    deliver({ type: 'world', full: true, reason: 'resync', seq: 10,
      world: { tick: 10, notice: 'base' } });
    deliver({ type: 'world', full: false, seq: 11, baseSeq: 10,
      delta: { tick: 11 }, removed: [], events: [] });
    assert.strictEqual(sandbox.worldCache.tick, 11);
    assert.strictEqual(sandbox.worldSeq, 11);

    // Duplicate of the just-applied delta: baseSeq (10) no longer
    // equals worldSeq (11), but it must be ignored, not resynced.
    deliver({ type: 'world', full: false, seq: 11, baseSeq: 10,
      delta: { tick: 999 }, removed: [], events: [] });
    assert.strictEqual(resyncs(), 1, 'duplicate delta -> no resync');
    assert.strictEqual(sandbox.worldCache.tick, 11,
      'duplicate delta leaves cache untouched');
    ok('client delta: duplicate ignored, no resync');

    // Expired delta (older seq): ignored, cache and resync count
    // both unchanged.
    deliver({ type: 'world', full: false, seq: 9, baseSeq: 8,
      delta: { tick: 999, notice: 'stale' }, removed: [], events: [] });
    assert.strictEqual(resyncs(), 1, 'stale delta -> no resync');
    assert.strictEqual(sandbox.worldCache.tick, 11);
    assert.strictEqual(sandbox.worldCache.notice, 'base');
    assert.strictEqual(sandbox.worldSeq, 11);
    ok('client delta: stale ignored, cache unchanged, no resync');

    // True gap (seq jumps past worldSeq + 1): exactly one resync,
    // further gapped deltas do not re-request while pending.
    deliver({ type: 'world', full: false, seq: 13, baseSeq: 12,
      delta: { tick: 13 }, removed: [], events: [] });
    deliver({ type: 'world', full: false, seq: 14, baseSeq: 13,
      delta: { tick: 14 }, removed: [], events: [] });
    assert.strictEqual(resyncs(), 2, 'gap -> exactly one more resync');
    assert.strictEqual(sandbox.worldCache.tick, 11,
      'gapped deltas are not applied out of order');
    ok('client delta: true gap requests resync exactly once');

    // After the resync full snapshot, subsequent deltas apply again.
    deliver({ type: 'world', full: true, reason: 'resync', seq: 14,
      world: { tick: 14, notice: 'base' } });
    deliver({ type: 'world', full: false, seq: 15, baseSeq: 14,
      delta: { tick: 15 }, removed: [], events: [] });
    assert.strictEqual(sandbox.worldCache.tick, 15);
    assert.strictEqual(sandbox.worldSeq, 15);
    assert.strictEqual(resyncs(), 2, 'no extra resync after recovery');
    ok('client delta: deltas resume correctly after resync');
  }

  // --- live server: incremental world broadcast (§4.2) ---
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14a-'));
  const server = createServer({ dbPath: path.join(dir, 'rooms.db') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const mk = () => {
    const c = { queue: [], waiters: [], worldMsgs: [], worldCache: null,
      worldSeq: -1, lastState: null };
    Object.defineProperty(c, 'lastWorld', { get: () => c.worldCache });
    c.ws = new WebSocket('ws://127.0.0.1:' + port + '/ws');
    c.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'world') {
        c.worldMsgs.push(m);
        if (m.full) { c.worldCache = m.world; c.worldSeq = m.seq; }
        else if (m.seq === c.worldSeq + 1 && m.baseSeq === c.worldSeq) {
          c.worldCache = World.applyWorldDelta(
            c.worldCache, m.delta, m.removed);
          c.worldSeq = m.seq;
        }
      }
      if (m.type === 'state') {
        c.lastState = m.state;
        assert.ok(!('world' in m.state),
          'state channel must not re-send the full world');
      }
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
    const fullA = await a.waitFor((m) => m.type === 'world' && m.full);
    assert.strictEqual(fullA.reason, 'join');
    await b.send({ type: 'join', code: ja.code, nickname: 'Bob' });
    const jb = await b.waitFor((m) => m.type === 'joined');
    const fullB = await b.waitFor((m) => m.type === 'world' && m.full);
    assert.strictEqual(fullB.reason, 'join');
    await a.send({ type: 'ready', ready: true });
    await b.send({ type: 'ready', ready: true });
    await sleep(900);
    assert.ok(a.lastWorld && b.lastWorld, 'world view reconstructed');
    assert.strictEqual(a.lastWorld.mapId, 'fluorescent-forest-v1');
    assert.ok(a.lastWorld.tick > 0, 'world ticking at 10Hz: ' + a.lastWorld.tick);
    assert.ok(a.lastWorld.discovered['medical-bay'],
      'spawn checkpoint discovered server-side');
    assert.deepStrictEqual(a.lastWorld.discovered, b.lastWorld.discovered);
    assert.strictEqual(Object.keys(a.lastWorld.players).length, 2,
      'joiner player field reached A via delta');
    ok('live: full on join, then shared discovery via deltas to both');

    // P1: per-tick messages are true deltas, never the full world;
    // unchanged fields are not re-sent; seq is gapless per client.
    for (const c of [a, b]) {
      const deltas = c.worldMsgs.filter((m) => !m.full);
      assert.ok(deltas.length >= 5, 'delta stream: ' + deltas.length);
      for (const m of deltas) {
        assert.ok(!('world' in m), 'delta carries no full world');
        assert.strictEqual(m.baseSeq, m.seq - 1);
        for (const k of Object.keys(m.delta)) {
          assert.ok(['tick', 'timeSec', 'players', 'checkpoints',
            'discovered', 'resourceNodes', 'notice', 'enemies',
            'projectiles', 'drops'].includes(k),
            'delta field: ' + k);
        }
        if (!m.events) { // quiet tick: clock + moving entities only
          assert.ok(Object.keys(m.delta).every(
            (k) => ['tick', 'timeSec', 'enemies', 'projectiles',
              'players'].includes(k)),
            'quiet tick re-sent unchanged fields: ' +
              JSON.stringify(m.delta));
        }
      }
      const seqs = c.worldMsgs.map((m) => m.seq);
      for (let i = 1; i < seqs.length; i++) {
        assert.ok(seqs[i] === seqs[i - 1] + 1 ||
          c.worldMsgs[i].full, 'gapless seq: ' + seqs.join(','));
      }
      assert.strictEqual(c.worldMsgs.filter((m) => m.full).length, 1,
        'exactly one full snapshot (join) so far');
    }
    // Both players reconstruct the same view at the same seq.
    for (let i = 0; i < 50 && a.worldSeq !== b.worldSeq; i++) await sleep(20);
    assert.strictEqual(a.worldSeq, b.worldSeq);
    assert.deepStrictEqual(a.worldCache, b.worldCache,
      'both players reconstruct identical world from deltas');
    const room0 = server.arkManager.rooms.get(ja.code);
    assert.deepStrictEqual(a.worldCache, World.publicWorld(room0.world),
      'reconstructed view equals server public view');
    ok('live: true incremental deltas, gapless seq, identical reconstruction');

    // resync: full snapshot to the requester only, seq continues.
    const bFullsBefore = b.worldMsgs.filter((m) => m.full).length;
    await a.send({ type: 'worldResync' });
    const resync = await a.waitFor(
      (m) => m.type === 'world' && m.full && m.reason === 'resync');
    assert.ok(resync.world && resync.world.discovered['medical-bay']);
    await sleep(350);
    assert.strictEqual(b.worldMsgs.filter((m) => m.full).length,
      bFullsBefore, 'resync full goes to requester only');
    assert.ok(a.worldSeq > resync.seq, 'deltas continue after resync');
    assert.deepStrictEqual(a.worldCache.discovered, b.worldCache.discovered);
    ok('live: resync full to requester only, delta seq continues');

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

    // disconnect freezes world tick; reconnect gets a full snapshot
    b.ws.close();
    await sleep(400);
    const frozenTick = a.lastWorld.tick;
    await sleep(700);
    assert.strictEqual(a.lastWorld.tick, frozenTick, 'world frozen offline');
    ok('live: disconnect pauses world tick');
    const b2 = mk();
    await b2.send({ type: 'reconnect', code: ja.code,
      playerId: jb.playerId, token: jb.token });
    await b2.waitFor((m) => m.type === 'joined');
    const fullRe = await b2.waitFor((m) => m.type === 'world' && m.full);
    assert.strictEqual(fullRe.reason, 'reconnect');
    await sleep(600);
    assert.ok(b2.lastWorld.tick > frozenTick, 'world resumed after reconnect');
    assert.deepStrictEqual(b2.lastWorld.discovered, a.lastWorld.discovered);
    ok('live: reconnect full snapshot, deltas resume, views agree');

    const room = server.arkManager.rooms.get(ja.code);
    assert.ok(room.world && room.serialize().world.worldSaveVersion === 1);
    a.ws.close(); b2.ws.close();
    await sleep(400); // let close handlers persist before store closes
  } finally {
    await new Promise((r) => server.close(r));
  }
  console.log('\n' + passed + ' tests passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
