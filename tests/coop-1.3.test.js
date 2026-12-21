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

console.log('\n' + passed + ' tests passed');
