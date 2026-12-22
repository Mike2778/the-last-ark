'use strict';
/* Coop client: sends intents only. All state comes from the server;
   the client never computes or writes shared resources. Identity
   token is kept in a coop-only localStorage key, fully separate
   from the single-player save keys. */
var $ = function (id) { return document.getElementById(id); };
var KEY = 'the-last-ark-coop-identity';
var ws = null, myId = null, roomState = null;
/* §4.2 world sync cache: full snapshot on join/reconnect/resync,
   then per-tick field deltas merged in seq order. A seq gap means
   a delta was lost: ignore further deltas and request one resync
   full snapshot instead of rendering a diverged world. */
var worldCache = null, worldSeq = -1, worldResyncPending = false;
function applyWorldDelta(base, delta, removed) {
  var out = JSON.parse(JSON.stringify(base || {}));
  (function merge(dst, src) {
    Object.keys(src || {}).forEach(function (key) {
      var sv = src[key];
      if (sv && typeof sv === 'object' && !Array.isArray(sv) &&
          dst[key] && typeof dst[key] === 'object' &&
          !Array.isArray(dst[key])) merge(dst[key], sv);
      else dst[key] = JSON.parse(JSON.stringify(sv));
    });
  })(out, delta);
  (removed || []).forEach(function (path) {
    var node = out;
    for (var i = 0; i < path.length - 1 && node; i++) node = node[path[i]];
    if (node) delete node[path[path.length - 1]];
  });
  return out;
}

function identity() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
}
function saveIdentity(v) {
  try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); }
  catch (e) { /* private mode: play without reconnect */ }
}
function actionId() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}
function setConnectButtonsDisabled(disabled) {
  // Prevent rapid create/join/reconnect clicks from spawning several
  // connections; re-enabled on joined / error / close of the CURRENT
  // socket only (see guards in connect()).
  $('create').disabled = disabled;
  $('join').disabled = disabled;
  $('reconnect').disabled = disabled;
}
function connect(firstMessage) {
  var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  // Each connect() owns a LOCAL socket. Every callback verifies it is
  // still the current connection before touching UI or sending, so a
  // superseded socket's delayed open/message/close cannot send its
  // stale request over the new socket, overwrite the new state, or
  // show a false disconnect. (Second-review race fix.)
  var socket = new WebSocket(proto + '//' + location.host + '/ws');
  var previous = ws;
  ws = socket;
  if (previous && previous !== socket) {
    try { previous.close(); } catch (e) { /* already gone */ }
  }
  setConnectButtonsDisabled(true);
  socket.onopen = function () {
    if (ws !== socket) return;
    socket.send(JSON.stringify(firstMessage));
  };
  socket.onmessage = function (ev) {
    if (ws !== socket) return;
    var m = JSON.parse(ev.data);
    if (m.type === 'joined') {
      setConnectButtonsDisabled(false);
      myId = m.playerId;
      worldCache = null; worldSeq = -1; worldResyncPending = false;
      if (window.ArkScene) ArkScene.onConnect(); // input cleared; state follows
      if (m.token) saveIdentity({ code: m.code, playerId: m.playerId, token: m.token });
      $('lobby').hidden = true; $('room').hidden = false;
      $('roomCode').textContent = m.code;
    } else if (m.type === 'state') {
      roomState = m.state; render();
      if (window.ArkScene) ArkScene.onState(m.state);
    } else if (m.type === 'world') {
      if (m.full) {
        worldCache = m.world; worldSeq = m.seq;
        worldResyncPending = false;
      } else if (m.seq <= worldSeq) {
        // Duplicate/stale delta: already reflected in the cache.
        // Ignore it outright — its baseSeq legitimately differs
        // from worldSeq, so it must not trigger a resync.
        return;
      } else if (!worldCache || m.seq > worldSeq + 1 ||
          m.baseSeq !== worldSeq) {
        // Lost delta (or no baseline): one resync request, then
        // wait for the full snapshot; do not apply out of order.
        if (!worldResyncPending) {
          worldResyncPending = true;
          socket.send(JSON.stringify({ type: 'worldResync' }));
        }
        return;
      } else if (m.seq === worldSeq + 1) {
        worldCache = applyWorldDelta(worldCache, m.delta, m.removed);
        worldSeq = m.seq;
      } else return;
      if (window.ArkScene) ArkScene.onWorld(worldCache, m.events);
      if (worldCache && worldCache.notice) {
        $('worldMsg').textContent = '🌲 ' + worldCache.notice;
      }
      (m.events || []).forEach(function (e) {
        if (e.type === 'discovered') $('interactMsg').textContent = '🗺️ 发现新标记';
        if (e.type === 'checkpoint') $('interactMsg').textContent = '✚ 检查点已激活';
        if (e.type === 'playerDead') {
          $('interactMsg').textContent = e.playerId === myId
            ? '💀 你已倒下（等待救援系统）' : '💀 队友已倒下';
        }
        if (e.type === 'shot' && e.killed) {
          $('interactMsg').textContent = '🎯 击杀敌人，掉落已生成';
        }
      });
      renderCombatHud();
    } else if (m.type === 'fireResult') {
      if (window.ArkCombatInput) ArkCombatInput.onFireResult(m.result);
      if (!m.result.ok && m.result.reason !== 'cooldown') {
        $('interactMsg').textContent = '🔫 ' + m.result.reason;
      }
      renderCombatHud();
    } else if (m.type === 'switchTargetResult' ||
        m.type === 'switchWeaponResult') {
      if (!m.result.ok) $('interactMsg').textContent = '🎯 ' + m.result.reason;
      renderCombatHud();
    } else if (m.type === 'positions') {
      if (window.ArkScene) ArkScene.onPositions(m.players);
    } else if (m.type === 'interactResult') {
      $('interactMsg').textContent = (m.result.ok ? '✅ ' : '❌ ') +
        (m.result.message || m.result.reason || '');
    } else if (m.type === 'moveRejected') {
      $('interactMsg').textContent = '⏸️ ' + m.reason;
    } else if (m.type === 'actionResult') {
      $('worldMsg').textContent = m.result.ok
        ? '✅ 成功' + (m.result.event ? '：' + m.result.event.text : '') :
        '❌ ' + (m.result.reason || '失败') + (m.duplicate ? '（重复请求已忽略）' : '');
    } else if (m.type === 'error') {
      setConnectButtonsDisabled(false); // let the player correct + retry
      $('lobbyMsg').textContent = '❌ ' + m.error;
      $('worldMsg').textContent = '❌ ' + m.error;
    }
  };
  socket.onerror = function () { /* onclose follows; guarded there */ };
  socket.onclose = function () {
    if (ws !== socket) return; // superseded: new connection owns the UI
    ws = null;
    setConnectButtonsDisabled(false);
    // P2: stop scene prediction + clear held input immediately;
    // reconnect restores the server-authoritative position.
    if (window.ArkScene) ArkScene.onDisconnect();
    $('status').textContent = '🔌 连接已断开（移动已锁定），可点“重连上次房间”恢复。';
    $('interactMsg').textContent = '🔌 已断线，重连后恢复服务器位置。';
    $('lobby').hidden = false; $('reconnect').hidden = !identity();
    $('scavenge').disabled = true; $('buildSolar').disabled = true;
    setSurvivalDisabled(true);
  };
}
function setSurvivalDisabled(disabled) {
  ['buildBtn','researchBtn','exploreBtn','arkBtn','loadShedBtn','harvestBtn','repairFaultBtn']
    .forEach(function (id) { var el = $(id); if (el) el.disabled = disabled; });
}
function fillSelect(id, items, done) {
  var el = $(id); if (!el || !items) return;
  var cur = el.value;
  el.innerHTML = items.map(function (it) {
    var cost = Object.keys(it.cost || {}).map(function (k) { return k + ' ' + it.cost[k]; }).join('/');
    return '<option value="' + it.id + '">' + it.name +
      (done && done[it.id] ? ' ✓' : '') + (cost ? '（' + cost + '）' : '') + '</option>';
  }).join('');
  if (cur) el.value = cur;
}
/* Fault-repair picker (Demo 1.3 review fix): options come from the
   server state (game.faults) + catalog names/cost; the client only
   sends the repair-fault intent, the server charges and settles. */
function fillFaults(s, playing) {
  var el = $('faultSel'), btn = $('repairFaultBtn');
  if (!el || !btn) return;
  var names = {};
  ((s.catalog && s.catalog.buildings) || []).forEach(function (b) { names[b.id] = b.name; });
  var cost = (s.catalog && s.catalog.crisis && s.catalog.crisis.faultRepairCost) || { scrap: 50 };
  var costText = Object.keys(cost).map(function (k) { return k + ' ' + cost[k]; }).join('/');
  var faulted = Object.keys(s.game.faults || {}).filter(function (id) {
    return s.game.faults[id] > 0;
  });
  var cur = el.value;
  el.innerHTML = faulted.length
    ? faulted.map(function (id) {
        return '<option value="' + id + '">' + (names[id] || id) +
          ' ×' + s.game.faults[id] + ' 故障（维修 ' + costText + '）</option>';
      }).join('')
    : '<option value="">无故障设施</option>';
  if (cur && faulted.indexOf(cur) >= 0) el.value = cur;
  btn.disabled = !playing || !faulted.length;
}
function render() {
  var s = roomState; if (!s) return;
  var labels = { lobby: '等待双方准备…', playing: '▶️ 合作进行中', paused: '⏸️ 已暂停（有人离线）' };
  $('status').textContent = s.safePaused
    ? '⛔ 事件日志损坏，房间安全暂停（等待人工恢复）'
    : labels[s.status] || s.status;
  $('players').innerHTML = s.players.map(function (p) {
    return '<li>' + (p.id === myId ? '👤 ' : '🧑‍🚀 ') + p.nickname +
      ' <span class="' + (p.online ? 'on' : 'off') + '">' +
      (p.online ? '在线' : '离线') + '</span>' + (p.ready ? ' · 已准备' : '') + '</li>';
  }).join('') + (s.players.length < 2 ? '<li>等待第二位玩家加入…</li>' : '');
  var me = s.players.filter(function (p) { return p.id === myId; })[0];
  $('ready').textContent = me && me.ready ? '取消准备' : '准备';
  $('ready').hidden = s.status !== 'lobby';
  $('closeRoom').hidden = !(s.players[0] && s.players[0].id === myId);
  $('world').hidden = s.status === 'lobby';
  var r = s.game.resources;
  $('resources').textContent = '共享资源 废料 ' + Math.floor(r.scrap) +
    ' · 食物 ' + Math.floor(r.food) + ' · 数据 ' + Math.floor(r.data) +
    ' · 太阳能板 ' + s.game.buildings.solar +
    ' · 游戏时间 ' + Math.floor(s.game.playTimeSec) + 's';
  var playing = s.status === 'playing';
  $('scavenge').disabled = !playing;
  $('buildSolar').disabled = !playing;
  setSurvivalDisabled(!playing);
  if (s.catalog) {
    fillSelect('buildSel', s.catalog.buildings, null);
    fillSelect('techSel', s.catalog.techs, s.game.tech);
    fillSelect('zoneSel', s.catalog.zones, s.game.explored);
    fillSelect('arkSel', s.catalog.arkStages, s.game.ark);
  }
  fillFaults(s, playing);
  $('crises').textContent = (s.crises && s.crises.length)
    ? '⚠️ ' + s.crises.map(function (c) { return c.text; }).join('；') : '';
  if (s.game.lastEvent) {
    $('worldMsg').textContent = '🧭 ' + s.game.lastEvent.text;
  }
}
function renderCombatHud() {
  var hud = $('combatHud');
  if (!hud) return;
  var me = worldCache && worldCache.players && worldCache.players[myId];
  if (!me) { hud.textContent = ''; return; }
  var balance = window.ArkWorldBalance;
  var weapon = balance && balance.WEAPONS[me.weaponId];
  var lock = me.lockEnemyId && worldCache.enemies
    ? worldCache.enemies[me.lockEnemyId] : null;
  hud.textContent = '❤️ ' + Math.ceil(me.hp) + '/' + me.maxHp +
    (me.dead ? ' 💀已倒下' : '') + ' · ' +
    (weapon ? weapon.name : me.weaponId) + ' 弹药 ' +
    (me.ammo ? me.ammo[me.weaponId] : '-') +
    (lock ? ' · 🎯锁定 ' + lock.hp + 'HP' : ' · 无锁定');
  var fire = $('fireBtn');
  if (fire) fire.disabled = !!me.dead;
}
function sendCurrent(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function sendAction(action, payload) {
  sendCurrent({ type: 'action', actionId: actionId(), action: action, payload: payload || {} });
}
$('create').onclick = function () { connect({ type: 'create', nickname: $('nickname').value }); };
$('join').onclick = function () {
  connect({ type: 'join', code: $('code').value.trim().toUpperCase(), nickname: $('nickname').value });
};
$('reconnect').onclick = function () {
  var id = identity();
  if (id) connect({ type: 'reconnect', code: id.code, playerId: id.playerId, token: id.token });
};
$('ready').onclick = function () {
  var me = roomState && roomState.players.filter(function (p) { return p.id === myId; })[0];
  sendCurrent({ type: 'ready', ready: !(me && me.ready) });
};
$('scavenge').onclick = function () { sendAction('scavenge'); };
$('buildSolar').onclick = function () { sendAction('build', { buildingId: 'solar' }); };
$('buildBtn').onclick = function () { sendAction('build', { buildingId: $('buildSel').value }); };
$('researchBtn').onclick = function () { sendAction('research', { techId: $('techSel').value }); };
$('exploreBtn').onclick = function () { sendAction('explore', { zoneId: $('zoneSel').value }); };
$('arkBtn').onclick = function () { sendAction('repairArk', { stageId: $('arkSel').value }); };
$('loadShedBtn').onclick = function () { sendAction('crisisAction', { crisisId: 'load-shed' }); };
$('harvestBtn').onclick = function () { sendAction('crisisAction', { crisisId: 'emergency-harvest' }); };
$('repairFaultBtn').onclick = function () {
  var buildingId = $('faultSel').value;
  if (buildingId) sendAction('crisisAction', { crisisId: 'repair-fault', buildingId: buildingId });
};
$('copyCode').onclick = function () {
  if (navigator.clipboard) navigator.clipboard.writeText($('roomCode').textContent);
};
$('leave').onclick = function () { if (ws) ws.close(); };
$('closeRoom').onclick = function () {
  if (confirm('关闭房间？共享世界将被删除。')) {
    sendCurrent({ type: 'closeRoom' });
    saveIdentity(null);
  }
};
if (identity()) $('reconnect').hidden = false;
if (window.ArkScene) ArkScene.init({
  send: function (obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
  getMyId: function () { return myId; },
});
if (window.ArkCombatInput) ArkCombatInput.init({
  send: function (obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
  getWorld: function () { return worldCache; },
  getMyId: function () { return myId; },
});
window.ArkCoop = {
  getWorld: function () { return worldCache; },
  getMyId: function () { return myId; },
  getState: function () { return roomState; },
};
