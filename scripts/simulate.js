'use strict';
/* Balance simulation: greedy bots play the real core logic in 5s steps.
   Not a proof of human playtime — an estimate under stated assumptions:
   - bot acts instantly when something is affordable (human is slower)
   - manual scavenging: `clicksPerSec` only while scrap < 200 (early game)
   - bot repairs faults, explores, researches cheapest-first, repairs ark
     stages as soon as unlocked+affordable, keeps energy net >= 0. */
const C = require('../src/game-core.js');

function simulate(opts) {
  const o = Object.assign({ clicksPerSec: 0.5, minerBias: 1, labBias: 1, maxHours: 12, seed: 42 }, opts || {});
  const s = C.newState(0);
  s.rngState = o.seed >>> 0;
  const dt = 5;
  const stageAt = {};
  let clicks = 0;
  for (let t = 0; t <= o.maxHours * 3600; t += dt) {
    C.tick(s, dt);
    C.claimQuests(s);
    const outage = C.energyInfo(s).net < 0 && s.energy.stored <= 0;
    if ((s.resources.scrap < 200 || outage) && o.clicksPerSec > 0) {
      const n = o.clicksPerSec * dt;
      for (let i = 0; i < n; i++) { C.scavenge(s); clicks++; }
    }
    // repair faults first (cheap, restores production)
    for (const id in s.faults) while (s.faults[id] > 0 && C.repairFault(s, id)) { /* drain */ }
    // explore anything available (cheapest food first), skip repeatable spam
    for (const z of C.ZONES) {
      if (z.repeatable) continue;
      if (C.zoneAvailable(s, z.id, t * 1000).ok) C.explore(s, z.id, t * 1000);
    }
    C.claimQuests(s);
    // research cheapest available tech
    let researched = true;
    while (researched) {
      researched = false;
      const avail = C.TECHS.filter((x) => C.researchAvailable(s, x.id).ok)
        .sort((a, b) => (a.cost.data || 0) - (b.cost.data || 0));
      if (avail.length && C.research(s, avail[0].id)) researched = true;
    }
    // ark stages as soon as possible
    for (const a of C.ARK_STAGES) if (C.arkAvailable(s, a.id).ok) C.repairArk(s, a.id);
    C.claimQuests(s);
    // build: keep energy non-negative, then grow production by bias
    let built = true, guard = 0;
    while (built && guard++ < 50) {
      built = false;
      const e = C.energyInfo(s);
      const want = [];
      if (e.net < 2) want.push('solar');
      // target ratios scaled by current miner count
      const miners = s.buildings.miner, labs = s.buildings.lab, farms = s.buildings.farm;
      if (farms < Math.max(1, miners / 6)) want.push('farm');
      if (labs < Math.max(1, miners / 2 * o.labBias)) want.push('lab');
      want.push('miner');
      if (o.minerBias > 1 && miners % 3 === 0) want.unshift('miner');
      if (e.net < 1) want.splice(0, want.length, 'solar'); // sensible player: never build into deficit
      for (const id of want) {
        // reserve scrap for next ark stage once late-game
        if (C.buildAvailable(s, id).ok) { C.build(s, id); built = true; break; }
      }
      if (!built && C.buildAvailable(s, 'battery').ok && s.buildings.battery < 2) {
        C.build(s, 'battery'); built = true;
      }
    }
    C.claimQuests(s);
    const stage = C.currentStage(s);
    if (!stageAt[stage]) stageAt[stage] = t;
    if (C.buildAvailable(s, 'engine').ok) {
      C.build(s, 'engine');
      return { won: s.won, seconds: t, hours: +(t / 3600).toFixed(2), clicks,
        buildings: { ...s.buildings }, tech: Object.keys(s.tech).length,
        stageAt, resources: { ...s.resources } };
    }
    if (s.won) return { won: true, seconds: t, hours: +(t / 3600).toFixed(2), clicks, stageAt };
  }
  return { won: false, seconds: o.maxHours * 3600, hours: o.maxHours, clicks,
    buildings: { ...s.buildings }, tech: Object.keys(s.tech).length,
    ark: { ...s.ark }, quests: Object.keys(s.questsDone).length, stageAt,
    resources: { ...s.resources }, explored: { ...s.explored } };
}

if (require.main === module) {
  const runs = [
    ['balanced (0.5 click/s early)', {}],
    ['no-click', { clicksPerSec: 0 }],
    ['miner-rush', { minerBias: 2, labBias: 0.6 }],
    ['lab-rush', { labBias: 1.8 }],
    ['seed-7', { seed: 7 }],
    ['seed-99', { seed: 99 }],
  ];
  for (const [name, opts] of runs) {
    const r = simulate(opts);
    console.log(name, JSON.stringify(r));
  }
}
module.exports = { simulate };
