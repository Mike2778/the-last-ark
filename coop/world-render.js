'use strict';
/* Demo 1.4-A world rendering + Independent Dual-Device Camera
   helpers. Each device renders ONLY its own camera (centred on its
   own avatar, clamped to the map); the partner is drawn when in
   view, otherwise as an edge direction arrow with distance.
   Pure camera/arrow math is exported for Node tests; canvas
   drawing runs only in the browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArkWorldRender = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function cameraFor(me, viewW, viewH, map) {
    if (!me) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(map.PIXEL_W - viewW, me.x - viewW / 2)),
      y: Math.max(0, Math.min(map.PIXEL_H - viewH, me.y - viewH / 2)),
    };
  }
  /* null when partner is on-screen; otherwise edge arrow info. */
  function teammateArrow(me, partner, viewW, viewH) {
    if (!me || !partner) return null;
    var dx = partner.x - me.x, dy = partner.y - me.y;
    var dist = Math.hypot(dx, dy);
    if (Math.abs(dx) <= viewW / 2 - 24 && Math.abs(dy) <= viewH / 2 - 24) {
      return null;
    }
    var ang = Math.atan2(dy, dx);
    var rx = viewW / 2 - 34, ry = viewH / 2 - 34;
    var scale = Math.min(
      Math.abs(Math.cos(ang)) > 0.001 ? rx / Math.abs(Math.cos(ang)) : 1e9,
      Math.abs(Math.sin(ang)) > 0.001 ? ry / Math.abs(Math.sin(ang)) : 1e9);
    return {
      x: viewW / 2 + Math.cos(ang) * scale,
      y: viewH / 2 + Math.sin(ang) * scale,
      angle: ang, dist: Math.round(dist),
      online: !!partner.online, nickname: partner.nickname || '',
    };
  }
  function drawWorld(ctx, cam, viewW, viewH, map, world, t) {
    function px(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, w, h); }
    // forest floor + glowing flora (base terrain drawn by scene.js
    // for the south-west; forest tiles get a teal-green tint here)
    var x0 = Math.max(0, Math.floor(cam.x / map.TILE));
    var y0 = Math.max(0, Math.floor(cam.y / map.TILE));
    var x1 = Math.min(map.W - 1, x0 + viewW / map.TILE + 1);
    var y1 = Math.min(map.H - 1, y0 + viewH / map.TILE + 1);
    for (var ty = y0; ty <= y1; ty++) for (var tx = x0; tx <= x1; tx++) {
      if (!map.isForest(tx, ty) || map.isRoad(tx, ty)) continue;
      var sx = tx * map.TILE - cam.x, sy = ty * map.TILE - cam.y;
      px(sx, sy, 32, 32, (tx + ty) % 2 ? '#1d3328' : '#1a2e24');
      if ((tx * 7 + ty * 13) % 5 === 0) {
        var g = 0.5 + 0.5 * Math.sin(t / 600 + tx + ty);
        ctx.globalAlpha = 0.35 + 0.45 * g;
        px(sx + 8, sy + 20, 3, 3, '#57e6d9'); px(sx + 20, sy + 10, 2, 2, '#b8fff6');
        ctx.globalAlpha = 1;
      }
    }
    // trees (colliders from the shared map definition)
    map.TREES.forEach(function (tree) {
      var x = tree[0] * 32 - cam.x, y = tree[1] * 32 - cam.y;
      if (x < -40 || y < -40 || x > viewW + 40 || y > viewH + 40) return;
      px(x + 13, y + 20, 6, 10, '#4a3626');
      ctx.fillStyle = '#14532d';
      ctx.beginPath(); ctx.ellipse(x + 16, y + 14, 15, 13, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#1b6b3a';
      ctx.beginPath(); ctx.ellipse(x + 12, y + 10, 9, 8, 0, 0, 7); ctx.fill();
      px(x + 10, y + 8, 3, 3, '#57e6d9'); px(x + 20, y + 14, 2, 2, '#b8fff6');
    });
    // points of interest: checkpoints / resource placeholders / zones
    var discovered = (world && world.discovered) || {};
    var checkpoints = (world && world.checkpoints) || {};
    map.POINTS.forEach(function (p) {
      var x = p.x - cam.x, y = p.y - cam.y;
      if (x < -50 || y < -50 || x > viewW + 50 || y > viewH + 50) return;
      var seen = !!discovered[p.id];
      ctx.globalAlpha = seen ? 1 : 0.45;
      if (p.kind === 'checkpoint') {
        var active = !!checkpoints[p.id];
        px(x - 12, y - 16, 24, 30, active ? '#d8dde8' : '#6b7280');
        px(x - 3, y - 10, 6, 16, active ? '#e11d48' : '#9ca3af');
        px(x - 8, y - 5, 16, 6, active ? '#e11d48' : '#9ca3af');
      } else if (p.kind === 'resource') {
        var c = p.resource === 'crystal' ? '#57e6d9' : '#7ee787';
        px(x - 4, y - 14, 8, 18, c); px(x - 10, y - 6, 6, 10, c);
        px(x + 5, y - 8, 6, 12, c);
      } else {
        ctx.strokeStyle = 'rgba(255,210,62,.8)'; ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath(); ctx.arc(x, y, 20, 0, 7); ctx.stroke();
        ctx.setLineDash([]);
        px(x - 2, y - 12, 4, 14, '#ffd23e'); px(x - 2, y + 5, 4, 4, '#ffd23e');
      }
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      var label = (seen ? '' : '？') + p.name;
      var tw = ctx.measureText(label).width + 10;
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(x - tw / 2, y - 38, tw, 16);
      ctx.fillStyle = seen ? '#e8ecf4' : '#9ca3af';
      ctx.fillText(label, x, y - 26);
      ctx.globalAlpha = 1;
    });
  }
  function drawTeammateArrow(ctx, arrow) {
    if (!arrow) return;
    ctx.save();
    ctx.translate(arrow.x, arrow.y);
    ctx.rotate(arrow.angle);
    ctx.fillStyle = arrow.online ? '#ffd23e' : '#8d94a6';
    ctx.beginPath();
    ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
    var label = arrow.nickname + ' ' + arrow.dist + 'px' +
      (arrow.online ? '' : ' 离线');
    var tw = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.fillRect(arrow.x - tw / 2, arrow.y + 14, tw, 16);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, arrow.x, arrow.y + 26);
  }
  /* Demo 1.4-B combat rendering: enemies (3 silhouettes), projectiles,
     drops, lock box, HP bars. Draws ONLY server-broadcast state. */
  function drawCombat(ctx, cam, viewW, viewH, world, myId, t, fx) {
    if (!world) return;
    function px(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, w, h); }
    var drops = world.drops || {};
    Object.keys(drops).forEach(function (id) {
      var d = drops[id], x = d.x - cam.x, y = d.y - cam.y;
      if (x < -30 || y < -30 || x > viewW + 30 || y > viewH + 30) return;
      var c = d.itemType === 'crystal' ? '#57e6d9'
        : d.itemType === 'ammo' ? '#ffd23e' : '#7ee787';
      var bob = Math.sin(t / 300 + x) * 2;
      px(x - 5, y - 5 + bob, 10, 10, c);
      px(x - 2, y - 2 + bob, 4, 4, '#fff');
    });
    var enemies = world.enemies || {};
    var me = world.players && world.players[myId];
    Object.keys(enemies).forEach(function (id) {
      var e = enemies[id], x = e.x - cam.x, y = e.y - cam.y;
      if (x < -60 || y < -60 || x > viewW + 60 || y > viewH + 60) return;
      ctx.save();
      if (e.state === 'dead') ctx.globalAlpha = 0.35;
      ctx.translate(x, y);
      ctx.rotate(e.facing || 0);
      if (e.type === 'predator') {
        px(-12, -7, 24, 14, '#7a2e8f'); px(6, -5, 10, 10, '#9b3fb5');
        px(12, -3, 4, 2, '#fff'); px(12, 1, 4, 2, '#fff');
        px(-16, -2, 5, 4, '#5b2168');
      } else if (e.type === 'armored') {
        px(-20, -16, 40, 32, '#5c6068'); px(8, -18, 16, 36, '#8d94a6');
        px(20, -6, 8, 12, '#c8ccd6'); px(-14, -12, 10, 24, '#454a52');
      } else { // spore flyer
        var flap = Math.sin(t / 120 + x) * 4;
        px(-14, -14 - flap, 12, 6, 'rgba(126,231,135,.7)');
        px(-14, 8 + flap, 12, 6, 'rgba(126,231,135,.7)');
        ctx.fillStyle = '#2f9e5f';
        ctx.beginPath(); ctx.ellipse(0, 0, 13, 11, 0, 0, 7); ctx.fill();
        px(6, -3, 5, 5, '#d8ffd8');
      }
      ctx.restore();
      if (e.state !== 'dead') {
        var w = e.type === 'armored' ? 44 : 30;
        px(x - w / 2, y - 30, w, 5, 'rgba(0,0,0,.6)');
        px(x - w / 2, y - 30, w * Math.max(0, e.hp / e.maxHp), 5,
          e.hp / e.maxHp > 0.35 ? '#7ee787' : '#ff6b6b');
        if (e.state === 'detect' || e.state === 'attack') {
          ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
          ctx.fillStyle = '#ffd23e';
          ctx.fillText(e.state === 'attack' ? '⚠' : '!', x, y - 36);
        }
      }
      if (me && me.lockEnemyId === id && e.state !== 'dead') {
        ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = 2;
        var r = e.type === 'armored' ? 28 : 20;
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
          ctx.beginPath();
          ctx.moveTo(x + c[0] * r, y + c[1] * r - c[1] * 8);
          ctx.lineTo(x + c[0] * r, y + c[1] * r);
          ctx.lineTo(x + c[0] * r - c[0] * 8, y + c[1] * r);
          ctx.stroke();
        });
      }
    });
    var projs = world.projectiles || {};
    Object.keys(projs).forEach(function (id) {
      var pr = projs[id], x = pr.x - cam.x, y = pr.y - cam.y;
      ctx.fillStyle = '#a7f3a0';
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x, y, 2, 0, 7); ctx.fill();
    });
    (fx || []).forEach(function (f) {
      var age = t - f.at;
      if (age > 500) return;
      ctx.globalAlpha = 1 - age / 500;
      if (f.kind === 'tracer') {
        ctx.strokeStyle = '#9fe8ff'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(f.x1 - cam.x, f.y1 - cam.y);
        ctx.lineTo(f.x2 - cam.x, f.y2 - cam.y);
        ctx.stroke();
      } else if (f.kind === 'damage') {
        ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
        ctx.fillStyle = f.killed ? '#ffd23e' : '#fff';
        ctx.fillText('-' + f.damage, f.x - cam.x, f.y - cam.y - 34 - age / 20);
      }
      ctx.globalAlpha = 1;
    });
  }
  return { cameraFor: cameraFor, teammateArrow: teammateArrow,
    drawWorld: drawWorld, drawTeammateArrow: drawTeammateArrow,
    drawCombat: drawCombat };
});
