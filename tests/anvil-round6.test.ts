/** Round 6 (docs/04 §8.2): the fixes that have no older test file of their own. F1, F4 and F5 are in quench-depth.test.ts, F2 in temper-pace.test.ts. */
import { describe, expect, it } from 'vitest';
import { burnPointK, coolingBandK, STEELS, TEMP_K } from '../src/contracts/constants';
import { restingBellows, stepBellows } from '../src/game/bellows';
import { heatTier, TIER_HOLD_K, type HeatTier } from '../src/game/guidance';
import {
  LEAVE_IN_EVEN_REMARK, LEAVE_IN_REMARK, LIFTED_ABOVE_MS_REMARK, LIFTED_GLOWING_REMARK, LIFTED_HARDENING_REMARK, quenchEntry,
  STILL_HARDENING_REMARK, TO_COME_HRC,
} from '../src/game/quench';
import { steelPoints } from '../src/core/stations/roam';
import { leansTo } from '../src/game/stations/roam';
import { HEARTH, PLATE } from '../src/world/layout';
import { PLATE_VIEW } from '../src/world/quench';
import { settledHRC } from '../src/sim/phases';
import { SimEngine } from '../src/sim/simCore';
import { rig } from './helpers/anvilRig';
import { bladeSummary, coolIn, lightFire, midHRC, newBar, place, run, soak } from './helpers/heatTreat';

const MILD = STEELS.mild.carbonPct, HIGH = STEELS.highCarbon.carbonPct;

describe('F3: the temper colours are read leaning over the plate', () => {
  const plate = { x: (PLATE.minX + PLATE.maxX) / 2, z: (PLATE.minZ + PLATE.maxZ) / 2 };

  it('the smith leans while they face the plate from beside it, and stands up as they look or walk away', () => {
    const before = { x: plate.x, z: plate.z + 0.9, yaw: 0, pitch: -0.7 };
    expect(leansTo(before, plate.x, plate.z)).toBe(true);
    expect(leansTo({ ...before, yaw: 2 * Math.PI }, plate.x, plate.z)).toBe(true);
    expect(leansTo({ ...before, yaw: 0.8 }, plate.x, plate.z)).toBe(false);
    expect(leansTo({ ...before, z: plate.z + 2 }, plate.x, plate.z)).toBe(false);
  });

  it('from there the bar looks at least twice as wide as it did, and the plate fills the middle of the picture', () => {
    const eyeTo = Math.hypot(0.9, 1.68 - PLATE.baseY);
    expect(PLATE_VIEW.position.distanceTo(PLATE_VIEW.target)).toBeLessThan(eyeTo / 2);
    // Well above the bar, not along it.
    const down = PLATE_VIEW.target.clone().sub(PLATE_VIEW.position).normalize();
    expect(-down.y).toBeGreaterThan(0.75);
    // And under the hood.
    expect(PLATE_VIEW.position.y).toBeLessThan(HEARTH.hoodBottomY - 0.2);
  });
});

describe('F6: clicking the bellows wildly overblows the fire', () => {
  /** The bed after `forS` of clicks `perS` a second, the button down for `duty` of each, from a cold fire or a hot one. */
  function bedAfter(perS: number, duty: number, forS: number, sim = new SimEngine()) {
    const dt = 1 / 60;
    sim.handle({ type: 'ignite' });
    let b = restingBellows, owedS = 0, hottestK = 0;
    for (let t = 0; t < forS; t += dt) {
      b = stepBellows(b, (t * perS) % 1 < duty, dt);
      for (owedS += dt; owedS >= 0.05; owedS -= 0.05) {
        sim.handle({ type: 'airflow', flow01: b.flow01 });
        sim.step();
      }
      hottestK = Math.max(hottestK, sim.hearth.bedK);
    }
    return { sim, bedK: sim.hearth.bedK, hottestK };
  }

  it('from 2 clicks a second up, however long each is held, the fire never gets as hot as a steady rhythm makes it', () => {
    const steady = bedAfter(0.9, 0.1, 90).bedK;
    expect(steady).toBeGreaterThan(1500);
    // Before: 1651 K at 2.5 a second, 1583 K at 6 and 1659 K at 8, over a steady fire's 1544 K.
    for (const perS of [2, 2.5, 4, 6, 8, 10]) for (const duty of [0.1, 0.4, 0.6]) {
      expect(bedAfter(perS, duty, 90).hottestK, `${perS}/s held ${duty}`).toBeLessThan(steady - 60);
    }
  });

  it('a hot fire blown wildly cools within seconds, and left alone it keeps its heat', () => {
    const { sim, bedK } = bedAfter(0.9, 0.1, 90);
    expect(bedAfter(6, 0.4, 20, sim).bedK).toBeLessThan(bedK - 80);
    const left = bedAfter(0.9, 0.1, 90);
    expect(bedAfter(0.001, 0, 20, left.sim).bedK).toBeGreaterThan(left.bedK - 100);
  });

  it('hard pumping, short of wild, still burns both steels', () => {
    expect(bedAfter(1.3, 0.1, 90).bedK).toBeGreaterThan(burnPointK(MILD));
  });
});

describe('F7: the quench says what will happen, not a point on a chart', () => {
  it('no remark names a "hardening point"', () => {
    for (const text of [LEAVE_IN_REMARK, LEAVE_IN_EVEN_REMARK, LIFTED_GLOWING_REMARK, LIFTED_ABOVE_MS_REMARK, LIFTED_HARDENING_REMARK, STILL_HARDENING_REMARK]) {
      expect(text).not.toMatch(/point/);
    }
    // It is not certain: in the oil a bar lifted here most often comes out as hard, as `LIFTED_ABOVE_MS_REMARK` says too.
    for (const text of [LEAVE_IN_REMARK, LEAVE_IN_EVEN_REMARK]) expect(text).toMatch(/leave it in, or it may come out softer/);
  });
});

describe('F9: "Cooling, strike now" is a steady word', () => {
  it('a spot once cooling, or cold, needs real heat before the word goes back', () => {
    for (const c of [MILD, HIGH]) {
      const band = coolingBandK(c), floor = band - 75;
      let tier: HeatTier = 'ok', changes = 0;
      // Falling a kelvin a step, with a blow's 8 K back every fourth: before, eight changes of the word at the edge.
      for (let t = band + 20, k = 0; t > floor - 20; t -= 1, k++) {
        const next: HeatTier = heatTier(t + (k % 4 === 0 ? 8 : 0), c, tier);
        if (next !== tier) changes++;
        tier = next;
      }
      expect(tier).toBe('cold');
      expect(changes).toBe(2);
      expect(heatTier(band + TIER_HOLD_K, c, 'cooling')).toBe('ok');
      expect(heatTier(floor + TIER_HOLD_K, c, 'cold')).toBe('cooling');
    }
  });

  it('on the panel, a surface that hovers at the edge keeps the word, and another spot is read afresh', () => {
    const band = coolingBandK(MILD);
    const r = rig(band + 3);
    r.store.setGuide(null);
    const word = () => r.tick().anvil!.stats.split('   ·   ').at(-1);
    const seen: (string | undefined)[] = [];
    for (let k = 0; k < 12; k++) {
      r.snapshot.surfaceK.fill(band + (k % 2 ? 4 : -2));
      seen.push(word());
    }
    expect(new Set(seen)).toEqual(new Set(['Cooling, strike now']));
    r.snapshot.surfaceK.fill(band + 4);
    r.aim(-100);
    expect(word()).toBe('Workable');
  });
});

describe('F10: a tempered bar dipped again has nothing left to harden', () => {
  /** A 30 × 4 mm high-carbon blade quenched in oil, lifted out at `liftK`, then tempered to `oxide01` on a warm plate. */
  function tempered(liftK: number, oxide01: number, plateK = 620) {
    const sim = newBar('highCarbon', bladeSummary());
    sim.bar.surfaceK.fill(1100);
    sim.bar.coreK.fill(1100);
    run(sim, 3);
    place(sim, 'oil');
    while (sim.bar.surfaceK[24]! > liftK) sim.step();
    const kept01 = sim.phases.austenite[24]!;
    place(sim, 'plate');
    for (let t = 0; t < 300 && sim.snapshot().oxide01[24]! < oxide01; t += 0.05) {
      sim.plateK = plateK;
      sim.step();
    }
    return { sim, kept01 };
  }

  it('lifted early and tempered to straw, the dip that stops the colours is no hardening quench, and adds no hardness', () => {
    // Before: a third of it was still austenite, read as a quench that went in late, and hardened by 2 HRC in the tub.
    const { sim, kept01 } = tempered(400, 0.25);
    expect(kept01).toBeGreaterThan(0.25);
    const s = sim.snapshot();
    const entry = quenchEntry({ surfaceK: s.surfaceK, ...s.phases }, new Float32Array(48).fill(1), { first: 14, last: 47 }, steelPoints('highCarbon'));
    expect(entry.hardening).toBe(false);
    const before = s.hardnessHRC[24]!;
    expect(settledHRC(s.phases, 24, HIGH, TEMP_K.ambient) - before).toBeLessThan(TO_COME_HRC);
    place(sim, 'water');
    run(sim, 20);
    expect(sim.snapshot().hardnessHRC[24]! - before).toBeLessThan(TO_COME_HRC);
  });

  it.each([480, 450, 400, 345])('lifted from the oil at %i K, it colours over a quiet fire, and the dip after it hardens nothing', (liftK) => {
    // Before, with more than half of it still austenite (480 and 450 K) no colour came in five minutes, and the dip took
    // it from 38 to 63 HRC (review of round 6).
    const { sim } = tempered(liftK, 0.25, 580);
    const s = sim.snapshot();
    expect(s.oxide01[24]!).toBeGreaterThanOrEqual(0.25);
    expect(s.phases.austenite[24]!).toBeLessThan(0.12);
    const entry = quenchEntry({ surfaceK: s.surfaceK, ...s.phases }, new Float32Array(48).fill(1), { first: 14, last: 47 }, steelPoints('highCarbon'));
    expect(entry.hardening).toBe(false);
    const before = s.hardnessHRC[24]!;
    expect(before).toBeGreaterThan(55);
    place(sim, 'water');
    run(sim, 20);
    expect(sim.snapshot().hardnessHRC[24]! - before).toBeLessThan(TO_COME_HRC);
  });

  it('steel carried hot from the fire takes no colour, and nothing of its heat counts as a temper once it is quenched', () => {
    const sim = newBar('highCarbon', bladeSummary());
    lightFire(sim);
    soak(sim, 1080, 10);
    // Below Ac1 in the air for a moment, still austenite: hot steel, not kept by a quench.
    place(sim, 'air');
    while (sim.bar.surfaceK[24]! > 960) sim.step();
    expect(sim.phases.austenite[24]!).toBeGreaterThan(0.5);
    coolIn(sim, 'water');
    expect(sim.snapshot().oxide01[24]!).toBe(0);
    expect(sim.snapshot().hardnessHRC[24]!).toBeGreaterThan(60);
  });

  it.each([
    ['30 × 4 mm in water', [0.03, 0.004], 'water'], ['30 × 5 mm in oil', [0.03, 0.005], 'oil'], ['24 × 12 mm in water', [0.024, 0.012], 'water'],
  ] as const)('a hardened bar heated again until the magnet lets go hardens again as the first time: %s', (_bar, [widthM, thicknessM], medium) => {
    // Before, the austenite of the second heat was taken for austenite the first quench had kept, and was gone: 50 HRC
    // where the first quench gave 65 (review of round 6). From 1100 K on the bug hid itself in a thicker bar.
    for (const againK of [1034, 1050]) {
      const sim = newBar('highCarbon', bladeSummary(widthM, thicknessM));
      lightFire(sim, 0.6);
      soak(sim, 1080, 10);
      coolIn(sim, medium);
      const first = midHRC(sim);
      soak(sim, againK, 0);
      place(sim, 'air');
      run(sim, 1);
      coolIn(sim, medium);
      expect(midHRC(sim), `from ${againK} K`).toBeGreaterThan(first - 1);
      expect(midHRC(sim), `from ${againK} K`).toBeLessThan(first + 1.5);
    }
  });

  it('the kept austenite only falls with the temper, is gone by bronze, and the bar still softens', () => {
    const straw = tempered(345, 0.25).sim, purple = tempered(345, 0.5).sim;
    expect(straw.phases.austenite[24]!).toBeLessThan(0.12);
    expect(purple.phases.austenite[24]!).toBeLessThan(0.01);
    expect(purple.snapshot().hardnessHRC[24]!).toBeLessThan(straw.snapshot().hardnessHRC[24]! - 1);
    // Tempering is not a normalizing cycle.
    expect(purple.phases.normalized[24]).toBe(0);
  });
});
