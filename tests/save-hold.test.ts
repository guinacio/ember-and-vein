/**
 * docs/18 review (entries 2 and 6): the dip depth lived only in the hand, so a reload in a shallow dip (Q2 saves every
 * second in a bath) brought the bar back fully dipped, and its body hardened. The save now keeps the hold.
 */
import { describe, expect, it } from 'vitest';
import { BILLET, STEELS } from '../src/contracts/constants';
import type { SaveGame } from '../src/contracts/save';
import type { PieceLocation, Workpiece } from '../src/contracts/workpiece';
import { createHands } from '../src/core/stations/hands';
import { createRoam } from '../src/core/stations/roam';
import type { StationFrame } from '../src/core/stations/station';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { TANG_GRIP } from '../src/game/grip';
import { holdDip, restingHands } from '../src/game/hands';
import { parseSave, toSave } from '../src/game/save';
import { placementFor } from '../src/game/session';
import { SimEngine } from '../src/sim/simCore';
import { offered } from './helpers/prompts';

const N = BILLET.stations;
const LENGTH_M = 0.36;
const PLAYER = { x: 0, z: 0, yaw: 0, pitch: 0 };
const SAVED_AT = '2026-12-14T00:00:00.000Z';

/** The Q1 chisel: 20 mm square, its last 6 cm drawn to a wedge 20 × 4 mm at the tip. */
function chisel() {
  const ds = new Float32Array(N).fill(LENGTH_M / N), area = new Float32Array(N), perimeter = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N) * LENGTH_M;
    const t = x < LENGTH_M - 0.06 ? 0.02 : 0.02 - (0.016 * (x - (LENGTH_M - 0.06))) / 0.06;
    area[i] = 0.02 * t;
    perimeter[i] = 2 * (0.02 + t);
  }
  return { ds, area, perimeter };
}

function chiselPiece(): Workpiece {
  const p = newPiece('highCarbon');
  return { ...p, shape: { ...p.shape, ds: chisel().ds }, status: { worked: true, finished: false, decorativeGrip: false } };
}

function hotChisel() {
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: chisel(), carbonPct: STEELS.highCarbon.carbonPct });
  sim.bar.surfaceK.fill(1100); sim.bar.coreK.fill(1100); sim.phases.austenite.fill(1); sim.phases.peakAustenite.fill(1);
  return sim;
}

const save = (location: PieceLocation, quenchDepthM?: number | null, sim = hotChisel(), piece = chiselPiece()) =>
  toSave(piece, location, PLAYER, sim.snapshot(), true, forge.summarize(piece.shape), SAVED_AT, quenchDepthM);

/** Through structured clone, as IndexedDB hands it back, then checked. */
const reload = (game: unknown) => parseSave(structuredClone(game));

describe('the hold in the save', () => {
  // Round 6 F1: the depth is set before the bar goes in and kept from one dip to the next, so a reload with the bar in hand,
  // in the fire or on the anvil has to keep it too. It was written only in a bath.
  it('keeps a depth that is set through a save and a load, wherever the piece is', () => {
    for (const location of ['tub', 'oil', 'held', 'hearth', 'anvil', 'plate', 'rack'] as const) {
      expect(reload(save(location, 0.03))?.hold, location).toEqual({ quenchDepthM: 0.03 });
    }
  });

  it('is not written for a full dip, and a save that says null loads as one', () => {
    for (const location of ['tub', 'held'] as const) {
      const game = save(location, null);
      expect('hold' in game, location).toBe(false);
      expect('hold' in reload(game)!, location).toBe(false);
    }
    // As saves in a bath were written until now.
    expect(reload({ ...save('tub'), hold: { quenchDepthM: null } })?.hold).toEqual({ quenchDepthM: null });
  });

  it('a malformed hold is dropped, and the rest of the save still loads', () => {
    const good = save('tub', 0.03);
    const bad: unknown[] = [
      null, 5, 'deep', [], {}, { quenchDepthM: -0.01 }, { quenchDepthM: Number.NaN }, { quenchDepthM: Infinity },
      { quenchDepthM: '0.03' },
    ];
    for (const hold of bad) {
      const loaded = reload({ ...good, hold });
      expect(loaded, JSON.stringify(hold)).not.toBeNull();
      expect('hold' in loaded!, JSON.stringify(hold)).toBe(false);
      expect(loaded!.location).toBe('tub');
      expect(loaded!.piece.shape.ds).toEqual(good.piece.shape.ds);
    }
    // Only the depth is kept.
    expect(reload({ ...good, hold: { quenchDepthM: 0.03, extra: 1 } })?.hold).toEqual({ quenchDepthM: 0.03 });
  });

  it('back in the hand: the saved depth, or a full dip for an older save without one', () => {
    expect(holdDip(restingHands, { quenchDepthM: 0.03 }).quenchDepthM).toBe(0.03);
    expect(holdDip({ ...restingHands, quenchDepthM: 0.03 }, { quenchDepthM: null }).quenchDepthM).toBeNull();
    expect(holdDip({ ...restingHands, quenchDepthM: 0.03 }, undefined).quenchDepthM).toBeNull();
  });
});

/** The engine's restore, as engine.ts does it: the hand from the save, then the roam told where the piece was left. */
function restored(game: SaveGame) {
  const hands = createHands();
  hands.state = holdDip(hands.state, game.hold);
  const roam = createRoam({
    world: { colliders: [], walkBounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 } } as never,
    player: { ...game.player }, billet: { place() {} }, hands, findTarget: () => null, plunge: () => 'edge', restoredAt: game.location,
  });
  return { hands, roam };
}

function frame(piece: Workpiece, sim: SimEngine, location: PieceLocation, wheel = 0): StationFrame {
  return {
    dtS: 0.05, timeS: 0, active: true, camera: {} as never, lit: true, location, target: location as StationFrame['target'], piece,
    snapshot: sim.snapshot(),
    input: {
      look: () => ({ dx: 0, dy: 0 }), pressed: () => false, held: () => false,
      leftHeld: () => false, leftPressed: () => false, wheelDelta: () => wheel,
    } as never,
  };
}

/** What the engine sends the sim each frame at the tub. */
const tubPlacement = (depthM: number | null | undefined) => placementFor('tub', 0, TANG_GRIP, LENGTH_M, 0, 'edge', undefined, depthM);

describe('a reload in a 3 cm dip (through the sim core)', () => {
  /**
   * Dip 3 cm, then at 3 s either go on (no reload) or save and reload (with the hold, or as an older save without
   * it); quench on to 40 s, then cool in the air.
   */
  function run(reload3s: 'none' | 'hold' | 'older') {
    const piece = chiselPiece();
    let sim = hotChisel();
    let hands = createHands();
    hands.state = { ...hands.state, quenchDepthM: 0.03 };
    let roam: ReturnType<typeof createRoam> | null = null;
    let first = tubPlacement(hands.state.quenchDepthM), prompt: string | null = null;
    for (let t = 0; t < 40; t += 0.05) {
      if (reload3s !== 'none' && Math.abs(t - 3) < 0.025) {
        const written = save('tub', hands.state.quenchDepthM, sim, piece);
        const game = reload(reload3s === 'hold' ? written : (({ hold: _, ...older }) => older)(written))!;
        // The page reloads: a fresh sim restored from the save, a fresh hand and roam.
        sim = new SimEngine();
        sim.handle({ type: 'restore', state: { ...game.sim, geometry: chisel(), carbonPct: STEELS.highCarbon.carbonPct } });
        ({ hands, roam } = restored(game));
        first = tubPlacement(hands.state.quenchDepthM);
        prompt = offered(roam.hud(frame(piece, sim, 'tub')).prompt);
      }
      sim.handle({ type: 'placement', placement: tubPlacement(hands.state.quenchDepthM) });
      roam?.step(frame(piece, sim, 'tub'));
      sim.step();
    }
    const quenched = sim.snapshot();
    sim.handle({ type: 'placement', placement: placementFor('held', 0, TANG_GRIP, LENGTH_M) });
    for (let t = 0; t < 600; t += 0.05) sim.step();
    return { first, prompt, quenched, after: sim.snapshot() };
  }

  const at18 = Math.floor((0.18 / LENGTH_M) * N);

  it('comes back at 3 cm on the first frame, says so, and the body stays soft as if it had never reloaded', () => {
    const { first, prompt, quenched, after } = run('hold');
    expect(first.from01).toBeCloseTo(1 - 0.03 / LENGTH_M, 9);
    expect(prompt).toMatch(/3 cm under/);
    expect(quenched.hardnessHRC[N - 1]!).toBeGreaterThanOrEqual(60);
    expect(after.phases.martensite[N - 1]!).toBeGreaterThanOrEqual(0.5);
    expect(after.hardnessHRC[at18]!).toBeLessThanOrEqual(30);
    for (let i = 0; i < N; i++) {
      const fromTipM = LENGTH_M - ((i + 0.5) / N) * LENGTH_M;
      if (fromTipM > 0.05) expect(after.phases.martensite[i]!, `${(fromTipM * 100).toFixed(1)} cm from the tip`).toBeLessThan(0.5);
    }
    const never = run('none').after;
    for (let i = 0; i < N; i++) expect(after.hardnessHRC[i]!, `station ${i}`).toBeCloseTo(never.hardnessHRC[i]!, 3);
  });

  it('without the hold (the defect, or an older save) it comes back fully dipped and the body hardens', () => {
    const { first, after } = run('older');
    expect(first.from01).toBeLessThan(0.5);
    expect(after.hardnessHRC[at18]!).toBeGreaterThan(50);
  });
});
