'use strict';
/* Demo 1.4-B combat settlement (plan §6.1/§6.2): server-authoritative
   auto-aim, fire validation, damage (armored front arc), enemy death
   and drops, strict shotSeq idempotency. Pure given world+positions;
   persistence/queueing live in rooms.js. */
const Map = require('./world-map.js');
const Balance = require('./world-balance.js');
const Enemies = require('./enemies.js');

function worldPlayer(room, playerId) {
  return room && room.world && room.world.players
    ? room.world.players[playerId] || null : null;
}
/* Entry gate shared by move/interact/fire/switch (plan §6.1 P0-1,
   §6.3 P0-4): safePaused first, then authoritative dead from
   room.world.players[player.id]; missing world state = safe reject.
   Returns a reason string or null. No state is modified here. */
function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function entryGate(room, playerId) {
  if (isRecord(room) && room.safePaused) return 'log-corrupt-safe-pause';
  if (!isRecord(room) || !isRecord(room.world) ||
      !isRecord(room.world.players)) {
    return 'no-world-state';
  }
  const wp = worldPlayer(room, playerId);
  if (!wp) return 'no-world-player';
  // A bare record is not a live player: the authoritative fields
  // must be present and well-typed, otherwise {} / {hp:100} /
  // {dead:false} would slip past (undefined dead, NaN comparison)
  // and be treated as alive.
  if (!isRecord(wp) || !Number.isFinite(wp.hp) ||
      typeof wp.dead !== 'boolean') {
    return 'no-world-state';
  }
  if (wp.dead || wp.hp <= 0) return 'player-dead';
  return null;
}
function candidates(world, playerId, pos) {
  const wp = world.players[playerId];
  if (!wp || wp.dead || !pos) return [];
  const weapon = Balance.WEAPONS[wp.weaponId];
  const out = [];
  for (const e of Object.values(world.enemies || {})) {
    if (e.state === 'dead' || e.hp <= 0) continue;
    const dist = Math.hypot(e.x - pos.x, e.y - pos.y);
    if (dist > weapon.lockRange) continue;
    if (!Map.hasLineOfSight(pos.x, pos.y, e.x, e.y)) continue;
    out.push({ enemy: e, dist, threat: e.targetId === playerId ? 0 : 1 });
  }
  out.sort((a, b) => a.threat - b.threat || a.dist - b.dist ||
    a.enemy.hp - b.enemy.hp || (a.enemy.id < b.enemy.id ? -1 : 1));
  return out;
}
function refreshLocks(world, positions) {
  for (const pos of positions || []) {
    const wp = world.players[pos.id];
    if (!wp) continue;
    if (wp.dead) { wp.lockEnemyId = null; continue; }
    const weapon = Balance.WEAPONS[wp.weaponId];
    const cur = wp.lockEnemyId ? world.enemies[wp.lockEnemyId] : null;
    let keep = false;
    if (cur && cur.state !== 'dead' && cur.hp > 0) {
      const dist = Math.hypot(cur.x - pos.x, cur.y - pos.y);
      const seen = Map.hasLineOfSight(pos.x, pos.y, cur.x, cur.y);
      if (dist <= weapon.lockRange * 1.2 && seen) {
        keep = true; wp.lockBlockedSinceTick = null;
      } else if (dist <= weapon.lockRange * 1.2 && !seen) {
        if (wp.lockBlockedSinceTick == null) {
          wp.lockBlockedSinceTick = world.tick;
        }
        keep = world.tick - wp.lockBlockedSinceTick <= 10; // 1s hysteresis
      }
    }
    if (!keep) {
      const c = candidates(world, pos.id, pos);
      wp.lockEnemyId = c.length ? c[0].enemy.id : null;
      wp.lockBlockedSinceTick = null;
    }
  }
}
function switchTarget(world, playerId, pos) {
  const wp = world.players[playerId];
  const c = candidates(world, playerId, pos)
    .sort((a, b) => a.dist - b.dist);
  if (!c.length) return { ok: false, reason: 'no-target' };
  const idx = c.findIndex((x) => x.enemy.id === wp.lockEnemyId);
  const next = c[(idx + 1) % c.length];
  wp.lockEnemyId = next.enemy.id;
  wp.lockBlockedSinceTick = null;
  return { ok: true, lockEnemyId: wp.lockEnemyId };
}
function switchWeapon(world, playerId, weaponId, pos) {
  if (weaponId !== 'pistol' && weaponId !== 'rifle') {
    return { ok: false, reason: 'bad-weapon' };
  }
  const wp = world.players[playerId];
  wp.weaponId = weaponId;
  wp.lastSwitchAtSec = world.timeSec;
  wp.lockEnemyId = null;
  if (pos) refreshLocks(world, [pos]);
  return { ok: true, weaponId, lockEnemyId: wp.lockEnemyId };
}
function damageFactor(enemy, attackerPos) {
  if (enemy.type !== 'armored') return 1;
  const ang = Math.atan2(attackerPos.y - enemy.y, attackerPos.x - enemy.x);
  const diff = Math.abs(Enemies.angleDiff(ang, enemy.facing));
  return diff <= Balance.ENEMIES.armored.frontArcDeg * Math.PI / 180
    ? Balance.ENEMIES.armored.frontDamageFactor : 1;
}
function rollDrop(world, enemy, rng) {
  if (Object.keys(world.drops).length >= Balance.MAX_DROPS) return null;
  const total = Balance.DROPS.reduce((s, d) => s + d.weight, 0);
  let roll = (rng ? rng() : 0.5) * total;
  let picked = Balance.DROPS[0];
  for (const d of Balance.DROPS) {
    roll -= d.weight;
    if (roll <= 0) { picked = d; break; }
  }
  const drop = { id: 'drop-' + (world.nextDropSeq++),
    sourceEnemyId: enemy.id, itemType: picked.itemType,
    amount: picked.amount, x: Math.round(enemy.x),
    y: Math.round(enemy.y), bornTick: world.tick };
  world.drops[drop.id] = drop;
  return drop;
}
/* Settle one fire intent. Caller (rooms) has already applied the
   entry gate + playing/both-online checks inside the serial queue.
   Temporary rejections never consume shotSeq (plan §6.2). On success
   returns {ok, event} where event is the single atomic settlement
   record to append to the event log before confirming. */
function settleFire(world, playerId, msg, pos, rng) {
  const wp = world.players[playerId];
  const shotSeq = msg.shotSeq;
  if (!Number.isInteger(shotSeq) || shotSeq < 1) {
    return { ok: false, reason: 'bad-shot-seq', lastShotSeq: wp.lastShotSeq };
  }
  if (shotSeq <= wp.lastShotSeq) {
    const rec = wp.shotRecords.find((r) => r.shotSeq === shotSeq);
    if (rec) return { ok: true, duplicate: true, record: rec,
      lastShotSeq: wp.lastShotSeq };
    return { ok: false, reason: 'stale-shot-seq',
      lastShotSeq: wp.lastShotSeq };
  }
  if (shotSeq > wp.lastShotSeq + 1) {
    return { ok: false, reason: 'shot-seq-gap',
      lastShotSeq: wp.lastShotSeq };
  }
  if (msg.weaponId !== wp.weaponId) {
    return { ok: false, reason: 'weapon-mismatch',
      lastShotSeq: wp.lastShotSeq };
  }
  const weapon = Balance.WEAPONS[wp.weaponId];
  const readyAt = Math.max(wp.lastShotAtSec + weapon.cooldownSec,
    wp.lastSwitchAtSec + Balance.SWITCH_COMMON_COOLDOWN_SEC);
  if (world.timeSec < readyAt - 1e-9) {
    return { ok: false, reason: 'cooldown', lastShotSeq: wp.lastShotSeq };
  }
  if (wp.ammo[wp.weaponId] <= 0) {
    return { ok: false, reason: 'no-ammo', lastShotSeq: wp.lastShotSeq };
  }
  refreshLocks(world, [pos]);
  const target = wp.lockEnemyId ? world.enemies[wp.lockEnemyId] : null;
  if (!target || target.state === 'dead' || target.hp <= 0) {
    return { ok: false, reason: 'no-target', lastShotSeq: wp.lastShotSeq };
  }
  const dist = Math.hypot(target.x - pos.x, target.y - pos.y);
  if (dist > weapon.lockRange ||
      !Map.hasLineOfSight(pos.x, pos.y, target.x, target.y)) {
    return { ok: false, reason: 'target-blocked',
      lastShotSeq: wp.lastShotSeq };
  }
  // --- commit point: all validation passed ---
  const factor = damageFactor(target, pos);
  const damage = Math.round(weapon.damage * factor * 10) / 10;
  wp.ammo[wp.weaponId]--;
  wp.lastShotTick = world.tick;
  wp.lastShotAtSec = world.timeSec;
  wp.lastShotSeq = shotSeq;
  target.hp = Math.max(0, Math.round((target.hp - damage) * 10) / 10);
  let killed = false, drop = null;
  if (target.hp <= 0 && target.state !== 'dead') {
    killed = true;
    target.state = 'dead';
    target.deadTick = world.tick;
    target.targetId = null;
    const st = world.spawnState[target.spawnId];
    if (st && st.enemyId === target.id) {
      st.enemyId = null;
      st.respawnTick = world.tick + Balance.RESPAWN_SEC * 10;
    }
    drop = rollDrop(world, target, rng);
    for (const p of Object.values(world.players)) {
      if (p.lockEnemyId === target.id) p.lockEnemyId = null;
    }
  } else if (target.state !== 'dead') {
    target.state = 'hurt';
    target.stateTick = world.tick;
    target.hurtUntilTick = world.tick +
      Math.round(Balance.ENEMIES[target.type].hurtSec * 10);
    if (!target.targetId) target.targetId = playerId;
  }
  const eventSeq = ++world.eventSeq;
  const record = { shotSeq, weaponId: wp.weaponId, targetId: target.id,
    damage, killed, dropId: drop ? drop.id : null, eventSeq };
  wp.shotRecords.push(record);
  if (wp.shotRecords.length > Balance.SHOT_RECORD_KEEP) {
    wp.shotRecords = wp.shotRecords.slice(-Balance.SHOT_RECORD_KEEP);
  }
  const event = { eventSeq, type: 'shot', playerId, shotSeq,
    weaponId: wp.weaponId, ammoAfter: wp.ammo[wp.weaponId],
    targetId: target.id, damage, killed,
    targetAfter: { id: target.id, type: target.type, x: target.x,
      y: target.y, hp: target.hp, state: target.state,
      deadTick: target.deadTick, spawnId: target.spawnId,
      homeX: target.homeX, homeY: target.homeY },
    drop: drop ? Object.assign({}, drop) : null, record };
  return { ok: true, duplicate: false, record, event,
    lastShotSeq: wp.lastShotSeq };
}
/* Replay a logged shot event after restart (plan §6.3). Idempotent:
   a shot already reflected in the snapshot is skipped. */
function applyShotEvent(world, ev) {
  const wp = world.players[ev.playerId];
  if (!wp || ev.shotSeq <= wp.lastShotSeq) return false;
  wp.ammo[ev.weaponId] = ev.ammoAfter;
  wp.lastShotSeq = ev.shotSeq;
  if (ev.record && !wp.shotRecords.some((r) => r.shotSeq === ev.shotSeq)) {
    wp.shotRecords.push(ev.record);
    wp.shotRecords = wp.shotRecords.slice(-Balance.SHOT_RECORD_KEEP);
  }
  if (ev.targetAfter) {
    const cur = world.enemies[ev.targetAfter.id];
    if (cur) Object.assign(cur, ev.targetAfter);
    else {
      world.enemies[ev.targetAfter.id] = Object.assign(
        Enemies.createEnemy(ev.targetAfter.id,
          { type: ev.targetAfter.type, x: ev.targetAfter.x,
            y: ev.targetAfter.y, id: ev.targetAfter.spawnId }, world.tick),
        ev.targetAfter);
    }
    if (ev.killed) {
      const st = world.spawnState[ev.targetAfter.spawnId];
      if (st && st.enemyId === ev.targetAfter.id) {
        st.enemyId = null;
        st.respawnTick = (ev.targetAfter.deadTick || world.tick) +
          Balance.RESPAWN_SEC * 10;
      }
    }
  }
  if (ev.drop && !world.drops[ev.drop.id]) {
    world.drops[ev.drop.id] = Object.assign({}, ev.drop);
    const n = parseInt(String(ev.drop.id).replace('drop-', ''), 10);
    if (Number.isInteger(n) && n >= world.nextDropSeq) {
      world.nextDropSeq = n + 1;
    }
  }
  return true;
}
module.exports = { entryGate, worldPlayer, candidates, refreshLocks,
  switchTarget, switchWeapon, damageFactor, settleFire, applyShotEvent };
