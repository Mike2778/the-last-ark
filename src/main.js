'use strict';
var C = window.ArkCore;
var KEY = 'the-last-ark-save-v9', BACKUP_KEY = KEY + '-backup';
var LEGACY_KEYS = ['the-last-ark-save-v8', 'the-last-ark-save-v7'];
/* Load: v9 primary -> v9 backup -> legacy v8/v7 (migrated) -> fresh. */
var recovered = C.recoverSave(localStorage.getItem(KEY), localStorage.getItem(BACKUP_KEY));
var state = recovered.state;
if (recovered.source === 'new') {
  for (var i = 0; i < LEGACY_KEYS.length; i++) {
    var legacy = C.parseSave(localStorage.getItem(LEGACY_KEYS[i]));
    if (legacy.ok) { state = legacy.state; break; }
  }
}
function persist() {
  var prev = localStorage.getItem(KEY);
  if (prev && C.parseSave(prev).ok) localStorage.setItem(BACKUP_KEY, prev);
  localStorage.setItem(KEY, C.serialize(state));
}
var tab = 'build', last = Date.now(), lastPanelHtml = '';
var $ = function (id) { return document.getElementById(id); };
function fmt(n) { return Math.floor(n).toLocaleString(); }
function costText(c) { return Object.keys(c).map(function (k) { return k + ' ' + fmt(c[k]); }).join(' · ') || '免费'; }
function lockText(a) {
  if (a.ok) return '';
  if (a.reason === 'locked') return '🔒 未解锁';
  if (a.reason === 'unaffordable') return '资源不足';
  if (a.reason === 'completed' || a.reason === 'repaired' || a.reason === 'researched') return '已完成';
  if (a.reason === 'cooldown') return '冷却中';
  if (a.reason === 'max-count') return '已建造';
  return a.reason;
}
function energyCell() {
  var e = C.energyInfo(state);
  return '<div>⚡ 能源<br><b>' + Math.floor(e.stored) + '/' + Math.floor(e.capacity) + '</b><br>' +
    (e.net >= 0 ? '+' + e.net.toFixed(1) + '/s 正常' : e.net.toFixed(1) + '/s ' + (e.stored > 0 ? '耗储能' : '停产!')) + '</div>';
}
function render() {
  var r = C.rates(state);
  $('res').innerHTML =
    '<div>🔩 废料<br><b>' + fmt(state.resources.scrap) + '</b><br>+' + r.scrap.toFixed(1) + '/s</div>' +
    '<div>🥫 食物<br><b>' + fmt(state.resources.food) + '</b><br>+' + r.food.toFixed(1) + '/s</div>' +
    '<div>💾 数据<br><b>' + fmt(state.resources.data) + '</b><br>+' + r.data.toFixed(1) + '/s</div>' +
    energyCell();
  var crises = C.crisisStatus(state);
  $('crisis').innerHTML = crises.map(function (c) {
    return '<div class="crisis ' + c.level + '">' + (c.level === 'active' ? '⚠️ ' : '🔔 ') +
      c.text + '<small>恢复：' + c.recovery + '</small></div>';
  }).join('');
  $('stage').textContent = '阶段 ' + C.currentStage(state) + '/5 · 船员 ' + state.crew +
    (state.lastEvent ? ' · ' + state.lastEvent.text : '');
  var html = '';
  if (tab === 'build') Object.keys(C.BUILDINGS).forEach(function (id) {
    var b = C.BUILDINGS[id], a = C.buildAvailable(state, id);
    var fault = (state.faults && state.faults[id]) || 0;
    html += '<div class="card"><div>' + b.name + ' ×' + state.buildings[id] +
      (fault ? '（故障 ' + fault + '）' : '') +
      '<small>成本 ' + costText(C.buildingCost(state, id)) + ' · ' + C.buildingEnergyText(b) +
      (a.ok ? '' : ' · ' + lockText(a)) + '</small></div>' +
      (fault ? '<button data-repair="' + id + '">维修</button>' : '') +
      '<button data-build="' + id + '"' + (a.ok ? '' : ' disabled') + '>建造</button></div>';
  });
  if (tab === 'explore') C.ZONES.forEach(function (z) {
    var a = C.zoneAvailable(state, z.id);
    html += '<div class="card"><div>' + z.name + (state.explored[z.id] ? ' ×' + state.explored[z.id] : '') +
      '<small>消耗 ' + costText(C.zoneCost(state, z)) + ' · 奖励 ' + costText(z.reward) +
      (z.repeatable ? ' · 可重复（收益递减）' : '') + '</small></div>' +
      '<button data-zone="' + z.id + '"' + (a.ok ? '' : ' disabled') + '>' +
      (a.ok ? '探索' : lockText(a)) + '</button></div>';
  });
  if (tab === 'quests') {
    var stageNames = ['', '坠毁求生', '建立基地', '恢复通讯', '修复方舟', '启动引擎'];
    var lastStage = 0;
    C.QUESTS.forEach(function (q) {
      if (q.stage !== lastStage) { lastStage = q.stage; html += '<h2>阶段' + q.stage + ' · ' + stageNames[q.stage] + '</h2>'; }
      html += '<div class="card"><div>' + (state.questsDone[q.id] ? '✅ ' : C.questAvailable(state, q) ? '⬜ ' : '🔒 ') + q.name +
        '<small>奖励 ' + costText(q.reward) + '</small></div></div>';
    });
  }
  if (tab === 'tech') {
    var branchNames = { survival: '🌱 生存科技', industrial: '🏭 工业科技', energy: '⚡ 能源科技' };
    var lastBranch = '';
    C.TECHS.forEach(function (t) {
      if (t.branch !== lastBranch) { lastBranch = t.branch; html += '<h2>' + branchNames[t.branch] + '</h2>'; }
      var a = C.researchAvailable(state, t.id);
      html += '<div class="card"><div>' + (state.tech[t.id] ? '✅ ' : '') + t.name +
        '<small>' + t.desc + ' · 成本 ' + costText(t.cost) + (a.ok ? '' : ' · ' + lockText(a)) + '</small></div>' +
        '<button data-tech="' + t.id + '"' + (a.ok ? '' : ' disabled') + '>研发</button></div>';
    });
  }
  if (tab === 'ark') {
    C.ARK_STAGES.forEach(function (a2) {
      var a = C.arkAvailable(state, a2.id);
      html += '<div class="card"><div>' + (state.ark[a2.id] ? '✅ ' : '🛠️ ') + a2.name +
        '<small>成本 ' + costText(a2.cost) + (a.ok ? '' : ' · ' + lockText(a)) + '</small></div>' +
        '<button data-ark="' + a2.id + '"' + (a.ok ? '' : ' disabled') + '>修复</button></div>';
    });
    html += '<div class="card"><div>🚀 方舟引擎<small>四阶段修复完成后，在建造页建造引擎启航</small></div></div>';
  }
  if (state.won) html += '<div class="card"><div>🎉 方舟启航！Demo 0.9 通关</div></div>';
  /* Anti-flicker: only touch the DOM when the panel actually changed. */
  if (html !== lastPanelHtml) { $('panel').innerHTML = html; lastPanelHtml = html; }
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b) return;
  if (b.id === 'scavenge') C.scavenge(state);
  if (b.dataset.tab) { tab = b.dataset.tab; document.querySelectorAll('#tabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); }
  if (b.dataset.build) C.build(state, b.dataset.build);
  if (b.dataset.repair) C.repairFault(state, b.dataset.repair);
  if (b.dataset.zone) { C.explore(state, b.dataset.zone); if (state.lastEvent) $('msg').textContent = state.lastEvent.text; }
  if (b.dataset.tech) C.research(state, b.dataset.tech);
  if (b.dataset.ark) C.repairArk(state, b.dataset.ark);
  if (b.id === 'save') { persist(); $('msg').textContent = '已存档 ' + new Date().toLocaleTimeString(); }
  if (b.id === 'reset' && confirm('确定重置存档？')) {
    [KEY, BACKUP_KEY].concat(LEGACY_KEYS).forEach(function (k) { localStorage.removeItem(k); });
    state = C.newState();
  }
  C.claimQuests(state); render();
});
setInterval(function () {
  var now = Date.now(); C.tick(state, (now - last) / 1000); last = now;
  C.claimQuests(state); render();
}, 1000);
setInterval(persist, 10000);
window.addEventListener('beforeunload', persist);
render();
