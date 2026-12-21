'use strict';
/* Shared top-down base map (Demo 1.2). Loaded by BOTH the server
   (authoritative collision/interact checks) and the browser client
   (rendering + local prediction), so they can never disagree about
   walls. Pure data + geometry, no economy state: positions and
   resources stay separate systems. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArkSceneMap = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var TILE = 32, W = 26, H = 18;
  var PIXEL_W = W * TILE, PIXEL_H = H * TILE;
  var PLAYER_RADIUS = 11, SPEED = 132; // px per second, server-enforced
  var INTERACT_RANGE = 58; // px from facility rect edge

  // Facility footprints in tiles. All are solid colliders; players
  // interact from the surrounding apron.
  var FACILITIES = [
    { id: 'ark', name: '方舟主体', tx: 10, ty: 1, tw: 6, th: 4, kind: 'ark' },
    { id: 'solar', name: '太阳能板阵列', tx: 2, ty: 3, tw: 4, th: 3, kind: 'solar' },
    { id: 'warehouse', name: '资源仓库', tx: 20, ty: 3, tw: 4, th: 3, kind: 'warehouse' },
    { id: 'miner', name: '采矿设备', tx: 3, ty: 12, tw: 3, th: 3, kind: 'miner' },
    { id: 'lab', name: '研究设施', tx: 20, ty: 12, tw: 4, th: 3, kind: 'lab' },
  ];
  // Rocks / crates / crystals: solid decoration outside the roads.
  var OBSTACLES = [
    [1, 1], [7, 2], [18, 1], [24, 7], [1, 10], [7, 10], [18, 10],
    [24, 15], [8, 15], [16, 15], [1, 15], [17, 4], [8, 4],
  ].map(function (t) { return { tx: t[0], ty: t[1], tw: 1, th: 1 }; });

  var SPAWNS = [
    { x: 11.5 * TILE, y: 7.2 * TILE }, // player A (host)
    { x: 14.5 * TILE, y: 7.2 * TILE }, // player B
  ];

  function rectPx(r) {
    return { x: r.tx * TILE, y: r.ty * TILE, w: r.tw * TILE, h: r.th * TILE };
  }
  var COLLIDERS = FACILITIES.concat(OBSTACLES).map(rectPx);

  function isRoad(tx, ty) {
    if (tx === 12 || tx === 13) return ty >= 5 && ty <= 16;      // main spine
    if (ty === 8 || ty === 9) return tx >= 2 && tx <= 23;        // east-west
    if (ty === 6 && tx >= 4 && tx <= 21) return true;            // facility apron
    if (ty === 11 && (tx === 4 || tx === 21)) return true;       // south spurs
    if (ty === 10 && (tx === 4 || tx === 21)) return true;
    return false;
  }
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
  /* Axis-separated move so players slide along walls. Returns the
     new position; never tunnels at SPEED with dt capped server-side. */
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
    TILE: TILE, W: W, H: H, PIXEL_W: PIXEL_W, PIXEL_H: PIXEL_H,
    PLAYER_RADIUS: PLAYER_RADIUS, SPEED: SPEED, INTERACT_RANGE: INTERACT_RANGE,
    FACILITIES: FACILITIES, OBSTACLES: OBSTACLES, SPAWNS: SPAWNS,
    rectPx: rectPx, isRoad: isRoad, collides: collides,
    moveWithCollision: moveWithCollision, facilityById: facilityById,
    facilityNear: facilityNear, nearFacility: nearFacility,
  };
});
