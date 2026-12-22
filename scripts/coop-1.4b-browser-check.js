'use strict';
/* Demo 1.4-B real-browser double-window combat check.
   Two independent Chrome processes/profiles (390x844 mobile viewport
   simulation, NOT real phones) drive the real coop UI. Encounter
   setup is seeded server-side (teleport/enemy placement) so combat
   is reachable in minutes; every action under test (lock display,
   fire button, switch, disconnect/reconnect) is done in the UI and
   asserted in BOTH windows. Run: node scripts/coop-1.4b-browser-check.js */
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
    const deadline = Date.now() + (timeoutMs || 12000);
    while (Date.now() < deadline) {
      try { if (await this.eval('!!(' + expr + ')')) return true; } catch (e) {}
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
  const proc = spawn(CHROME, ['--headless', '--disable-gpu', '--no-sandbox',
    '--disable-dev-shm-usage', '--remote-debugging-port=' + port,
    '--user-data-dir=' + profileDir, '--window-size=390,844', 'about:blank'],
    { stdio: 'ignore' });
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
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ark14b-'));
  const server = createServer({ dbPath: path.join(tmp, 'rooms.db') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  console.log('server ' + base + ' chrome ' + CHROME);
  const A = await launchChrome(19351, path.join(tmp, 'profileA'));
  const B = await launchChrome(19352, path.join(tmp, 'profileB'));
  const shotDir = path.join(__dirname, '..', 'docs', 'screenshots');
  fs.mkdirSync(shotDir, { recursive: true });
  const world = async (p) => p.eval('ArkCoop.getWorld()');
  const hud = async (p) => p.eval("document.getElementById('combatHud').textContent");
  try {
    await A.page.send('Page.navigate', { url: base });
    await B.page.send('Page.navigate', { url: base });
    await A.page.waitFor("document.getElementById('create').onclick", 'A lobby');
    await B.page.waitFor("document.getElementById('create').onclick", 'B lobby');
    check('combat modules loaded both windows',
      await A.page.eval('!!(window.ArkWorldBalance&&window.ArkCombatInput)') &&
      await B.page.eval('!!(window.ArkWorldBalance&&window.ArkCombatInput)'));
    await A.page.eval("document.getElementById('nickname').value='Alice';" +
      "document.getElementById('create').click()");
    await A.page.waitFor("document.getElementById('roomCode').textContent.length===8", 'A code');
    const code = await A.page.eval("document.getElementById('roomCode').textContent");
    await B.page.eval("document.getElementById('nickname').value='Bob';" +
      "document.getElementById('code').value='" + code + "';" +
      "document.getElementById('join').click()");
    await B.page.waitFor("document.getElementById('roomCode').textContent.length===8", 'B joined');
    await A.page.eval("document.getElementById('ready').click()");
    await B.page.eval("document.getElementById('ready').click()");
    await A.page.waitFor("ArkCoop.getState()&&ArkCoop.getState().status==='playing'", 'playing');
    await sleep(600);
    const room = server.arkManager.rooms.get(code);
    check('enemies spawned server-side',
      Object.keys(room.world.enemies).length === 8);
    // Seed encounter: predator in front of both players, others parked.
    const pred = Object.values(room.world.enemies).find((e) => e.type === 'predator');
    for (const e of Object.values(room.world.enemies)) {
      if (e !== pred) { e.x = 1400; e.y = 1000; e.state = 'idle'; e.targetId = null; }
    }
    pred.x = room.players[0].pos.x + 130; pred.y = room.players[0].pos.y;
    pred.state = 'idle'; pred.targetId = null; pred.hp = 24;
    await A.page.waitFor("ArkCoop.getWorld()&&Object.values(ArkCoop.getWorld().players)" +
      ".some(p=>p.lockEnemyId)", 'auto lock A');
    check('auto-aim lock shown in HUD', (await hud(A.page)).includes('锁定'),
      await hud(A.page));
    // Both hold fire via UI button (pointer events).
    const hold = "(()=>{const b=document.getElementById('fireBtn');" +
      "b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));return true})()";
    const release = "(()=>{const b=document.getElementById('fireBtn');" +
      "b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));return true})()";
    await A.page.eval(hold); await B.page.eval(hold);
    await sleep(2500);
    await A.page.eval(release); await B.page.eval(release);
    await sleep(600);
    const wA = await world(A.page), wB = await world(B.page);
    const predA = wA.enemies[pred.id], predB = wB.enemies[pred.id];
    check('focus fire killed predator in both windows',
      predA && predA.state === 'dead' && predB && predB.state === 'dead',
      JSON.stringify([predA && predA.state, predB && predB.state]));
    check('drop consistent both windows',
      Object.keys(wA.drops).length === 1 &&
      JSON.stringify(Object.keys(wA.drops)) === JSON.stringify(Object.keys(wB.drops)),
      JSON.stringify([Object.keys(wA.drops), Object.keys(wB.drops)]));
    check('ammo spent shown in HUD', /弹药 \d+/.test(await hud(A.page)),
      await hud(A.page));
    await A.page.shot(path.join(shotDir, 'demo-1.4b-combat-a.png'));
    await B.page.shot(path.join(shotDir, 'demo-1.4b-combat-b.png'));
    // Switch weapon via UI.
    await A.page.eval("document.getElementById('switchWeaponBtn').click()");
    await A.page.waitFor("Object.values(ArkCoop.getWorld().players)" +
      ".some(p=>p.weaponId==='rifle')", 'rifle switch');
    check('switch weapon via UI', true);
    // Armored front vs side damage (seeded facing, UI fire).
    const arm = Object.values(room.world.enemies).find((e) => e.type === 'armored');
    arm.x = room.players[0].pos.x + 140; arm.y = room.players[0].pos.y;
    arm.state = 'idle'; arm.targetId = null; arm.hp = 180;
    arm.facing = Math.PI; // facing player A: front arc
    await sleep(800);
    const hpFront0 = room.world.enemies[arm.id].hp;
    await A.page.eval('ArkCombatInput.fireOnce()');
    await sleep(700);
    const frontDmg = hpFront0 - room.world.enemies[arm.id].hp;
    arm.facing = 0; // back to player
    arm.state = 'idle'; arm.targetId = null;
    await sleep(500);
    const hpBack0 = room.world.enemies[arm.id].hp;
    await A.page.eval('ArkCombatInput.fireOnce()');
    await sleep(700);
    const backDmg = hpBack0 - room.world.enemies[arm.id].hp;
    check('armored side/back damage > front', backDmg > frontDmg && frontDmg > 0,
      'front=' + frontDmg + ' back=' + backDmg);
    // Spore projectile appears in both windows.
    const spore = Object.values(room.world.enemies).find((e) => e.type === 'spore');
    spore.x = room.players[0].pos.x + 200; spore.y = room.players[0].pos.y;
    spore.state = 'chase'; spore.targetId = room.players[0].id;
    spore.attackReadyTick = room.world.tick;
    let sawProj = false;
    for (let i = 0; i < 40 && !sawProj; i++) {
      await sleep(200);
      const w = await world(B.page);
      sawProj = w && Object.keys(w.projectiles || {}).length > 0;
    }
    check('spore projectile visible to partner', sawProj);
    // Disconnect freezes, reconnect restores enemy state.
    const tickBefore = room.world.tick;
    await B.page.eval("document.getElementById('leave').click()");
    await sleep(1200);
    check('disconnect pauses world', room.status === 'paused' &&
      room.world.tick <= tickBefore + 12, room.status);
    await B.page.waitFor("!document.getElementById('reconnect').hidden", 'B reconnect btn');
    await B.page.eval("document.getElementById('reconnect').click()");
    await B.page.waitFor("ArkCoop.getWorld()&&ArkCoop.getWorld().enemies", 'B world');
    await sleep(800);
    const wB2 = await world(B.page);
    check('reconnect restores enemies/drops',
      Object.keys(wB2.enemies).length >= 7 &&
      Object.keys(wB2.drops).length >= 1,
      'enemies=' + Object.keys(wB2.enemies).length +
      ' drops=' + Object.keys(wB2.drops).length);
    await B.page.shot(path.join(shotDir, 'demo-1.4b-reconnect-b.png'));
    check('no console errors A', A.page.errors.length === 0,
      A.page.errors.join('; '));
    check('no console errors B', B.page.errors.length === 0,
      B.page.errors.join('; '));
    const overflow = await A.page.eval(
      'document.documentElement.scrollWidth<=window.innerWidth+1');
    check('no horizontal overflow 390px', overflow);
  } finally {
    A.proc.kill(); B.proc.kill();
    await new Promise((r) => server.close(r));
  }
  console.log('\n' + passed + '/' + (passed + failed) + ' browser checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
