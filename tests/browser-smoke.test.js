'use strict';
/* Single-file build smoke test: runs build/demo-1.0.1.html's inline scripts
   in a Node vm with a minimal DOM/localStorage stub and simulates tab
   clicks, scavenging, exploring and a story choice.
   NOTE: this is NOT a real browser and NOT a real-device test. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok -', name); };

const html = fs.readFileSync(path.join(__dirname, '..', 'build', 'demo-1.0.1.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

function makeWorld() {
  const elements = {};
  const mkEl = (id) => ({ id, innerHTML: '', textContent: '', disabled: false,
    dataset: {}, classList: { toggle() {} } });
  const store = new Map();
  const handlers = {};
  const intervals = [];
  const sandbox = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    document: {
      getElementById: (id) => (elements[id] = elements[id] || mkEl(id)),
      querySelectorAll: () => [],
      addEventListener: (type, fn) => { handlers[type] = fn; },
    },
    setInterval: (fn) => { intervals.push(fn); return intervals.length; },
    confirm: () => true,
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  for (const src of scripts) vm.runInContext(src, sandbox);
  const click = (btn) => handlers.click({ target: { closest: () => btn } });
  return { sandbox, elements, store, intervals, click };
}

ok('single-file build has no external refs and 3 inline scripts', () => {
  assert.ok(!/src="/.test(html) && !html.includes('href="style.css"'));
  assert.equal(scripts.length, 3);
  assert.ok(html.includes('Demo 1.0.1'));
});

ok('boots, renders build tab, scavenge click gains scrap', () => {
  const w = makeWorld();
  assert.ok(w.elements.panel.innerHTML.includes('采矿机'), w.elements.panel.innerHTML.slice(0, 200));
  assert.ok(w.elements.res.innerHTML.includes('废料'));
  const before = w.elements.res.innerHTML;
  for (let i = 0; i < 5; i++) w.click({ id: 'scavenge', dataset: {} });
  assert.notEqual(w.elements.res.innerHTML, before);
  assert.ok(w.elements.res.innerHTML.includes('<b>5</b>'), w.elements.res.innerHTML);
});

ok('explore tab renders pixel map; exploring dock works; story tab renders', () => {
  const w = makeWorld();
  w.click({ dataset: { tab: 'explore' }, classList: { toggle() {} } });
  assert.ok(w.elements.panel.innerHTML.includes('class="map"'));
  assert.ok(w.elements.panel.innerHTML.includes('已探索 0/10'));
  assert.ok(w.elements.panel.innerHTML.includes('荒漠'));
  assert.ok(w.elements.panel.innerHTML.includes('data-map-zone="dock"'),
    'map cells select/inspect, they do not explore directly');
  w.click({ dataset: { mapZone: 'dock' } });
  assert.ok(w.elements.panel.innerHTML.includes('已探索 0/10'),
    'tapping a map cell must not spend resources / explore');
  w.click({ dataset: { zone: 'dock' } });
  assert.ok(w.elements.panel.innerHTML.includes('已探索 1/10'), w.elements.panel.innerHTML.slice(0, 300));
  w.click({ dataset: { tab: 'story' }, classList: { toggle() {} } });
  assert.ok(w.elements.panel.innerHTML.includes('探索日志'));
  assert.ok(w.elements.panel.innerHTML.includes('坠毁记录')); // log unlocked by dock
});

ok('tick interval runs without error and persists save v10', () => {
  const w = makeWorld();
  w.intervals[0](); // 1s tick + render
  w.intervals[1](); // persist
  const saved = JSON.parse(w.store.get('the-last-ark-save-v10'));
  assert.equal(saved.saveVersion, 10);
});

console.log(`\n${n} tests passed`);
