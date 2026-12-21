'use strict';
/* Coop client: sends intents only. All state comes from the server;
   the client never computes or writes shared resources. Identity
   token is kept in a coop-only localStorage key, fully separate
   from the single-player save keys. */
var $ = function (id) { return document.getElementById(id); };
var KEY = 'the-last-ark-coop-identity';
var ws = null, myId = null, roomState = null;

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
function connect(firstMessage) {
  var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(proto + '//' + location.host + '/ws');
  ws.onopen = function () { ws.send(JSON.stringify(firstMessage)); };
  ws.onmessage = function (ev) {
    var m = JSON.parse(ev.data);
    if (m.type === 'joined') {
      myId = m.playerId;
      if (window.ArkScene) ArkScene.onConnect(); // input cleared; state follows
      if (m.token) saveIdentity({ code: m.code, playerId: m.playerId, token: m.token });
      $('lobby').hidden = true; $('room').hidden = false;
      $('roomCode').textContent = m.code;
    } else if (m.type === 'state') {
      roomState = m.state; render();
      if (window.ArkScene) ArkScene.onState(m.state);
    } else if (m.type === 'positions') {
      if (window.ArkScene) ArkScene.onPositions(m.players);
    } else if (m.type === 'interactResult') {
      $('interactMsg').textContent = (m.result.ok ? '✅ ' : '❌ ') +
        (m.result.message || m.result.reason || '');
    } else if (m.type === 'moveRejected') {
      $('interactMsg').textContent = '⏸️ ' + m.reason;
    } else if (m.type === 'actionResult') {
      $('worldMsg').textContent = m.result.ok ? '✅ 成功' :
        '❌ ' + (m.result.reason || '失败') + (m.duplicate ? '（重复请求已忽略）' : '');
    } else if (m.type === 'error') {
      $('lobbyMsg').textContent = '❌ ' + m.error;
      $('worldMsg').textContent = '❌ ' + m.error;
    }
  };
  ws.onclose = function () {
    // P2: stop scene prediction + clear held input immediately;
    // reconnect restores the server-authoritative position.
    if (window.ArkScene) ArkScene.onDisconnect();
    $('status').textContent = '🔌 连接已断开（移动已锁定），可点“重连上次房间”恢复。';
    $('interactMsg').textContent = '🔌 已断线，重连后恢复服务器位置。';
    $('lobby').hidden = false; $('reconnect').hidden = !identity();
    $('scavenge').disabled = true; $('buildSolar').disabled = true;
  };
}
function render() {
  var s = roomState; if (!s) return;
  var labels = { lobby: '等待双方准备…', playing: '▶️ 合作进行中', paused: '⏸️ 已暂停（有人离线）' };
  $('status').textContent = labels[s.status] || s.status;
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
}
function sendAction(action, payload) {
  ws.send(JSON.stringify({ type: 'action', actionId: actionId(), action: action, payload: payload || {} }));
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
  ws.send(JSON.stringify({ type: 'ready', ready: !(me && me.ready) }));
};
$('scavenge').onclick = function () { sendAction('scavenge'); };
$('buildSolar').onclick = function () { sendAction('build', { buildingId: 'solar' }); };
$('copyCode').onclick = function () {
  if (navigator.clipboard) navigator.clipboard.writeText($('roomCode').textContent);
};
$('leave').onclick = function () { if (ws) ws.close(); };
$('closeRoom').onclick = function () {
  if (confirm('关闭房间？共享世界将被删除。')) {
    ws.send(JSON.stringify({ type: 'closeRoom' }));
    saveIdentity(null);
  }
};
if (identity()) $('reconnect').hidden = false;
if (window.ArkScene) ArkScene.init({
  send: function (obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
  getMyId: function () { return myId; },
});
