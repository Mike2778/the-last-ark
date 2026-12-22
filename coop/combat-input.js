'use strict';
/* Demo 1.4-B combat input (plan §3): fire (hold), switch target,
   switch weapon. Sends intents only — shotSeq + weaponId, never
   target/coordinates/damage. shotSeq discipline (plan §6.2):
   one pending shot at a time; temporary rejections retry the SAME
   seq; success/duplicate advances; stale/gap re-aligns to the
   server lastShotSeq. */
(function () {
  var sendFn = null, getWorld = null, getMyId = null;
  var pendingSeq = null, pendingAt = 0, holdTimer = null;
  function me() {
    var w = getWorld && getWorld();
    return w && getMyId && w.players[getMyId()];
  }
  function nextSeq() {
    var m = me();
    return (m ? m.lastShotSeq || 0 : 0) + 1;
  }
  function fireOnce() {
    var m = me();
    if (!m || m.dead || !sendFn) return;
    var now = Date.now();
    if (pendingSeq != null && now - pendingAt < 600) return;
    if (pendingSeq == null) pendingSeq = nextSeq();
    pendingAt = now;
    sendFn({ type: 'fire', shotSeq: pendingSeq, weaponId: m.weaponId });
  }
  function onFireResult(result) {
    if (!result) return;
    if (result.ok) { pendingSeq = null; return; }
    if (result.reason === 'stale-shot-seq' ||
        result.reason === 'shot-seq-gap') {
      pendingSeq = (result.lastShotSeq || 0) + 1;
      return;
    }
    // Temporary rejection (cooldown/no-target/no-ammo/...): keep
    // pendingSeq so the retry reuses the same number.
    pendingAt = 0;
  }
  function startHold() {
    fireOnce();
    if (!holdTimer) holdTimer = setInterval(fireOnce, 140);
  }
  function stopHold() {
    if (holdTimer) { clearInterval(holdTimer); holdTimer = null; }
  }
  window.ArkCombatInput = {
    init: function (opts) {
      sendFn = opts.send; getWorld = opts.getWorld; getMyId = opts.getMyId;
      var fire = document.getElementById('fireBtn');
      if (fire) {
        fire.addEventListener('pointerdown', function (e) {
          e.preventDefault(); startHold();
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
          fire.addEventListener(ev, stopHold);
        });
      }
      var sw = document.getElementById('switchTargetBtn');
      if (sw) sw.addEventListener('click', function () {
        if (sendFn) sendFn({ type: 'switchTarget' });
      });
      var wp = document.getElementById('switchWeaponBtn');
      if (wp) wp.addEventListener('click', function () {
        var m = me();
        if (m && sendFn) {
          sendFn({ type: 'switchWeapon',
            weaponId: m.weaponId === 'pistol' ? 'rifle' : 'pistol' });
        }
      });
      window.addEventListener('keydown', function (e) {
        if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
        if (e.code === 'Space' || e.code === 'KeyJ') {
          e.preventDefault(); if (!e.repeat) startHold();
        } else if (e.code === 'KeyQ') {
          if (sendFn) sendFn({ type: 'switchTarget' });
        } else if (e.code === 'Digit1' || e.code === 'Digit2') {
          if (sendFn) sendFn({ type: 'switchWeapon',
            weaponId: e.code === 'Digit1' ? 'pistol' : 'rifle' });
        }
      });
      window.addEventListener('keyup', function (e) {
        if (e.code === 'Space' || e.code === 'KeyJ') stopHold();
      });
      window.addEventListener('blur', stopHold);
    },
    onFireResult: onFireResult,
    fireOnce: fireOnce,
    _pending: function () { return pendingSeq; },
  };
})();
