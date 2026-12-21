'use strict';
/* Demo 1.3 real-browser double-window check (PR #7 review).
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
const Core = require('../src/game-core.js');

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
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ark13-'));
  const server = createServer({ dbPath: path.join(tmp, 'rooms.db') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  console.log('server ' + base + ' chrome ' + CHROME);
  const A = await launchChrome(19331, path.join(tmp, 'profileA'));
  const B = await launchChrome(19332, path.join(tmp, 'profileB'));
  const shotDir = path.join(__dirname, '..', 'docs', 'screenshots');
  fs.mkdirSync(shotDir, { recursive: true });
  try {
    await A.page.send('Page.navigate', { url: base });
    await B.page.send('Page.navigate', { url: base });
    await A.page.waitFor("document.getElementById('create').onclick", 'A lobby ready');
    await B.page.waitFor("document.getElementById('create').onclick", 'B lobby ready');

    // Create + join + ready through the real UI
    await A.page.eval("document.getElementById('nickname').value='Alice';" +
      "document.getElementById('create').click()");
    await A.page.waitFor("document.getElementById('roomCode').textContent.length===8", 'A code');
    const code = await A.page.eval("document.getElementById('roomCode').textContent");
    check('A creates room, 8-char invite code', /^[A-Z2-9]{8}$/.test(code), code);
    await B.page.eval("document.getElementById('nickname').value='Bob';" +
      "document.getElementById('code').value=" + JSON.stringify(code) + ";" +
      "document.getElementById('join').click()");
    await B.page.waitFor("!document.getElementById('room').hidden", 'B in room');
    await A.page.eval("document.getElementById('ready').click()");
    await B.page.eval("document.getElementById('ready').click()");
    await A.page.waitFor("document.getElementById('status').textContent.includes('合作进行中')", 'A playing');
    await B.page.waitFor("document.getElementById('status').textContent.includes('合作进行中')", 'B playing');
    check('both windows reach playing', true);

    // Seed shared world so 1.3 actions are reachable (setup only;
    // actions below are UI clicks validated by the server).
    const room = [...server.arkManager.rooms.values()][0];
    room.game.resources = { scrap: 40000, food: 5000, data: 20000 };
    room.game.buildings.lab = 1; room.game.buildings.farm = 1;
    room.game.buildings.miner = 2; room.game.faults.miner = 1;
    room.game.explored.reactor = 1; room.game.tech.energy2 = true;
    room.game.energy.stored = 80;
    Core.QUESTS.forEach((q) => { room.game.questsDone[q.id] = true; });
    server.arkManager.persist(room);
    await A.page.waitFor("document.getElementById('faultSel').textContent.includes('×1 故障')", 'A fault option');
    await B.page.waitFor("document.getElementById('faultSel').textContent.includes('×1 故障')", 'B fault option');
    check('fault picker lists faulted facility in both windows', true);
    check('repair button enabled in both windows',
      await A.page.eval("!document.getElementById('repairFaultBtn').disabled") &&
      await B.page.eval("!document.getElementById('repairFaultBtn').disabled"));

    const resources = async (p) => p.eval("document.getElementById('resources').textContent");
    const optText = async (p, sel, val) => p.eval(
      "[...document.getElementById('" + sel + "').options]" +
      ".find(o=>o.value==='" + val + "')?.textContent || ''");

    // Research by A -> tech state identical in both windows
    await A.page.eval("document.getElementById('techSel').value='survival1';" +
      "document.getElementById('researchBtn').click()");
    await A.page.waitFor("[...document.getElementById('techSel').options]" +
      ".some(o=>o.value==='survival1'&&o.textContent.includes('✓'))", 'A tech done');
    await B.page.waitFor("[...document.getElementById('techSel').options]" +
      ".some(o=>o.value==='survival1'&&o.textContent.includes('✓'))", 'B tech done');
    check('research by A syncs tech state to B',
      (await optText(A.page, 'techSel', 'survival1')).includes('✓') &&
      (await optText(B.page, 'techSel', 'survival1')).includes('✓'));

    // Explore by B -> progress + resources identical
    await B.page.eval("document.getElementById('zoneSel').value='dock';" +
      "document.getElementById('exploreBtn').click()");
    await B.page.waitFor("[...document.getElementById('zoneSel').options]" +
      ".some(o=>o.value==='dock'&&o.textContent.includes('✓'))", 'B explored');
    await A.page.waitFor("[...document.getElementById('zoneSel').options]" +
      ".some(o=>o.value==='dock'&&o.textContent.includes('✓'))", 'A explored');
    await sleep(300);
    check('explore by B syncs progress + shared resources',
      (await resources(A.page)) === (await resources(B.page)),
      await resources(A.page) + ' vs ' + await resources(B.page));

    // Build by B (solar) -> building count + resources identical
    await B.page.eval("document.getElementById('buildSolar').click()");
    await A.page.waitFor("document.getElementById('resources').textContent.includes('太阳能板 2')", 'A solar 2');
    await B.page.waitFor("document.getElementById('resources').textContent.includes('太阳能板 2')", 'B solar 2');
    check('build by B syncs to A', true);

    // Ark repair by A -> stage state identical
    await A.page.eval("document.getElementById('arkSel').value='power';" +
      "document.getElementById('arkBtn').click()");
    await A.page.waitFor("[...document.getElementById('arkSel').options]" +
      ".some(o=>o.value==='power'&&o.textContent.includes('✓'))", 'A ark done');
    await B.page.waitFor("[...document.getElementById('arkSel').options]" +
      ".some(o=>o.value==='power'&&o.textContent.includes('✓'))", 'B ark done');
    check('ark repair by A syncs stage state to B', true);
    await A.page.eval("document.getElementById('survival').scrollIntoView()"); await sleep(200);
    await A.page.shot(path.join(shotDir, 'demo-1.3-01-survival-A-390.png'));

    // Crisis: fault repair by B via the new picker -> both cleared
    const scrapBefore = room.game.resources.scrap;
    await B.page.eval("document.getElementById('faultSel').value='miner';" +
      "document.getElementById('repairFaultBtn').click()");
    await A.page.waitFor("document.getElementById('faultSel').textContent.includes('无故障')", 'A fault cleared');
    await B.page.waitFor("document.getElementById('faultSel').textContent.includes('无故障')", 'B fault cleared');
    check('fault repair by B clears fault in both windows', room.game.faults.miner === 0);
    check('fault repair charged ~50 scrap server-side (tick drift allowed)',
      scrapBefore - room.game.resources.scrap >= 40 &&
      scrapBefore - room.game.resources.scrap <= 60,
      'delta=' + (scrapBefore - room.game.resources.scrap));
    check('repair button disabled after fault cleared',
      await A.page.eval("document.getElementById('repairFaultBtn').disabled") &&
      await B.page.eval("document.getElementById('repairFaultBtn').disabled"));
    await B.page.eval("document.getElementById('survival').scrollIntoView()"); await sleep(200);
    await B.page.shot(path.join(shotDir, 'demo-1.3-02-fault-repaired-B-390.png'));

    // Disconnect B -> A pauses; reconnect -> shared state restored
    await B.page.eval('ws.close()');
    await A.page.waitFor("document.getElementById('status').textContent.includes('已暂停')", 'A paused');
    check('B disconnect pauses A', true);
    await B.page.waitFor("!document.getElementById('reconnect').hidden", 'B reconnect visible');
    await B.page.eval("document.getElementById('reconnect').click()");
    await B.page.waitFor("document.getElementById('status').textContent.includes('合作进行中')", 'B resumed');
    await A.page.waitFor("document.getElementById('status').textContent.includes('合作进行中')", 'A resumed');
    check('reconnect restores playing + shared tech/ark/fault state',
      (await optText(B.page, 'techSel', 'survival1')).includes('✓') &&
      (await optText(B.page, 'arkSel', 'power')).includes('✓') &&
      (await B.page.eval("document.getElementById('faultSel').textContent")).includes('无故障'));
    await B.page.shot(path.join(shotDir, 'demo-1.3-03-reconnected-B-390.png'));

    check('no horizontal overflow (390px)',
      await A.page.eval('document.documentElement.scrollWidth<=390') &&
      await B.page.eval('document.documentElement.scrollWidth<=390'));
    check('console/page errors 0 in both windows',
      A.page.errors.length === 0 && B.page.errors.length === 0,
      A.page.errors.concat(B.page.errors).join(' | '));
  } finally {
    A.proc.kill(); B.proc.kill();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log('\n' + passed + '/' + (passed + failed) + ' browser checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('BROWSER CHECK ERROR', e); process.exit(1); });
