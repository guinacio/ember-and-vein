/** M6 bench plumbing: the store's finish and holes, the effects applier, pass effects, friction heat and saves. */
import { describe, expect, it } from 'vitest';
import { BILLET, STOCK } from '../src/contracts/constants';
import type { SimCommand, SimSnapshot } from '../src/contracts/sim';
import { FRESH_FACET, type StationEffect, type StationId } from '../src/contracts/station';
import { FINISH, MAX_HOLES, type Hole } from '../src/contracts/workpiece';
import { createEffects, type EffectPorts } from '../src/core/stations/effects';
import { heatPerStation } from '../src/core/stations/grindstone';
import { passEffects } from '../src/core/stations/bench';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore, newPiece, remapFinish, type PieceChange } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { stationsIn } from '../src/forge/bench';
import { parseSave, toSave } from '../src/game/save';
import { createSimCore } from '../src/sim/simCore';

const N = BILLET.stations;
const R = BILLET.radial;

const hole = (station: number): Hole => ({ station, along01: 0.5, axisRad: 0, acrossM: 0, diameterM: 0.005, depthM: 0.001 });

describe('workpiece store: finish and holes', () => {
  function watched() {
    const store = createWorkpieceStore();
    const changes: PieceChange[] = [];
    store.subscribe((change) => changes.push(change));
    return { store, changes };
  }

  it('setFinish replaces the finish with a copy and notifies surface', () => {
    const { store, changes } = watched();
    const finish = new Uint8Array(N * R).fill(FINISH.ground);
    store.setFinish(finish);
    expect(changes).toEqual(['surface']);
    expect(store.piece().surface.finish).toEqual(finish);
    expect(store.piece().surface.finish).not.toBe(finish);
    finish[0] = FINISH.scale;
    expect(store.piece().surface.finish[0]).toBe(FINISH.ground);
  });

  it('setFinish ignores the wrong length', () => {
    const { store, changes } = watched();
    store.setFinish(new Uint8Array(N * R - 1).fill(FINISH.polished));
    store.setFinish(new Uint8Array(N * R + 1).fill(FINISH.polished));
    store.setFinish(new Uint8Array(0));
    expect(changes).toEqual([]);
    expect(store.piece().surface.finish).toEqual(new Uint8Array(N * R).fill(FINISH.scale));
  });

  it('setHoles caps at MAX_HOLES, copies, and notifies holes', () => {
    const { store, changes } = watched();
    const holes = Array.from({ length: MAX_HOLES + 3 }, (_, i) => hole(i));
    store.setHoles(holes);
    expect(changes).toEqual(['holes']);
    expect(store.piece().holes).toHaveLength(MAX_HOLES);
    expect(store.piece().holes![0]).toEqual(holes[0]);
    expect(store.piece().holes![0]).not.toBe(holes[0]);
    holes[0]!.diameterM = 1;
    expect(store.piece().holes![0]!.diameterM).toBe(0.005);
  });
});

describe('effects applier: bench effects', () => {
  function setup() {
    const log: string[] = [];
    const sent: SimCommand[] = [];
    const store = createWorkpieceStore();
    store.subscribe((change) => log.push(`store:${change}`));
    const snapshot: SimSnapshot = createSimCore().snapshot();
    const ports: EffectPorts = {
      store,
      sim: { send: (command) => void (sent.push(command), log.push(`sim:${command.type}`)), latest: () => snapshot },
      timeS: () => 0,
      remark: () => undefined,
      flint: () => undefined,
      landed: () => undefined,
      newPiece: () => undefined,
    };
    const fake = (id: StationId): StationController => ({
      id,
      enter: () => undefined,
      exit: () => undefined,
      release: () => undefined,
      step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
      pose: () => null,
      hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }),
      reset: () => undefined,
      debugState: () => ({}),
    });
    const stations = { roam: fake('roam'), anvil: fake('anvil'), inspect: fake('inspect'), vise: fake('vise'), grindstone: fake('grindstone') };
    const effects = createEffects(ports, stations, { station: 'roam', lit: false });
    return { log, sent, store, apply: (list: StationEffect[]) => effects.apply(list, () => ({}) as StationFrame) };
  }

  it('surface reaches the store', () => {
    const t = setup();
    const finish = new Uint8Array(N * R).fill(FINISH.polished);
    t.apply([{ type: 'surface', finish }]);
    expect(t.log).toEqual(['store:surface']);
    expect(t.store.piece().surface.finish).toEqual(finish);
  });

  it('friction is forwarded to the sim with the same array', () => {
    const t = setup();
    const heatJ = new Float32Array(N);
    heatJ[3] = 2;
    t.apply([{ type: 'friction', heatJ }]);
    expect(t.log).toEqual(['sim:friction']);
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]).toEqual({ type: 'friction', heatJ });
    expect((t.sent[0] as { heatJ: Float32Array }).heatJ).toBe(heatJ);
  });

  it('holes reach the store', () => {
    const t = setup();
    t.apply([{ type: 'holes', holes: [hole(4), hole(5)] }]);
    expect(t.log).toEqual(['store:holes']);
    expect(t.store.piece().holes).toEqual([hole(4), hole(5)]);
  });

  it('a remove followed by a surface (a bench pass) leaves the surface effect finish in the store', () => {
    const t = setup();
    const pass = passEffects(t.store.piece(), {
      fromM: 0.12, toM: 0.14, depthM: 0.0006, rollRad: 0, tiltRad: 0, minEdgeM: 0, finish: FINISH.filed,
    });
    expect(pass.effects.map((e) => e.type)).toEqual(['remove', 'surface']);
    const surface = pass.effects[1] as Extract<StationEffect, { type: 'surface' }>;
    t.apply(pass.effects);
    expect(t.log).toEqual(['store:shape', 'sim:cut', 'store:surface']);
    expect(t.store.piece().surface.finish).toEqual(surface.finish);
    expect(t.store.piece().surface.finish.some((v) => v === FINISH.filed)).toBe(true);
  });
});

describe('passEffects', () => {
  it('a file pass on fresh stock is [remove, surface], filed on the fresh facets and remapped elsewhere', () => {
    const piece = newPiece();
    const pass = passEffects(piece, { fromM: 0.12, toM: 0.14, depthM: 0.0006, rollRad: 0, tiltRad: 0, minEdgeM: 0.0005, finish: FINISH.filed });
    expect(pass.effects.map((e) => e.type)).toEqual(['remove', 'surface']);
    expect(pass.removedM3).toBeGreaterThan(0);
    const remove = pass.effects[0] as Extract<StationEffect, { type: 'remove' }>;
    const surface = pass.effects[1] as Extract<StationEffect, { type: 'surface' }>;
    expect(surface.finish).toHaveLength(N * R);
    const remapped = remapFinish(piece.surface.finish, remove.source, remove.slots);
    let fresh = 0;
    for (let k = 0; k < N * R; k++) {
      if (remove.slots![k] === FRESH_FACET) {
        fresh++;
        expect(surface.finish[k], `fresh slot ${k}`).toBe(FINISH.filed);
      } else {
        expect(surface.finish[k], `old slot ${k}`).toBe(remapped[k]);
      }
    }
    expect(fresh).toBeGreaterThan(0);
    // The piece itself is untouched.
    expect(piece.surface.finish.every((v) => v === FINISH.scale)).toBe(true);
  });

  it('a pass that takes nothing gives no effects', () => {
    const out = passEffects(newPiece(), { fromM: 5, toM: 6, depthM: 0.0006, rollRad: 0, tiltRad: 0, minEdgeM: 0, finish: FINISH.filed });
    expect(out.effects).toEqual([]);
    expect(out.removedM3).toBe(0);
  });
});

describe('heatPerStation', () => {
  const shape = forge.createStock(STOCK);

  it('spreads the joules over the band in proportion to overlap, summing to the input', () => {
    const fromM = 0.1234, toM = 0.2111;
    const band = stationsIn(shape, fromM, toM);
    expect(band.length).toBeGreaterThan(1);
    const total = band.reduce((sum, b) => sum + b.overlapM, 0);
    const heat = heatPerStation(shape, fromM, toM, 7);
    expect(heat).toHaveLength(N);
    let sum = 0;
    for (let i = 0; i < N; i++) sum += heat[i]!;
    expect(sum).toBeCloseTo(7, 4);
    for (const { station, overlapM } of band) expect(heat[station]).toBeCloseTo((7 * overlapM) / total, 4);
    const inBand = new Set(band.map((b) => b.station));
    for (let i = 0; i < N; i++) if (!inBand.has(i)) expect(heat[i]).toBe(0);
  });

  it('a band off the bar gets no heat', () => {
    const heat = heatPerStation(shape, 5, 6, 3);
    expect(Array.from(heat).every((v) => v === 0)).toBe(true);
  });
});

describe('save round trip', () => {
  it('parseSave accepts the vise and grindstone locations', () => {
    const piece = newPiece();
    const player = { x: 0, z: 0, yaw: 0, pitch: 0 };
    for (const location of ['vise', 'grindstone'] as const) {
      const save = toSave(piece, location, player, createSimCore().snapshot(), false, forge.summarize(piece.shape), '2026-01-01T00:00:00.000Z');
      expect(parseSave(save)?.location).toBe(location);
    }
    const save = toSave(piece, 'rack', player, createSimCore().snapshot(), false, forge.summarize(piece.shape), '2026-01-01T00:00:00.000Z');
    expect(parseSave({ ...save, location: 'forge' })).toBeNull();
  });
});
