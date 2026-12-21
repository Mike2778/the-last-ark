'use strict';
/* Balance simulation: greedy bots play the real core logic in 5s steps.
   Not a proof of human playtime — an estimate under stated assumptions:
   - bot acts instantly when something is affordable (human is slower)
   - manual scavenging: `clicksPerSec` only while scrap < 200 (early game);
     fractional clicks accumulate across steps (Demo 1.0 fix: 0.5/s over
     5s steps alternates 2/3 clicks, it is NOT rounded up to 3 every step)
   - bot repairs faults, explores, answers story chapters (first affordable
     choice, or last with storyChoice:'last'), researches cheapest-first
     (branch-biased with `route`), repairs ark stages as soon as possible,
     keeps energy net >= 0. */
const C = require('../src/game-core.js');

/* Fractional-click accumulator: returns whole clicks for this step and the
   carried remainder. Exported for regression tests. */
function clickPlan(clicksPerSec, dtSec, carry) {
  const total = (carry || 0) + clicksPerSec * dtSec;
  const clicks = Math.floor(total);
  return { clicks, carry: total - clicks };
}

function simulate(opts) {
  const o = Object.assign({ clicksPerSec: 0.5, minerBias: 1, labBias: 1,
    maxHours: 12, seed: 42, route: null, storyChoice: 'first' }, opts || {});
  const s = C.newState(0);
  s.rngState = o.seed >>> 0;
  const dt = 5;
  const stageAt = {};
  let clicks = 0, clickCarry = 0;
  for (let t = 0; t <= o.maxHours * 3600; t += dt) {
    C.tick(s, dt);
    C.claimQuests(s);
    const outage = C.energyInfo(s).net < 0 && s.energy.stored <= 0;
    if ((s.resources.scrap < 200 || outage) && o.clicksPerSec > 0) {
      const plan = clickPlan(o.clicksPerSec, dt, clickCarry);
      clickCarry = plan.carry;
      for (let i = 0; i < plan.clicks; i++) { C.scavenge(s); clicks++; }
    } else {
      clickCarry = 0; // not clicking: no fractional debt builds up
    }
    // answer story chapters as they unlock
    for (const ch of C.storyAvailable(s)) {
      const choices = o.storyChoice === 'last' ? [...ch.choices].reverse() : ch.choices;
      for (const choice of choices) {
        if (C.chooseStory(s, ch.id, choice.id).ok) break;
      }
    }
    // repair faults first (cheap, restores production)
    for (const id in s.faults) while (s.faults[id] > 0 && C.repairFault(s, id)) { /* drain */ }
    // explore: one-time zones whenever available; repeatable zones only
    // until their quest targets are met (wasteland x3, desert x2)
    for (const z of C.ZONES) {
      if (z.repeatable) {
        const target = z.id === 'wasteland' ? 3 : z.id === 'desert' ? 2 : 0;
        if ((s.explored[z.id] || 0) >= target) continue;
      }
      if (C.zoneAvailable(s, z.id, t * 1000).ok) C.explore(s, z.id, t * 1000);
    }
    C.claimQuests(s);
    // research cheapest available tech (route bias: preferred branch first)
    let researched = true;
    while (researched) {
      researched = false;
      const avail = C.TECHS.filter((x) => C.researchAvailable(s, x.id).ok)
        .sort((a, b) => {
          const pa = o.route && a.branch === o.route ? 0 : 1;
          const pb = o.route && b.branch === o.route ? 0 : 1;
          return pa - pb || (a.cost.data || 0) - (b.cost.data || 0);
        });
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
      const miners = s.buildings.miner, labs = s.buildings.lab, farms = s.buildings.farm;
      if (farms < Math.max(1, miners / 6)) want.push('farm');
      if (labs < Math.max(1, miners / 2 * o.labBias)) want.push('lab');
      if (s.buildings.solar >= 3 && s.buildings.battery < 1) want.push('battery');
      want.push('miner');
      if (o.minerBias > 1 && miners % 3 === 0) want.unshift('miner');
      if (e.net < 1) want.splice(0, want.length, 'solar'); // sensible player: never build into deficit
      for (const id of want) {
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
        techList: Object.keys(s.tech), story: Object.keys(s.story).length,
        storyChoices: { ...s.story }, crew: s.crew,
        exploredZones: Object.keys(s.explored).length,
        exploreTotal: Object.values(s.explored).reduce((a, b) => a + b, 0),
        questsDone: Object.keys(s.questsDone).length,
        arkStages: Object.keys(s.ark).length,
        stageAt, resources: { ...s.resources } };
    }
    if (s.won) return { won: true, seconds: t, hours: +(t / 3600).toFixed(2), clicks, stageAt };
  }
  return { won: false, seconds: o.maxHours * 3600, hours: o.maxHours, clicks,
    buildings: { ...s.buildings }, tech: Object.keys(s.tech).length,
    ark: { ...s.ark }, quests: Object.keys(s.questsDone).length, stageAt,
    story: Object.keys(s.story).length,
    resources: { ...s.resources }, explored: { ...s.explored } };
}

if (require.main === module) {
  const runs = [
    ['balanced (0.5 click/s early)', {}],
    ['no-click', { clicksPerSec: 0 }],
    ['slow-click 0.2/s', { clicksPerSec: 0.2 }],
    ['fast-click 2/s', { clicksPerSec: 2 }],
    ['miner-rush', { minerBias: 2, labBias: 0.6 }],
    ['lab-rush', { labBias: 1.8 }],
    ['route-survival', { route: 'survival' }],
    ['route-industrial', { route: 'industrial' }],
    ['route-energy', { route: 'energy' }],
    ['story-last-choice', { storyChoice: 'last' }],
    ['seed-7', { seed: 7 }],
    ['seed-99', { seed: 99 }],
    ['seed-1234', { seed: 1234 }],
  ];
  for (const [name, opts] of runs) {
    const r = simulate(opts);
    console.log(name, JSON.stringify(r));
  }
}
module.exports = { simulate, clickPlan };
