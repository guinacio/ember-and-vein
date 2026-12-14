/**
 * Building a save from the game, and refusing anything that is not exactly a version 3 save, or a version 1 or 2
 * save that migrates cleanly (docs/13 §3, docs/17 §7.3). Pure rules. A save comes back through structured clone (IndexedDB), so typed
 * arrays must still be typed arrays.
 */
import type { BilletGeometrySummary, BilletShape, Pattern } from '../contracts/billet';
import { BILLET, STEELS, TEMP_K } from '../contracts/constants';
import { CRACK_RESCALE_V3, SAVE_VERSION, type SaveGame, type SavedSim } from '../contracts/save';
import type { SimRestore, SimSnapshot, SteelPhases } from '../contracts/sim';
import { FINISH, type PieceLocation, type Workpiece } from '../contracts/workpiece';
import { maxBiteM } from './grip';
import { parseHoles } from './holes';
import type { PlayerPose } from './stations/roam';

const N = BILLET.stations;
const R = BILLET.radial;
/** docs/18 review: where the hand's hold is saved: the baths, where the dip depth says how much of the bar is under. */
const HOLD_LOCATIONS = new Set<PieceLocation>(['tub', 'oil']);

/**
 * A save of the piece and the latest snapshot of it. The snapshot must be of the current generation (the sim
 * client only keeps those), so a new shape is never paired with the old bar's heat. `lit` is the game's own
 * flag, which is set the moment the flint strikes, ahead of the worker. `geometry` is the shape's summary.
 */
export function toSave(
  piece: Readonly<Workpiece>,
  location: PieceLocation,
  player: Readonly<PlayerPose>,
  snapshot: SimSnapshot,
  lit: boolean,
  geometry: BilletGeometrySummary,
  /** ISO 8601 time of the save, from the caller: rules do not read the clock. */
  savedAt: string,
  /** docs/18 review: the hand's dip depth (`HandsState.quenchDepthM`); kept only while the piece is in a bath. */
  quenchDepthM: number | null = null,
): SaveGame {
  const { x, z, yaw, pitch } = player;
  return {
    version: SAVE_VERSION,
    savedAt,
    piece,
    location,
    player: { x, z, yaw, pitch },
    ...(HOLD_LOCATIONS.has(location) ? { hold: { quenchDepthM } } : {}),
    sim: {
      geometry,
      carbonPct: STEELS[piece.steel].carbonPct,
      bar: {
        surfaceK: snapshot.surfaceK,
        coreK: snapshot.coreK,
        scale01: snapshot.scale01,
        workHardening: snapshot.workHardening,
        crack: snapshot.crack,
        burn: snapshot.burn,
      },
      phases: snapshot.phases,
      hearth: { lit, fire01: snapshot.fire01, bedK: snapshot.bedK, plateK: snapshot.plateK },
    },
  };
}

/** Every `SteelPhases` field; type-checked, so a new field fails to compile until it is listed. */
const PHASES: Record<keyof SteelPhases, true> = {
  austenite: true, martensite: true, softHV: true, temperP: true, filmP: true, incubation: true, msLowK: true,
  peakAustenite: true, grain: true, normalized: true, warp: true,
};

// Type-checked against `Pattern`: adding a guide without listing it here fails to compile.
const GUIDES: Record<Pattern, true> = { Spatula: true, Paddle: true, Knife: true, 'Short sword': true };
const LOCATIONS: Record<PieceLocation, true> = {
  rack: true, held: true, hearth: true, anvil: true, tub: true, oil: true, plate: true, vise: true, grindstone: true,
};
/** Version 1 knew only these. */
const V1_LOCATIONS = new Set<string>(['rack', 'held', 'hearth', 'anvil', 'tub']);
const MAX_FINISH = Math.max(...Object.values(FINISH));

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const has = <K extends string>(map: Record<K, unknown>, x: unknown): x is K => typeof x === 'string' && Object.hasOwn(map, x);
const floats = (x: unknown, length: number, ok: (v: number) => boolean = Number.isFinite): x is Float32Array =>
  x instanceof Float32Array && x.length === length && x.every(ok);
const bytes = (x: unknown, length: number, max: number): x is Uint8Array =>
  x instanceof Uint8Array && x.length === length && x.every((v) => v <= max);

function validShape(s: unknown): s is BilletShape {
  if (!isObj(s)) return false;
  if (!floats(s.ds, N, (v) => Number.isFinite(v) && v > 0)) return false;
  if (!floats(s.section, N * R * 2) || !floats(s.offset, N * 2)) return false;
  if (s.endScale !== undefined && !(finite(s.endScale) && s.endScale >= 0)) return false;
  if (s.endBias !== undefined && !(Array.isArray(s.endBias) && s.endBias.length === 2 && s.endBias.every(finite))) return false;
  if (s.cutEdges !== undefined && !bytes(s.cutEdges, N * R, 1)) return false;
  return s.trimmed === undefined || typeof s.trimmed === 'boolean';
}

function validPiece(p: unknown): p is Workpiece {
  if (!isObj(p) || !validShape(p.shape)) return false;
  if (!has(STEELS, p.steel)) return false;
  const { grip, surface, status } = p;
  if (!isObj(grip) || (grip.end !== 'tang' && grip.end !== 'tip') || !finite(grip.fromEndM) || grip.fromEndM < 0) return false;
  if (!isObj(surface) || !bytes(surface.finish, N * R, MAX_FINISH)) return false;
  if (!isObj(status) || !['worked', 'finished', 'decorativeGrip'].every((k) => typeof status[k] === 'boolean')) return false;
  if (!parseHoles(p)) return false;
  return p.guide === null || has(GUIDES, p.guide);
}

/** The version 1 part of a sim restore: geometry, bar and hearth. */
function validSimV1(s: unknown): s is SimRestore {
  if (!isObj(s) || !finite(s.carbonPct)) return false;
  const { geometry, bar, hearth } = s;
  if (!isObj(geometry) || !['ds', 'area', 'perimeter'].every((k) => floats(geometry[k], N))) return false;
  const fields = ['surfaceK', 'coreK', 'scale01', 'workHardening', 'crack', 'burn'];
  if (!isObj(bar) || !fields.every((k) => floats(bar[k], N))) return false;
  return isObj(hearth) && typeof hearth.lit === 'boolean' && finite(hearth.fire01) && finite(hearth.bedK);
}

function validSim(s: unknown): s is SavedSim {
  if (!validSimV1(s)) return false;
  const { phases, hearth } = s as unknown as Obj & { hearth: Obj };
  return isObj(phases) && Object.keys(PHASES).every((k) => floats(phases[k], N)) && finite(hearth.plateK);
}

const validPlayer = (player: unknown) => isObj(player) && ['x', 'z', 'yaw', 'pitch'].every((k) => finite(player[k]));

/**
 * Version 3 (strike v2 phase C, docs/17 §7.3): a crack made under the old cold-crack law is a lesser crack under the
 * new damage law, where 1 parts the bar. A bar the old law had fully cracked loads as just visibly cracked.
 */
function rescaleCrack<S extends SimRestore>(sim: S): S {
  return { ...sim, bar: { ...sim.bar, crack: sim.bar.crack.map((c) => c * CRACK_RESCALE_V3) } };
}

/**
 * A version 1 save brought to version 3: the same piece and heat, annealed phases, a cold plate and its crack
 * rescaled.
 */
function migrateV1(raw: Obj): SaveGame | null {
  if (!validPiece(raw.piece) || typeof raw.location !== 'string' || !V1_LOCATIONS.has(raw.location)) return null;
  if (!validSimV1(raw.sim) || !validPlayer(raw.player) || typeof raw.savedAt !== 'string') return null;
  const sim = raw.sim;
  return {
    ...(raw as unknown as Omit<SaveGame, 'version' | 'sim'>),
    version: SAVE_VERSION,
    // No phases: the worker starts them as fresh annealed stock, the one source of those values.
    sim: rescaleCrack({ ...sim, phases: undefined, hearth: { ...sim.hearth, plateK: TEMP_K.ambient } }),
  };
}

/**
 * The save if `raw` is exactly a version 3 save with the right array lengths and finite numbers; or a version 2 save,
 * which has the same shape, with its crack rescaled; or a valid version 1 save migrated to version 3; else null.
 */
export function parseSave(raw: unknown): SaveGame | null {
  if (!isObj(raw)) return null;
  if (raw.version === 1) {
    const migrated = migrateV1(raw);
    return migrated && fitBite(fitHold(migrated));
  }
  if ((raw.version !== SAVE_VERSION && raw.version !== 2) || typeof raw.savedAt !== 'string') return null;
  if (!validPiece(raw.piece) || !has(LOCATIONS, raw.location) || !validSim(raw.sim)) return null;
  if (!validPlayer(raw.player)) return null;
  const game = raw as unknown as SaveGame;
  return fitBite(fitHold(raw.version === 2 ? { ...game, version: SAVE_VERSION, sim: rescaleCrack(game.sim) } : game));
}

/**
 * docs/18 review: the hold is a nicety on top of the piece, so a bad one is dropped (the piece loads at a full dip)
 * rather than the save refused. Kept only as written: in a bath, a depth that is null or a finite length ≥ 0.
 */
function fitHold(game: SaveGame): SaveGame {
  const hold: unknown = game.hold;
  if (hold === undefined) return game;
  const depth = isObj(hold) ? hold.quenchDepthM : undefined;
  if (HOLD_LOCATIONS.has(game.location) && (depth === null || (finite(depth) && depth >= 0))) return { ...game, hold: { quenchDepthM: depth } };
  const { hold: _dropped, ...rest } = game;
  return rest;
}

/** M1: a bite longer than the bar allows is recoverable, not corrupt: the tongs slide back toward the end. */
function fitBite(game: SaveGame): SaveGame {
  const biteM = maxBiteM(game.piece.shape.ds.reduce((sum, d) => sum + d, 0));
  if (game.piece.grip.fromEndM <= biteM) return game;
  return { ...game, piece: { ...game.piece, grip: { ...game.piece.grip, fromEndM: biteM } } };
}
