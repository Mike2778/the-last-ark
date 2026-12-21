'use strict';
var C = window.ArkCore;
var KEY = 'the-last-ark-save-v8', BACKUP_KEY = KEY + '-backup', LEGACY_KEY = 'the-last-ark-save-v7';
/* Load: v8 primary -> v8 backup -> legacy v7 (migrated) -> fresh. */
var recovered = C.recoverSave(localStorage.getItem(KEY), localStorage.getItem(BACKUP_KEY));
var state = recovered.state;
if (recovered.source === 'new') {
  var legacy = C.parseSave(localStorage.getItem(LEGACY_KEY));
  if (legacy.ok) state = legacy.state;
}
function persist() {
  var prev = localStorage.getItem(KEY);
  if (prev && C.parseSave(prev).ok) localStorage.setItem(BACKUP_KEY, prev); // keep last good save
  localStorage.setItem(KEY, C.serialize(state));
}
var tab = 'build', last = Date.now();
var $ = function (id) { return document.getElementById(id); };
function fmt(n) { return Math.floor(n).toLocaleString(); }
function costText(c) { return Object.keys(c).map(function (k) { return k + ' ' + c[k]; }).join(' · ') || '免费'; }
function energyCell() {
  var e = C.energyInfo(state);
  return '<div>⚡ 能源<br><b>' + Math.floor(e.stored) + '/' + e.capacity + '</b><br>' +
    (e.net >= 0 ? '+' + e.net + '/s 正常' : e.net + '/s ' + (e.stored > 0 ? '耗储能' : '停产!')) + '</div>';
}
function render() {
  var r = C.rates(state);
  $('res').innerHTML =
    '<div>🔩 废料<br><b>' + fmt(state.resources.scrap) + '</b><br>+' + r.scrap.toFixed(1) + '/s</div>' +
    '<div>🥫 食物<br><b>' + fmt(state.resources.food) + '</b><br>+' + r.food.toFixed(1) + '/s</div>' +
    '<div>💾 数据<br><b>' + fmt(state.resources.data) + '</b><br>+' + r.data.toFixed(1) + '/s</div>' +
    energyCell();
  var html = '';
  if (tab === 'build') Object.keys(C.BUILDINGS).forEach(function (id) {
    var b = C.BUILDINGS[id];
    html += '<div class="card"><div>' + b.name + ' ×' + state.buildings[id] +
      '<small>成本 ' + costText(b.cost) + ' · 能源 ' + (b.energy > 0 ? '+' : '') + b.energy + '</small></div>' +
      '<button data-build="' + id + '"' + (C.canAfford(state, b.cost) ? '' : ' disabled') + '>建造</button></div>';
  });
  if (tab === 'explore') C.ZONES.forEach(function (z) {
    var a = C.zoneAvailable(state, z.id);
    var label = a.ok ? '探索' : (a.reason === 'completed' ? '已探索' : a.reason === 'locked' ? '未解锁' : a.reason === 'cooldown' ? '冷却中' : '资源不足');
    html += '<div class="card"><div>' + z.name + '<small>消耗 ' + costText(z.cost) + ' · 奖励 ' + costText(z.reward) + '</small></div>' +
      '<button data-zone="' + z.id + '"' + (a.ok ? '' : ' disabled') + '>' + label + '</button></div>';
  });
  if (tab === 'quests') C.QUESTS.forEach(function (q) {
    html += '<div class="card"><div>' + (state.questsDone[q.id] ? '✅ ' : C.questAvailable(state, q) ? '⬜ ' : '🔒 ') + q.name +
      '<small>奖励 ' + costText(q.reward) + '</small></div></div>';
  });
  if (state.won) html += '<div class="card"><div>🎉 方舟启航！Demo 0.7 通关</div></div>';
  $('panel').innerHTML = html;
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b) return;
  if (b.id === 'scavenge') { state.resources.scrap += C.BALANCE.scavengeAmount; state.clicks++; }
  if (b.dataset.tab) { tab = b.dataset.tab; document.querySelectorAll('#tabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); }
  if (b.dataset.build) C.build(state, b.dataset.build);
  if (b.dataset.zone) C.explore(state, b.dataset.zone);
  if (b.id === 'save') { persist(); $('msg').textContent = '已存档 ' + new Date().toLocaleTimeString(); }
  if (b.id === 'reset' && confirm('确定重置存档？')) { localStorage.removeItem(KEY); localStorage.removeItem(BACKUP_KEY); localStorage.removeItem(LEGACY_KEY); state = C.newState(); }
  C.claimQuests(state); render();
});
setInterval(function () {
  var now = Date.now(); C.tick(state, (now - last) / 1000); last = now;
  C.claimQuests(state); render();
}, 1000);
setInterval(persist, 10000);
window.addEventListener('beforeunload', persist);
render();
