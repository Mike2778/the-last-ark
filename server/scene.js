'use strict';
/* Demo 1.2 authoritative scene movement + facility interaction.
   Clients send movement INTENT (direction vector) only; the server
   owns positions, caps speed by elapsed time, validates collision
   against the shared map, and broadcasts authoritative positions.
   Client-supplied coordinates are rejected outright. Position state
   is separate from the economy state (resources/tech/buildings),
   which still only changes through RoomManager.applyAction. */
const Map = require('./world-map.js'); // 1.4-A forest (base preserved SW)
const Combat = require('./combat.js');

const MIN_MOVE_INTERVAL_MS = 20;  // >50 move msgs/s is abuse
const MAX_DT_MS = 120;            // one message moves at most this far

function spawnFor(slot) {
  const s = Map.SPAWNS[slot] || Map.SPAWNS[0];
  return { x: s.x, y: s.y, dir: 'down', moving: false };
}
function cleanPos(pos, slot) {
  const d = spawnFor(slot);
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return d;
  const x = Math.max(16, Math.min(Map.PIXEL_W - 16, pos.x));
  const y = Math.max(16, Math.min(Map.PIXEL_H - 16, pos.y));
  if (Map.collides(x, y)) return d; // tampered/legacy pos inside a wall
  return { x, y, dir: ['up', 'down', 'left', 'right'].includes(pos.dir) ? pos.dir : 'down', moving: false };
}

/* msg: {dx, dy} direction intent, each in [-1, 1].
   Returns {ok, reason?, pos}. Mutates player.pos on success. */
function applyMove(room, player, msg, now) {
  now = now || Date.now();
  // 1.4-B entry gate (plan §6.1/§6.3): safePaused first, then
  // authoritative dead from room.world.players[player.id] — never
  // player.dead. Rejection has zero side effects (pos/budget intact),
  // so forged move messages from a dead player cannot move them.
  const gate = Combat.entryGate(room, player && player.id);
  if (gate) return { ok: false, reason: gate };
  if (!msg || typeof msg !== 'object') return { ok: false, reason: 'bad-move' };
  if ('x' in msg || 'y' in msg || 'pos' in msg) {
    return { ok: false, reason: 'client-position-rejected' };
  }
  let { dx, dy } = msg;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { ok: false, reason: 'bad-move' };
  // P0 lobby gate (Demo 1.2 review): movement is allowed ONLY while
  // the shared world is playing. lobby (not ready / partner missing),
  // paused (someone offline) and closed all reject, and the rejected
  // attempt must not bank movement time: lastMoveAt is reset so the
  // first accepted move after `playing` starts from a fresh clock
  // instead of spending time accumulated in the lobby.
  if (room.status !== 'playing') {
    player.pos.moving = false;
    player.lastMoveAt = 0;
    return { ok: false, reason: room.status === 'paused' ? 'world-paused'
      : room.status === 'closed' ? 'room-closed' : 'not-playing',
      status: room.status };
  }
  if (player.lastMoveAt && now - player.lastMoveAt < MIN_MOVE_INTERVAL_MS) {
    return { ok: false, reason: 'move-rate-limited' };
  }
  const mag = Math.hypot(dx, dy);
  if (mag > 1) { dx /= mag; dy /= mag; } // diagonal / overspeed clamp
  // Speed budget is real elapsed time since the last ACCEPTED move,
  // capped per message. The first accepted move only arms the clock
  // (dt 0) so a burst can never spend un-earned time; idle time
  // banks at most MAX_DT_MS of movement.
  const dtMs = player.lastMoveAt
    ? Math.max(0, Math.min(now - player.lastMoveAt, MAX_DT_MS)) : 0;
  player.lastMoveAt = now;
  if (mag < 0.01) {
    player.pos.moving = false;
    return { ok: true, pos: player.pos, stopped: true };
  }
  const step = Map.SPEED * dtMs / 1000;
  const next = Map.moveWithCollision(player.pos.x, player.pos.y, dx * step, dy * step);
  player.pos.x = next.x; player.pos.y = next.y;
  player.pos.moving = true;
  player.pos.dir = Math.abs(dx) > Math.abs(dy)
    ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  return { ok: true, pos: player.pos };
}

function stopPlayer(player) {
  if (player.pos) player.pos.moving = false;
  player.lastMoveAt = 0;
}

/* Facility interaction, distance-validated server-side.
   - solar: mutating, routed through applyAction('scavenge') so
     idempotency + both-online + economy validation all apply.
   - warehouse/lab/miner/ark: read-only shared-state snapshots. */
function applyInteract(manager, room, player, msg) {
  const gate = Combat.entryGate(room, player && player.id);
  if (gate) return { ok: false, reason: gate };
  const facilityId = String((msg && msg.facilityId) || '');
  const f = Map.facilityById(facilityId);
  if (!f) return { ok: false, reason: 'unknown-facility' };
  if (!Map.nearFacility(player.pos.x, player.pos.y, facilityId)) {
    return { ok: false, reason: 'too-far', facilityId };
  }
  const g = room.game;
  if (facilityId === 'solar') {
    const { result, duplicate } = manager.applyAction(
      room, player, msg.actionId, 'scavenge', {});
    return { ok: result.ok, reason: result.reason, duplicate,
      facilityId, amount: result.amount,
      message: result.ok ? '太阳能板旁搜刮到废料 +' + result.amount : '现在不能搜刮' };
  }
  const info = {
    warehouse: { resources: g.resources, energy: g.energy,
      message: '共享仓库：废料 ' + Math.floor(g.resources.scrap) +
        ' · 食物 ' + Math.floor(g.resources.food) +
        ' · 数据 ' + Math.floor(g.resources.data) },
    lab: { tech: g.tech, buildings: g.buildings,
      message: '研究设施：已研发科技 ' + Object.keys(g.tech || {}).length +
        ' 项 · 研究舱 ' + (g.buildings.lab || 0) + ' 座' },
    miner: { buildings: g.buildings,
      message: '采矿设备：采矿机 ' + (g.buildings.miner || 0) + ' 台' },
    ark: { ark: g.ark, buildings: g.buildings,
      message: '方舟主体：修复阶段 ' + Object.keys(g.ark || {}).length +
        '/4 · 引擎 ' + (g.buildings.engine || 0) },
  }[facilityId];
  return { ok: true, facilityId, ...info };
}

module.exports = { spawnFor, cleanPos, applyMove, stopPlayer, applyInteract,
  MIN_MOVE_INTERVAL_MS, MAX_DT_MS };
