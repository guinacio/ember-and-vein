/**
 * docs/18 T1: on a working-fire plate (479 °C) a 30 × 4 mm high-carbon blade runs from golden straw to bronze in about
 * 2.5 s and lifting it off does not stop it, so the plate prompt names the next colour and when it comes, measured
 * through the real sim core by sim ticks.
 */
import { describe, expect, it } from 'vitest';
import { BILLET, STEELS, TEMP_K } from '../src/contracts/constants';
import { FINISH, type Workpiece } from '../src/contracts/workpiece';
import { createHands } from '../src/core/stations/hands';
import { createRoam } from '../src/core/stations/roam';
import type { StationFrame } from '../src/core/stations/station';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { TANG_GRIP } from '../src/game/grip';
import { placementFor } from '../src/game/session';
import {
  colourName, COLOURS_RUN_ABOVE_K, LIFT_HOT_REMARK, nextColour, plateLiftRemark, plateReading, plateTail, stepFilmPace,
  type FilmPace,
} from '../src/game/temper';
import { SimEngine } from '../src/sim/simCore';
import { PLATE } from '../src/sim/tuning';

const N = BILLET.stations, R = BILLET.radial;

/** A 30 × 4 mm high-carbon blade quenched hard in oil, ground bright all over, laid on a plate under a fire at `bedK`. */
function onPlate(bedK: number) {
  const shape = forge.createStock({ lengthM: 0.3, widthM: 0.03, thicknessM: 0.004 });
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: forge.summarize(shape), carbonPct: STEELS.highCarbon.carbonPct });
  sim.bar.surfaceK.fill(1123); sim.bar.coreK.fill(1123); sim.phases.austenite.fill(1); sim.phases.peakAustenite.fill(1);
  sim.handle({ type: 'placement', placement: { medium: 'oil', from01: 0, to01: 1, airSpeed: 0 } });
  for (let t = 0; t < 600 && Math.max(...sim.bar.surfaceK, ...sim.bar.coreK) > 345; t += 0.05) sim.step();
  sim.hearth.lit = true; sim.hearth.fire01 = 1; sim.hearth.bedK = bedK; sim.hearth.flow01 = 0;
  sim.plateK = TEMP_K.ambient + PLATE.gain * (bedK - TEMP_K.ambient);
  sim.handle({ type: 'placement', placement: placementFor('plate', 0, TANG_GRIP, 0.3) });
  const surface = { finish: new Uint8Array(N * R).fill(FINISH.ground) };
  return { sim, read: () => { const s = sim.snapshot(); return { s, r: plateReading(shape, surface, TANG_GRIP, s.oxide01, s.plateK) }; } };
}

describe('the plate lead (T1)', () => {
  it('names the next colour within about 1.5 s of when it comes, on a working-fire plate', () => {
    const { sim, read } = onPlate(1500);
    let pace: FilmPace | null = null;
    let promised: { name: string; atS: number; said: string } | null = null;
    let t = 0;
    const firsts = new Map<string, number>();
    for (; t < 60; t += 0.05) {
      sim.step();
      const { s, r } = read();
      // The frame loop reads each snapshot about three times: the pace counts ticks, not frames.
      for (let f = 0; f < 3; f++) pace = stepFilmPace(pace, { tick: s.tick, oxide01: r.oxide01 });
      const name = colourName(r.oxide01);
      if (name && !firsts.has(name)) firsts.set(name, t);
      if (!promised && name === 'golden straw' && pace!.ratePerS !== null) {
        const next = nextColour(r.oxide01, pace!.ratePerS);
        promised = { name: next!.name, atS: t + next!.inS, said: plateTail(r, pace!.ratePerS) };
      }
      if (firsts.has('purple')) break;
    }
    expect(promised!.name).toBe('bronze');
    expect(promised!.said).toMatch(/^golden straw · bronze in \d+ s · plate 47\d °C$/);
    expect(Math.abs(promised!.atS - firsts.get('bronze')!)).toBeLessThanOrEqual(1.5);
  });

  it('measures the pace by sim ticks: repeated snapshots change nothing, a second of ticks does, a new bar starts over', () => {
    const start = stepFilmPace(null, { tick: 100, oxide01: 0.2 });
    expect(start.ratePerS).toBeNull();
    expect(stepFilmPace(start, { tick: 100, oxide01: 0.2 })).toBe(start);
    expect(stepFilmPace(start, { tick: 119, oxide01: 0.25 })).toBe(start);
    expect(stepFilmPace(start, { tick: 120, oxide01: 0.25 }).ratePerS).toBeCloseTo(0.05, 9);
    expect(stepFilmPace(start, { tick: 3, oxide01: 0 }).ratePerS).toBeNull();
  });

  it('gives no lead when the film is not growing or the next colour is far off', () => {
    expect(nextColour(0.25, 0)).toBeNull();
    expect(nextColour(0.25, -0.01)).toBeNull();
    expect(nextColour(0.25, 0.0001)).toBeNull();
    expect(nextColour(0.25, 0.01)).toEqual({ name: 'bronze', inS: 5 });
    expect(nextColour(0.05, 0.01)).toEqual({ name: 'pale straw', inS: 5 });
    expect(nextColour(0.9, 0.05)).toEqual({ name: 'past blue', inS: 2 });
    expect(nextColour(1.2, 0.05)).toBeNull();
    expect(plateTail({ bright01: 1, oxide01: 0.25, plateK: 753.15, brightOff: 0, hardOffM: 0 }, 0.01)).toBe('golden straw · bronze in 5 s · plate 480 °C');
    expect(plateTail({ bright01: 1, oxide01: 0.25, plateK: 753.15, brightOff: 0, hardOffM: 0 }, null)).toBe('golden straw · plate 480 °C');
  });
});

describe('the plate in the roam controller (T1)', () => {
  function rig() {
    const roam = createRoam({
      world: { colliders: [], walkBounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 } } as never,
      player: { x: 0, z: 0, yaw: 0, pitch: 0 }, billet: { place() {} }, hands: createHands(), findTarget: () => null,
    });
    const shape = forge.createStock({ lengthM: 0.3, widthM: 0.03, thicknessM: 0.004 });
    const piece: Workpiece = { ...newPiece('highCarbon'), shape, surface: { ...newPiece().surface, finish: new Uint8Array(N * R).fill(FINISH.ground) } };
    const frame = (sim: SimEngine, location: StationFrame['location'], press?: string): StationFrame => ({
      dtS: 1 / 60, timeS: 0, active: true, camera: {} as never, lit: true, location, target: 'plate', piece,
      snapshot: sim.snapshot(),
      input: {
        look: () => ({ dx: 0, dy: 0 }), pressed: (code: string) => code === press, held: () => false,
        leftHeld: () => false, leftPressed: () => false, wheelDelta: () => 0,
      } as never,
    });
    return { roam, frame, piece };
  }

  it('the prompt carries the lead once a second of sim time has passed, however many frames read it', () => {
    const { sim } = onPlate(1500);
    const { roam, frame } = rig();
    for (let t = 0; t < 14; t += 0.05) sim.step();
    roam.step(frame(sim, 'plate'));
    // Sixty frames over one snapshot: no pace yet.
    for (let f = 0; f < 60; f++) roam.step(frame(sim, 'plate'));
    expect(roam.hud(frame(sim, 'plate')).prompt).toMatch(/   ·   (pale|golden) straw · plate 4\d\d °C$/);
    for (let k = 0; k < 20; k++) {
      sim.step();
      roam.step(frame(sim, 'plate'));
      roam.step(frame(sim, 'plate'));
    }
    expect(roam.hud(frame(sim, 'plate')).prompt).toMatch(/   ·   (pale|golden) straw · (golden straw|bronze) in \d+ s · plate 4\d\d °C$/);
  });

  it('lifted off the plate still hot, it is told the colours keep running; cold, nothing is said', () => {
    const { sim } = onPlate(1500);
    const { roam, frame } = rig();
    for (let t = 0; t < 14; t += 0.05) sim.step();
    expect(Math.max(...sim.snapshot().surfaceK)).toBeGreaterThan(COLOURS_RUN_ABOVE_K);
    const lift = roam.step(frame(sim, 'plate', 'KeyE')).effects;
    expect(lift).toContainEqual({ type: 'move', to: 'held' });
    expect(lift).toContainEqual({ type: 'remark', text: LIFT_HOT_REMARK });
    expect(LIFT_HOT_REMARK).toBe('The colours keep running while it is hot — dip it in the tub to stop them.');
    sim.bar.surfaceK.fill(COLOURS_RUN_ABOVE_K - 20);
    sim.tick += 1;
    expect(roam.step(frame(sim, 'plate', 'KeyE')).effects.filter((e) => e.type === 'remark')).toEqual([]);
  });

  it('is not said of a scaled bar, which shows no colours to run', () => {
    expect(plateLiftRemark({ bright01: 0, oxide01: 0.3, plateK: 750, brightOff: 0, hardOffM: 0 }, 700)).toBeNull();
    expect(plateLiftRemark({ bright01: 1, oxide01: 0.3, plateK: 750, brightOff: 0, hardOffM: 0 }, 700)).toBe(LIFT_HOT_REMARK);
  });
});
