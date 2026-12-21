/* 《最后的方舟》The Last Ark - Demo 0.7 core logic (pure, testable in Node + browser) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArkCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SAVE_VERSION = 7;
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
    return { version: SAVE_VERSION, resources: { scrap: 0, food: 10, data: 0 },
      buildings: { solar: 1, miner: 0, farm: 0, lab: 0, engine: 0 },
      explored: {}, questsDone: {}, clicks: 0, startedAt: now || Date.now(), lastTick: now || Date.now(), won: false };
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
  function deserialize(json, now) {
    try {
      var s = JSON.parse(json);
      if (!s || s.version !== SAVE_VERSION || !s.resources || !s.buildings) return null;
      // offline progress, capped at 8h to avoid runaway
      var t = (typeof now === 'number') ? now : Date.now();
      var last = (typeof s.lastTick === 'number') ? s.lastTick : t;
      var dt = Math.min(Math.max((t - last) / 1000, 0), 8 * 3600);
      tick(s, dt);
      return s;
    } catch (e) { return null; }
  }
  return { SAVE_VERSION: SAVE_VERSION, BUILDINGS: BUILDINGS, ZONES: ZONES, QUESTS: QUESTS,
    newState: newState, energyBalance: energyBalance, rates: rates, tick: tick,
    canAfford: canAfford, build: build, explore: explore, claimQuests: claimQuests,
    serialize: serialize, deserialize: deserialize };
});
