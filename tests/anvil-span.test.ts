/** Playtest F6 (docs/15): the anvil draws heat only from the span of the bar that touches it. */
import { describe, expect, it } from 'vitest';
import { IMMERSION_FROM, SIM, STOCK } from '../src/contracts/constants';
import type { BarPose } from '../src/contracts/handling';
import type { Grip } from '../src/contracts/workpiece';
import { forge } from '../src/forge';
import { solveContact, touchSpan } from '../src/game/contact';
import { TANG_GRIP } from '../src/game/grip';
import { ANVIL_HOME } from '../src/game/pose';
import { placementFor } from '../src/game/session';
import { createSimCore } from '../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../src/world/layout';

const stock = forge.createStock(STOCK);

describe('the anvil cools only where the bar touches (playtest F6)', () => {
  const tip: Grip = { end: 'tip', fromEndM: 0 };
  const span = (grip: Grip, pose: BarPose, shape = stock) => touchSpan(shape, solveContact(shape, grip, pose, 0, ANVIL_GEOMETRY));

  it('lying flat, the anvil touches from the edge of the face by the step to the free end; the span follows the grip', () => {
    // At home the face begins 5.5 cm from the held end: the station that crosses its edge is the first to touch.
    const flat = span(TANG_GRIP, ANVIL_HOME)!;
    expect(flat.from01).toBeCloseTo(8 / 48, 6);
    expect(flat.to01).toBeCloseTo(1, 6);
    expect(placementFor('anvil', 0, TANG_GRIP, .3, 0, 'edge', flat)).toEqual({ medium: 'anvil', from01: flat.from01, to01: flat.to01, airSpeed: 0 });
    // Turned end for end, the same span measured from the tang runs from the tang to the edge of the face.
    const turned = span(tip, ANVIL_HOME)!;
    expect(turned.from01).toBeCloseTo(0, 6);
    expect(turned.to01).toBeCloseTo(40 / 48, 6);
  });

  it('lifting the bar off the face shrinks the span: tilted onto its tip only the tip touches, and held clear nothing does', () => {
    const flat = span(TANG_GRIP, ANVIL_HOME)!;
    const onTip = span(TANG_GRIP, { ...ANVIL_HOME, tiltRad: .1 })!;
    expect(onTip.to01).toBeCloseTo(1, 6);
    expect(onTip.from01).toBeGreaterThanOrEqual(46 / 48 - 1e-6);
    expect(onTip.to01 - onTip.from01).toBeLessThan((flat.to01 - flat.from01) / 10);
    // Whole stations: a small change of tilt that lands or lifts no station leaves the span, and the command, as it was.
    expect(span(TANG_GRIP, { ...ANVIL_HOME, tiltRad: .101 })).toEqual(onTip);
    // Pushed clear of the anvil: no contact, so no anvil placement at all.
    const clear = span(TANG_GRIP, { ...ANVIL_HOME, z: .1 });
    expect(clear).toBeNull();
    expect(placementFor('anvil', 0, TANG_GRIP, .3, 0, 'edge', clear)).toEqual({ medium: 'anvil', from01: 0, to01: 0, airSpeed: 0 });
    // Without a contact the placement is the fixed span it always was.
    expect(placementFor('anvil', 0, TANG_GRIP, .3)).toMatchObject({ from01: IMMERSION_FROM.anvil, to01: 1 });
  });

  it('in the worker, a hot bar held clear of the face cools as in still air, and the touching span is what the anvil chills', () => {
    const heated = () => {
      const sim = createSimCore();
      sim.handle({ type: 'ignite' });
      sim.handle({ type: 'airflow', flow01: .7 });
      for (let n = 0; n < 60 / SIM.dt; n++) sim.step();
      sim.handle({ type: 'placement', placement: placementFor('hearth', 0) });
      for (let n = 0; n < 40 / SIM.dt; n++) sim.step();
      return sim;
    };
    const cooled = (placement: ReturnType<typeof placementFor>) => {
      const sim = heated();
      const before = Float32Array.from(sim.snapshot().surfaceK);
      sim.handle({ type: 'placement', placement });
      for (let n = 0; n < 3 / SIM.dt; n++) sim.step();
      return Array.from(sim.snapshot().surfaceK, (k, i) => before[i]! - k);
    };
    const air = cooled(placementFor('held', 0));
    const clear = cooled(placementFor('anvil', 0, TANG_GRIP, .3, 0, 'edge', null));
    const onTip = cooled(placementFor('anvil', 0, TANG_GRIP, .3, 0, 'edge', span(TANG_GRIP, { ...ANVIL_HOME, tiltRad: .1 })));
    const flat = cooled(placementFor('anvil', 0, TANG_GRIP, .3, 0, 'edge', span(TANG_GRIP, ANVIL_HOME)));
    for (const i of [30, 40, 47]) expect(clear[i]).toBeCloseTo(air[i]!, 6);
    // On its tip the anvil chills the tip as hard as lying flat does, and the middle of the bar not at all.
    expect(Math.abs(onTip[47]! - flat[47]!)).toBeLessThan(10);
    // Over 3 s the anvil (h = 700 W/m²K since F4) chills a touching station some 17-20 K more than still air.
    expect(onTip[47]!).toBeGreaterThan(air[47]! + 10);
    expect(onTip[30]!).toBeLessThan(air[30]! + 1);
    expect(flat[30]!).toBeGreaterThan(air[30]! + 10);
  });
});
