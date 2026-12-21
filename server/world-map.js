'use strict';
/* Demo 1.4-A forest world map — the UNIQUE map definition module
   (plan §1.1/§3). UMD pure data + pure functions, no Node APIs:
   the server require()s it for authoritative collision/discovery,
   the browser loads the exact same bytes via the /world-map.js
   static route for rendering + prediction. Never copy this
   definition into client code.
   Layout: 48x36 tiles. The Demo 1.2/1.3 base (facilities, spawns,
   roads) is preserved verbatim in the south-west so existing
   facility interaction keeps working; the fluorescent forest,
   resource nodes, checkpoints and zones extend east/north. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArkWorldMap = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var TILE = 32, W = 48, H = 36;
  var PIXEL_W = W * TILE, PIXEL_H = H * TILE;
  var PLAYER_RADIUS = 11, SPEED = 132;
  var INTERACT_RANGE = 58;
  var DISCOVER_RANGE = 96;   // marker/checkpoint discovery radius (px)
  var MAP_ID = 'fluorescent-forest-v1';

  var FACILITIES = [
    { id: 'ark', name: '方舟主体', tx: 10, ty: 1, tw: 6, th: 4, kind: 'ark' },
    { id: 'solar', name: '太阳能板阵列', tx: 2, ty: 3, tw: 4, th: 3, kind: 'solar' },
    { id: 'warehouse', name: '资源仓库', tx: 20, ty: 3, tw: 4, th: 3, kind: 'warehouse' },
    { id: 'miner', name: '采矿设备', tx: 3, ty: 12, tw: 3, th: 3, kind: 'miner' },
    { id: 'lab', name: '研究设施', tx: 20, ty: 12, tw: 4, th: 3, kind: 'lab' },
  ];
  var BASE_OBSTACLES = [
    [1, 1], [7, 2], [18, 1], [24, 7], [1, 10], [7, 10], [18, 10],
    [24, 15], [8, 15], [16, 15], [1, 15], [17, 4], [8, 4],
  ];
  /* Forest trees/rocks: deterministic pseudo-random placement in the
     forest region only (tx>=27 or ty>=19), kept off the east road
     (ty 8-9), the south road (tx 12-13) and clearings around every
     point of interest, so all POIs stay reachable on foot. */
  var CLEARINGS = [
    [30, 8], [36, 12], [42, 6], [33, 22], [40, 26], [44, 30],
    [14, 24], [24, 30], [38, 17], [28, 30], [45, 14], [20, 21],
  ];
  function hash(x, y) {
    var h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
  }
  function nearClearing(tx, ty) {
    for (var i = 0; i < CLEARINGS.length; i++) {
      if (Math.abs(tx - CLEARINGS[i][0]) <= 2 &&
          Math.abs(ty - CLEARINGS[i][1]) <= 2) return true;
    }
    return false;
  }
  var TREES = [];
  for (var ty = 1; ty < H - 1; ty++) for (var tx = 1; tx < W - 1; tx++) {
    var forest = tx >= 27 || ty >= 19;
    if (!forest) continue;
    if (ty === 8 || ty === 9) continue;              // east road
    if (tx === 12 || tx === 13) continue;            // south road
    if (nearClearing(tx, ty)) continue;
    if (hash(tx, ty) < 0.16) TREES.push([tx, ty]);
  }
  var OBSTACLES = BASE_OBSTACLES.concat(TREES).map(function (t) {
    return { tx: t[0], ty: t[1], tw: 1, th: 1 };
  });

  var SPAWNS = [
    { x: 11.5 * TILE, y: 7.2 * TILE },
    { x: 14.5 * TILE, y: 7.2 * TILE },
  ];

  /* Points of interest. kind: checkpoint | resource | zone.
     Resource nodes / enemy zones / consoles are placeholders in
     1.4-A (discoverable markers only; gathering is 1.4-D, enemies
     1.4-B, consoles 1.4-E) — labelled as such, never settled. */
  var CHECKPOINTS = [
    { id: 'medical-bay', name: '基地医疗舱', kind: 'checkpoint',
      x: 13 * TILE, y: 6 * TILE },
    { id: 'ruin-safe-room', name: '遗迹安全室', kind: 'checkpoint',
      x: 40 * TILE, y: 26 * TILE },
  ];
  var RESOURCE_NODES = [
    { id: 'bio-1', name: '生物材料点', kind: 'resource', resource: 'bio',
      x: 30 * TILE, y: 8 * TILE },
    { id: 'bio-2', name: '生物材料点', kind: 'resource', resource: 'bio',
      x: 14 * TILE, y: 24 * TILE },
    { id: 'crystal-1', name: '晶体簇', kind: 'resource', resource: 'crystal',
      x: 36 * TILE, y: 12 * TILE },
    { id: 'crystal-2', name: '晶体簇', kind: 'resource', resource: 'crystal',
      x: 28 * TILE, y: 30 * TILE },
  ];
  var ZONES = [
    { id: 'predator-ground', name: '掠食虫活动区（占位）', kind: 'zone',
      x: 33 * TILE, y: 22 * TILE },
    { id: 'spitter-nest', name: '喷吐者巢穴（占位）', kind: 'zone',
      x: 42 * TILE, y: 6 * TILE },
    { id: 'boss-grove', name: '森林守卫领地（占位）', kind: 'zone',
      x: 44 * TILE, y: 30 * TILE },
    { id: 'console-west', name: '西控制台（占位）', kind: 'zone',
      x: 20 * TILE, y: 21 * TILE },
    { id: 'console-east', name: '东控制台（占位）', kind: 'zone',
      x: 38 * TILE, y: 17 * TILE },
  ];
  var POINTS = CHECKPOINTS.concat(RESOURCE_NODES, ZONES);
  function pointById(id) {
    for (var i = 0; i < POINTS.length; i++) {
      if (POINTS[i].id === id) return POINTS[i];
    }
    return null;
  }

  function rectPx(r) {
    return { x: r.tx * TILE, y: r.ty * TILE, w: r.tw * TILE, h: r.th * TILE };
  }
  var COLLIDERS = FACILITIES.concat(OBSTACLES).map(rectPx);
  function isRoad(tx, ty) {
    if (tx === 12 || tx === 13) return ty >= 5 && ty < H - 1;
    if (ty === 8 || ty === 9) return tx >= 2 && tx < W - 1;
    if (ty === 6 && tx >= 4 && tx <= 21) return true;
    if ((ty === 10 || ty === 11) && (tx === 4 || tx === 21)) return true;
    return false;
  }
  function isForest(tx, ty) { return tx >= 27 || ty >= 19; }
  function circleHitsRect(x, y, r, rect) {
    var cx = Math.max(rect.x, Math.min(x, rect.x + rect.w));
    var cy = Math.max(rect.y, Math.min(y, rect.y + rect.h));
    var dx = x - cx, dy = y - cy;
    return dx * dx + dy * dy < r * r;
  }
  function collides(x, y, r) {
    r = r || PLAYER_RADIUS;
    if (x < r + 4 || y < r + 4 || x > PIXEL_W - r - 4 || y > PIXEL_H - r - 4) return true;
    for (var i = 0; i < COLLIDERS.length; i++) {
      if (circleHitsRect(x, y, r, COLLIDERS[i])) return true;
    }
    return false;
  }
  function moveWithCollision(x, y, dx, dy) {
    var nx = x + dx, ny = y + dy;
    if (!collides(nx, y)) x = nx;
    if (!collides(x, ny)) y = ny;
    return { x: x, y: y };
  }
  function distToRect(x, y, rect) {
    var cx = Math.max(rect.x, Math.min(x, rect.x + rect.w));
    var cy = Math.max(rect.y, Math.min(y, rect.y + rect.h));
    return Math.hypot(x - cx, y - cy);
  }
  function facilityById(id) {
    for (var i = 0; i < FACILITIES.length; i++) {
      if (FACILITIES[i].id === id) return FACILITIES[i];
    }
    return null;
  }
  function facilityNear(x, y) {
    var best = null, bestD = Infinity;
    FACILITIES.forEach(function (f) {
      var d = distToRect(x, y, rectPx(f));
      if (d < bestD) { bestD = d; best = f; }
    });
    return bestD <= INTERACT_RANGE ? best : null;
  }
  function nearFacility(x, y, id) {
    var f = facilityById(id);
    return !!f && distToRect(x, y, rectPx(f)) <= INTERACT_RANGE;
  }
  return {
    MAP_ID: MAP_ID, TILE: TILE, W: W, H: H,
    PIXEL_W: PIXEL_W, PIXEL_H: PIXEL_H,
    PLAYER_RADIUS: PLAYER_RADIUS, SPEED: SPEED,
    INTERACT_RANGE: INTERACT_RANGE, DISCOVER_RANGE: DISCOVER_RANGE,
    FACILITIES: FACILITIES, OBSTACLES: OBSTACLES, TREES: TREES,
    SPAWNS: SPAWNS, CHECKPOINTS: CHECKPOINTS,
    RESOURCE_NODES: RESOURCE_NODES, ZONES: ZONES, POINTS: POINTS,
    pointById: pointById, rectPx: rectPx, isRoad: isRoad,
    isForest: isForest, collides: collides,
    moveWithCollision: moveWithCollision, facilityById: facilityById,
    facilityNear: facilityNear, nearFacility: nearFacility,
  };
});
