/**
 * M6 exit check: grinding heats the edge locally. The grindstone rule's friction heat goes through heatPerStation into
 * the simulation, and only the band under the wheel warms; a wet wheel puts in far less (docs/14).
 */
import { describe, expect, it } from 'vitest';
import { SIM, STOCK, TEMP_K } from '../src/contracts/constants';
import { heatPerStation } from '../src/core/stations/grindstone';
import { forge } from '../src/forge';
import { abrade, stationAt, stationsIn, supportOf, toolNormal } from '../src/forge/bench';
import { GRIND, newGrind, stepGrind, type GrindIntents } from '../src/game/stations/grindstone';
import { createSimCore } from '../src/sim/simCore';

const shape = forge.createStock(STOCK);
const lengthM = forge.lengthM(shape);

/** Pedal and bear down for `seconds`, with the simulation ticking alongside. */
function grind(water01: number, seconds: number) {
  const sim = createSimCore();
  let state = { ...newGrind(lengthM), water01 };
  let sentJ = 0;
  for (let t = 0; t < seconds; t += SIM.dt) {
    const intents: GrindIntents = {
      take: false, pedal: t % 0.85 < 0.4, press: t > 3, fine: t > 3, alongPx: 0, tilt: 0, turn: 0, fill: false,
    };
    const out = stepGrind(state, intents, { dtS: SIM.dt, lengthM, hasSnapshot: true, hardnessHRC: 20 });
    state = out.state;
    if (out.heat) {
      sentJ += out.heat.joules;
      sim.handle({ type: 'friction', heatJ: heatPerStation(shape, out.heat.fromM, out.heat.toM, out.heat.joules) });
    }
    sim.step();
  }
  const band = stationsIn(shape, state.aimM - GRIND.halfBandM, state.aimM + GRIND.halfBandM).map((b) => b.station);
  return { surfaceK: sim.snapshot().surfaceK, band, sentJ };
}

describe('grinding heat', () => {
  it('warms the band under the wheel and leaves the rest of the bar at ambient', () => {
    const { surfaceK, band, sentJ } = grind(0, 12);
    expect(sentJ).toBeGreaterThan(0);
    const hottest = surfaceK.indexOf(Math.max(...surfaceK));
    expect(band).toContain(hottest);
    expect(surfaceK[hottest]! - TEMP_K.ambient).toBeGreaterThan(5);
    // Well away from the band, the bar has not noticed.
    const far = band[0]! - 8;
    for (let i = 0; i <= far; i++) expect(surfaceK[i]! - TEMP_K.ambient, `station ${i}`).toBeLessThan(0.5);
  });

  it('a wet wheel puts much less heat into the edge', () => {
    const dry = grind(0, 12);
    const wet = grind(1, 12);
    const rise = (s: Float32Array) => Math.max(...s) - TEMP_K.ambient;
    expect(wet.sentJ / dry.sentJ).toBeCloseTo(GRIND.intoSteelWet / GRIND.intoSteelDry, 1);
    expect(rise(wet.surfaceK)).toBeLessThan(rise(dry.surfaceK) * 0.3);
  });
});

// Lead review regression: sweeping across the wheel heated evenly but cut only where each 0.5 s flush landed.
describe('grinding removal', () => {
  it('one steady pass across the wheel takes metal off evenly along the swept stretch', () => {
    let shape = forge.createStock(STOCK);
    const original = shape;
    let state = { ...newGrind(lengthM), treadle: { pedal01: 0, speed01: 1 } };
    const dt = 1 / 60, speedMPerS = 0.1, lo = 0.1, hi = 0.25;
    // One pass from hi down to lo, the wheel already turning.
    state = { ...state, aimM: hi };
    const dir = -1;
    for (let t = 0; state.aimM > lo; t += dt) {
      const intents: GrindIntents = {
        take: false, pedal: t % 0.85 < 0.4, press: true, fine: false, alongPx: (dir * speedMPerS * dt) / 0.0004, tilt: 0, turn: 0, fill: false,
      };
      const out = stepGrind(state, intents, { dtS: dt, lengthM, hasSnapshot: true, hardnessHRC: 20 });
      state = out.state;
      if (out.work) {
        const [nu, nv] = toolNormal(out.work.rollRad, out.work.tiltRad);
        shape = abrade(shape, { fromM: out.work.fromM, toM: out.work.toM, nu, nv, depthM: out.work.depthM, minEdgeM: 0 }).shape;
      }
    }
    const [nu, nv] = toolNormal(0, 0);
    const depths: number[] = [];
    for (let i = stationAt(original, lo + 0.02); i <= stationAt(original, hi - 0.02); i++) {
      depths.push(supportOf(original, i, nu, nv) - supportOf(shape, i, nu, nv));
    }
    const least = Math.min(...depths), most = Math.max(...depths);
    expect(least, depths.map((d) => (d * 1e6).toFixed(0)).join(' ')).toBeGreaterThan(0);
    expect(most / least, depths.map((d) => (d * 1e6).toFixed(0)).join(' ')).toBeLessThan(1.6);
  });
});
