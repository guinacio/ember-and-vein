/**
 * docs/18 Q2 (regression): a reload part way through a quench. The quench watch is not saved, so the first frame in
 * the bath after a load opened a fresh watch on the restored state, and read stations that had cooled in the oil as
 * stations that cooled before they went in: a 24 mm mild bar reloaded 9 s into the oil said "Part of the blade had
 * cooled below critical heat before it went in" instead of "It stayed soft."
 */
import { describe, expect, it } from 'vitest';
import { STEELS, STOCK } from '../src/contracts/constants';
import type { StationEffect } from '../src/contracts/station';
import type { PieceLocation, Workpiece } from '../src/contracts/workpiece';
import { createHands } from '../src/core/stations/hands';
import { createRoam } from '../src/core/stations/roam';
import type { StationFrame } from '../src/core/stations/station';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { TANG_GRIP } from '../src/game/grip';
import { COOLED_REMARK, newQuenchWatch, quenchEntry, stepQuench } from '../src/game/quench';
import { placementFor } from '../src/game/session';
import { SimEngine } from '../src/sim/simCore';

function roamAfterLoad(restoredAt?: PieceLocation) {
  const roam = createRoam({
    world: { colliders: [], walkBounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 } } as never,
    player: { x: 0, z: 0, yaw: 0, pitch: 0 },
    billet: { place() {} },
    hands: createHands(),
    findTarget: () => null,
    plunge: () => 'edge',
    ...(restoredAt ? { restoredAt } : {}),
  });
  const frame = (piece: Workpiece, sim: SimEngine | null, location: PieceLocation, active = true): StationFrame => ({
    dtS: 1 / 60, timeS: 0, active, camera: {} as never, lit: true, location, target: null, piece,
    snapshot: sim?.snapshot() ?? null,
    input: {
      look: () => ({ dx: 0, dy: 0 }), pressed: () => false, held: () => false,
      leftHeld: () => false, leftPressed: () => false, wheelDelta: () => 0,
    } as never,
  });
  return { roam, frame };
}

/** A 24 mm mild bar straight from the fire, all austenite, tip-first into the oil and left there for `atS`. */
function inOilFor(atS: number) {
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: forge.summarize(forge.createStock(STOCK)), carbonPct: STEELS.mild.carbonPct });
  sim.bar.surfaceK.fill(1150);
  sim.bar.coreK.fill(1150);
  sim.phases.austenite.fill(1);
  sim.phases.peakAustenite.fill(1);
  sim.handle({ type: 'placement', placement: placementFor('oil', 0, TANG_GRIP, STOCK.lengthM) });
  for (let t = 0; t < atS; t += 0.05) sim.step();
  return sim;
}

/** Steps a roam that came up with the piece in the oil until the watch has said its verdict; returns what it said. */
function watchOn(roam: ReturnType<typeof roamAfterLoad>, sim: SimEngine): string[] {
  const piece = { ...newPiece('mild'), status: { worked: true, finished: false, decorativeGrip: false } };
  const said: string[] = [];
  const remarks = (e: StationEffect[]) => e.flatMap((x) => (x.type === 'remark' && x.key === undefined ? [x.text] : []));
  // The title screen: frames go by inactive, and the worker's first snapshot is not in yet.
  roam.roam.step(roam.frame(piece, null, 'oil', false));
  roam.roam.step(roam.frame(piece, null, 'oil'));
  for (let t = 0; t < 120 && !said.some((s) => /soft|hard/i.test(s)); t += 0.05) {
    said.push(...remarks(roam.roam.step(roam.frame(piece, sim, 'oil')).effects));
    sim.step();
  }
  return said;
}

describe('a reload part way through a quench (docs/18 Q2)', () => {
  it('rebuilds the watch without calling any station late, and still says the verdict', () => {
    const said = watchOn(roamAfterLoad('oil'), inOilFor(9));
    expect(said).not.toContain(COOLED_REMARK);
    expect(said.at(-1)).toMatch(/It stayed soft\./);
  });

  it('nobody saw how hot it went in, so in a Journey nothing is said of that', () => {
    const n = 4, all = (value: number) => new Float32Array(n).fill(value);
    const steel = { ac1K: 1000, msK: 600, noseK: 800 };
    const half = { surfaceK: all(500), austenite: all(0.4), martensite: all(0.5), incubation: all(0) };
    const said = (restored: boolean) => {
      const entry = quenchEntry(half as never, all(1e-4), { first: 0, last: n - 1 }, steel, restored);
      const now = { settled: true, hardestHRC: 24, settledHRC: 24, hottestK: 350, lateSoftM: 0 };
      const facts = { maxSurfaceK: 350, status: { worked: true, finished: false, decorativeGrip: true }, inHand: false, journey: true };
      return stepQuench(newQuenchWatch({ ...entry, hardening: true }), now, facts, steel).effects.map((one) => (one.type === 'remark' ? one.text : one.type));
    };
    expect(said(false)).toEqual(['Harder than it was, but a file still bites. It wanted more heat, up to a full orange.']);
    expect(said(true)).toEqual(['Harder than it was, but a file still bites.']);
  });

  it('without the restored location (as before the fix) the same frame read stations as gone in late', () => {
    expect(watchOn(roamAfterLoad(), inOilFor(9))).toContain(COOLED_REMARK);
  });

  it('only the first frame after the load is a restore: a later dip of a late bar is still told it went in late', () => {
    const { roam, frame } = roamAfterLoad('oil');
    const piece = { ...newPiece('highCarbon'), status: { worked: true, finished: false, decorativeGrip: false } };
    const sim = inOilFor(0);
    // The first frame with a snapshot finds the piece already lifted out of the oil.
    roam.step(frame(piece, sim, 'held'));
    // Then a bar that sat below critical heat, its count toward pearlite well along, goes into the oil.
    sim.bar.surfaceK.fill(934);
    sim.phases.austenite.fill(0.92);
    sim.phases.incubation.fill(2.1);
    roam.step(frame(piece, sim, 'oil'));
    sim.bar.surfaceK.fill(700);
    sim.phases.austenite.fill(0.1);
    sim.tick += 1;
    const said = roam.step(frame(piece, sim, 'oil')).effects.flatMap((e) => (e.type === 'remark' ? [e.text] : []));
    expect(said).toContain(COOLED_REMARK);
  });
});
