/* 《最后的方舟》The Last Ark - Demo 1.0.1 core logic (pure, testable in Node + browser)
   Systems: pixel-map exploration zones, story chapters with consequential
   choices + logs, 5-stage quest chain with bottom-layer gating, exploration
   random events (injectable RNG), 3-branch tech tree, crises (storm/flare/
   radiation/faults) with recovery actions, ark repair stages, save v10
   with v7/v8/v9 migration. All numbers come from balance.json. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./balance.json'));
  else {
    if (!root.ArkBalance) throw new Error('ArkBalance missing: load balance.js before game-core.js');
    root.ArkCore = factory(root.ArkBalance);
  }
})(typeof self !== 'undefined' ? self : this, function (BALANCE) {
  'use strict';
  var SAVE_VERSION = 10;
  var MIN_SUPPORTED_SAVE = 7;
  var BUILDINGS = BALANCE.buildings;
  var ZONES = BALANCE.zones;
  var QUESTS = BALANCE.quests;
  var TECHS = BALANCE.techs || [];
  var ARK_STAGES = BALANCE.arkStages || [];
  var CRISIS = BALANCE.crisis || {};
  var STORY = BALANCE.story || [];
  var STORY_MODS = BALANCE.storyModifiers || {};
  var LOGS = BALANCE.logs || [];
  function num(v, dflt) { return (typeof v === 'number' && isFinite(v)) ? v : dflt; }
  function clampNonNeg(v, dflt) { return Math.max(0, num(v, dflt)); }
  function newState(now) {
    var t = (typeof now === 'number') ? now : Date.now();
    return { saveVersion: SAVE_VERSION, version: SAVE_VERSION,
      resources: Object.assign({}, BALANCE.starting.resources),
      energy: { stored: BALANCE.energy.initialStored, capacity: BALANCE.energy.baseCapacity },
      buildings: Object.assign({ solar: 0, miner: 0, farm: 0, lab: 0, battery: 0, engine: 0 }, BALANCE.starting.buildings),
      explored: {}, exploreCooldownUntil: {}, questsDone: {}, clicks: 0,
      tech: {}, ark: {}, faults: {}, eventsSeen: {}, crew: 1,
      story: {}, storyFlags: {}, loadShed: false,
      crises: { stormUntil: 0, nextStormAt: CRISIS.stormFirstAtSec || 1200,
        flareUntil: 0, nextFlareAt: CRISIS.flareFirstAtSec || 2400, harvestReadyAt: 0, log: [] },
      playTimeSec: 0, rngState: 0x9e3779b9, lastEvent: null,
      startedAt: t, lastTick: t, won: false, wonAt: null };
  }
  /* Deterministic PRNG (mulberry32) whose state lives in the save, so event
     rolls are reproducible and tests can inject their own rng instead. */
  function nextRandom(s) {
    s.rngState = (s.rngState + 0x6d2b79f5) >>> 0;
    var x = s.rngState;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  }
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
      ZONES.forEach(function (z) { if (raw.explored[z.id]) s.explored[z.id] =
        Math.max(1, Math.floor(clampNonNeg(raw.explored[z.id], 1))); });
    if (raw.exploreCooldownUntil && typeof raw.exploreCooldownUntil === 'object')
      for (var c in raw.exploreCooldownUntil) s.exploreCooldownUntil[c] = num(raw.exploreCooldownUntil[c], 0);
    if (raw.questsDone && typeof raw.questsDone === 'object')
      QUESTS.forEach(function (q) { if (raw.questsDone[q.id]) s.questsDone[q.id] = true; });
    if (raw.tech && typeof raw.tech === 'object')
      TECHS.forEach(function (t2) { if (raw.tech[t2.id]) s.tech[t2.id] = true; });
    if (raw.ark && typeof raw.ark === 'object')
      ARK_STAGES.forEach(function (a) { if (raw.ark[a.id]) s.ark[a.id] = true; });
    if (raw.faults && typeof raw.faults === 'object')
      for (var f in BUILDINGS) s.faults[f] = Math.min(s.buildings[f], Math.floor(clampNonNeg(raw.faults[f], 0)));
    if (raw.eventsSeen && typeof raw.eventsSeen === 'object')
      for (var e in raw.eventsSeen) if (raw.eventsSeen[e]) s.eventsSeen[e] = true;
    s.crew = Math.min(10, Math.max(1, Math.floor(clampNonNeg(raw.crew, 1))));
    if (raw.story && typeof raw.story === 'object')
      STORY.forEach(function (ch) {
        if (ch.choices.some(function (c) { return c.id === raw.story[ch.id]; }))
          s.story[ch.id] = raw.story[ch.id];
      });
    if (raw.storyFlags && typeof raw.storyFlags === 'object')
      for (var sf in STORY_MODS) if (raw.storyFlags[sf]) s.storyFlags[sf] = true;
    s.loadShed = !!raw.loadShed;
    if (raw.crises && typeof raw.crises === 'object') {
      s.crises.stormUntil = clampNonNeg(raw.crises.stormUntil, 0);
      s.crises.nextStormAt = clampNonNeg(raw.crises.nextStormAt, s.crises.nextStormAt);
      s.crises.flareUntil = clampNonNeg(raw.crises.flareUntil, 0);
      s.crises.nextFlareAt = clampNonNeg(raw.crises.nextFlareAt, s.crises.nextFlareAt);
      s.crises.harvestReadyAt = clampNonNeg(raw.crises.harvestReadyAt, 0);
      if (Array.isArray(raw.crises.log)) s.crises.log = raw.crises.log.slice(-20);
    }
    s.playTimeSec = clampNonNeg(raw.playTimeSec, 0);
    if (typeof raw.rngState === 'number' && isFinite(raw.rngState)) s.rngState = raw.rngState >>> 0;
    if (raw.lastEvent && typeof raw.lastEvent === 'object') s.lastEvent = raw.lastEvent;
    s.clicks = Math.floor(clampNonNeg(raw.clicks, 0));
    s.startedAt = num(raw.startedAt, t);
    s.lastTick = num(raw.lastTick, t);
    /* Stored energy can never exceed the real capacity implied by
       buildings/tech/story (a tampered save must not mint food via
       emergency harvest). */
    s.energy.capacity = energyInfo(s).capacity;
    s.energy.stored = Math.min(s.energy.capacity, s.energy.stored);
    /* Won only if the engine was actually built; a tampered won flag in an
       old save must not mark the game complete (0.9 bypass fix). */
    s.won = s.buildings.engine >= 1;
    s.wonAt = (s.won && typeof raw.wonAt === 'number') ? raw.wonAt : null;
    s.saveVersion = SAVE_VERSION; s.version = SAVE_VERSION;
    return s;
  }
  /* ---- Tech effects (aggregated multipliers, all default 1 / +0) ---- */
  function techEffects(s) {
    var fx = { farmRate: 1, minerRate: 1, allRate: 1, solarProduction: 1,
      consumption: 1, foodUse: 1, storageBonus: 0, exploreFoodDiscount: 1, scavenge: 1, dataRate: 1 };
    function apply(effect) {
      for (var k in effect) {
        if (k === 'storageBonus') fx[k] += effect[k];
        else if (k in fx) fx[k] *= effect[k];
      }
    }
    TECHS.forEach(function (t) { if (s.tech[t.id]) apply(t.effect); });
    /* Story choices carry persistent modifiers (benefit + cost). */
    for (var f in STORY_MODS) if (s.storyFlags && s.storyFlags[f]) apply(STORY_MODS[f]);
    return fx;
  }
  function effectiveCount(s, id) {
    return Math.max(0, (s.buildings[id] || 0) - ((s.faults && s.faults[id]) || 0));
  }
  function stormActive(s) { return s.crises && s.playTimeSec < s.crises.stormUntil; }
  function flareActive(s) { return s.crises && s.playTimeSec < (s.crises.flareUntil || 0); }
  function radiationActive(s) {
    return !!(s.explored && s.explored.reactor) && !(s.tech && s.tech.survival2) &&
      !(s.storyFlags && s.storyFlags.shielded);
  }
  /* ---- Energy economy (order documented in 0.8, unchanged) ----
     Tech/storm/faults scale production & consumption before the same
     analytic powered-seconds calculation. Invariants unchanged:
     0 <= stored <= capacity; resources never negative from tick. */
  function energyInfo(s) {
    var fx = techEffects(s);
    var prod = 0, cons = 0, cap = BALANCE.energy.baseCapacity + fx.storageBonus;
    for (var k in BUILDINGS) {
      var n = effectiveCount(s, k);
      var p = BUILDINGS[k].energyProduction * n;
      if (k === 'solar') p *= fx.solarProduction * (stormActive(s) ? (CRISIS.stormSolarFactor || 0.5) : 1) *
        (flareActive(s) ? (CRISIS.flareSolarFactor || 0.25) : 1);
      prod += p;
      cons += BUILDINGS[k].energyConsumption * n * fx.consumption *
        (s.loadShed ? ((CRISIS.loadShed || {}).consumptionFactor || 0.7) : 1);
      cap += (BUILDINGS[k].storageCapacity || 0) * (s.buildings[k] || 0);
    }
    var stored = Math.min(cap, Math.max(0, (s.energy && s.energy.stored) || 0));
    return { production: prod, consumption: cons, net: prod - cons,
      stored: stored, capacity: cap, powered: (prod - cons) >= 0 || stored > 0 };
  }
  function energyBalance(s) { return energyInfo(s).net; }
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
  function rates(s) {
    var fx = techEffects(s);
    var r = { scrap: 0, food: 0, data: 0 };
    for (var k in BUILDINGS) for (var res in BUILDINGS[k].rate) {
      var mult = fx.allRate * (s.loadShed ? ((CRISIS.loadShed || {}).rateFactor || 0.85) : 1);
      if (k === 'miner') mult *= fx.minerRate;
      if (k === 'farm') mult *= fx.farmRate;
      if (k === 'lab') mult *= fx.dataRate;
      r[res] += BUILDINGS[k].rate[res] * effectiveCount(s, k) * mult;
    }
    return r;
  }
  function logCrisis(s, text) {
    if (!s.crises) s.crises = { stormUntil: 0, nextStormAt: 0, log: [] };
    s.crises.log.push({ at: Math.floor(s.playTimeSec), text: text });
    if (s.crises.log.length > 20) s.crises.log = s.crises.log.slice(-20);
  }
  function tick(s, dtSec, rng) {
    if (!(dtSec > 0) || !isFinite(dtSec)) return s;
    /* A single tick jump (device sleep / background tab) is capped at
       the same offline limit as save loading, so leaving the tab open
       cannot bypass the 8h offline cap. */
    dtSec = Math.min(dtSec, (BALANCE.offlineCapHours || 8) * 3600);
    if (s.won) { s.lastTick += dtSec * 1000; return s; } // post-win: frozen, read-only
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
    /* Crew eats only while facilities are powered; food shortage never
       halts production (no soft-lock), it only weakens manual scavenging. */
    var fx = techEffects(s);
    var foodUse = (CRISIS.foodPerCrewPerSec || 0) * (s.crew || 1) * fx.foodUse *
      (radiationActive(s) ? (CRISIS.radiationFoodFactor || 1.5) : 1) * poweredSec;
    s.resources.food = Math.max(0, s.resources.food - foodUse);
    s.playTimeSec += dtSec;
    /* Storm scheduling advances on online-sized ticks only; a long offline
       jump does not retroactively storm the base (crew shelters). */
    if (dtSec <= 300 && s.crises) {
      var roll = (typeof rng === 'function') ? rng : function () { return nextRandom(s); };
      if (s.crises.stormUntil > 0 && s.playTimeSec >= s.crises.stormUntil) {
        s.crises.stormUntil = 0;
        logCrisis(s, '尘暴结束');
        if (roll() < 0.35) applyFault(s, roll);
      }
      if (!stormActive(s) && s.playTimeSec >= s.crises.nextStormAt) {
        s.crises.stormUntil = s.playTimeSec + (CRISIS.stormDurationSec || 180);
        var iv = CRISIS.stormIntervalSec || [1500, 2400];
        s.crises.nextStormAt = s.crises.stormUntil + iv[0] + roll() * (iv[1] - iv[0]);
        logCrisis(s, '尘暴来袭：太阳能出力下降');
      }
      if (s.crises.flareUntil > 0 && s.playTimeSec >= s.crises.flareUntil) {
        s.crises.flareUntil = 0;
        logCrisis(s, '太阳耀斑结束');
      }
      if (!flareActive(s) && s.playTimeSec >= (s.crises.nextFlareAt || Infinity)) {
        s.crises.flareUntil = s.playTimeSec + (CRISIS.flareDurationSec || 120);
        var fv = CRISIS.flareIntervalSec || [2400, 3600];
        s.crises.nextFlareAt = s.crises.flareUntil + fv[0] + roll() * (fv[1] - fv[0]);
        logCrisis(s, '太阳耀斑爆发：太阳能出力骤降');
      }
    }
    s.lastTick += dtSec * 1000;
    return s;
  }
  function applyFault(s, rng) {
    var owned = Object.keys(BUILDINGS).filter(function (id) {
      return id !== 'engine' && effectiveCount(s, id) > 0;
    });
    if (!owned.length) return null;
    var id = owned[Math.min(owned.length - 1, Math.floor(rng() * owned.length))];
    s.faults[id] = (s.faults[id] || 0) + 1;
    logCrisis(s, BUILDINGS[id].name + ' 发生故障，停机待修');
    return id;
  }
  function canAfford(s, cost) { for (var k in cost) if ((s.resources[k] || 0) < cost[k]) return false; return true; }
  function pay(s, cost) { for (var k in cost) s.resources[k] -= cost[k]; }
  function gain(s, reward, scale) {
    for (var k in reward) s.resources[k] = Math.max(0, (s.resources[k] || 0) + reward[k] * (scale || 1));
  }
  /* ---- Bottom-layer gating: every mutating action validates its own
     prerequisites here, not just in the UI. ---- */
  function missingRequires(s, req) {
    var missing = [];
    if (!req) return missing;
    (req.quests || []).forEach(function (q) { if (!s.questsDone[q]) missing.push('quest:' + q); });
    (req.zones || []).forEach(function (z) { if (!s.explored[z]) missing.push('zone:' + z); });
    (req.techs || []).forEach(function (t) { if (!s.tech[t]) missing.push('tech:' + t); });
    (req.ark || []).forEach(function (a) { if (!s.ark[a]) missing.push('ark:' + a); });
    if (req.buildings) for (var b in req.buildings)
      if ((s.buildings[b] || 0) < req.buildings[b]) missing.push('building:' + b);
    return missing;
  }
  function buildingCost(s, id) {
    var b = BUILDINGS[id]; if (!b) return null;
    var growth = Math.pow(b.costGrowth || 1, s.buildings[id] || 0);
    var cost = {};
    for (var k in b.cost) cost[k] = Math.ceil(b.cost[k] * growth);
    return cost;
  }
  function buildAvailable(s, id) {
    var b = BUILDINGS[id];
    if (!b) return { ok: false, reason: 'unknown-building' };
    if (s.won) return { ok: false, reason: 'won' };
    if (b.maxCount && (s.buildings[id] || 0) >= b.maxCount) return { ok: false, reason: 'max-count' };
    var missing = missingRequires(s, b.requires);
    if (missing.length) return { ok: false, reason: 'locked', missing: missing };
    if (!canAfford(s, buildingCost(s, id))) return { ok: false, reason: 'unaffordable' };
    return { ok: true, reason: null };
  }
  function build(s, id) {
    if (!buildAvailable(s, id).ok) return false;
    pay(s, buildingCost(s, id));
    s.buildings[id] = (s.buildings[id] || 0) + 1;
    if (id === 'engine') { s.won = true; s.wonAt = Math.floor(s.playTimeSec); }
    return true;
  }
  function scavenge(s) {
    if (s.won) return 0;
    var fx = techEffects(s);
    var amount = BALANCE.scavengeAmount * fx.scavenge *
      (1 + Math.max(0, (s.crew || 1) - 1) * 0.5) *
      (s.resources.food > 0 ? 1 : 0.5); // food shortage weakens, never blocks
    s.resources.scrap += amount;
    s.clicks++;
    return amount;
  }
  function repairFault(s, id) {
    if (s.won) return false;
    if (!s.faults || !(s.faults[id] > 0)) return false;
    var cost = CRISIS.faultRepairCost || { scrap: 50 };
    if (!canAfford(s, cost)) return false;
    pay(s, cost);
    s.faults[id]--;
    return true;
  }
  /* ---- Exploration + random events ---- */
  function zoneById(id) { return ZONES.filter(function (x) { return x.id === id; })[0] || null; }
  function zoneCost(s, z) {
    var fx = techEffects(s);
    var cost = {};
    for (var k in z.cost) cost[k] = (k === 'food') ? Math.ceil(z.cost[k] * fx.exploreFoodDiscount) : z.cost[k];
    return cost;
  }
  function zoneAvailable(s, zoneId, now) {
    var z = zoneById(zoneId);
    if (!z) return { ok: false, reason: 'unknown-zone' };
    if (s.won) return { ok: false, reason: 'won' };
    var missing = (z.requires || []).filter(function (r) { return !s.explored[r]; })
      .map(function (r) { return 'zone:' + r; })
      .concat((z.questRequires || []).filter(function (q) { return !s.questsDone[q]; })
        .map(function (q) { return 'quest:' + q; }));
    if (missing.length) return { ok: false, reason: 'locked', missing: missing };
    var done = s.explored[zoneId] || 0;
    var max = z.repeatable ? (z.maxCompletions || Infinity) : 1;
    if (done >= max) return { ok: false, reason: 'completed' };
    var t = (typeof now === 'number') ? now : Date.now();
    if (s.exploreCooldownUntil && s.exploreCooldownUntil[zoneId] > t)
      return { ok: false, reason: 'cooldown', until: s.exploreCooldownUntil[zoneId] };
    if (!canAfford(s, zoneCost(s, z))) return { ok: false, reason: 'unaffordable' };
    return { ok: true, reason: null };
  }
  function rollEvent(s, z, rng) {
    var pool = (z.events || []).filter(function (e) { return !(e.once && s.eventsSeen[e.id]); });
    if (!pool.length) return null;
    var total = pool.reduce(function (a, e) { return a + (e.weight || 1); }, 0);
    var roll = rng() * total;
    for (var i = 0; i < pool.length; i++) {
      roll -= (pool[i].weight || 1);
      if (roll < 0) return pool[i];
    }
    return pool[pool.length - 1];
  }
  function explore(s, zoneId, now, rng) {
    var z = zoneById(zoneId);
    if (!z || !zoneAvailable(s, zoneId, now).ok) return false;
    var roll = (typeof rng === 'function') ? rng : function () { return nextRandom(s); };
    pay(s, zoneCost(s, z));
    var doneBefore = s.explored[zoneId] || 0;
    s.explored[zoneId] = doneBefore + 1;
    if (z.cooldownSec > 0) {
      if (!s.exploreCooldownUntil) s.exploreCooldownUntil = {};
      s.exploreCooldownUntil[zoneId] = ((typeof now === 'number') ? now : Date.now()) + z.cooldownSec * 1000;
    }
    var scale = z.diminishing ? 1 / (1 + doneBefore * z.diminishing) : 1;
    gain(s, z.reward, scale);
    var ev = rollEvent(s, z, roll);
    s.lastEvent = null;
    if (ev) {
      if (ev.once) s.eventsSeen[ev.id] = true;
      if (ev.reward) gain(s, ev.reward, ev.once ? 1 : scale);
      if (ev.loss) for (var k in ev.loss) s.resources[k] = Math.max(0, s.resources[k] - ev.loss[k]);
      if (ev.effect === 'fault') applyFault(s, roll);
      if (ev.effect === 'crew') s.crew = (s.crew || 1) + 1;
      if (ev.effect === 'storm' && s.crises) {
        /* 0.9 fix: an event storm never stacks on / extends an active
           storm, and pushes the scheduled storm past a minimum gap so
           the two cannot fire back-to-back. */
        if (stormActive(s)) {
          logCrisis(s, '尘暴已在肆虐，探索队就地避险');
        } else {
          s.crises.stormUntil = s.playTimeSec + (CRISIS.stormDurationSec || 180);
          var minGap = (CRISIS.stormIntervalSec || [1500, 2400])[0];
          s.crises.nextStormAt = Math.max(s.crises.nextStormAt, s.crises.stormUntil + minGap);
          logCrisis(s, '探索触发尘暴');
        }
      }
      s.lastEvent = { zone: zoneId, eventId: ev.id, type: ev.type, text: ev.text, at: Math.floor(s.playTimeSec) };
    }
    return true;
  }
  /* ---- Quests ---- */
  function checkCondition(s, cond) {
    if (!cond) return false;
    if (cond.type === 'any') return (cond.conditions || []).some(function (c) { return checkCondition(s, c); });
    if (cond.type === 'all') return (cond.conditions || []).every(function (c) { return checkCondition(s, c); });
    var v;
    if (cond.type === 'resource') v = s.resources[cond.resource] || 0;
    else if (cond.type === 'building') v = s.buildings[cond.building] || 0;
    else if (cond.type === 'explored') v = s.explored[cond.zone] || 0;
    else if (cond.type === 'clicks') v = s.clicks || 0;
    else if (cond.type === 'tech') return !!s.tech[cond.tech];
    else if (cond.type === 'techCount') v = Object.keys(s.tech).length;
    else if (cond.type === 'ark') return !!s.ark[cond.stage];
    else if (cond.type === 'crew') v = s.crew || 1;
    else if (cond.type === 'storyCount') v = Object.keys(s.story || {}).length;
    else return false;
    return v >= (cond.gte || 0);
  }
  function questAvailable(s, q) {
    return (q.requires || []).every(function (r) { return !!s.questsDone[r]; });
  }
  function claimQuests(s) {
    var claimed = [], progressed = true;
    while (progressed) {
      progressed = false;
      QUESTS.forEach(function (q) {
        if (!s.questsDone[q.id] && questAvailable(s, q) && checkCondition(s, q.condition)) {
          s.questsDone[q.id] = true;
          gain(s, q.reward);
          claimed.push(q.id); progressed = true;
        }
      });
    }
    return claimed;
  }
  function currentStage(s) {
    var stage = 1;
    QUESTS.forEach(function (q) { if (s.questsDone[q.id]) stage = Math.max(stage, q.stage || 1); });
    return stage;
  }
  /* ---- Tech tree ---- */
  function techById(id) { return TECHS.filter(function (x) { return x.id === id; })[0] || null; }
  function researchAvailable(s, id) {
    var t = techById(id);
    if (!t) return { ok: false, reason: 'unknown-tech' };
    if (s.won) return { ok: false, reason: 'won' };
    if (s.tech[id]) return { ok: false, reason: 'researched' };
    var missing = missingRequires(s, t.requires);
    if (missing.length) return { ok: false, reason: 'locked', missing: missing };
    if (!canAfford(s, t.cost)) return { ok: false, reason: 'unaffordable' };
    return { ok: true, reason: null };
  }
  function research(s, id) {
    if (!researchAvailable(s, id).ok) return false;
    pay(s, techById(id).cost);
    s.tech[id] = true;
    return true;
  }
  /* ---- Ark repair stages + launch ---- */
  function arkById(id) { return ARK_STAGES.filter(function (x) { return x.id === id; })[0] || null; }
  function arkAvailable(s, id) {
    var a = arkById(id);
    if (!a) return { ok: false, reason: 'unknown-stage' };
    if (s.won) return { ok: false, reason: 'won' };
    if (s.ark[id]) return { ok: false, reason: 'repaired' };
    var missing = missingRequires(s, a.requires);
    if (missing.length) return { ok: false, reason: 'locked', missing: missing };
    if (!canAfford(s, a.cost)) return { ok: false, reason: 'unaffordable' };
    return { ok: true, reason: null };
  }
  function repairArk(s, id) {
    if (!arkAvailable(s, id).ok) return false;
    pay(s, arkById(id).cost);
    s.ark[id] = true;
    return true;
  }
  function launchArk(s) {
    var all = ARK_STAGES.every(function (a) { return !!s.ark[a.id]; });
    if (!all || (s.buildings.engine || 0) < 1) return false;
    if (!s.won) { s.won = true; s.wonAt = Math.floor(s.playTimeSec); }
    return true;
  }
  /* ---- Crises: derived status with warning / impact / recovery ---- */
  function crisisStatus(s) {
    var out = [];
    var r = rates(s);
    var fx = techEffects(s);
    var foodNet = r.food - (CRISIS.foodPerCrewPerSec || 0) * (s.crew || 1) * fx.foodUse;
    if (s.resources.food <= 0)
      out.push({ id: 'food-shortage', level: 'active', text: '食物短缺：手动搜刮收益减半',
        recovery: '建造/修复水培农场，或探索获取食物' });
    else if (s.resources.food < (CRISIS.foodWarnBelow || 50) && foodNet < 0)
      out.push({ id: 'food-low', level: 'warning', text: '食物预警：储备持续下降',
        recovery: '提前建造水培农场' });
    var e = energyInfo(s);
    if (e.net < 0 && e.stored <= 0)
      out.push({ id: 'energy-outage', level: 'active', text: '能源不足：设施停产',
        recovery: '建造太阳能阵列/储能电池组，或修复故障设施' });
    else if (e.net < 0)
      out.push({ id: 'energy-deficit', level: 'warning', text: '能源预警：正在消耗储能',
        recovery: '增加发电或储能' });
    if (stormActive(s))
      out.push({ id: 'dust-storm', level: 'active', text: '尘暴中：太阳能出力下降',
        recovery: '等待尘暴结束，储能可维持生产' });
    else if (s.crises && s.crises.nextStormAt - s.playTimeSec <= (CRISIS.stormWarnSec || 120) &&
             s.crises.nextStormAt > s.playTimeSec)
      out.push({ id: 'dust-storm-warning', level: 'warning', text: '尘暴预警：即将来袭',
        recovery: '确保储能充足' });
    if (flareActive(s))
      out.push({ id: 'solar-flare', level: 'active', text: '太阳耀斑：太阳能出力骤降',
        recovery: '靠储能维持，或开启限电模式' });
    else if (s.crises && s.crises.nextFlareAt - s.playTimeSec <= (CRISIS.flareWarnSec || 180) &&
             s.crises.nextFlareAt > s.playTimeSec)
      out.push({ id: 'solar-flare-warning', level: 'warning', text: '耀斑预警：太阳活动增强',
        recovery: '提前充满储能' });
    if (radiationActive(s))
      out.push({ id: 'radiation', level: 'active', text: '反应堆辐射：食物消耗增加',
        recovery: '研发口粮配给，或在故事中封存辐射区' });
    if (s.loadShed)
      out.push({ id: 'load-shed', level: 'warning', text: '限电模式中：耗能降低、产量降低',
        recovery: '能源恢复后关闭限电模式' });
    var faultTotal = Object.keys(s.faults || {}).reduce(function (a, k) { return a + (s.faults[k] || 0); }, 0);
    if (faultTotal > 0)
      out.push({ id: 'facility-fault', level: 'active', text: '设施故障 ×' + faultTotal + '：停机待修',
        recovery: '在建造页花废料维修' });
    return out;
  }
  /* ---- Story chapters: trigger-gated, choices have real effects ---- */
  function storyTriggerMet(s, ch) {
    var t = ch.trigger || {};
    if (t.quest) return !!s.questsDone[t.quest];
    if (t.zone) return !!(s.explored && s.explored[t.zone]);
    if (t.tech) return !!s.tech[t.tech];
    if (t.ark) return !!s.ark[t.ark];
    if (t.stage) return currentStage(s) >= t.stage;
    return false;
  }
  function storyAvailable(s) {
    return STORY.filter(function (ch) {
      return !(s.story && s.story[ch.id]) && storyTriggerMet(s, ch);
    });
  }
  function choiceCost(choice) {
    var cost = {}, res = (choice.effect && choice.effect.resources) || {};
    for (var k in res) if (res[k] < 0) cost[k] = -res[k];
    return cost;
  }
  function chooseStory(s, chapterId, choiceId) {
    if (s.won) return { ok: false, reason: 'won' };
    var ch = STORY.filter(function (x) { return x.id === chapterId; })[0];
    if (!ch) return { ok: false, reason: 'unknown-chapter' };
    if (s.story && s.story[chapterId]) return { ok: false, reason: 'decided' };
    if (!storyTriggerMet(s, ch)) return { ok: false, reason: 'locked' };
    var choice = ch.choices.filter(function (x) { return x.id === choiceId; })[0];
    if (!choice) return { ok: false, reason: 'unknown-choice' };
    if (!canAfford(s, choiceCost(choice))) return { ok: false, reason: 'unaffordable' };
    var eff = choice.effect || {};
    if (eff.resources) gain(s, eff.resources); // negative entries are costs, clamped >= 0
    if (eff.crew) s.crew = Math.max(1, (s.crew || 1) + eff.crew);
    if (!s.story) s.story = {};
    if (!s.storyFlags) s.storyFlags = {};
    s.story[chapterId] = choiceId;
    if (eff.flag) s.storyFlags[eff.flag] = true;
    return { ok: true, reason: null };
  }
  function logsUnlocked(s) {
    return LOGS.filter(function (l) { return !!(s.explored && s.explored[l.zone]); });
  }
  /* ---- Crisis recovery actions (real tradeoffs, never a dead end) ---- */
  function crisisAction(s, id) {
    if (s.won) return { ok: false, reason: 'won' };
    if (id === 'load-shed') {
      s.loadShed = !s.loadShed;
      logCrisis(s, s.loadShed ? '开启限电模式' : '关闭限电模式');
      return { ok: true, reason: null, loadShed: s.loadShed };
    }
    if (id === 'emergency-harvest') {
      var cfg = CRISIS.emergencyHarvest || { energyCost: 50, foodGain: 120, cooldownSec: 300 };
      if ((s.buildings.farm || 0) < 1) return { ok: false, reason: 'locked' };
      if (!s.crises) s.crises = { stormUntil: 0, nextStormAt: 0, harvestReadyAt: 0, log: [] };
      /* 1.0.1 fix: cooldown + capacity clamp. Without them, spamming
         harvest converted a full battery into thousands of food
         instantly (22 clicks = 2640 food at 1100 capacity), bypassing
         farm production and every food gate. */
      if (s.playTimeSec < (s.crises.harvestReadyAt || 0))
        return { ok: false, reason: 'cooldown',
          readyInSec: Math.ceil(s.crises.harvestReadyAt - s.playTimeSec) };
      var stored = Math.min(energyInfo(s).capacity, Math.max(0, (s.energy && s.energy.stored) || 0));
      if (stored < cfg.energyCost) return { ok: false, reason: 'unaffordable' };
      s.energy.stored = stored - cfg.energyCost;
      s.resources.food += cfg.foodGain;
      s.crises.harvestReadyAt = s.playTimeSec + (cfg.cooldownSec || 300);
      logCrisis(s, '紧急采收：耗储能换食物');
      return { ok: true, reason: null, cooldownSec: cfg.cooldownSec || 300 };
    }
    return { ok: false, reason: 'unknown-action' };
  }
  function serialize(s) { return JSON.stringify(s); }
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
  return { SAVE_VERSION: SAVE_VERSION, BALANCE: BALANCE, BUILDINGS: BUILDINGS, ZONES: ZONES,
    QUESTS: QUESTS, TECHS: TECHS, ARK_STAGES: ARK_STAGES, STORY: STORY, LOGS: LOGS, STORY_MODS: STORY_MODS,
    newState: newState, nextRandom: nextRandom, techEffects: techEffects,
    effectiveCount: effectiveCount, stormActive: stormActive, flareActive: flareActive,
    radiationActive: radiationActive, storyAvailable: storyAvailable,
    storyTriggerMet: storyTriggerMet, chooseStory: chooseStory, choiceCost: choiceCost,
    logsUnlocked: logsUnlocked, crisisAction: crisisAction,
    energyBalance: energyBalance, energyInfo: energyInfo,
    buildingEnergyText: buildingEnergyText, rates: rates, tick: tick,
    canAfford: canAfford, buildingCost: buildingCost, buildAvailable: buildAvailable,
    build: build, scavenge: scavenge, repairFault: repairFault,
    explore: explore, zoneAvailable: zoneAvailable, zoneCost: zoneCost, rollEvent: rollEvent,
    claimQuests: claimQuests, questAvailable: questAvailable, checkCondition: checkCondition,
    currentStage: currentStage, researchAvailable: researchAvailable, research: research,
    arkAvailable: arkAvailable, repairArk: repairArk, launchArk: launchArk,
    crisisStatus: crisisStatus, missingRequires: missingRequires,
    serialize: serialize, deserialize: deserialize, migrateSave: migrateSave,
    parseSave: parseSave, recoverSave: recoverSave, MIN_SUPPORTED_SAVE: MIN_SUPPORTED_SAVE };
});
