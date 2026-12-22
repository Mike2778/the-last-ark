'use strict';
/* Demo 1.4-B enemy AI (plan §5): deterministic state machines.
   Pure logic given world + authoritative positions + dt; movement
   collision, player damage and projectile spawning are settled by
   callbacks from world-core so this module owns no I/O. */
const Map = require('./world-map.js');
const Balance = require('./world-balance.js');

function createEnemy(id, spawn, tick) {
  const b = Balance.ENEMIES[spawn.type];
  return {
    id, type: spawn.type, x: spawn.x, y: spawn.y,
    hp: b.hp, maxHp: b.hp, state: 'idle', facing: Math.PI / 2,
    targetId: null, homeX: spawn.x, homeY: spawn.y,
    stateTick: tick, attackReadyTick: tick, hurtUntilTick: 0,
    deadTick: null, spawnId: spawn.id, lockPart: 'body',
    lastSeenTick: 0, lastTargetSwitchTick: 0, strafeDir: 1,
    stuckTick: tick, stuckX: spawn.x, stuckY: spawn.y, detourUntilTick: 0,
  };
}
function setState(e, state, tick) {
  if (e.state !== state) { e.state = state; e.stateTick = tick; }
}
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function turnToward(e, angle, maxStep) {
  const d = angleDiff(angle, e.facing);
  e.facing += Math.max(-maxStep, Math.min(maxStep, d));
}
function alivePlayers(world, positions) {
  return (positions || []).filter((p) => {
    const wp = world.players[p.id];
    return p.online !== false && wp && !wp.dead && wp.hp > 0;
  });
}
function nearestTarget(world, e, positions, range) {
  let best = null, bestD = Infinity;
  for (const p of alivePlayers(world, positions)) {
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (d <= range && d < bestD && Map.hasLineOfSight(e.x, e.y, p.x, p.y)) {
      best = p; bestD = d;
    }
  }
  return best ? { player: best, dist: bestD } : null;
}
function moveEnemy(e, dx, dy, dt) {
  const b = Balance.ENEMIES[e.type];
  const mag = Math.hypot(dx, dy);
  if (mag < 0.001 || dt <= 0) return;
  const step = Math.min(mag, b.speed * dt);
  const next = Map.moveWithCollision(e.x, e.y,
    dx / mag * step, dy / mag * step, b.radius, e.type === 'spore');
  e.x = next.x; e.y = next.y;
}
/* One AI step for every enemy. ctx: {world, positions, dt, rng,
   onPlayerDamage(playerId, amount, enemy), onProjectile(enemy, target)}.
   Returns broadcast events (enemyAttack etc.). */
function stepEnemies(ctx) {
  const { world, positions, dt } = ctx;
  const tick = world.tick;
  const events = [];
  const enemies = Object.values(world.enemies || {});
  for (const e of enemies) {
    const b = Balance.ENEMIES[e.type];
    if (!b || e.state === 'dead') continue;
    if (e.state === 'hurt' && tick < e.hurtUntilTick) continue;
    if (e.state === 'hurt') setState(e, e.targetId ? 'chase' : 'return', tick);

    const found = nearestTarget(world, e, positions, b.aggroRange);
    const current = e.targetId
      ? alivePlayers(world, positions).find((p) => p.id === e.targetId)
      : null;
    const currentDist = current
      ? Math.hypot(current.x - e.x, current.y - e.y) : Infinity;
    const currentSeen = current &&
      Map.hasLineOfSight(e.x, e.y, current.x, current.y);
    if (currentSeen) e.lastSeenTick = tick;

    // Target acquisition / switching (1s anti-thrash, plan §5).
    if (!current) {
      if (found) {
        e.targetId = found.player.id;
        e.lastSeenTick = tick;
        e.lastTargetSwitchTick = tick;
        if (e.state === 'idle' || e.state === 'return') {
          setState(e, 'detect', tick);
        }
      }
    } else if (found && found.player.id !== e.targetId &&
        tick - e.lastTargetSwitchTick >= Balance.TARGET_SWITCH_SEC * 10 &&
        found.dist < currentDist * 0.7) {
      e.targetId = found.player.id;
      e.lastTargetSwitchTick = tick;
      e.lastSeenTick = tick;
    }
    const target = e.targetId
      ? alivePlayers(world, positions).find((p) => p.id === e.targetId)
      : null;
    const dist = target ? Math.hypot(target.x - e.x, target.y - e.y) : Infinity;

    if (e.state === 'detect') {
      if (!target) { setState(e, 'return', tick); continue; }
      if (tick - e.stateTick >= Balance.DETECT_SEC * 10) {
        setState(e, 'chase', tick);
      } else continue;
    }
    if ((e.state === 'chase' || e.state === 'attack') &&
        (!target || dist > b.aggroRange * Balance.DEAGGRO_FACTOR ||
         tick - e.lastSeenTick > Balance.LOSE_SIGHT_SEC * 10)) {
      e.targetId = null;
      setState(e, 'return', tick);
      continue;
    }
    if (e.state === 'return') {
      const homeDist = Math.hypot(e.homeX - e.x, e.homeY - e.y);
      if (homeDist < 8) {
        e.hp = e.maxHp; // full heal only back at spawn (plan §5)
        setState(e, 'idle', tick);
      } else {
        turnToward(e, Math.atan2(e.homeY - e.y, e.homeX - e.x), Math.PI);
        moveEnemy(e, e.homeX - e.x, e.homeY - e.y, dt);
      }
      continue;
    }
    if (!target || e.state === 'idle') continue;

    const toTarget = Math.atan2(target.y - e.y, target.x - e.x);
    const turnCap = e.type === 'armored'
      ? Balance.ENEMIES.armored.turnRateDegSec * Math.PI / 180 * dt
      : Math.PI;
    turnToward(e, toTarget, turnCap);

    const inAttack = b.ranged
      ? dist <= b.keepMax && currentSeen !== false
      : dist <= b.attackRange;
    if (e.state !== 'attack' && inAttack && tick >= e.attackReadyTick) {
      setState(e, 'attack', tick);
    }
    if (e.state === 'attack') {
      const windupTicks = Math.round(b.windupSec * 10);
      if (tick - e.stateTick >= windupTicks) {
        // Settlement re-checks range/sight: walking away = whiff.
        const seen = Map.hasLineOfSight(e.x, e.y, target.x, target.y);
        if (b.ranged) {
          if (seen && dist <= b.keepMax + 32 && ctx.onProjectile) {
            ctx.onProjectile(e, target);
            events.push({ type: 'enemyAttack', enemyId: e.id,
              targetId: target.id, ranged: true });
          }
        } else if (dist <= b.attackRange + 8) {
          if (ctx.onPlayerDamage) ctx.onPlayerDamage(target.id, b.damage, e);
          events.push({ type: 'enemyAttack', enemyId: e.id,
            targetId: target.id, damage: b.damage });
        }
        e.attackReadyTick = tick + Math.round(b.cooldownSec * 10);
        setState(e, 'chase', tick);
      }
      continue; // rooted during windup
    }
    // Chase movement (spore keeps its hysteresis band, plan §5).
    setState(e, 'chase', tick);
    if (b.ranged) {
      if (dist < b.keepMin) moveEnemy(e, e.x - target.x, e.y - target.y, dt);
      else if (dist > b.keepMax) moveEnemy(e, target.x - e.x, target.y - e.y, dt);
      else {
        if (tick % 30 === 0) e.strafeDir = -e.strafeDir;
        const px = -(target.y - e.y) * e.strafeDir;
        const py = (target.x - e.x) * e.strafeDir;
        moveEnemy(e, px, py, dt);
      }
    } else if (dist > b.attackRange * 0.8) {
      let dx = target.x - e.x, dy = target.y - e.y;
      if (tick < e.detourUntilTick) { const t = dx; dx = -dy; dy = t; }
      moveEnemy(e, dx, dy, dt);
    }
    // Stuck detection: 2s without displacement -> 0.5s detour.
    if (Math.hypot(e.x - e.stuckX, e.y - e.stuckY) > 4) {
      e.stuckX = e.x; e.stuckY = e.y; e.stuckTick = tick;
    } else if (tick - e.stuckTick >= 20 && dist > b.attackRange) {
      e.detourUntilTick = tick + 5;
      e.stuckTick = tick;
    }
  }
  // Simple separation (<=12 enemies, O(n^2) fine at 10Hz).
  const alive = enemies.filter((e) => e.state !== 'dead');
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i], c = alive[j];
      const dx = c.x - a.x, dy = c.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = Balance.ENEMIES[a.type].radius +
        Balance.ENEMIES[c.type].radius;
      if (d > 0.001 && d < min) {
        const push = (min - d) / 2;
        const pa = Map.moveWithCollision(a.x, a.y, -dx / d * push,
          -dy / d * push, Balance.ENEMIES[a.type].radius, a.type === 'spore');
        const pc = Map.moveWithCollision(c.x, c.y, dx / d * push,
          dy / d * push, Balance.ENEMIES[c.type].radius, c.type === 'spore');
        a.x = pa.x; a.y = pa.y; c.x = pc.x; c.y = pc.y;
      }
    }
  }
  return events;
}
module.exports = { createEnemy, stepEnemies, setState, angleDiff };
