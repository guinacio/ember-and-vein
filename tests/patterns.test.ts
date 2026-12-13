import { describe, expect, it } from 'vitest';
import { BILLET, STOCK } from '../src/contracts/constants';
import { planCut } from '../src/forge/cut';
import { forge } from '../src/forge';
import { fit, guideBounds, patterns, profile, sectionStatus } from '../src/forge/patterns';
import { newHammer, release, startWindUp, stepHammer } from '../src/game/hammering';
import { SimEngine } from '../src/sim/simCore';

describe('anvil controls', () => {
  it('distinguishes the unscored area from remaining and matched sections', () => {
    const bar = forge.createStock(STOCK);
    expect(sectionStatus(bar, 'Paddle', 0)).toBe('Outside pattern');
    expect(sectionStatus(bar, 'Paddle', 30)).toBe('Workable');
    const target = forge.createStock({ ...STOCK, widthM: profile('Paddle', 30).width, thicknessM: profile('Paddle', 30).height });
    expect(sectionStatus(target, 'Paddle', 30)).toBe('Matched here');
    expect(fit(bar, 'Paddle')).toBeLessThan(.94);
  });

  it.each([[.2, 30], [.6, 60], [1, 90]])('caps a held swing at %s', (limit01, joules) => {
    const ready = { ...newHammer(.3), limit01 };
    const held = stepHammer(startWindUp(ready), 2).state;
    expect(stepHammer(release(held), .1).impact?.energyJ).toBe(joules);
  });

  it.each(patterns)('reading %s leaves every impact and cut identical to freehand', (pattern) => {
    const bar = forge.createStock(STOCK);
    const control = forge.createStock(STOCK);
    const state = new SimEngine().snapshot();
    state.surfaceK.fill(1450);
    state.coreK.fill(1400);
    expect(fit(bar, pattern)).toBeCloseTo(0);
    for (const rollRad of [0, Math.PI, Math.PI / 2, 0]) {
      for (let i = 0; i < BILLET.stations; i++) {
        guideBounds(pattern, i, Math.sin(rollRad), Math.cos(rollRad));
        sectionStatus(bar, pattern, i);
      }
      fit(bar, pattern);
      const hit = { atM: .297, rollRad, energyJ: 90, hammer: 'face' } as const;
      for (const work of [control, bar]) forge.applyStrike(work, state, hit, STOCK.carbonPct);
      expect(bar).toEqual(control);
      expect(bar.cutEdges).toBeUndefined();
      expect(bar.endScale).toBeUndefined();
    }
    const preview = planCut(bar, 'Bevel', .2, 0, .45);
    expect(preview.blocked).toBeUndefined();
    fit(preview.shape, pattern);
    expect(bar).toEqual(control);
    expect(preview.shape).toEqual(planCut(control, 'Bevel', .2, 0, .45).shape);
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
