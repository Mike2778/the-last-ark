'use strict';
var C = window.ArkCore, KEY = 'the-last-ark-save-v7';
var state = C.deserialize(localStorage.getItem(KEY)) || C.newState();
var tab = 'build', last = Date.now();
var $ = function (id) { return document.getElementById(id); };
function fmt(n) { return Math.floor(n).toLocaleString(); }
function costText(c) { return Object.keys(c).map(function (k) { return k + ' ' + c[k]; }).join(' · ') || '免费'; }
function render() {
  var r = C.rates(state);
  $('res').innerHTML =
    '<div>🔩 废料<br><b>' + fmt(state.resources.scrap) + '</b><br>+' + r.scrap.toFixed(1) + '/s</div>' +
    '<div>🥫 食物<br><b>' + fmt(state.resources.food) + '</b><br>+' + r.food.toFixed(1) + '/s</div>' +
    '<div>💾 数据<br><b>' + fmt(state.resources.data) + '</b><br>+' + r.data.toFixed(1) + '/s</div>' +
    '<div>⚡ 能源<br><b>' + C.energyBalance(state) + '</b><br>' + (C.energyBalance(state) < 0 ? '停产!' : '正常') + '</div>';
  var html = '';
  if (tab === 'build') Object.keys(C.BUILDINGS).forEach(function (id) {
    var b = C.BUILDINGS[id];
    html += '<div class="card"><div>' + b.name + ' ×' + state.buildings[id] +
      '<small>成本 ' + costText(b.cost) + ' · 能源 ' + (b.energy > 0 ? '+' : '') + b.energy + '</small></div>' +
      '<button data-build="' + id + '"' + (C.canAfford(state, b.cost) ? '' : ' disabled') + '>建造</button></div>';
  });
  if (tab === 'explore') C.ZONES.forEach(function (z) {
    html += '<div class="card"><div>' + z.name + '<small>消耗食物 ' + z.cost + ' · 奖励 ' + costText(z.reward) + '</small></div>' +
      '<button data-zone="' + z.id + '"' + (state.explored[z.id] || state.resources.food < z.cost ? ' disabled' : '') + '>' +
      (state.explored[z.id] ? '已探索' : '探索') + '</button></div>';
  });
  if (tab === 'quests') C.QUESTS.forEach(function (q) {
    html += '<div class="card"><div>' + (state.questsDone[q.id] ? '✅ ' : '⬜ ') + q.name +
      '<small>奖励 ' + costText(q.reward) + '</small></div></div>';
  });
  if (state.won) html += '<div class="card"><div>🎉 方舟启航！Demo 0.7 通关</div></div>';
  $('panel').innerHTML = html;
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b) return;
  if (b.id === 'scavenge') { state.resources.scrap += 1; state.clicks++; }
  if (b.dataset.tab) { tab = b.dataset.tab; document.querySelectorAll('#tabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); }
  if (b.dataset.build) C.build(state, b.dataset.build);
  if (b.dataset.zone) C.explore(state, b.dataset.zone);
  if (b.id === 'save') { localStorage.setItem(KEY, C.serialize(state)); $('msg').textContent = '已存档 ' + new Date().toLocaleTimeString(); }
  if (b.id === 'reset' && confirm('确定重置存档？')) { localStorage.removeItem(KEY); state = C.newState(); }
  C.claimQuests(state); render();
});
setInterval(function () {
  var now = Date.now(); C.tick(state, (now - last) / 1000); last = now;
  C.claimQuests(state); render();
}, 1000);
setInterval(function () { localStorage.setItem(KEY, C.serialize(state)); }, 10000);
window.addEventListener('beforeunload', function () { localStorage.setItem(KEY, C.serialize(state)); });
render();
