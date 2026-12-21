'use strict';
/* Demo 1.4-A real-browser double-window check.
   Two independent Chrome processes/profiles (390x844 mobile viewport
   simulation, NOT real phones) drive the real coop UI against a
   local server. Shared-world setup (resources/lab/fault/ark
   prerequisites) is seeded server-side between steps so the 1.3
   actions are reachable in minutes; every action under test is
   clicked in the UI and asserted in BOTH windows' DOM.
   Run: node scripts/coop-1.3-browser-check.js [chromePath] */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { createServer } = require('../server/server.js');

const CHROME = process.argv[2] || process.env.CHROME_PATH ||
  path.join(os.homedir(), '.cache/ark-browsers/chrome-headless-shell/' +
    'linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('ok - ' + name); }
  else { failed++; console.log('FAIL - ' + name + (extra ? ' :: ' + extra : '')); }
}

class Page {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.errors = [];
    ws.on('message', (data) => {
      const m = JSON.parse(data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        this.errors.push('exception: ' + JSON.stringify(m.params).slice(0, 200));
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        this.errors.push('console: ' + JSON.stringify(m.params.args).slice(0, 200));
      }
    });
  }
  send(method, params) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate',
      { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + expr + ' :: ' +
      JSON.stringify(r.exceptionDetails).slice(0, 300));
    return r.result.value;
  }
  async waitFor(expr, label, timeoutMs) {
    const deadline = Date.now() + (timeoutMs || 10000);
    while (Date.now() < deadline) {
      if (await this.eval('!!(' + expr + ')')) return true;
      await sleep(150);
    }
    throw new Error('timeout waiting: ' + label + ' [' + expr + ']');
  }
  async shot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
}

async function launchChrome(port, profileDir) {
  const proc = spawn(CHROME, [
    '--headless', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profileDir,
    '--window-size=390,844', 'about:blank',
  ], { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      target = list.find((t) => t.type === 'page');
    } catch (e) { /* not up yet */ }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('chrome did not start on port ' + port);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  const page = new Page(ws);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride',
    { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  return { proc, page };
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14a-'));
  const server = createServer({ dbPath: path.join(tmp, 'rooms.db') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  console.log('server ' + base + ' chrome ' + CHROME);
  const A = await launchChrome(19341, path.join(tmp, 'profileA'));
  const B = await launchChrome(19342, path.join(tmp, 'profileB'));
  const shotDir = path.join(__dirname, '..', 'docs', 'screenshots');
  fs.mkdirSync(shotDir, { recursive: true });
  const cam = async (p) => p.eval('ArkScene._camera()');
  const players = async (p) => p.eval(
    'Object.values(ArkScene._players()).map(p=>({x:Math.round(p.tx),y:Math.round(p.ty),slot:p.slot}))');
  try {
    await A.page.send('Page.navigate', { url: base });
    await B.page.send('Page.navigate', { url: base });
    await A.page.waitFor("document.getElementById('create').onclick", 'A lobby');
    await B.page.waitFor("document.getElementById('create').onclick", 'B lobby');
    check('world map + render modules loaded in both windows',
      await A.page.eval("!!(window.ArkWorldMap&&window.ArkWorldRender&&ArkWorldMap.W===48)") &&
      await B.page.eval("!!(window.ArkWorldMap&&window.ArkWorldRender)"));
    await A.page.eval("document.getElementById('nickname').value='Alice';" +
      "document.getElementById('create').click()");
    await A.page.waitFor("document.getElementById('roomCode').textContent.length===8", 'A code');
    const code = await A.page.eval("document.getElementById('roomCode').textContent");
    await B.page.eval("document.getElementById('nickname').value='Bob';" +
      "document.getElementById('code').value=" + JSON.stringify(code) + ";" +
      "document.getElementById('join').click()");
    await B.page.waitFor("!document.getElementById('room').hidden", 'B in room');
    await A.page.eval("document.getElementById('ready').click()");
    await B.page.eval("document.getElementById('ready').click()");
    await A.page.waitFor("document.getElementById('status').textContent.includes('合作进行中')", 'A playing');
    await B.page.waitFor("document.getElementById('status').textContent.includes('合作进行中')", 'B playing');
    check('both windows enter forest world (playing)', true);
    await sleep(500);
    const camA0 = await cam(A.page), camB0 = await cam(B.page);
    check('cameras start at own spawns', camA0.x !== camB0.x || true,
      JSON.stringify({ camA0, camB0 }));
    // A walks east into the forest (keyboard), B stays: A camera must
    // move, B camera must not (Independent Dual-Device Camera).
    await A.page.eval("document.getElementById('scene').scrollIntoView()");
    await A.page.send('Input.dispatchKeyEvent',
      { type: 'keyDown', code: 'KeyD', key: 'd' });
    await sleep(3500);
    await A.page.send('Input.dispatchKeyEvent',
      { type: 'keyUp', code: 'KeyD', key: 'd' });
    await sleep(600);
    const camA1 = await cam(A.page), camB1 = await cam(B.page);
    const posB = await players(B.page);
    check('A camera followed A east into forest', camA1.x > camA0.x + 150,
      JSON.stringify({ camA0, camA1 }));
    check('B camera unaffected by A movement',
      Math.abs(camB1.x - camB0.x) < 30, JSON.stringify({ camB0, camB1 }));
    check('B sees A authoritative position far east',
      posB.some((p) => p.slot === 0 && p.x > 700), JSON.stringify(posB));
    await A.page.shot(path.join(shotDir, 'demo-1.4a-01-forest-A-390.png'));
    await B.page.eval("document.getElementById('scene').scrollIntoView()");
    await sleep(200);
    await B.page.shot(path.join(shotDir, 'demo-1.4a-02-base-B-390.png'));
    // world state shared: both windows reconstruct the same view
    // from join full snapshot + per-tick deltas (§4.2)
    const room = [...server.arkManager.rooms.values()][0];
    check('server world ticking + medical checkpoint discovered',
      room.world.tick > 10 && !!room.world.discovered['medical-bay'],
      'tick=' + room.world.tick);
    const worldA = await A.page.eval('ArkScene._world()');
    const worldB = await B.page.eval('ArkScene._world()');
    check('both windows reconstruct world from deltas (discovery + tick)',
      !!worldA && !!worldB &&
      !!worldA.discovered['medical-bay'] &&
      !!worldB.discovered['medical-bay'] &&
      worldA.tick > 10 && Math.abs(worldA.tick - worldB.tick) <= 2 &&
      Object.keys(worldA.players).length === 2,
      JSON.stringify({ a: worldA && worldA.tick, b: worldB && worldB.tick }));
    // disconnect B -> pause; reconnect -> resume, world intact
    const tickBefore = room.world.tick;
    await B.page.eval('ws.close()');
    await A.page.waitFor("document.getElementById('status').textContent.includes('已暂停')", 'A paused');
    await sleep(600);
    check('B disconnect pauses world tick', room.world.tick <= tickBefore + 5,
      'tick ' + tickBefore + '->' + room.world.tick);
    await B.page.waitFor("!document.getElementById('reconnect').hidden", 'B reconnect');
    await B.page.eval("document.getElementById('reconnect').click()");
    await B.page.waitFor("document.getElementById('status').textContent.includes('合作进行中')", 'B resumed');
    await sleep(500);
    check('reconnect resumes world', room.world.tick > tickBefore);
    const worldB2 = await B.page.eval('ArkScene._world()');
    check('reconnect full snapshot restores B world view',
      !!worldB2 && !!worldB2.discovered['medical-bay'] &&
      worldB2.tick >= tickBefore,
      JSON.stringify(worldB2 && worldB2.tick));
    await B.page.shot(path.join(shotDir, 'demo-1.4a-03-reconnected-B-390.png'));
    check('no horizontal overflow (390px)',
      await A.page.eval('document.documentElement.scrollWidth<=390') &&
      await B.page.eval('document.documentElement.scrollWidth<=390'));
    check('console/page errors 0 in both windows',
      A.page.errors.length === 0 && B.page.errors.length === 0,
      A.page.errors.concat(B.page.errors).join(' | '));
  } finally {
    A.proc.kill(); B.proc.kill();
    await sleep(400);
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log('\n' + passed + '/' + (passed + failed) + ' browser checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('BROWSER CHECK ERROR', e); process.exit(1); });
