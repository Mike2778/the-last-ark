'use strict';
/* Demo 1.4-B combat balance — UNIQUE numeric definition (plan §3/§4.2).
   UMD pure data, no Node APIs: server require()s it for authoritative
   settlement; browser loads the exact same bytes via /world-balance.js
   for display only. Never copy these numbers into client code. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArkWorldBalance = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var ENEMIES = {
    predator: { type: 'predator', name: '掠食虫', hp: 40, speed: 96,
      aggroRange: 224, radius: 12, attackRange: 40, windupSec: 0.4,
      damage: 8, cooldownSec: 1.0, hurtSec: 0.25, ranged: false },
    armored: { type: 'armored', name: '装甲兽', hp: 180, speed: 44,
      aggroRange: 192, radius: 20, attackRange: 52, windupSec: 0.8,
      damage: 18, cooldownSec: 1.8, hurtSec: 0.1, ranged: false,
      frontArcDeg: 60, frontDamageFactor: 0.35, turnRateDegSec: 90 },
    spore: { type: 'spore', name: '孢子飞行体', hp: 55, speed: 64,
      aggroRange: 288, radius: 12, attackRange: 240, windupSec: 0.4,
      damage: 7, cooldownSec: 2.2, hurtSec: 0.25, ranged: true,
      keepMin: 144, keepMax: 240, projectileSpeed: 180,
      projectileTtlSec: 2.5, projectileRadius: 5 },
  };
  var WEAPONS = {
    pistol: { id: 'pistol', name: '能量手枪', lockRange: 320,
      cooldownSec: 0.35, damage: 12, initialAmmo: 60, maxAmmo: 240 },
    rifle: { id: 'rifle', name: '脉冲步枪', lockRange: 288,
      cooldownSec: 0.12, damage: 6, initialAmmo: 180, maxAmmo: 720 },
  };
  var DROPS = [
    { itemType: 'organic-material', weight: 45, amount: 1 },
    { itemType: 'crystal', weight: 25, amount: 1 },
    { itemType: 'ammo', weight: 30, amount: 12 },
  ];
  return {
    ENEMIES: ENEMIES, WEAPONS: WEAPONS, DROPS: DROPS,
    MAX_ENEMIES: 12, MAX_PROJECTILES: 32, MAX_DROPS: 32,
    RESPAWN_SEC: 60, CORPSE_SEC: 5, DETECT_SEC: 0.3,
    LOSE_SIGHT_SEC: 3, DEAGGRO_FACTOR: 1.6, TARGET_SWITCH_SEC: 1,
    SWITCH_COMMON_COOLDOWN_SEC: 0.3, SHOT_RECORD_KEEP: 128,
    PLAYER_HP: 100,
  };
});
