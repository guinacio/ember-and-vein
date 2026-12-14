/**
 * The M5 exit check: seeded heat-treatment paths, driven through the worker core tick by tick with real
 * placements, give the expected hardness, and overheating coarsens grain and raises the risk of quench cracks
 * (docs/09 M5, docs/13 §7).
 */
import { describe, expect, it } from 'vitest';
import { BILLET } from '../src/contracts/constants';
import { stockSummary } from '../src/sim/geometry';
import type { SimEngine } from '../src/sim/simCore';
import {
  bladeSummary, coolIn, lightFire, mean, meanSurfaceK, midHRC, newBar, place, run, soak, temperTo,
} from './helpers/heatTreat';

const N = BILLET.stations;
const HARDEN_K = { mild: 1140, highCarbon: 1080 } as const;

/** Austenitize a blade of `steel` and quench it. */
function hardened(steel: 'mild' | 'highCarbon', medium: 'water' | 'oil', plunge: 'edge' | 'flat' = 'edge') {
  const sim = newBar(steel, bladeSummary());
  lightFire(sim);
  soak(sim, HARDEN_K[steel], 10);
  coolIn(sim, medium, 320, plunge);
  return sim;
}

const maxCrack = (sim: SimEngine) => Math.max(...sim.snapshot().crack);

describe('seeded heat-treatment paths, 0.8 % C blade (30 × 4 mm)', () => {
  it('as supplied: annealed', () => {
    const hrc = midHRC(newBar('highCarbon', bladeSummary()));
    expect(hrc).toBeGreaterThanOrEqual(10);
    expect(hrc).toBeLessThanOrEqual(16);
  });

  it('annealed in the dying fire: hardened, then left in the embers to transform slowly', () => {
    const sim = hardened('highCarbon', 'water');
    soak(sim, HARDEN_K.highCarbon, 10);
    sim.handle({ type: 'airflow', flow01: 0 });
    place(sim, 'hearth');
    run(sim, 400);
    coolIn(sim, 'air', 450);
    const s = sim.snapshot();
    expect(mean(s.phases.martensite)).toBeLessThan(0.01);
    expect(midHRC(sim)).toBeLessThanOrEqual(22);
  });

  it('normalized: heated past Ac3 and cooled in air', () => {
    const sim = newBar('highCarbon', bladeSummary());
    lightFire(sim);
    soak(sim, HARDEN_K.highCarbon, 10);
    coolIn(sim, 'air', 450);
    expect(midHRC(sim)).toBeGreaterThanOrEqual(24);
    expect(midHRC(sim)).toBeLessThanOrEqual(33);
    expect(mean(sim.snapshot().phases.normalized)).toBe(1);
  });

  it('water-hardened', () => {
    const hrc = midHRC(hardened('highCarbon', 'water'));
    expect(hrc).toBeGreaterThanOrEqual(62);
    expect(hrc).toBeLessThanOrEqual(66);
  });

  it('oil-hardened', () => {
    const hrc = midHRC(hardened('highCarbon', 'oil'));
    expect(hrc).toBeGreaterThanOrEqual(58);
    expect(hrc).toBeLessThanOrEqual(65);
  });

  // A colour temper is short: about a minute at the colour's heat, so by Hollomon–Jaffe a light temper next to the
  // 1 h figures the curve is fitted to (docs/13 §1.7). Straw barely softens; blue takes off a few HRC.
  it('tempered to straw on the plate, then dipped', () => {
    const sim = hardened('highCarbon', 'water');
    temperTo(sim, 0.14);
    expect(midHRC(sim)).toBeGreaterThanOrEqual(62);
    expect(midHRC(sim)).toBeLessThanOrEqual(65);
  });

  it('tempered to blue on the plate, then dipped', () => {
    const sim = hardened('highCarbon', 'water');
    temperTo(sim, 0.56);
    expect(midHRC(sim)).toBeGreaterThanOrEqual(55);
    expect(midHRC(sim)).toBeLessThanOrEqual(61);
    const straw = hardened('highCarbon', 'water');
    temperTo(straw, 0.14);
    expect(midHRC(sim)).toBeLessThan(midHRC(straw) - 3);
  });

  it('plain carbon steel hardens shallow: the 24 mm stock in oil stays well below the blade', () => {
    const stock = newBar('highCarbon', stockSummary());
    lightFire(stock);
    soak(stock, HARDEN_K.highCarbon, 20);
    coolIn(stock, 'oil');
    // M5 review: the stock stays soft in oil (docs/13 §1.1), well short of hardened. Replay fix O1 (docs/16): the
    // recalibrated oil puts it near 44 HRC, so the pin is "under 47 and at least 12 below the blade".
    expect(midHRC(stock)).toBeLessThan(47);
    expect(midHRC(stock)).toBeLessThanOrEqual(midHRC(hardened('highCarbon', 'oil')) - 12);
  });
});

/** A blade of `thicknessM`, austenitized right through at `entryK` and put straight into the oil. */
function promptOil(thicknessM: number, entryK = 1060) {
  const sim = newBar('highCarbon', bladeSummary(0.03, thicknessM));
  sim.bar.surfaceK.fill(entryK);
  sim.bar.coreK.fill(entryK);
  const p = sim.phases;
  p.austenite.fill(1);
  p.peakAustenite.fill(1);
  p.martensite.fill(0);
  p.incubation.fill(0);
  place(sim, 'oil');
  return sim;
}

describe('replay fix O1: the oil hardens a thin high-carbon blade (docs/16)', () => {
  it('a promptly quenched 3.6 mm blade reaches at least 62 HRC, and a 6 mm one about 59', () => {
    const thin = promptOil(0.0036);
    coolIn(thin, 'oil');
    expect(midHRC(thin)).toBeGreaterThanOrEqual(62);
    const six = promptOil(0.006);
    coolIn(six, 'oil');
    expect(midHRC(six)).toBeGreaterThanOrEqual(58.5);
    expect(midHRC(six)).toBeLessThanOrEqual(60.5);
  });

  it('the vapour blanket breaks before the C-curve nose: a 3.6 mm surface passes 820 K within 2.2 s', () => {
    const sim = promptOil(0.0036);
    let t = 0;
    while (sim.bar.surfaceK[N / 2]! >= 820) {
      sim.step();
      t += 0.05;
    }
    expect(t).toBeLessThanOrEqual(2.2);
  });

  it('a thin blade left in the air until it falls below critical heat stays soft in the oil', () => {
    const sim = newBar('highCarbon', bladeSummary(0.03, 0.0036));
    lightFire(sim);
    soak(sim, HARDEN_K.highCarbon, 10);
    place(sim, 'air');
    // Wait, as the knife player did, until most of the blade's austenite has turned to pearlite.
    while (mean(sim.snapshot().phases.austenite) > 0.3) run(sim, 0.5);
    coolIn(sim, 'oil');
    expect(midHRC(sim)).toBeLessThan(40);
  });
});

describe('mild steel (0.2 % C)', () => {
  it('water-hardens a blade far less than high-carbon steel, and oil barely hardens it', () => {
    const water = midHRC(hardened('mild', 'water'));
    expect(water).toBeGreaterThanOrEqual(36);
    expect(water).toBeLessThanOrEqual(50);
    expect(midHRC(hardened('mild', 'oil'))).toBeLessThan(25);
  });

  it('never quench-cracks', () => {
    expect(maxCrack(hardened('mild', 'water'))).toBeLessThan(0.01);
  });
});

describe('grain, cracks and warp', () => {
  it('overheating coarsens the grain and raises the risk of quench cracks', () => {
    const fine = hardened('highCarbon', 'water');
    const coarse = newBar('highCarbon', bladeSummary());
    lightFire(coarse, 1);
    soak(coarse, 1450, 30);
    expect(Math.min(...coarse.snapshot().phases.grain)).toBeGreaterThan(3);
    soak(coarse, HARDEN_K.highCarbon, 5);
    coolIn(coarse, 'water');
    expect(maxCrack(coarse)).toBeGreaterThan(2 * maxCrack(fine));
    expect(maxCrack(fine)).toBeGreaterThan(maxCrack(hardened('highCarbon', 'oil')));
    expect(maxCrack(hardened('highCarbon', 'oil'))).toBeLessThan(0.02);
  });

  it('three normalizing heats refine an overheated grain', () => {
    const sim = newBar('highCarbon', bladeSummary());
    lightFire(sim, 1);
    soak(sim, 1450, 30);
    for (let k = 0; k < 3; k++) {
      soak(sim, 1100 - 25 * k, 5);
      coolIn(sim, 'air', 700);
    }
    const s = sim.snapshot();
    expect(Math.max(...s.phases.grain)).toBeLessThanOrEqual(1.1);
    expect(Math.min(...s.phases.normalized)).toBe(3);
  });

  it('a flat plunge warps the blade far more than tip-first', () => {
    const flat = mean(hardened('highCarbon', 'water', 'flat').snapshot().phases.warp);
    const edge = mean(hardened('highCarbon', 'water').snapshot().phases.warp);
    expect(flat).toBeGreaterThan(0.3);
    expect(flat).toBeGreaterThan(5 * edge);
  });

  it('with real damage on, existing cracks grow in the quench; off, they only gain quench cracks', () => {
    const quench = (realDamage: boolean, crack: number) => {
      const sim = newBar('highCarbon', bladeSummary());
      sim.handle({ type: 'settings', heatGain: 3.5, realDamage });
      sim.bar.crack[N / 2] = crack;
      lightFire(sim);
      soak(sim, HARDEN_K.highCarbon, 10);
      coolIn(sim, 'water');
      return sim.snapshot().crack[N / 2]!;
    };
    const gained = quench(false, 0);
    expect(quench(false, 0.3)).toBeCloseTo(0.3 + gained, 2);
    expect(quench(true, 0.3)).toBeGreaterThan(0.3 + gained + 0.05);
    // Fresh quench cracks grow too once they exist, so real damage never cracks less.
    expect(quench(true, 0)).toBeGreaterThanOrEqual(gained);
  });
});

describe('cues: magnet, colours, flare and plate', () => {
  it('the magnet: cold steel pulls; high-carbon stops as it becomes austenite; mild stops at Curie, half-done', () => {
    expect(mean(newBar('highCarbon').snapshot().magnetic01)).toBe(1);
    const high = newBar('highCarbon', bladeSummary());
    lightFire(high);
    soak(high, 1010, 6);
    expect(mean(high.snapshot().magnetic01)).toBeLessThan(0.1);

    const mild = newBar('mild', bladeSummary());
    lightFire(mild);
    soak(mild, 1020, 10);
    expect(mean(mild.snapshot().magnetic01)).toBeGreaterThan(0.3);
    soak(mild, 1055, 10);
    const s = mild.snapshot();
    expect(mean(s.magnetic01)).toBeLessThan(0.05);
    // No pull, yet only about half austenite: the magnet test misleads on mild steel, as in a real smithy.
    expect(mean(s.phases.austenite)).toBeLessThan(0.8);
  });

  it('temper colour runs on the plate and stops when dipped in water', () => {
    const sim = hardened('highCarbon', 'water');
    expect(mean(sim.snapshot().oxide01)).toBe(0); // no film forms under water
    temperTo(sim, 0.3);
    const dipped = mean(sim.snapshot().oxide01);
    place(sim, 'air');
    run(sim, 60);
    expect(mean(sim.snapshot().oxide01)).toBeCloseTo(dipped, 3);
  });

  it('grinding friction heats the edge and draws its temper', () => {
    const sim = hardened('highCarbon', 'water');
    place(sim, 'air');
    const before = sim.snapshot().hardnessHRC[N - 1]!;
    const heatJ = new Float32Array(N);
    heatJ[N - 1] = 60;
    for (let k = 0; k < 40; k++) {
      sim.handle({ type: 'friction', heatJ });
      run(sim, 0.25);
    }
    const s = sim.snapshot();
    expect(s.hardnessHRC[N - 1]!).toBeLessThan(before - 5);
    expect(s.hardnessHRC[N / 2]!).toBeGreaterThan(before - 1);
    expect(s.oxide01[N - 1]!).toBeGreaterThan(0.1);
  });

  it('red-hot steel flares the oil; water never flares', () => {
    const flare = (medium: 'water' | 'oil') => {
      const sim = newBar('highCarbon', bladeSummary());
      lightFire(sim);
      soak(sim, HARDEN_K.highCarbon, 5);
      place(sim, medium);
      let peak = 0;
      for (let k = 0; k < 40; k++) {
        sim.step();
        peak = Math.max(peak, sim.snapshot().flare01);
      }
      return peak;
    };
    expect(flare('oil')).toBeGreaterThan(0.5);
    expect(flare('water')).toBe(0);
  });

  it('the plate warms with the fire and cools without it', () => {
    const sim = newBar('highCarbon');
    expect(sim.snapshot().plateK).toBe(293);
    lightFire(sim);
    run(sim, 300);
    const warm = sim.snapshot().plateK;
    expect(warm).toBeGreaterThan(550);
    expect(warm).toBeLessThan(780);
    sim.handle({ type: 'airflow', flow01: 0 });
    run(sim, 300);
    expect(sim.snapshot().plateK).toBeLessThan(warm - 100);
  });
});

describe('settings', () => {
  it('realistic heating takes far longer than workshop pace', () => {
    const timeTo = (heatGain: number) => {
      const sim = newBar('highCarbon');
      sim.handle({ type: 'settings', heatGain, realDamage: false });
      lightFire(sim);
      place(sim, 'hearth');
      let t = 0;
      while (meanSurfaceK(sim) < 1000 && t < 900) {
        sim.step();
        t += 0.05;
      }
      return t;
    };
    const workshop = timeTo(3.5);
    expect(timeTo(1)).toBeGreaterThan(2 * workshop);
  });

  it('rejects nonsense settings', () => {
    const sim = newBar('highCarbon');
    sim.handle({ type: 'settings', heatGain: NaN, realDamage: 'yes' as unknown as boolean });
    expect(sim.settings).toEqual({ heatGain: 3.5, realDamage: false });
    sim.handle({ type: 'settings', heatGain: 100, realDamage: true });
    expect(sim.settings).toEqual({ heatGain: 5, realDamage: true });
  });
});

describe('performance', () => {
  it('a tick during a water quench stays cheap', () => {
    const sim = newBar('highCarbon', bladeSummary());
    lightFire(sim);
    soak(sim, HARDEN_K.highCarbon, 5);
    place(sim, 'water');
    for (let k = 0; k < 50; k++) sim.step(); // warm up
    soak(sim, HARDEN_K.highCarbon, 5);
    place(sim, 'water');
    const start = performance.now();
    for (let k = 0; k < 400; k++) {
      sim.step();
      if (k % 20 === 0) sim.snapshot();
    }
    const msPerTick = (performance.now() - start) / 400;
    expect(msPerTick).toBeLessThan(1);
  });
});
