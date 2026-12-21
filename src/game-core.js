/* 《最后的方舟》The Last Ark - Demo 0.8 core logic (pure, testable in Node + browser) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./balance.json'));
  else {
    if (!root.ArkBalance) throw new Error('ArkBalance missing: load balance.js before game-core.js');
    root.ArkCore = factory(root.ArkBalance);
  }
})(typeof self !== 'undefined' ? self : this, function (BALANCE) {
  'use strict';
  var SAVE_VERSION = 8;
  var MIN_SUPPORTED_SAVE = 7;
  var BUILDINGS = BALANCE.buildings;
  var ZONES = BALANCE.zones;
  var QUESTS = BALANCE.quests;
  function newState(now) {
    var t = (typeof now === 'number') ? now : Date.now();
    return { saveVersion: SAVE_VERSION, version: SAVE_VERSION,
      resources: Object.assign({}, BALANCE.starting.resources),
      energy: { stored: BALANCE.energy.initialStored, capacity: BALANCE.energy.baseCapacity },
      buildings: Object.assign({ solar: 0, miner: 0, farm: 0, lab: 0, engine: 0 }, BALANCE.starting.buildings),
      explored: {}, exploreCooldownUntil: {}, questsDone: {}, clicks: 0, startedAt: t, lastTick: t, won: false };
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
    if (raw.exploreCooldownUntil && typeof raw.exploreCooldownUntil === 'object')
      for (var c in raw.exploreCooldownUntil) s.exploreCooldownUntil[c] = num(raw.exploreCooldownUntil[c], 0);
    if (raw.questsDone && typeof raw.questsDone === 'object')
      for (var q in raw.questsDone) if (raw.questsDone[q]) s.questsDone[q] = true;
    s.clicks = Math.floor(clampNonNeg(raw.clicks, 0));
    s.startedAt = num(raw.startedAt, t);
    s.lastTick = num(raw.lastTick, t);
    s.won = !!raw.won || s.buildings.engine >= 1;
    s.saveVersion = SAVE_VERSION; s.version = SAVE_VERSION;
    return s;
  }
  /* ---- Energy economy ----
     Concepts: production P/s, consumption C/s, stored inventory, capacity.
     Tick calculation order (dt seconds):
       1. P = sum(energyProduction), C = sum(energyConsumption), net = P - C
       2. capacity = baseCapacity + sum(storageCapacity of buildings)
       3. net >= 0: facilities powered whole dt; stored = min(capacity, stored + net*dt)
       4. net < 0: deficit = -net; powered for min(dt, stored/deficit) seconds,
          stored decreases by deficit*poweredSeconds (never below 0);
          remaining seconds facilities are halted (no production, no debt).
       5. resources gain rate * poweredSeconds.
     Invariants: 0 <= stored <= capacity; resources never go negative here. */
  function energyInfo(s) {
    var prod = 0, cons = 0, cap = BALANCE.energy.baseCapacity;
    for (var k in BUILDINGS) {
      var n = s.buildings[k] || 0;
      prod += BUILDINGS[k].energyProduction * n;
      cons += BUILDINGS[k].energyConsumption * n;
      cap += (BUILDINGS[k].storageCapacity || 0) * n;
    }
    var stored = Math.min(cap, Math.max(0, (s.energy && s.energy.stored) || 0));
    return { production: prod, consumption: cons, net: prod - cons,
      stored: stored, capacity: cap, powered: (prod - cons) >= 0 || stored > 0 };
  }
  function energyBalance(s) { return energyInfo(s).net; }
  /* Display text for one building's energy config (0.8 fields only:
     energyProduction / energyConsumption / storageCapacity). Pure so the
     UI card and the regression test share exactly one implementation. */
  function buildingEnergyText(b) {
    var prod = clampNonNeg(b && b.energyProduction, 0);
    var cons = clampNonNeg(b && b.energyConsumption, 0);
    var cap = clampNonNeg(b && b.storageCapacity, 0);
    var parts = [];
    if (prod > 0) parts.push('产能 +' + prod + '/s');
    if (cons > 0) parts.push('耗能 -' + cons + '/s');
    if (cap > 0) parts.push('储能 +' + cap);
    return parts.length ? parts.join(' · ') : '能源 0/s';
  }
  function rates(s) { // per-second rates while powered
    var r = { scrap: 0, food: 0, data: 0 };
    for (var k in BUILDINGS) for (var res in BUILDINGS[k].rate)
      r[res] += BUILDINGS[k].rate[res] * (s.buildings[k] || 0);
    return r;
  }
  function tick(s, dtSec) {
    if (!(dtSec > 0) || !isFinite(dtSec)) return s;
    if (!s.energy) s.energy = { stored: 0, capacity: BALANCE.energy.baseCapacity };
    var info = energyInfo(s);
    var poweredSec;
    if (info.net >= 0) {
      poweredSec = dtSec;
      s.energy.stored = Math.min(info.capacity, info.stored + info.net * dtSec);
    } else {
      poweredSec = Math.min(dtSec, info.stored / (-info.net));
      s.energy.stored = Math.max(0, info.stored + info.net * poweredSec);
    }
    s.energy.capacity = info.capacity;
    var r = rates(s);
    for (var res in r) s.resources[res] = Math.max(0, s.resources[res] + r[res] * poweredSec);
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
  /* ---- Exploration & quests: data-driven, extensible ----
     Zone fields: requires[] (zone ids), repeatable, maxCompletions,
       cooldownSec, events[] (reserved for random-event tables).
     Quest fields: requires[] (quest ids, chain), condition DSL:
       {type:'resource'|'building'|'explored'|'clicks', ..., gte} */
  function zoneById(id) { return ZONES.filter(function (x) { return x.id === id; })[0] || null; }
  function zoneAvailable(s, zoneId, now) {
    var z = zoneById(zoneId);
    if (!z) return { ok: false, reason: 'unknown-zone' };
    var missing = (z.requires || []).filter(function (r) { return !s.explored[r]; });
    if (missing.length) return { ok: false, reason: 'locked', missing: missing };
    var done = s.explored[zoneId] || 0;
    var max = z.repeatable ? (z.maxCompletions || Infinity) : 1;
    if (done >= max) return { ok: false, reason: 'completed' };
    var t = (typeof now === 'number') ? now : Date.now();
    if (s.exploreCooldownUntil && s.exploreCooldownUntil[zoneId] > t)
      return { ok: false, reason: 'cooldown', until: s.exploreCooldownUntil[zoneId] };
    if (!canAfford(s, z.cost)) return { ok: false, reason: 'unaffordable' };
    return { ok: true, reason: null };
  }
  function explore(s, zoneId, now) {
    var z = zoneById(zoneId);
    if (!z || !zoneAvailable(s, zoneId, now).ok) return false;
    pay(s, z.cost);
    s.explored[zoneId] = (s.explored[zoneId] || 0) + 1;
    if (z.cooldownSec > 0) {
      if (!s.exploreCooldownUntil) s.exploreCooldownUntil = {};
      s.exploreCooldownUntil[zoneId] = ((typeof now === 'number') ? now : Date.now()) + z.cooldownSec * 1000;
    }
    for (var k in z.reward) s.resources[k] = Math.max(0, (s.resources[k] || 0) + z.reward[k]);
    return true;
  }
  function checkCondition(s, cond) {
    if (!cond) return false;
    var v;
    if (cond.type === 'resource') v = s.resources[cond.resource] || 0;
    else if (cond.type === 'building') v = s.buildings[cond.building] || 0;
    else if (cond.type === 'explored') v = s.explored[cond.zone] || 0;
    else if (cond.type === 'clicks') v = s.clicks || 0;
    else return false;
    return v >= (cond.gte || 0);
  }
  function questAvailable(s, q) {
    return (q.requires || []).every(function (r) { return !!s.questsDone[r]; });
  }
  function claimQuests(s) {
    var claimed = [], progressed = true;
    while (progressed) { // chain: completing q1 may unlock q2 in same pass
      progressed = false;
      QUESTS.forEach(function (q) {
        if (!s.questsDone[q.id] && questAvailable(s, q) && checkCondition(s, q.condition)) {
          s.questsDone[q.id] = true;
          for (var k in q.reward) s.resources[k] = Math.max(0, (s.resources[k] || 0) + q.reward[k]);
          claimed.push(q.id); progressed = true;
        }
      });
    }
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
    var dt = Math.min(Math.max((t - s.lastTick) / 1000, 0), BALANCE.offlineCapHours * 3600);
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
  return { SAVE_VERSION: SAVE_VERSION, BALANCE: BALANCE, BUILDINGS: BUILDINGS, ZONES: ZONES, QUESTS: QUESTS,
    newState: newState, energyBalance: energyBalance, energyInfo: energyInfo,
    buildingEnergyText: buildingEnergyText, rates: rates, tick: tick,
    canAfford: canAfford, build: build, explore: explore, zoneAvailable: zoneAvailable,
    claimQuests: claimQuests, questAvailable: questAvailable, checkCondition: checkCondition,
    serialize: serialize, deserialize: deserialize, migrateSave: migrateSave,
    parseSave: parseSave, recoverSave: recoverSave, MIN_SUPPORTED_SAVE: MIN_SUPPORTED_SAVE };
});
