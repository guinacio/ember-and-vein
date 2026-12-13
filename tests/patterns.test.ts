import { describe, expect, it } from 'vitest';
import { BILLET, STOCK } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { fit, patterns, sectionStatus } from '../src/forge/patterns';
import { newHammer, release, startWindUp, stepHammer } from '../src/game/hammering';
import { SimEngine } from '../src/sim/simCore';

describe('anvil controls', () => {
  it('distinguishes the unscored area from remaining and matched sections', () => {
    const bar = forge.createStock(STOCK);
    expect(sectionStatus(bar, 'Paddle', 0)).toBe('Outside pattern');
    expect(sectionStatus(bar, 'Paddle', 30)).toBe('Workable');
    const state = new SimEngine().snapshot();
    state.surfaceK.fill(1450);
    state.coreK.fill(1400);
    for (let n = 0; n < 20; n++) {
      const atM = bar.ds.slice(0, 30).reduce((a, b) => a+b, 0) + bar.ds[30] / 2;
      forge.applyStrike(bar, state, { atM, rollRad: 0, energyJ: 90, hammer: 'face', pattern: 'Paddle' }, STOCK.carbonPct);
    }
    expect(sectionStatus(bar, 'Paddle', 30)).toBe('Matched here');
    expect(fit(bar, 'Paddle')).toBeLessThan(.94);
  });

  it.each([[.2, 30], [.6, 60], [1, 90]])('caps a held swing at %s', (limit01, joules) => {
    const ready = { ...newHammer(.3), limit01 };
    const held = stepHammer(startWindUp(ready), 2).state;
    expect(stepHammer(release(held), .1).impact?.energyJ).toBe(joules);
  });

  it.each(patterns)('forms %s locally while retaining the original volume', (pattern) => {
    const bar = forge.createStock(STOCK);
    const before = forge.volumeM3(bar);
    const state = new SimEngine().snapshot();
    const hit = (atM: number) => forge.applyStrike(bar, state,
      { atM, rollRad: 0, energyJ: 90, hammer: 'face', pattern }, STOCK.carbonPct);
    expect(hit(.24).peakStrain).toBe(0);
    expect(fit(bar, pattern)).toBeCloseTo(0);
    state.surfaceK.fill(1450);
    state.coreK.fill(1400);
    expect(hit(.24).peakStrain).toBeGreaterThan(0);
    expect(bar.ds.at(-1)).toBeCloseTo(STOCK.lengthM / BILLET.stations, 8);
    for (let pass = 0; pass < 10 && fit(bar, pattern) < .95; pass++) {
      let x = 0;
      for (let i = 0; i < bar.ds.length; i++) {
        if (i > 21) hit(x + bar.ds[i] / 2);
        x += bar.ds[i];
      }
    }
    expect(fit(bar, pattern)).toBeGreaterThan(.94);
    expect(bar.offset.every(n => n === 0)).toBe(true);
    expect(forge.volumeM3(bar) / before).toBeCloseTo(1, 5);
  });
});

it('cold stock draws heat out of an established fire', () => {
  const sim = new SimEngine();
  Object.assign(sim.hearth, { lit: true, fire01: 1, bedK: 950 });
  sim.handle({ type: 'placement', placement: { medium: 'hearth', from01: .35, to01: 1, airSpeed: 0 } });
  sim.step();
  expect(sim.hearth.bedK).toBeLessThan(950);
  expect(sim.bar.surfaceK.at(-1)).toBeGreaterThan(293);
});
