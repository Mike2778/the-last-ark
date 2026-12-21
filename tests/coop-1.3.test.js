'use strict';
/* Demo 1.3 shared-survival actions: research/explore/crisis/repairArk
   through the server-authoritative, idempotent action channel.
   RoomManager-level integration (real core, real dedup); real-phone
   and public WSS acceptance remain untested, see deployment doc. */
const assert = require('node:assert');
const { RoomManager } = require('../server/rooms.js');

let passed = 0;
function ok(name) { passed++; console.log('ok - ' + name); }

const store = { loadAll: () => [], upsert() {}, remove() {} };
const mgr = new RoomManager(store);
const { room, player: pa } = mgr.createRoom('Alice');
const { player: pb } = mgr.joinRoom(room.code, 'Bob');
const A = room.players[0], B = room.players[1];
A.online = B.online = true;
room.status = 'playing';
// Test setup: grant shared resources + lab so research can settle.
room.game.resources = { scrap: 5000, food: 500, data: 5000 };
room.game.buildings.lab = 1;

let n = 0;
const act = (player, action, payload, id) =>
  mgr.applyAction(room, player, id || ('act-' + (++n) + '-xxxx'), action, payload);

// Catalog + crises exposed read-only for client labels
const pub = room.publicState();
assert.ok(pub.catalog.techs.length >= 8 && pub.catalog.zones.length >= 8);
assert.ok(Array.isArray(pub.crises));
ok('publicState carries catalog + crisis status');

// Research: both players same tech, different actionIds -> charged once
const dataBefore = room.game.resources.data;
const r1 = act(A, 'research', { techId: 'survival1' });
const r2 = act(B, 'research', { techId: 'survival1' });
assert.strictEqual(r1.result.ok, true);
assert.strictEqual(r2.result.ok, false);
assert.strictEqual(r2.result.reason, 'researched');
assert.strictEqual(room.game.resources.data, dataBefore - 300);
ok('concurrent same-tech research settles once, charged once');

// Duplicate actionId retry does not re-charge
const dup = act(A, 'research', { techId: 'survival1' }, 'act-1-xxxx');
assert.strictEqual(dup.duplicate, true);
assert.strictEqual(room.game.resources.data, dataBefore - 300);
ok('duplicate actionId replay does not re-charge');

// Illegal / locked intents rejected server-side
assert.strictEqual(act(A, 'research', { techId: 'nope' }).result.reason, 'unknown-tech');
assert.strictEqual(act(A, 'explore', { zoneId: 'nope' }).result.reason, 'unknown-zone');
assert.strictEqual(act(A, 'repairArk', { stageId: 'power' }).result.ok, false);
assert.strictEqual(act(A, 'crisisAction', { crisisId: 'nope' }).result.ok, false);
ok('unknown/locked research/explore/ark/crisis rejected');

// Explore dock: shared reward + event, second run completed-rejected
const scrapBefore = room.game.resources.scrap;
const ex = act(B, 'explore', { zoneId: 'dock' });
assert.strictEqual(ex.result.ok, true);
assert.ok(room.game.explored.dock === 1);
assert.ok(room.game.resources.scrap >= scrapBefore);
assert.strictEqual(act(A, 'explore', { zoneId: 'dock' }).result.reason, 'completed');
ok('shared explore settles once with server event, repeat rejected');

// Crisis: load-shed toggles once per actionId; duplicate does not flip back
const c1 = act(A, 'crisisAction', { crisisId: 'load-shed' }, 'crisis-1-xxxx');
assert.strictEqual(c1.result.ok, true);
assert.strictEqual(room.game.loadShed, true);
const cDup = act(A, 'crisisAction', { crisisId: 'load-shed' }, 'crisis-1-xxxx');
assert.strictEqual(cDup.duplicate, true);
assert.strictEqual(room.game.loadShed, true);
ok('crisis load-shed idempotent under duplicate actionId');

// Emergency harvest locked without farm (core cooldown/cost preserved)
assert.strictEqual(act(B, 'crisisAction', { crisisId: 'emergency-harvest' }).result.ok, false);
ok('emergency harvest gated by core (no farm)');

// Story remains explicit stub pending two-player confirm rule
assert.strictEqual(act(A, 'storyChoice', { chapterId: 'ch1', choiceId: 'a' }).result.reason,
  'phase2-not-implemented');
ok('storyChoice stays stub until confirm rule approved');

// Paused world: transient rejection does not consume actionId
room.status = 'paused';
const paused = act(A, 'scavenge', {}, 'paused-1-xxxx');
assert.strictEqual(paused.result.reason, 'not-playing');
room.status = 'playing';
const resumed = act(A, 'scavenge', {}, 'paused-1-xxxx');
assert.strictEqual(resumed.duplicate, false);
assert.strictEqual(resumed.result.ok, true);
ok('paused rejection does not consume actionId; retry settles once');

/* ---- PR #7 review additions: ark success, harvest, fault repair ---- */
const Core = require('../src/game-core.js');
// Freeze quest rewards so exact cost assertions below are stable.
Core.QUESTS.forEach((q) => { room.game.questsDone[q.id] = true; });
assert.strictEqual(pub.catalog.crisis.faultRepairCost.scrap, 50);
ok('catalog exposes fault-repair cost for the client UI');

// Ark stage success: exact deduction, then repaired + duplicate guards
room.game.explored.reactor = 1;
room.game.tech.energy2 = true;
room.game.resources = { scrap: 40000, food: 500, data: 20000 };
const ark1 = act(A, 'repairArk', { stageId: 'power' }, 'ark-power-a1');
assert.strictEqual(ark1.result.ok, true);
assert.strictEqual(room.game.ark.power, true);
assert.strictEqual(room.game.resources.scrap, 40000 - 8400);
assert.strictEqual(room.game.resources.data, 20000 - 3600);
const ark2 = act(B, 'repairArk', { stageId: 'power' }, 'ark-power-b1');
assert.strictEqual(ark2.result.ok, false);
assert.strictEqual(ark2.result.reason, 'repaired');
assert.strictEqual(room.game.resources.scrap, 40000 - 8400);
const arkDup = act(A, 'repairArk', { stageId: 'power' }, 'ark-power-a1');
assert.strictEqual(arkDup.duplicate, true);
assert.strictEqual(room.game.resources.scrap, 40000 - 8400);
ok('ark stage repair succeeds once, exact cost, repeat/duplicate no charge');

// Both players repair the next stage "simultaneously": settle once
room.game.explored.bridge = 1; room.game.explored.comms = 1;
room.game.tech.industrial2 = true;
const navA = act(A, 'repairArk', { stageId: 'navigation' }, 'ark-nav-a1');
const navB = act(B, 'repairArk', { stageId: 'navigation' }, 'ark-nav-b1');
assert.strictEqual(navA.result.ok, true);
assert.strictEqual(navB.result.ok, false);
assert.strictEqual(room.game.resources.scrap, 40000 - 8400 - 16800);
assert.strictEqual(room.game.resources.data, 20000 - 3600 - 7200);
ok('concurrent ark repair by both players charges exactly once');

// Emergency harvest success: energy deducted, food gained, cooldown set
room.game.buildings.farm = 1;
room.game.energy.stored = 80;
room.game.crises.harvestReadyAt = 0;
const foodBefore = room.game.resources.food;
const h1 = act(A, 'crisisAction', { crisisId: 'emergency-harvest' }, 'harvest-a1');
assert.strictEqual(h1.result.ok, true);
assert.strictEqual(room.game.resources.food, foodBefore + 120);
assert.strictEqual(room.game.energy.stored, 30);
const h2 = act(B, 'crisisAction', { crisisId: 'emergency-harvest' }, 'harvest-b1');
assert.strictEqual(h2.result.ok, false);
assert.strictEqual(h2.result.reason, 'cooldown');
assert.strictEqual(room.game.resources.food, foodBefore + 120);
const hDup = act(A, 'crisisAction', { crisisId: 'emergency-harvest' }, 'harvest-a1');
assert.strictEqual(hDup.duplicate, true);
assert.strictEqual(room.game.resources.food, foodBefore + 120);
ok('emergency harvest settles once, partner blocked by cooldown, dup ignored');

// After cooldown the partner can harvest; low stored energy is refused
room.game.playTimeSec += 301;
room.game.energy.stored = 80;
const h3 = act(B, 'crisisAction', { crisisId: 'emergency-harvest' }, 'harvest-b2');
assert.strictEqual(h3.result.ok, true);
assert.strictEqual(room.game.resources.food, foodBefore + 240);
room.game.playTimeSec += 301;
room.game.energy.stored = 10;
const h4 = act(A, 'crisisAction', { crisisId: 'emergency-harvest' }, 'harvest-a2');
assert.strictEqual(h4.result.ok, false);
assert.strictEqual(h4.result.reason, 'unaffordable');
assert.strictEqual(room.game.resources.food, foodBefore + 240);
ok('harvest recovers after cooldown; insufficient stored energy refused');

// Fault repair success: exact scrap cost, fault cleared
room.game.buildings.miner = 2;
room.game.faults.miner = 1;
const scrap0 = room.game.resources.scrap;
const f1 = act(A, 'crisisAction', { crisisId: 'repair-fault', buildingId: 'miner' }, 'fault-a1');
assert.strictEqual(f1.result.ok, true);
assert.strictEqual(room.game.faults.miner, 0);
assert.strictEqual(room.game.resources.scrap, scrap0 - 50);
ok('fault repair succeeds, clears fault, charges 50 scrap once');

// No fault / unknown building: refused, no charge
const f2 = act(B, 'crisisAction', { crisisId: 'repair-fault', buildingId: 'miner' }, 'fault-b1');
assert.strictEqual(f2.result.ok, false);
const f3 = act(B, 'crisisAction', { crisisId: 'repair-fault', buildingId: 'nope' }, 'fault-b2');
assert.strictEqual(f3.result.ok, false);
assert.strictEqual(room.game.resources.scrap, scrap0 - 50);
ok('repair with no fault / unknown building refused without charge');

// Insufficient scrap: refused, fault remains
room.game.faults.lab = 1;
room.game.resources.scrap = 10;
const f4 = act(A, 'crisisAction', { crisisId: 'repair-fault', buildingId: 'lab' }, 'fault-a2');
assert.strictEqual(f4.result.ok, false);
assert.strictEqual(room.game.faults.lab, 1);
assert.strictEqual(room.game.resources.scrap, 10);
room.game.resources.scrap = scrap0 - 50;
ok('fault repair refused when scrap insufficient, fault remains');

// Duplicate actionId replay does not re-charge
room.game.faults.solar = 1;
const f5 = act(A, 'crisisAction', { crisisId: 'repair-fault', buildingId: 'solar' }, 'fault-dup1');
assert.strictEqual(f5.result.ok, true);
const f5dup = act(A, 'crisisAction', { crisisId: 'repair-fault', buildingId: 'solar' }, 'fault-dup1');
assert.strictEqual(f5dup.duplicate, true);
assert.strictEqual(room.game.resources.scrap, scrap0 - 100);
ok('duplicate fault-repair actionId does not re-charge');

// Both players repair the same fault: exactly one settles, one charge.
// Same actionId from both players is player-scoped, not a duplicate.
const f6a = act(A, 'crisisAction', { crisisId: 'repair-fault', buildingId: 'lab' }, 'fault-shared');
const f6b = act(B, 'crisisAction', { crisisId: 'repair-fault', buildingId: 'lab' }, 'fault-shared');
assert.strictEqual(f6a.result.ok, true);
assert.strictEqual(f6b.duplicate, false);
assert.strictEqual(f6b.result.ok, false);
assert.strictEqual(room.game.faults.lab, 0);
assert.strictEqual(room.game.resources.scrap, scrap0 - 150);
ok('both players repairing same fault: one settle, one charge, shared id ok');

console.log('\n' + passed + ' tests passed');
