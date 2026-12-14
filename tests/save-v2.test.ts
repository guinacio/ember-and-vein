/**
 * Saves carry the steel's phases and the temper plate (version 2); version 1 saves migrate (docs/13 §3). Version 3
 * (strike v2 phase C) keeps that shape and rescales an older save's crack (docs/17 §7.3).
 */
import { describe, expect, it } from 'vitest';
import { BILLET, TEMP_K } from '../src/contracts/constants';
import { CRACK_RESCALE_V3, SAVE_VERSION, type SaveGame } from '../src/contracts/save';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { parseSave, toSave } from '../src/game/save';
import type { Workpiece } from '../src/contracts/workpiece';
import { SimEngine } from '../src/sim/simCore';
import { coolIn, lightFire, place, run, soak, temperTo } from './helpers/heatTreat';

const N = BILLET.stations;
const PLAYER = { x: 1.5, z: -2, yaw: 0.7, pitch: -0.2 };
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

function highCarbonPiece(): Workpiece {
  return { ...newPiece(), steel: 'highCarbon' };
}

/** A hardened and straw-tempered high-carbon bar, saved. */
function treatedGame(): { game: SaveGame; sim: SimEngine } {
  const piece = highCarbonPiece();
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: forge.summarize(piece.shape), carbonPct: 0.8 });
  lightFire(sim);
  soak(sim, 1080, 10);
  coolIn(sim, 'water');
  temperTo(sim, 0.14);
  place(sim, 'plate');
  run(sim, 2);
  const game = toSave(piece, 'plate', PLAYER, sim.snapshot(), true, forge.summarize(piece.shape), '2026-12-13T00:00:00.000Z');
  return { game, sim };
}

/** The same game as version 1 wrote it: no phases, no plate. */
function asV1(game: SaveGame, location = 'tub'): Any {
  const v1 = structuredClone(game) as Any;
  v1.version = 1;
  v1.location = location;
  v1.piece.steel = 'mild';
  v1.sim.carbonPct = 0.2;
  delete v1.sim.phases;
  delete v1.sim.hearth.plateK;
  return v1;
}

describe('version 2 saves', () => {
  it('round trip every phase and the plate through structured clone, parse and restore', () => {
    const { game, sim } = treatedGame();
    expect(game.version).toBe(3);
    expect(SAVE_VERSION).toBe(3);
    const back = parseSave(structuredClone(game))!;
    expect(back).toEqual(game);
    expect(back.sim.phases!.martensite).toBeInstanceOf(Float32Array);

    const resumed = new SimEngine();
    resumed.handle({ type: 'restore', state: back.sim });
    const before = sim.snapshot();
    const after = resumed.snapshot();
    expect(after.phases).toEqual(before.phases);
    // The worker keeps doubles and saves floats, so derived values agree to float precision.
    const near = (a: Float32Array, b: Float32Array) => Math.max(...a.map((x, i) => Math.abs(x - b[i]!)));
    expect(near(after.hardnessHRC, before.hardnessHRC)).toBeLessThan(1e-3);
    expect(near(after.oxide01, before.oxide01)).toBeLessThan(1e-4);
    expect(after.plateK).toBeCloseTo(before.plateK, 3);
    expect(Math.max(...after.hardnessHRC)).toBeGreaterThan(55);
  });

  const refusals: [string, (g: Any) => void][] = [
    ['no phases', (g) => delete g.sim.phases],
    ['a short phase array', (g) => (g.sim.phases.martensite = new Float32Array(N - 1))],
    ['a NaN in the phases', (g) => (g.sim.phases.grain[3] = NaN)],
    ['phases as a plain array', (g) => (g.sim.phases.austenite = Array.from(g.sim.phases.austenite))],
    ['a missing phase field', (g) => delete g.sim.phases.filmP],
    ['no plate temperature', (g) => delete g.sim.hearth.plateK],
    ['a NaN plate temperature', (g) => (g.sim.hearth.plateK = NaN)],
    ['an unknown location', (g) => (g.location = 'vat')],
  ];
  it.each(refusals)('refuses %s', (_label, mutate) => {
    const game = structuredClone(treatedGame().game) as Any;
    mutate(game);
    expect(parseSave(game)).toBeNull();
  });

  it('accepts the new locations', () => {
    for (const location of ['oil', 'plate'] as const) {
      const game = structuredClone(treatedGame().game);
      game.location = location;
      expect(parseSave(game)?.location).toBe(location);
    }
  });
});

describe('version 1 migration', () => {
  it('keeps the piece, heat and pose, and starts the phases as annealed stock', () => {
    const { game } = treatedGame();
    const v1 = asV1(game);
    const back = parseSave(structuredClone(v1))!;
    expect(back.version).toBe(SAVE_VERSION);
    expect(back.piece).toEqual(v1.piece);
    expect(back.location).toBe('tub');
    expect(back.player).toEqual(PLAYER);
    expect({ ...back.sim.bar, crack: null }).toEqual({ ...v1.sim.bar, crack: null });
    expect(back.sim.bar.crack).toEqual(v1.sim.bar.crack.map((c: number) => c * CRACK_RESCALE_V3));
    expect(back.sim.phases).toBeUndefined();
    expect(back.sim.hearth.plateK).toBe(TEMP_K.ambient);

    const resumed = new SimEngine();
    resumed.handle({ type: 'restore', state: back.sim });
    const fresh = new SimEngine();
    fresh.handle({ type: 'reset', geometry: back.sim.geometry, carbonPct: 0.2 });
    expect(resumed.snapshot().phases).toEqual(fresh.snapshot().phases);
    expect(resumed.snapshot().surfaceK).toEqual(v1.sim.bar.surfaceK);
  });

  it('austenitizes a bar that was saved mid-heat on its first ticks', () => {
    const { game } = treatedGame();
    const v1 = asV1(game, 'hearth');
    v1.sim.bar.surfaceK.fill(1200);
    v1.sim.bar.coreK.fill(1200);
    const back = parseSave(v1)!;
    const resumed = new SimEngine();
    resumed.handle({ type: 'restore', state: back.sim });
    run(resumed, 1);
    expect(Math.min(...resumed.snapshot().phases.austenite)).toBeGreaterThan(0.9);
  });

  it('rescales the crack the old law left (version 3)', () => {
    const v1 = asV1(treatedGame().game);
    v1.sim.bar.crack.fill(0.5);
    const back = parseSave(v1)!;
    expect(Math.max(...back.sim.bar.crack)).toBeCloseTo(0.15, 6);
  });

  it('refuses a version 1 save that version 1 would have refused, or a location it did not know', () => {
    const { game } = treatedGame();
    for (const mutate of [
      (g: Any) => (g.location = 'oil'),
      (g: Any) => (g.location = 'plate'),
      (g: Any) => (g.sim.bar.crack = new Float32Array(3)),
      (g: Any) => delete g.player,
      (g: Any) => (g.piece.steel = 'damascus'),
    ]) {
      const v1 = asV1(game);
      mutate(v1);
      expect(parseSave(v1)).toBeNull();
    }
  });
});

describe('version 2 to 3: the crack under the new damage law', () => {
  /** The game as version 2 wrote it: the same shape, under the old crack law. */
  const asV2 = (game: SaveGame): Any => ({ ...structuredClone(game), version: 2 });

  it('loads the replay knife, cracked to 0.89 by the old law, as just visibly cracked (0.267)', () => {
    const v2 = asV2(treatedGame().game);
    v2.sim.bar.crack.fill(0);
    v2.sim.bar.crack[40] = 0.89;
    const back = parseSave(v2)!;
    expect(back.version).toBe(SAVE_VERSION);
    expect(back.sim.bar.crack[40]).toBeCloseTo(0.267, 6);
    expect(back.sim.bar.crack).toBeInstanceOf(Float32Array);
    // Everything else comes through as it was.
    expect({ ...back.sim.bar, crack: null }).toEqual({ ...v2.sim.bar, crack: null });
    expect(back.sim.phases).toEqual(v2.sim.phases);
    expect(back.piece).toEqual(v2.piece);
  });

  it('keeps a version 3 crack as it is, through structured clone and parse', () => {
    const { game } = treatedGame();
    game.sim.bar.crack[12] = 0.62;
    const back = parseSave(structuredClone(game))!;
    expect(back.sim.bar.crack[12]).toBeCloseTo(0.62, 6);
    expect(back).toEqual(game);
  });

  it('does not rescale the save it was given', () => {
    const v2 = asV2(treatedGame().game);
    v2.sim.bar.crack.fill(0.5);
    parseSave(v2);
    expect(v2.sim.bar.crack[0]).toBe(0.5);
  });

  it('refuses a version 2 save of the wrong shape, as version 2 did', () => {
    const v2 = asV2(treatedGame().game);
    delete v2.sim.phases;
    expect(parseSave(v2)).toBeNull();
    expect(parseSave({ ...asV2(treatedGame().game), version: 4 })).toBeNull();
  });
});
