'use strict';
/* Demo 1.2 top-down pixel base client.
   Rendering: Canvas 2D, code-drawn pixel art (sprites are pixel maps
   below, replaceable by PNG sheets later without protocol changes).
   Movement: client sends direction intent ~15/s; server owns the
   authoritative position. Own avatar is predicted locally with the
   shared collision map and reconciled to the server; the partner
   avatar is interpolated between server position broadcasts. */
(function () {
  var Map = window.ArkWorldMap || window.ArkSceneMap;
  var worldState = null;
  var combatFx = []; // tracers/damage numbers from server events
  var canvas, ctx, sendFn = null, getMyId = null, onInteract = null;
  var players = {};       // id -> render state {x,y,tx,ty,dir,moving,online,slot,nickname}
  var keys = {}, joy = { active: false, dx: 0, dy: 0 };
  var lastSent = 0, lastDir = { dx: 0, dy: 0 }, started = false;
  // P0/P2 (Demo 1.2 review): local prediction + move intents only
  // while the server says the world is `playing` AND the socket is
  // connected. Any status change / disconnect clears held input so
  // a key or joystick held through lobby->playing (or a reconnect)
  // cannot lurch the avatar; held keys stay blocked until released.
  var roomStatus = 'lobby', connected = false;
  var blockedKeys = {}, joyBlocked = false;
  function canMove() { return connected && roomStatus === 'playing'; }
  function clearInput() {
    Object.keys(keys).forEach(function (k) { if (keys[k]) blockedKeys[k] = true; });
    keys = {};
    if (joy.active) joyBlocked = true;
    joy.active = false; joy.dx = 0; joy.dy = 0;
    lastDir = { dx: 0, dy: 0 };
    var knob = document.getElementById('joyKnob');
    if (knob) knob.style.transform = '';
    var me = myPlayer();
    if (me) { me.moving = false; me.x = me.tx; me.y = me.ty; } // snap to authority
  }
  var VIEW_W = 384, VIEW_H = 512;

  /* 16x20 pixel sprites. A = orange suit, B = teal/purple suit.
     '.' transparent. Legs rows swap for the walk cycle. */
  var SPRITES = [
    { // A
      pal: { H: '#f2f4f8', V: '#22304a', S: '#e8641e', s: '#b34a12', B: '#ffd23e', D: '#3a3f4a', L: '#2c2f38' },
      body: [
        '.....HHHHHH.....', '....HHHHHHHH....', '...HHVVVVVVHH...',
        '...HVvVVVVvVH...', '...HHVVVVVVHH...', '....HHHHHHHH....',
        '.....SSSSSS.....', '..B.SSSSSSSS.B..', '..B.SsSSSSsS.B..',
        '..B.SSSSSSSS.B..', '...SSSSSSSSSS...', '...SS.DDDD.SS...',
        '....DDDDDDDD....', '....DDD..DDD....',
      ],
      legsA: ['....LLL..LLL....', '....LL....LL....', '...LLL....LLL...'],
      legsB: ['.....LLLLL......', '......LLL.......', '.....LL.LL......'],
    },
    { // B
      pal: { H: '#e8f6f2', V: '#1d2b3a', S: '#0e9a8a', s: '#0a6e62', B: '#8a5cf6', D: '#3a3f4a', L: '#262a33' },
      body: [
        '.....HHHHHH.....', '....HHHHHHHH....', '...HHVVVVVVHH...',
        '...HVvVVVVvVH...', '...HHVVVVVVHH...', '....HHHHHHHH....',
        '.....SSSSSS.....', '..B.SSSSSSSS.B..', '..B.SsSSSSsS.B..',
        '..B.SSSSSSSS.B..', '...SSSSSSSSSS...', '...SS.DDDD.SS...',
        '....DDDDDDDD....', '....DDD..DDD....',
      ],
      legsA: ['....LLL..LLL....', '....LL....LL....', '...LLL....LLL...'],
      legsB: ['.....LLLLL......', '......LLL.......', '.....LL.LL......'],
    },
  ];
  SPRITES.forEach(function (s) { s.pal.v = '#7fd4ff'; });

  function hash(x, y) {
    var h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
  }
  function px(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, w, h); }

  function drawTerrain(camX, camY, t) {
    var x0 = Math.max(0, Math.floor(camX / Map.TILE));
    var y0 = Math.max(0, Math.floor(camY / Map.TILE));
    var x1 = Math.min(Map.W - 1, x0 + VIEW_W / Map.TILE + 1);
    var y1 = Math.min(Map.H - 1, y0 + VIEW_H / Map.TILE + 1);
    for (var ty = y0; ty <= y1; ty++) for (var tx = x0; tx <= x1; tx++) {
      var sx = tx * Map.TILE - camX, sy = ty * Map.TILE - camY;
      var h = hash(tx, ty);
      if (Map.isRoad(tx, ty)) {
        px(sx, sy, 32, 32, h > 0.5 ? '#8d8578' : '#847c6e');
        px(sx, sy, 32, 2, '#6e675c'); px(sx, sy + 30, 32, 2, '#6e675c');
        if (h > 0.7) px(sx + 6 + h * 16, sy + 10, 5, 3, '#776f62');
      } else {
        px(sx, sy, 32, 32, h > 0.66 ? '#5d4a52' : h > 0.33 ? '#55434e' : '#4e3e49');
        if (h > 0.82) { px(sx + 8, sy + 18, 12, 5, '#43333f'); px(sx + 10, sy + 19, 8, 3, '#382a35'); }
        if (h < 0.12) px(sx + 20, sy + 8, 3, 3, '#6b5663');
        if (h > 0.93) { // glowing crystal shard
          var g = 0.6 + 0.4 * Math.sin(t / 500 + tx);
          ctx.globalAlpha = g; px(sx + 14, sy + 10, 4, 10, '#57e6d9');
          px(sx + 15, sy + 7, 2, 4, '#b8fff6'); ctx.globalAlpha = 1;
        }
      }
    }
    // perimeter fence lights
    for (var i = 0; i < Map.W; i += 2) {
      var on = Math.sin(t / 600 + i) > 0;
      px(i * 32 + 14 - camX, 6 - camY, 4, 4, on ? '#ffb84d' : '#8a5a24');
      px(i * 32 + 14 - camX, Map.PIXEL_H - 10 - camY, 4, 4, on ? '#8a5a24' : '#ffb84d');
    }
  }

  function drawFacility(f, camX, camY, t, near) {
    var r = Map.rectPx(f), x = r.x - camX, y = r.y - camY;
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(x + r.w / 2, y + r.h + 4, r.w / 2, 10, 0, 0, 7); ctx.fill();
    if (near) { // interact apron highlight
      ctx.strokeStyle = 'rgba(255,210,62,.9)'; ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t / 40;
      ctx.strokeRect(x - 8, y - 8, r.w + 16, r.h + 16); ctx.setLineDash([]);
    }
    if (f.kind === 'ark') {
      px(x + 14, y + 34, r.w - 28, r.h - 40, '#c8ccd6');            // hull
      px(x + 14, y + 34, r.w - 28, 10, '#e8ecf4');
      px(x + 14, y + r.h - 26, r.w - 28, 12, '#8d94a6');
      ctx.fillStyle = '#aeb6c8';                                    // dome
      ctx.beginPath(); ctx.ellipse(x + r.w / 2, y + 36, 52, 30, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#7fd4ff';
      ctx.beginPath(); ctx.ellipse(x + r.w / 2, y + 36, 40, 21, 0, Math.PI, 0); ctx.fill();
      px(x + r.w / 2 - 30, y + 18, 16, 6, '#dff6ff');
      for (var i = 0; i < 5; i++) {                                  // windows
        px(x + 30 + i * 32, y + 58, 14, 10, Math.sin(t / 900 + i * 2) > -0.4 ? '#ffd23e' : '#7a6420');
      }
      px(x + r.w / 2 - 12, y + r.h - 42, 24, 28, '#3a4256');        // airlock
      px(x + r.w / 2 - 8, y + r.h - 38, 16, 20, '#57e6d9');
      px(x + 6, y + 52, 16, 40, '#e8641e'); px(x + r.w - 22, y + 52, 16, 40, '#e8641e'); // fins
      var blink = Math.sin(t / 350) > 0.4;                           // antenna
      px(x + r.w / 2 - 1, y - 16, 3, 22, '#8d94a6');
      px(x + r.w / 2 - 3, y - 20, 7, 7, blink ? '#ff4d4d' : '#7a2424');
      var fl = 8 + Math.sin(t / 90) * 4;                             // engine glow
      px(x + 26, y + r.h - 12, 18, fl, '#57b6ff'); px(x + r.w - 44, y + r.h - 12, 18, fl, '#57b6ff');
    } else if (f.kind === 'solar') {
      for (var row = 0; row < 2; row++) for (var col = 0; col < 3; col++) {
        var bx = x + 8 + col * 40, by = y + 10 + row * 42;
        px(bx + 14, by + 26, 6, 12, '#6e675c');
        px(bx, by, 36, 28, '#1d3f7a'); px(bx + 2, by + 2, 32, 24, '#2a5cb0');
        for (var g = 1; g < 4; g++) px(bx + g * 9, by + 2, 1, 24, '#7fb2ff');
        px(bx + 2, by + 13, 32, 1, '#7fb2ff');
        var sweep = ((t / 14 + col * 30 + row * 60) % 90) - 20;     // shine sweep
        if (sweep > 0 && sweep < 36) px(bx + sweep, by + 2, 5, 24, 'rgba(200,235,255,.55)');
      }
    } else if (f.kind === 'warehouse') {
      px(x + 6, y + 26, r.w - 12, r.h - 32, '#7a6a55');
      px(x, y + 12, r.w, 18, '#9a4a2e'); px(x, y + 12, r.w, 5, '#c05f3a'); // roof
      px(x + r.w / 2 - 22, y + 44, 44, r.h - 50, '#4c4238');       // shutter
      for (var s2 = 0; s2 < 5; s2++) px(x + r.w / 2 - 22, y + 50 + s2 * 8, 44, 2, '#6b5d4d');
      px(x + 12, y + r.h - 30, 20, 20, '#b08850'); px(x + 12, y + r.h - 30, 20, 4, '#cfa15f');
      px(x + r.w - 34, y + r.h - 24, 18, 14, '#8a9a5b');
      px(x + 16, y + 34, 16, 12, '#ffd23e');
    } else if (f.kind === 'miner') {
      px(x + 10, y + 30, r.w - 20, r.h - 38, '#5c6068');
      px(x + 4, y + 18, r.w - 8, 16, '#e8a13e'); px(x + 4, y + 18, r.w - 8, 4, '#f7bc5e');
      var bob = Math.sin(t / 160) * 5;                               // drill
      px(x + r.w / 2 - 4, y + 40 + bob, 8, 30, '#c8ccd6');
      px(x + r.w / 2 - 7, y + 66 + bob, 14, 8, '#8d94a6');
      ctx.fillStyle = '#6e675c';                                     // ore pile
      ctx.beginPath(); ctx.ellipse(x + 22, y + r.h - 8, 20, 9, 0, Math.PI, 0); ctx.fill();
      px(x + 14, y + r.h - 16, 6, 6, '#57e6d9'); px(x + 26, y + r.h - 13, 5, 5, '#ffd23e');
      px(x + r.w - 26, y + 42, 12, 12, Math.sin(t / 300) > 0 ? '#ff4d4d' : '#7a2424');
    } else if (f.kind === 'lab') {
      px(x + 8, y + 38, r.w - 16, r.h - 44, '#d8dde8');
      ctx.fillStyle = '#b8c4dc';
      ctx.beginPath(); ctx.ellipse(x + 42, y + 40, 36, 26, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#9fe8ff';
      ctx.beginPath(); ctx.ellipse(x + 42, y + 40, 27, 18, 0, Math.PI, 0); ctx.fill();
      var ang = t / 1400;                                            // dish
      var dx2 = x + r.w - 34, dy2 = y + 30;
      px(dx2 - 2, dy2, 5, 30, '#8d94a6');
      ctx.strokeStyle = '#e8ecf4'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(dx2 + Math.cos(ang) * 6, dy2 - 6, 15,
        ang + 2.4, ang + 4.6); ctx.stroke();
      for (var w2 = 0; w2 < 3; w2++) px(x + 18 + w2 * 30, y + 56, 16, 12, '#57e6d9');
      px(x + r.w / 2 - 10, y + r.h - 34, 20, 28, '#3a4256');
    }
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    var label = f.name, tw = ctx.measureText(label).width + 12;
    ctx.fillRect(x + r.w / 2 - tw / 2, y - 26, tw, 18);
    ctx.fillStyle = near ? '#ffd23e' : '#e8ecf4';
    ctx.fillText(label, x + r.w / 2, y - 13);
  }

  function drawPlayer(p, camX, camY, t) {
    var spr = SPRITES[p.slot || 0];
    var sx = p.x - camX, sy = p.y - camY;
    ctx.fillStyle = 'rgba(0,0,0,.4)';
    ctx.beginPath(); ctx.ellipse(sx, sy + 16, 13, 5, 0, 0, 7); ctx.fill();
    var frame = p.moving && p.online ? (Math.floor(t / 160) % 2) : 0;
    var bob = p.moving && p.online ? Math.abs(Math.sin(t / 160)) * 2 : 0;
    var rows = spr.body.concat(frame ? spr.legsB : spr.legsA);
    var scale = 2.5, w = 16 * scale;
    ctx.save();
    if (!p.online) ctx.globalAlpha = 0.45;
    if (p.dir === 'left') { ctx.translate(sx, 0); ctx.scale(-1, 1); ctx.translate(-sx, 0); }
    for (var ry = 0; ry < rows.length; ry++) {
      var row = rows[ry];
      for (var rx = 0; rx < row.length; rx++) {
        var c = spr.pal[row[rx]];
        if (!c) continue;
        px(sx - w / 2 + rx * scale, sy - 26 - bob + ry * scale, scale, scale,
          p.online ? c : '#8d94a6');
      }
    }
    ctx.restore();
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    var label = (p.slot === 0 ? '🟠 ' : '🟢 ') + p.nickname + (p.online ? '' : ' · 离线');
    var tw = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillRect(sx - tw / 2, sy - 48 - bob, tw, 17);
    ctx.fillStyle = p.online ? '#fff' : '#aab';
    ctx.fillText(label, sx, sy - 36 - bob);
  }

  function inputVector() {
    if (!canMove()) return { dx: 0, dy: 0 };
    var dx = 0, dy = 0;
    if (keys.ArrowLeft || keys.KeyA) dx -= 1;
    if (keys.ArrowRight || keys.KeyD) dx += 1;
    if (keys.ArrowUp || keys.KeyW) dy -= 1;
    if (keys.ArrowDown || keys.KeyS) dy += 1;
    if (joy.active && (Math.abs(joy.dx) > 0.18 || Math.abs(joy.dy) > 0.18)) {
      dx = joy.dx; dy = joy.dy;
    }
    var m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    return { dx: dx, dy: dy };
  }

  function myPlayer() { return getMyId && players[getMyId()]; }
  function nearFacility() {
    var me = myPlayer();
    return me ? Map.facilityNear(me.x, me.y) : null;
  }

  var lastFrame = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    var dt = Math.min(100, t - (lastFrame || t)); lastFrame = t;
    var me = myPlayer();
    // input -> intent (15/s) + local prediction
    var v = inputVector();
    if (me && !canMove()) { // no prediction outside `playing`
      me.moving = false; me.x = me.tx; me.y = me.ty;
    }
    if (me && me.online && canMove()) {
      if (v.dx || v.dy) {
        var step = Map.SPEED * dt / 1000;
        var n = Map.moveWithCollision(me.x, me.y, v.dx * step, v.dy * step);
        me.x = n.x; me.y = n.y; me.moving = true;
        me.dir = Math.abs(v.dx) > Math.abs(v.dy)
          ? (v.dx > 0 ? 'right' : 'left') : (v.dy > 0 ? 'down' : 'up');
      } else me.moving = false;
      if (sendFn && t - lastSent > 66 &&
          (v.dx !== lastDir.dx || v.dy !== lastDir.dy || v.dx || v.dy)) {
        sendFn({ type: 'move', dx: v.dx, dy: v.dy });
        lastSent = t; lastDir = v;
      }
    }
    // interpolate everyone toward authoritative target
    Object.keys(players).forEach(function (id) {
      var p = players[id];
      var k = id === (getMyId && getMyId()) ? 0.18 : 0.35;
      p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
      if (Math.abs(p.tx - p.x) < 0.4) p.x = p.tx;
      if (Math.abs(p.ty - p.y) < 0.4) p.y = p.ty;
    });
    // Independent Dual-Device Camera: this device's camera follows
    // ONLY its own avatar; the partner never moves this view.
    var cam = window.ArkWorldRender
      ? ArkWorldRender.cameraFor(me, VIEW_W, VIEW_H, Map) : { x: 0, y: 0 };
    var camX = cam.x, camY = cam.y;
    ctx.imageSmoothingEnabled = false;
    px(0, 0, VIEW_W, VIEW_H, '#241a26');
    drawTerrain(camX, camY, t);
    if (window.ArkWorldRender) {
      ArkWorldRender.drawWorld(ctx, cam, VIEW_W, VIEW_H, Map, worldState, t);
    }
    var near = nearFacility();
    Map.FACILITIES.forEach(function (f) {
      drawFacility(f, camX, camY, t, near && near.id === f.id);
    });
    Map.OBSTACLES.filter(function (o) { return o.tx < 27 && o.ty < 19; })
      .forEach(function (o) { // forest trees drawn by world-render
      var x = o.tx * 32 - camX, y = o.ty * 32 - camY;
      ctx.fillStyle = '#6b5663';
      ctx.beginPath(); ctx.ellipse(x + 16, y + 20, 13, 10, 0, Math.PI, 0); ctx.fill();
      px(x + 10, y + 10, 8, 5, '#86707f');
    });
    if (window.ArkWorldRender && ArkWorldRender.drawCombat) {
      combatFx = combatFx.filter(function (f) { return t - f.at < 600; });
      ArkWorldRender.drawCombat(ctx, cam, VIEW_W, VIEW_H, worldState,
        getMyId && getMyId(), t, combatFx);
    }
    Object.keys(players).map(function (id) { return players[id]; })
      .sort(function (a, b) { return a.y - b.y; })
      .forEach(function (p) { drawPlayer(p, camX, camY, t); });
    if (window.ArkWorldRender && me) {
      var partner = Object.keys(players).map(function (id) { return players[id]; })
        .filter(function (p) { return p !== me; })[0];
      ArkWorldRender.drawTeammateArrow(ctx,
        ArkWorldRender.teammateArrow(me, partner, VIEW_W, VIEW_H));
    }
    var prompt = document.getElementById('scenePrompt');
    if (prompt) {
      prompt.textContent = !connected ? '🔌 连接已断开 — 重连后恢复服务器位置'
        : roomStatus === 'lobby' ? '⏳ 等待双方准备，开始后才能移动'
        : roomStatus === 'paused' ? '⏸️ 已暂停（有人离线），移动已锁定'
        : roomStatus !== 'playing' ? '⏸️ 当前状态不可移动'
        : near ? '📍 ' + near.name + ' — 按 E / 点互动'
        : 'WASD / 摇杆移动 · 走到设施旁互动';
    }
    var btn = document.getElementById('interactBtn');
    if (btn) btn.disabled = !near || !canMove();
  }

  function syncPlayers(list) {
    var seen = {};
    (list || []).forEach(function (sp) {
      seen[sp.id] = true;
      var p = players[sp.id];
      if (!p) {
        p = players[sp.id] = { x: sp.x, y: sp.y, tx: sp.x, ty: sp.y };
      }
      p.tx = sp.x; p.ty = sp.y; p.dir = sp.dir; p.online = sp.online;
      p.slot = sp.slot; p.nickname = sp.nickname;
      if (sp.id !== (getMyId && getMyId())) p.moving = sp.moving && sp.online;
      if (!sp.online) { p.moving = false; p.x = sp.x; p.y = sp.y; }
      // Own avatar outside `playing`: authoritative position verbatim,
      // no prediction drift to reconcile later.
      if (sp.id === (getMyId && getMyId()) && !canMove()) {
        p.moving = false; p.x = sp.x; p.y = sp.y;
      }
    });
    Object.keys(players).forEach(function (id) {
      if (!seen[id]) delete players[id];
    });
  }

  function interact() {
    if (!canMove()) return;
    var f = nearFacility();
    if (!f || !sendFn) return;
    sendFn({ type: 'interact', facilityId: f.id,
      actionId: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12) });
  }

  window.ArkScene = {
    init: function (opts) {
      sendFn = opts.send; getMyId = opts.getMyId; onInteract = opts.onInteract;
      if (started) return; started = true;
      canvas = document.getElementById('scene');
      canvas.width = VIEW_W; canvas.height = VIEW_H;
      ctx = canvas.getContext('2d');
      window.addEventListener('keydown', function (e) {
        if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
        if (!blockedKeys[e.code]) keys[e.code] = true; // held-through-clear stays blocked
        if (e.code === 'KeyE') interact();
        if (e.code.indexOf('Arrow') === 0) e.preventDefault();
      });
      window.addEventListener('keyup', function (e) {
        keys[e.code] = false; delete blockedKeys[e.code];
      });
      window.addEventListener('blur', clearInput);
      var joyEl = document.getElementById('joystick');
      var knob = document.getElementById('joyKnob');
      function joyMove(e) {
        if (joyBlocked) return; // held through a clear: wait for release
        var r = joyEl.getBoundingClientRect();
        var dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
        var dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
        var m = Math.hypot(dx, dy);
        if (m > 1) { dx /= m; dy /= m; }
        joy.dx = dx; joy.dy = dy;
        knob.style.transform = 'translate(' + dx * 30 + 'px,' + dy * 30 + 'px)';
      }
      joyEl.addEventListener('pointerdown', function (e) {
        joy.active = true; joyEl.setPointerCapture(e.pointerId); joyMove(e);
      });
      joyEl.addEventListener('pointermove', function (e) { if (joy.active) joyMove(e); });
      function joyEnd() {
        joy.active = false; joy.dx = 0; joy.dy = 0; joyBlocked = false;
        knob.style.transform = '';
      }
      joyEl.addEventListener('pointerup', joyEnd);
      joyEl.addEventListener('pointercancel', joyEnd);
      document.getElementById('interactBtn').addEventListener('click', interact);
      requestAnimationFrame(frame);
    },
    onState: function (state) {
      if (!state) return;
      connected = true;
      if (state.status && state.status !== roomStatus) {
        roomStatus = state.status;
        clearInput(); // status change: drop held keys/joystick
      }
      syncPlayers(state.players);
      // World view arrives only via the §4.2 world channel
      // (full on join/reconnect/resync, deltas per tick).
    },
    onPositions: function (list) { syncPlayers(list); },
    onWorld: function (world, events) {
      worldState = world;
      (events || []).forEach(function (e) {
        if (e.type === 'shot' && e.targetAfter) {
          var shooter = players[e.playerId];
          if (shooter) combatFx.push({ kind: 'tracer', at: performance.now(),
            x1: shooter.tx, y1: shooter.ty,
            x2: e.targetAfter.x, y2: e.targetAfter.y });
          combatFx.push({ kind: 'damage', at: performance.now(),
            x: e.targetAfter.x, y: e.targetAfter.y,
            damage: e.damage, killed: e.killed });
        }
      });
    },
    _camera: function () {
      return window.ArkWorldRender
        ? ArkWorldRender.cameraFor(myPlayer(), VIEW_W, VIEW_H, Map)
        : { x: 0, y: 0 };
    },
    onConnect: function () { connected = true; clearInput(); },
    onDisconnect: function () {
      connected = false;
      clearInput(); // stop prediction, snap to last authority
      var me = myPlayer();
      if (me) { me.online = false; me.moving = false; }
    },
    clearInput: clearInput,
    _players: function () { return players; }, // test/debug hook
    _world: function () { return worldState; }, // reconstructed view
    _status: function () { return { roomStatus: roomStatus, connected: connected }; },
  };
})();
