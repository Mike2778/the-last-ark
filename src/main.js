'use strict';
var C = window.ArkCore;
var KEY = 'the-last-ark-save-v10', BACKUP_KEY = KEY + '-backup';
var LEGACY_KEYS = ['the-last-ark-save-v9', 'the-last-ark-save-v8', 'the-last-ark-save-v7'];
/* Load: v10 primary -> v10 backup -> legacy v9/v8/v7 (migrated) -> fresh. */
/* localStorage can throw (Safari private mode / quota / disabled
   cookies); the game must still boot and play in-memory. */
var store = {
  get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  remove: function (k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
};
var recovered = C.recoverSave(store.get(KEY), store.get(BACKUP_KEY));
var state = recovered.state;
if (recovered.source === 'new') {
  for (var i = 0; i < LEGACY_KEYS.length; i++) {
    var legacy = C.parseSave(store.get(LEGACY_KEYS[i]));
    if (legacy.ok) { state = legacy.state; break; }
  }
}
function persist() {
  var prev = store.get(KEY);
  if (prev && C.parseSave(prev).ok) store.set(BACKUP_KEY, prev);
  return store.set(KEY, C.serialize(state));
}
var tab = 'build', last = Date.now(), lastPanelHtml = '', lastCrisisHtml = '', selectedZone = null;
var $ = function (id) { return document.getElementById(id); };
function fmt(n) {
  n = Math.floor(n);
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿';
  if (n >= 10000) return (n / 10000).toFixed(1) + '万';
  return n.toLocaleString();
}
function costText(c) { return Object.keys(c).map(function (k) { return k + ' ' + fmt(c[k]); }).join(' · ') || '免费'; }
function lockText(a) {
  if (a.ok) return '';
  if (a.reason === 'locked') return '🔒 未解锁';
  if (a.reason === 'unaffordable') return '资源不足';
  if (a.reason === 'completed' || a.reason === 'repaired' || a.reason === 'researched') return '已完成';
  if (a.reason === 'cooldown') return '冷却中';
  if (a.reason === 'max-count') return '已建造';
  if (a.reason === 'won') return '已通关';
  return a.reason;
}
function energyCell() {
  var e = C.energyInfo(state);
  return '<div>⚡ 能源<br><b>' + Math.floor(e.stored) + '/' + Math.floor(e.capacity) + '</b><br>' +
    (e.net >= 0 ? '+' + e.net.toFixed(1) + '/s 正常' : e.net.toFixed(1) + '/s ' + (e.stored > 0 ? '耗储能' : '停产!')) + '</div>';
}
function crisisHtml() {
  var crises = C.crisisStatus(state);
  var html = crises.map(function (c) {
    return '<div class="crisis ' + c.level + '">' + (c.level === 'active' ? '⚠️ ' : '🔔 ') +
      c.text + '<small>恢复：' + c.recovery + '</small></div>';
  }).join('');
  if (!state.won) {
    var harvestReady = (state.buildings.farm || 0) >= 1 &&
      state.playTimeSec >= ((state.crises && state.crises.harvestReadyAt) || 0) &&
      C.energyInfo(state).stored >= 50;
    html += '<div class="crisis-actions">' +
      '<button data-crisis="emergency-harvest"' + (harvestReady ? '' : ' disabled') +
      '>🌾 紧急采收 储能-50→食物+120（冷却5分钟）</button>' +
      '<button data-crisis="load-shed">' + (state.loadShed ? '💡 关闭限电模式' : '🔌 开启限电模式') + '</button></div>';
  }
  return html;
}
/* Pixel map: 8x5 grid from balance zone map{x,y,icon,terrain}.
   Explored = lit + check, available = pulsing, locked = dim lock. */
function mapHtml() {
  var cells = {};
  C.ZONES.forEach(function (z) { if (z.map) cells[z.map.x + ',' + z.map.y] = z; });
  var html = '<div class="map" role="img" aria-label="星球像素地图">';
  for (var y = 0; y < 5; y++) for (var x = 0; x < 8; x++) {
    var z = cells[x + ',' + y];
    if (!z) { html += '<div class="cell empty"></div>'; continue; }
    var a = C.zoneAvailable(state, z.id);
    var done = state.explored[z.id] > 0;
    var cls = 'cell terrain-' + (z.map.terrain || 'plain') + (done ? ' done' : a.ok ? ' open' : ' locked');
    /* Map cells only select/inspect (1.0.1): tapping a cell must not
       spend thousands of food by accident; exploring is the explicit
       card button below. */
    html += '<button class="' + cls + (selectedZone === z.id ? ' selected' : '') +
      '" data-map-zone="' + z.id + '" aria-label="' + z.name + '"' +
      ' title="' + z.name + '">' + z.map.icon + '<small>' + (done ? '✓' : a.ok ? '!' : '🔒') + '</small></button>';
  }
  var exploredCount = C.ZONES.filter(function (z) { return state.explored[z.id] > 0; }).length;
  var sel = C.ZONES.filter(function (z) { return z.id === selectedZone; })[0];
  var note = sel ? sel.map.icon + ' ' + sel.name + '：' + (sel.desc || '') +
      '（消耗 ' + costText(C.zoneCost(state, sel)) + ' · 奖励 ' + costText(sel.reward) +
      (state.explored[sel.id] ? ' · 已探索 ×' + state.explored[sel.id] : '') +
      '）点下方卡片按钮出发探索'
    : '点亮的格子是去过的地方，闪烁的可以出发；点格子查看区域';
  return html + '</div><p class="map-note">已探索 ' + exploredCount + '/' + C.ZONES.length +
    ' 个区域 · ' + note + '</p>';
}
var MOD_LABELS = { farmRate: '农场产量', minerRate: '采矿产量', allRate: '全部产量',
  solarProduction: '太阳能出力', consumption: '设施耗能', foodUse: '食物消耗',
  exploreFoodDiscount: '探索食物消耗', scavenge: '搜刮收益', dataRate: '数据产量' };
function choiceEffectText(choice) {
  var eff = choice.effect || {}, parts = [];
  for (var k in eff.resources || {})
    parts.push(k + ' ' + (eff.resources[k] > 0 ? '+' : '') + fmt(eff.resources[k]));
  if (eff.crew) parts.push('船员 +' + eff.crew);
  var mod = eff.flag && C.STORY_MODS[eff.flag];
  if (mod) for (var m in mod)
    parts.push('长期：' + (MOD_LABELS[m] || m) + ' ×' + mod[m]);
  return parts.length ? parts.join(' · ') : '无即时资源变化';
}
function storyHtml() {
  var html = '';
  var available = C.storyAvailable(state);
  if (available.length) html += '<h2>📡 新通讯 / 待抉择</h2>';
  available.forEach(function (ch) {
    html += '<div class="card story"><div><b>' + ch.title + '</b> · ' + ch.speaker +
      '<small>' + ch.text + '</small></div></div>';
    ch.choices.forEach(function (choice) {
      var afford = C.canAfford(state, C.choiceCost(choice));
      html += '<div class="card"><div>' + choice.label +
        '<small>' + choiceEffectText(choice) + (afford ? '' : ' · 资源不足') + '</small></div>' +
        '<button data-story="' + ch.id + '" data-choice="' + choice.id + '"' +
        (afford && !state.won ? '' : ' disabled') + '>选择</button></div>';
    });
  });
  var decided = C.STORY.filter(function (ch) { return state.story && state.story[ch.id]; });
  if (decided.length) {
    html += '<h2>📖 已做出的抉择</h2>';
    decided.forEach(function (ch) {
      var choice = ch.choices.filter(function (x) { return x.id === state.story[ch.id]; })[0];
      html += '<div class="card"><div>✅ ' + ch.title + '<small>' +
        (choice ? choice.label : state.story[ch.id]) + '</small></div></div>';
    });
  }
  var logs = C.logsUnlocked(state);
  html += '<h2>🗂️ 探索日志（' + logs.length + '/' + C.LOGS.length + '）</h2>';
  if (!logs.length) html += '<div class="card"><div>探索区域后解锁日志，揭示星球秘密。</div></div>';
  logs.forEach(function (l) {
    html += '<div class="card"><div>📄 ' + l.title + '<small>' + l.text + '</small></div></div>';
  });
  return html;
}
function render() {
  var r = C.rates(state);
  $('res').innerHTML =
    '<div>🔩 废料<br><b>' + fmt(state.resources.scrap) + '</b><br>+' + r.scrap.toFixed(1) + '/s</div>' +
    '<div>🥫 食物<br><b>' + fmt(state.resources.food) + '</b><br>+' + r.food.toFixed(1) + '/s</div>' +
    '<div>💾 数据<br><b>' + fmt(state.resources.data) + '</b><br>+' + r.data.toFixed(1) + '/s</div>' +
    energyCell();
  var ch = crisisHtml();
  if (ch !== lastCrisisHtml) { $('crisis').innerHTML = ch; lastCrisisHtml = ch; }
  var storyPending = C.storyAvailable(state).length;
  $('stage').textContent = '阶段 ' + C.currentStage(state) + '/5 · 船员 ' + state.crew +
    (storyPending ? ' · 📡 ' + storyPending + ' 条待抉择通讯（故事页）' : '') +
    (state.lastEvent ? ' · ' + state.lastEvent.text : '');
  $('scavenge').disabled = !!state.won;
  var html = '';
  if (state.won) {
    var mins = Math.floor((state.wonAt || state.playTimeSec) / 60);
    html += '<div class="card victory"><div>🎉 方舟启航！Demo 1.0.1 通关' +
      '<small>用时约 ' + Math.floor(mins / 60) + ' 小时 ' + (mins % 60) + ' 分 · 船员 ' + state.crew +
      ' · 故事抉择 ' + Object.keys(state.story || {}).length + '/' + C.STORY.length +
      ' · 日志 ' + C.logsUnlocked(state).length + '/' + C.LOGS.length +
      '<br>通关后为只读观星模式，可重置存档重玩不同路线。</small></div></div>';
  }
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
  if (tab === 'explore') {
    html += mapHtml();
    C.ZONES.forEach(function (z) {
      var a = C.zoneAvailable(state, z.id);
      html += '<div class="card"><div>' + (z.map ? z.map.icon + ' ' : '') + z.name +
        (state.explored[z.id] ? ' ×' + state.explored[z.id] : '') +
        '<small>' + (z.desc || '') + '</small>' +
        '<small>危险 ' + '⚠️'.repeat(z.danger || 0) + (z.danger ? '' : '无') +
        ' · 路线 ' + (z.route || '-') + ' · 消耗 ' + costText(C.zoneCost(state, z)) +
        ' · 奖励 ' + costText(z.reward) +
        (z.repeatable ? ' · 可重复（收益递减）' : '') +
        (a.ok ? '' : ' · ' + lockText(a)) + '</small></div>' +
        '<button data-zone="' + z.id + '"' + (a.ok ? '' : ' disabled') + '>' +
        (a.ok ? '探索' : lockText(a)) + '</button></div>';
    });
  }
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
  if (tab === 'story') html += storyHtml();
  /* Anti-flicker: only touch the DOM when the panel actually changed. */
  if (html !== lastPanelHtml) { $('panel').innerHTML = html; lastPanelHtml = html; }
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.id === 'scavenge') C.scavenge(state);
  if (b.dataset.tab) { tab = b.dataset.tab; document.querySelectorAll('#tabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); }
  if (b.dataset.build) C.build(state, b.dataset.build);
  if (b.dataset.repair) C.repairFault(state, b.dataset.repair);
  if (b.dataset.mapZone) selectedZone = b.dataset.mapZone;
  if (b.dataset.zone) { C.explore(state, b.dataset.zone); if (state.lastEvent) $('msg').textContent = state.lastEvent.text; }
  if (b.dataset.tech) C.research(state, b.dataset.tech);
  if (b.dataset.ark) C.repairArk(state, b.dataset.ark);
  if (b.dataset.story) {
    var r = C.chooseStory(state, b.dataset.story, b.dataset.choice);
    $('msg').textContent = r.ok ? '抉择已记录，故事继续…' : '无法选择：' + r.reason;
  }
  if (b.dataset.crisis) {
    var cr = C.crisisAction(state, b.dataset.crisis);
    $('msg').textContent = cr.ok ? '危机应对已执行' : cr.reason === 'cooldown' ? '紧急采收冷却中，还需约 ' + cr.readyInSec + ' 秒' : '无法执行：' + cr.reason;
  }
  if (b.id === 'save') { $('msg').textContent = persist() ? '已存档 ' + new Date().toLocaleTimeString() : '存档失败：浏览器存储不可用'; }
  if (b.id === 'reset' && confirm('确定重置存档？')) {
    [KEY, BACKUP_KEY].concat(LEGACY_KEYS).forEach(function (k) { store.remove(k); });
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
document.addEventListener('visibilitychange', function () { if (document.hidden) persist(); });
render();
