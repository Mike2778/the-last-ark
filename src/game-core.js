/* 《最后的方舟》The Last Ark - Demo 0.8 core logic (pure, testable in Node + browser) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArkCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SAVE_VERSION = 8;
  var MIN_SUPPORTED_SAVE = 7;
  var BUILDINGS = {
    solar:  { name: '太阳能阵列', cost: { scrap: 10 }, energy: 2,   rate: {} },
    miner:  { name: '采矿机',     cost: { scrap: 15 }, energy: -1,  rate: { scrap: 0.5 } },
    farm:   { name: '水培农场',   cost: { scrap: 20 }, energy: -1,  rate: { food: 0.4 } },
    lab:    { name: '研究舱',     cost: { scrap: 40, food: 10 }, energy: -2, rate: { data: 0.2 } },
    engine: { name: '方舟引擎',   cost: { scrap: 200, data: 50 }, energy: -5, rate: {} }
  };
  var ZONES = [
    { id: 'dock',    name: '残骸码头', cost: 0,  reward: { scrap: 20 } },
    { id: 'reactor', name: '反应堆区', cost: 30, reward: { scrap: 60, data: 10 } },
    { id: 'bridge',  name: '舰桥',     cost: 80, reward: { data: 40 } },
    { id: 'ark',     name: '方舟核心', cost: 150, reward: { data: 80 } }
  ];
  var QUESTS = [
    { id: 'q1', name: '收集 30 废料', check: function (s) { return s.resources.scrap >= 30; }, reward: { food: 10 } },
    { id: 'q2', name: '建造采矿机',   check: function (s) { return s.buildings.miner >= 1; }, reward: { scrap: 20 } },
    { id: 'q3', name: '探索反应堆区', check: function (s) { return !!s.explored.reactor; }, reward: { data: 15 } },
    { id: 'q4', name: '建造方舟引擎（通关）', check: function (s) { return s.buildings.engine >= 1; }, reward: {} }
  ];
  function newState(now) {
    var t = (typeof now === 'number') ? now : Date.now();
    return { saveVersion: SAVE_VERSION, version: SAVE_VERSION,
      resources: { scrap: 0, food: 10, data: 0 },
      energy: { stored: 0, capacity: 100 },
      buildings: { solar: 1, miner: 0, farm: 0, lab: 0, engine: 0 },
      explored: {}, questsDone: {}, clicks: 0, startedAt: t, lastTick: t, won: false };
  }
  function num(v, dflt) { return (typeof v === 'number' && isFinite(v)) ? v : dflt; }
  function clampNonNeg(v, dflt) { return Math.max(0, num(v, dflt)); }
  /* Migrate any supported save (v7+) to the current shape. Returns null for
     unsupported/corrupt shapes. Never mutates the input object. */
  function migrateSave(raw, now) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var v = (typeof raw.saveVersion === 'number') ? raw.saveVersion : raw.version;
    if (typeof v !== 'number' || v < MIN_SUPPORTED_SAVE || v > SAVE_VERSION) return null;
    if (!raw.resources || typeof raw.resources !== 'object') return null;
    if (!raw.buildings || typeof raw.buildings !== 'object') return null;
    var t = (typeof now === 'number') ? now : Date.now();
    var s = newState(t);
    s.resources.scrap = clampNonNeg(raw.resources.scrap, 0);
    s.resources.food = clampNonNeg(raw.resources.food, 0);
    s.resources.data = clampNonNeg(raw.resources.data, 0);
    if (raw.energy && typeof raw.energy === 'object') {
      s.energy.capacity = Math.max(0, num(raw.energy.capacity, s.energy.capacity));
      s.energy.stored = Math.min(s.energy.capacity, clampNonNeg(raw.energy.stored, 0));
    }
    for (var b in BUILDINGS) s.buildings[b] = Math.floor(clampNonNeg(raw.buildings[b], 0));
    if (raw.explored && typeof raw.explored === 'object')
      for (var z in raw.explored) if (raw.explored[z]) s.explored[z] = (typeof raw.explored[z] === 'number') ? Math.floor(raw.explored[z]) : 1;
    if (raw.questsDone && typeof raw.questsDone === 'object')
      for (var q in raw.questsDone) if (raw.questsDone[q]) s.questsDone[q] = true;
    s.clicks = Math.floor(clampNonNeg(raw.clicks, 0));
    s.startedAt = num(raw.startedAt, t);
    s.lastTick = num(raw.lastTick, t);
    s.won = !!raw.won || s.buildings.engine >= 1;
    s.saveVersion = SAVE_VERSION; s.version = SAVE_VERSION;
    return s;
  }
  function energyBalance(s) {
    var e = 0; for (var k in BUILDINGS) e += BUILDINGS[k].energy * (s.buildings[k] || 0); return e;
  }
  function rates(s) { // per second; production halts (not negative) when energy < 0
    var r = { scrap: 0, food: 0, data: 0 };
    if (energyBalance(s) < 0) return r;
    for (var k in BUILDINGS) for (var res in BUILDINGS[k].rate)
      r[res] += BUILDINGS[k].rate[res] * (s.buildings[k] || 0);
    return r;
  }
  function tick(s, dtSec) {
    if (!(dtSec > 0)) return s;
    var r = rates(s);
    for (var res in r) s.resources[res] += r[res] * dtSec;
    s.lastTick += dtSec * 1000;
    return s;
  }
  function canAfford(s, cost) { for (var k in cost) if ((s.resources[k] || 0) < cost[k]) return false; return true; }
  function pay(s, cost) { for (var k in cost) s.resources[k] -= cost[k]; }
  function build(s, id) {
    var b = BUILDINGS[id]; if (!b || !canAfford(s, b.cost)) return false;
    pay(s, b.cost); s.buildings[id] = (s.buildings[id] || 0) + 1;
    if (id === 'engine') s.won = true;
    return true;
  }
  function explore(s, zoneId) {
    var z = ZONES.filter(function (x) { return x.id === zoneId; })[0];
    if (!z || s.explored[zoneId] || s.resources.food < z.cost) return false;
    s.resources.food -= z.cost; s.explored[zoneId] = true;
    for (var k in z.reward) s.resources[k] += z.reward[k];
    return true;
  }
  function claimQuests(s) {
    var claimed = [];
    QUESTS.forEach(function (q) {
      if (!s.questsDone[q.id] && q.check(s)) {
        s.questsDone[q.id] = true;
        for (var k in q.reward) s.resources[k] += q.reward[k];
        claimed.push(q.id);
      }
    });
    return claimed;
  }
  function serialize(s) { return JSON.stringify(s); }
  /* Parse + migrate + apply capped offline progress.
     Returns {ok, state, migratedFrom, error}; never throws. */
  function parseSave(json, now) {
    if (typeof json !== 'string' || !json) return { ok: false, state: null, error: 'empty' };
    var raw;
    try { raw = JSON.parse(json); } catch (e) { return { ok: false, state: null, error: 'invalid-json' }; }
    var from = raw && (typeof raw.saveVersion === 'number' ? raw.saveVersion : raw.version);
    var s = migrateSave(raw, now);
    if (!s) return { ok: false, state: null, error: 'unsupported-or-corrupt' };
    var t = (typeof now === 'number') ? now : Date.now();
    var dt = Math.min(Math.max((t - s.lastTick) / 1000, 0), 8 * 3600); // offline cap 8h
    tick(s, dt);
    if (dt > 0) s.lastTick = t;
    return { ok: true, state: s, migratedFrom: (from !== SAVE_VERSION ? from : null), error: null };
  }
  /* Corrupt-save recovery: primary -> backup -> fresh state.
     Returns {state, source: 'primary'|'backup'|'new', error, migratedFrom}. */
  function recoverSave(primaryJson, backupJson, now) {
    var p = parseSave(primaryJson, now);
    if (p.ok) return { state: p.state, source: 'primary', error: null, migratedFrom: p.migratedFrom };
    var b = parseSave(backupJson, now);
    if (b.ok) return { state: b.state, source: 'backup', error: p.error, migratedFrom: b.migratedFrom };
    return { state: newState(now), source: 'new', error: p.error, migratedFrom: null };
  }
  function deserialize(json, now) {
    var r = parseSave(json, now);
    return r.ok ? r.state : null;
  }
  return { SAVE_VERSION: SAVE_VERSION, BUILDINGS: BUILDINGS, ZONES: ZONES, QUESTS: QUESTS,
    newState: newState, energyBalance: energyBalance, rates: rates, tick: tick,
    canAfford: canAfford, build: build, explore: explore, claimQuests: claimQuests,
    serialize: serialize, deserialize: deserialize, migrateSave: migrateSave,
    parseSave: parseSave, recoverSave: recoverSave, MIN_SUPPORTED_SAVE: MIN_SUPPORTED_SAVE };
});
