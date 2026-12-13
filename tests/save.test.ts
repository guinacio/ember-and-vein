/** Saves round trip, every malformed save is refused, and the stores and autosave never throw (docs/10, M0). */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { SAVE_VERSION, type SaveGame, type SaveStore } from '../src/contracts/save';
import { createAutosave, createMemorySaves, loadWithin } from '../src/core/save';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { planCut } from '../src/forge/cut';
import { toSave, parseSave } from '../src/game/save';
import type { Workpiece } from '../src/contracts/workpiece';
import { createSimCore } from '../src/sim/simCore';

const N = BILLET.stations;
const R = BILLET.radial;

function hotState(): BilletMaterialState {
  return {
    surfaceK: new Float32Array(N).fill(1273),
    coreK: new Float32Array(N).fill(1273),
    workHardening: new Float32Array(N),
  };
}

const PLAYER = { x: 1.5, z: -2, yaw: 0.7, pitch: -0.2 };

/** A valid save of a fresh bar. */
function freshGame(): SaveGame {
  const piece = newPiece();
  return toSave(piece, 'anvil', PLAYER, createSimCore().snapshot(), true, forge.summarize(piece.shape), '2026-01-01T00:00:00.000Z');
}

/** A valid save of a struck and cut piece, with the optional shape fields present. */
function workedGame(): SaveGame {
  const store = createWorkpieceStore();
  for (let k = 0; k < 6; k++) {
    store.strike(hotState(), { atM: 0.2 + 0.03 * k, rollRad: k % 2 ? 0.3 : 0.3 + Math.PI / 2, energyJ: 80, hammer: 'face' });
  }
  const plan = planCut(store.piece().shape, 'Bevel', 0.12, 1, 0.4);
  store.remove(plan.shape, plan.source, plan.slots);
  const piece = store.piece() as Workpiece;
  piece.shape.cutEdges ??= new Uint8Array(N * R).map((_, i) => (i % 5 === 0 ? 1 : 0));
  piece.shape.endScale = 0.6;
  piece.shape.endBias = [0.001, -0.002];
  piece.shape.trimmed = true;
  piece.surface.finish[3] = 4;
  piece.guide = 'Knife';
  piece.steel = 'highCarbon';
  piece.grip = { end: 'tip', fromEndM: 0.04 };
  return toSave(piece, 'hearth', PLAYER, createSimCore().snapshot(), false, forge.summarize(piece.shape), '2026-02-02T00:00:00.000Z');
}

const clone = (game: SaveGame): SaveGame => structuredClone(game);
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('save round trip', () => {
  it('a fresh piece survives structured clone and parse', () => {
    const game = freshGame();
    const back = parseSave(structuredClone(game));
    expect(back).toEqual(game);
    expect(back!.piece.shape.section).toBeInstanceOf(Float32Array);
    expect(back!.piece.surface.finish).toBeInstanceOf(Uint8Array);
    expect(back!.sim.bar.surfaceK).toBeInstanceOf(Float32Array);
  });

  it('a struck and cut piece keeps its shape arrays and optional fields', () => {
    const game = workedGame();
    expect(game.piece.shape.cutEdges).toBeInstanceOf(Uint8Array);
    const back = parseSave(structuredClone(game));
    expect(back).toEqual(game);
    expect(back!.piece.shape.cutEdges).toBeInstanceOf(Uint8Array);
    expect(back!.piece.shape.endScale).toBe(0.6);
    expect(back!.piece.shape.endBias).toEqual([0.001, -0.002]);
    expect(back!.piece.shape.ds).toBeInstanceOf(Float32Array);
  });

  it('takes carbon from the steel grade and stores the lit flag as given', () => {
    expect(freshGame().sim.carbonPct).toBe(STOCK.carbonPct);
    expect(workedGame().sim.hearth.lit).toBe(false);
    expect(freshGame().sim.hearth.lit).toBe(true);
    expect(freshGame().version).toBe(SAVE_VERSION);
  });

  it('round trips through the memory store', async () => {
    const saves = createMemorySaves();
    const game = workedGame();
    await saves.save(game);
    expect(await saves.load()).toEqual(game);
    await saves.clear();
    expect(await saves.load()).toBeNull();
  });
});

describe('parseSave rejections', () => {
  it('accepts the unbroken baselines', () => {
    expect(parseSave(clone(freshGame()))).not.toBeNull();
    expect(parseSave(clone(workedGame()))).not.toBeNull();
  });

  it.each<[string, unknown]>([
    ['null', null],
    ['undefined', undefined],
    ['a number', 7],
    ['a string', 'save'],
    ['an array', [freshGame()]],
    ['an empty object', {}],
  ])('refuses %s', (_label, raw) => {
    expect(parseSave(raw)).toBeNull();
  });

  const f = (n: number, v = 1) => new Float32Array(n).fill(v);
  const withNaN = (a: Float32Array) => ((a[2] = Number.NaN), a);
  const withInf = (a: Float32Array) => ((a[2] = Number.POSITIVE_INFINITY), a);

  const cases: [string, (g: Any) => void][] = [
    ['version 0', (g) => (g.version = 0)],
    ['version 2', (g) => (g.version = 2)],
    ["version '1'", (g) => (g.version = '1')],
    ['missing version', (g) => delete g.version],
    ['missing savedAt', (g) => delete g.savedAt],
    ['non-string savedAt', (g) => (g.savedAt = 12345)],
    ['unknown location', (g) => (g.location = 'attic')],
    ['missing location', (g) => delete g.location],
    ['missing piece', (g) => delete g.piece],
    ['missing shape', (g) => delete g.piece.shape],

    ['ds short by one', (g) => (g.piece.shape.ds = f(N - 1))],
    ['section short by one', (g) => (g.piece.shape.section = f(N * R * 2 - 1))],
    ['offset short by one', (g) => (g.piece.shape.offset = f(N * 2 - 1))],
    ['ds as a plain array', (g) => (g.piece.shape.ds = Array.from(g.piece.shape.ds))],
    ['section as a plain array', (g) => (g.piece.shape.section = Array.from(g.piece.shape.section))],
    ['offset as a plain array', (g) => (g.piece.shape.offset = Array.from(g.piece.shape.offset))],
    ['ds with NaN', (g) => withNaN(g.piece.shape.ds)],
    ['ds with Infinity', (g) => withInf(g.piece.shape.ds)],
    ['section with NaN', (g) => withNaN(g.piece.shape.section)],
    ['section with Infinity', (g) => withInf(g.piece.shape.section)],
    ['offset with NaN', (g) => withNaN(g.piece.shape.offset)],
    ['offset with Infinity', (g) => withInf(g.piece.shape.offset)],
    ['ds with a zero entry', (g) => (g.piece.shape.ds[5] = 0)],
    ['ds with a negative entry', (g) => (g.piece.shape.ds[5] = -0.01)],
    ['cutEdges too short', (g) => (g.piece.shape.cutEdges = new Uint8Array(N * R - 1))],
    ['cutEdges too long', (g) => (g.piece.shape.cutEdges = new Uint8Array(N * R + 1))],
    ['cutEdges with a 2', (g) => ((g.piece.shape.cutEdges = new Uint8Array(N * R)), (g.piece.shape.cutEdges[4] = 2))],
    ['cutEdges as a plain array', (g) => (g.piece.shape.cutEdges = new Array(N * R).fill(0))],
    ['endScale negative', (g) => (g.piece.shape.endScale = -0.1)],
    ['endScale NaN', (g) => (g.piece.shape.endScale = Number.NaN)],
    ['endBias of one value', (g) => (g.piece.shape.endBias = [0.1])],
    ['endBias of three values', (g) => (g.piece.shape.endBias = [0, 0, 0])],
    ['endBias with NaN', (g) => (g.piece.shape.endBias = [0, Number.NaN])],
    ['endBias with Infinity', (g) => (g.piece.shape.endBias = [Number.POSITIVE_INFINITY, 0])],
    ['endBias as a number', (g) => (g.piece.shape.endBias = 0.1)],
    ['trimmed not boolean', (g) => (g.piece.shape.trimmed = 'yes')],

    ['unknown steel', (g) => (g.piece.steel = 'damascus')],
    ['missing steel', (g) => delete g.piece.steel],
    ['unknown grip end', (g) => (g.piece.grip.end = 'middle')],
    ['negative grip.fromEndM', (g) => (g.piece.grip.fromEndM = -0.01)],
    ['NaN grip.fromEndM', (g) => (g.piece.grip.fromEndM = Number.NaN)],
    ['missing grip', (g) => delete g.piece.grip],
    ['surface.finish too short', (g) => (g.piece.surface.finish = new Uint8Array(N * R - 1))],
    ['surface.finish too long', (g) => (g.piece.surface.finish = new Uint8Array(N * R + 1))],
    ['surface.finish above polished', (g) => (g.piece.surface.finish[7] = 5)],
    ['surface.finish as a plain array', (g) => (g.piece.surface.finish = new Array(N * R).fill(0))],
    ['missing surface', (g) => delete g.piece.surface],
    ['worked not boolean', (g) => (g.piece.status.worked = 1)],
    ['finished not boolean', (g) => (g.piece.status.finished = 'no')],
    ['decorativeGrip missing', (g) => delete g.piece.status.decorativeGrip],
    ['missing status', (g) => delete g.piece.status],
    ['unknown guide', (g) => (g.piece.guide = 'Halberd')],
    ['undefined guide', (g) => (g.piece.guide = undefined)],

    ...(['x', 'z', 'yaw', 'pitch'] as const).flatMap((k): [string, (g: Any) => void][] => [
      [`player.${k} NaN`, (g) => (g.player[k] = Number.NaN)],
      [`player.${k} missing`, (g) => delete g.player[k]],
    ]),
    ['missing player', (g) => delete g.player],

    ['missing sim', (g) => delete g.sim],
    ['sim.carbonPct NaN', (g) => (g.sim.carbonPct = Number.NaN)],
    ['sim.hearth.lit not boolean', (g) => (g.sim.hearth.lit = 1)],
    ['sim.hearth.fire01 NaN', (g) => (g.sim.hearth.fire01 = Number.NaN)],
    ['sim.hearth.bedK NaN', (g) => (g.sim.hearth.bedK = Number.NaN)],
    ['missing sim.hearth', (g) => delete g.sim.hearth],
    ['missing sim.bar', (g) => delete g.sim.bar],
    ['missing sim.geometry', (g) => delete g.sim.geometry],
    ...(['surfaceK', 'coreK', 'scale01', 'workHardening', 'crack', 'burn'] as const).flatMap((k): [string, (g: Any) => void][] => [
      [`sim.bar.${k} short`, (g) => (g.sim.bar[k] = f(N - 1))],
      [`sim.bar.${k} NaN`, (g) => withNaN(g.sim.bar[k])],
      [`sim.bar.${k} plain array`, (g) => (g.sim.bar[k] = Array.from(g.sim.bar[k]))],
    ]),
    ...(['ds', 'area', 'perimeter'] as const).flatMap((k): [string, (g: Any) => void][] => [
      [`sim.geometry.${k} short`, (g) => (g.sim.geometry[k] = f(N - 1))],
      [`sim.geometry.${k} NaN`, (g) => withNaN(g.sim.geometry[k])],
    ]),
  ];

  it.each(cases)('refuses %s', (_label, mutate) => {
    for (const make of [freshGame, workedGame]) {
      const game = clone(make());
      mutate(game);
      expect(parseSave(game)).toBeNull();
    }
  });
});

describe('saved-game stores', () => {
  it('a rejected save loads as null and is cleared', async () => {
    const bad = clone(freshGame()) as Any;
    bad.version = 2;
    const saves = createMemorySaves(bad);
    expect(saves.raw()).toBeDefined();
    expect(await saves.load()).toBeNull();
    expect(saves.raw()).toBeUndefined();
  });

  it('an empty store loads null and stays empty', async () => {
    const saves = createMemorySaves();
    expect(await saves.load()).toBeNull();
    expect(saves.raw()).toBeUndefined();
  });

  it('a valid planted save loads and is kept', async () => {
    const game = freshGame();
    const saves = createMemorySaves(game);
    expect(await saves.load()).toEqual(game);
    expect(saves.raw()).toBeDefined();
  });
});

describe('loadWithin', () => {
  const store = (load: SaveStore['load']): SaveStore => ({ load, save: async () => {}, clear: async () => {} });

  it('gives the game when the store answers', async () => {
    const game = freshGame();
    expect(await loadWithin(store(async () => game), 50)).toBe(game);
  });

  it('gives null when load never resolves', async () => {
    expect(await loadWithin(store(() => new Promise(() => {})), 20)).toBeNull();
  });

  it('gives null when load rejects', async () => {
    expect(await loadWithin(store(() => Promise.reject(new Error('disk gone'))), 20)).toBeNull();
  });

  // Suspected bug: loadWithin calls saves.load() outside a promise, so a non-async load that throws escapes.
  // Regression: a store whose load threw synchronously made loadWithin reject.
  it('gives null when load throws synchronously', async () => {
    const throwing = store(() => {
      throw new Error('no db');
    });
    await expect(loadWithin(throwing, 20)).resolves.toBeNull();
  });
});

describe('autosave', () => {
  function rig(collect: () => SaveGame | null = () => freshGame()) {
    let t = 100;
    const saved: SaveGame[] = [];
    let fail = false;
    const saves: SaveStore = {
      load: async () => null,
      save: (game) => {
        saved.push(game);
        return fail ? Promise.reject(new Error('quota')) : Promise.resolve();
      },
      clear: async () => {},
    };
    const state = { collect };
    const auto = createAutosave({ saves, collect: () => state.collect(), now: () => t });
    return { auto, saved, state, advance: (s: number) => (t += s), failSaves: () => (fail = true) };
  }

  it('saves once, a second after the first change and not before', () => {
    const r = rig();
    r.auto.changed();
    r.advance(0.5);
    r.auto.tick(false);
    expect(r.saved).toHaveLength(0);
    r.advance(0.5);
    r.auto.tick(false);
    expect(r.saved).toHaveLength(1);
    r.advance(0.5);
    r.auto.tick(false);
    expect(r.saved).toHaveLength(1);
  });

  it('later changes do not push the pending save back', () => {
    const r = rig();
    r.auto.changed();
    r.advance(0.8);
    r.auto.changed();
    r.advance(0.3);
    r.auto.tick(false);
    expect(r.saved).toHaveLength(1);
  });

  it('saves every ten seconds while active and never while inactive', () => {
    const r = rig();
    r.advance(9.9);
    r.auto.tick(true);
    expect(r.saved).toHaveLength(0);
    r.advance(0.1);
    r.auto.tick(true);
    expect(r.saved).toHaveLength(1);
    r.advance(10);
    r.auto.tick(true);
    expect(r.saved).toHaveLength(2);

    const idle = rig();
    idle.advance(60);
    idle.auto.tick(false);
    expect(idle.saved).toHaveLength(0);
  });

  it('flush saves at once', () => {
    const r = rig();
    r.auto.flush();
    expect(r.saved).toHaveLength(1);
  });

  it('flush without a snapshot waits, and the next tick saves once the game can be collected', () => {
    const r = rig();
    r.state.collect = () => null;
    r.auto.flush();
    r.auto.tick(false);
    expect(r.saved).toHaveLength(0);
    r.state.collect = () => freshGame();
    r.auto.tick(false);
    expect(r.saved).toHaveLength(1);
    r.auto.tick(false);
    expect(r.saved).toHaveLength(1);
  });

  it('a change that cannot be collected yet is retried on later ticks', () => {
    const r = rig();
    r.state.collect = () => null;
    r.auto.changed();
    r.advance(1);
    r.auto.tick(false);
    expect(r.saved).toHaveLength(0);
    r.state.collect = () => freshGame();
    r.auto.tick(false);
    expect(r.saved).toHaveLength(1);
  });

  it('a rejected save does not throw', async () => {
    const r = rig();
    r.failSaves();
    expect(() => r.auto.flush()).not.toThrow();
    r.auto.changed();
    r.advance(1);
    expect(() => r.auto.tick(true)).not.toThrow();
    await Promise.resolve();
    expect(r.saved).toHaveLength(2);
  });
});
