/**
 * The save with all three tracks in: M5's version 2 (phases, plate, migration), M1's bite clamp and M6's holes and
 * bench locations, together.
 */
import { describe, expect, it } from 'vitest';
import { BILLET, STEELS, STOCK } from '../src/contracts/constants';
import { SAVE_VERSION, type SaveGame } from '../src/contracts/save';
import { FINISH, type Hole, type PieceLocation, type Workpiece } from '../src/contracts/workpiece';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { maxBiteM } from '../src/game/grip';
import { parseSave, toSave } from '../src/game/save';
import { createSimCore } from '../src/sim/simCore';

const N = BILLET.stations;
const R = BILLET.radial;
const PLAYER = { x: 2.1, z: -0.6, yaw: 1.2, pitch: -0.3 };
const SAVED_AT = '2026-12-13T12:00:00.000Z';
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** A pin hole and a tang hole, drilled down through the bar (axis already in [0, 2π), as `parseHoles` keeps it). */
const HOLES: Hole[] = [
  { station: 6, along01: 0.25, axisRad: (3 * Math.PI) / 2, acrossM: 0, diameterM: 0.005, depthM: STOCK.thicknessM },
  { station: 30, along01: 0.5, axisRad: (3 * Math.PI) / 2, acrossM: 0.002, diameterM: 0.003, depthM: 0.004 },
];

/** A high-carbon blade blank, filed in places and drilled, held by the tip with the tongs slid up it. */
function benchPiece(biteM = 0.04): Workpiece {
  const piece = newPiece('highCarbon');
  const finish = piece.surface.finish.slice();
  for (let i = 20; i < 40; i++) finish[i * R + 3] = FINISH.filed;
  for (let i = 40; i < N; i++) finish[i * R + 3] = FINISH.polished;
  return { ...piece, surface: { finish }, holes: HOLES.map((h) => ({ ...h })), grip: { end: 'tip', fromEndM: biteM } };
}

function save(piece: Workpiece, location: PieceLocation): SaveGame {
  const sim = createSimCore();
  sim.handle({ type: 'reset', geometry: forge.summarize(piece.shape), carbonPct: STEELS[piece.steel].carbonPct });
  for (let k = 0; k < 10; k++) sim.step();
  return toSave(piece, location, PLAYER, sim.snapshot(), true, forge.summarize(piece.shape), SAVED_AT);
}

describe('a version 2 save from the bench', () => {
  for (const location of ['vise', 'grindstone'] as const) {
    it(`round trips holes, finish, grip and the ${location} through toSave, structured clone and parseSave`, () => {
      const game = save(benchPiece(), location);
      expect(game.version).toBe(SAVE_VERSION);
      expect(SAVE_VERSION).toBe(3);
      const back = parseSave(structuredClone(game));
      expect(back).not.toBeNull();
      expect(back).toEqual(game);
      expect(back!.location).toBe(location);
      expect(back!.piece.holes).toEqual(HOLES);
      expect(back!.piece.grip).toEqual({ end: 'tip', fromEndM: 0.04 });
      expect(back!.piece.steel).toBe('highCarbon');
      expect(back!.sim.phases?.martensite).toBeInstanceOf(Float32Array);
      expect(back!.piece.surface.finish).toBeInstanceOf(Uint8Array);
    });
  }

  it('loads an over-long bite clamped (M1), keeping the holes and the location', () => {
    const lengthM = forge.lengthM(newPiece().shape);
    const game = save(benchPiece(maxBiteM(lengthM) + 0.03), 'vise');
    const back = parseSave(structuredClone(game))!;
    expect(back).not.toBeNull();
    expect(back.piece.grip).toEqual({ end: 'tip', fromEndM: maxBiteM(lengthM) });
    expect(back.piece.holes).toEqual(HOLES);
    expect(back.location).toBe('vise');
  });

  it('refuses a bad hole (M6) in a version 2 save', () => {
    for (const mutate of [
      (g: Any) => (g.piece.holes[0].station = N),
      (g: Any) => (g.piece.holes[1].diameterM = 0),
      (g: Any) => (g.piece.holes = 'none'),
    ]) {
      const game = structuredClone(save(benchPiece(), 'vise')) as Any;
      mutate(game);
      expect(parseSave(game)).toBeNull();
    }
  });
});

describe('a version 1 save', () => {
  /** As version 1 wrote it: no phases, no plate temperature. */
  function asV1(game: SaveGame, location: string): Any {
    const v1 = structuredClone(game) as Any;
    v1.version = 1;
    v1.location = location;
    delete v1.piece.holes;
    delete v1.sim.phases;
    delete v1.sim.hearth.plateK;
    return v1;
  }

  it('cannot hold a bench location: version 1 knew only the rack, hand, hearth, anvil and tub', () => {
    const game = save(benchPiece(), 'vise');
    for (const location of ['vise', 'grindstone', 'oil', 'plate']) expect(parseSave(asV1(game, location)), location).toBeNull();
    expect(parseSave(asV1(game, 'anvil'))?.location).toBe('anvil');
  });

  it('migrates with an over-long bite clamped, as version 2 does', () => {
    const lengthM = forge.lengthM(newPiece().shape);
    const v1 = asV1(save(benchPiece(maxBiteM(lengthM) + 0.03), 'vise'), 'tub');
    const back = parseSave(v1)!;
    expect(back.version).toBe(SAVE_VERSION);
    expect(back.piece.grip.fromEndM).toBe(maxBiteM(lengthM));
    expect(back.piece.holes).toBeUndefined();
  });
});
