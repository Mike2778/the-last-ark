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
  return { cameraFor: cameraFor, teammateArrow: teammateArrow,
    drawWorld: drawWorld, drawTeammateArrow: drawTeammateArrow };
});
