/**
 * The one piece being made and where it is. Every change goes through here: strike, remove, status, guide,
 * move, fresh stock and loading a save. Readers get the live piece and must not change it.
 */
import type { BilletMaterialState, BilletShape, Pattern, StrikeInput, StrikeResult } from '../contracts/billet';
import { BILLET, STEELS, STOCK } from '../contracts/constants';
import type { SteelPhases } from '../contracts/sim';
import { FRESH_FACET } from '../contracts/station';
import {
  FINISH, MAX_HOLES, type Eye, type Grip, type Hole, type PieceLocation, type PieceStatus, type SteelGrade, type Workpiece,
} from '../contracts/workpiece';
import { holesAfterStrike, isThrough, remapHoles, sortHoles } from '../game/holes';
import { remapEyes } from '../game/pieceFacts';
import { forge } from '../forge';
import { crumble } from '../forge/crumble';
import { maxBiteM, TANG_GRIP } from '../game/grip';

const N = BILLET.stations;
const R = BILLET.radial;

/** `shape`: the outline changed. `replaced`: a different piece (fresh stock or a loaded save). */
export type PieceChange = 'shape' | 'replaced' | 'status' | 'guide' | 'location' | 'grip' | 'surface' | 'holes';

/** A bar from the rack: mild steel unless another grade is asked for. */
export function newPiece(steel: SteelGrade = 'mild'): Workpiece {
  return {
    shape: forge.createStock(STOCK),
    steel,
    grip: { ...TANG_GRIP },
    surface: { finish: new Uint8Array(N * R).fill(FINISH.scale) },
    status: { worked: false, finished: false, decorativeGrip: true },
    guide: null,
  };
}

/** Finish per new edge: through `source` to the old station, then through `slots` to the old edge. */
export function remapFinish(finish: Uint8Array, source: Uint8Array, slots?: Uint8Array): Uint8Array {
  const next = new Uint8Array(N * R);
  for (let i = 0; i < N; i++) {
    for (let s = 0; s < R; s++) {
      const from = slots ? slots[i * R + s]! : s;
      // A cut face is fresh forged metal. M6 revisits the finish of cut faces.
      next[i * R + s] = from === FRESH_FACET ? FINISH.forged : finish[source[i]! * R + from]!;
    }
  }
  return next;
}

/**
 * What a blow reads of the bar: its material state, and the steel's phases where the state is a sim snapshot (strike
 * v2 phase C: grain and martensite take ductility away, docs/17 §4.2).
 */
export type BlowState = BilletMaterialState & { phases?: Partial<Pick<SteelPhases, 'grain' | 'martensite'>> };

/**
 * The material a blow meets, from the worker's state: the same for a blow and for a trial of one (`nextBlow`). It
 * holds the state's arrays, not copies. `into`, when given, is filled and returned instead of a new object.
 */
export function blowMaterial(state: BlowState, into?: BilletMaterialState): BilletMaterialState {
  const out = into ?? ({} as BilletMaterialState);
  out.surfaceK = state.surfaceK;
  out.coreK = state.coreK;
  out.workHardening = state.workHardening;
  out.crack = state.crack;
  out.burn = state.burn;
  out.grain = state.phases?.grain ?? state.grain;
  out.martensite = state.phases?.martensite ?? state.martensite;
  return out;
}

/** The same with what is in the piece's iron (docs/04 §7). */
export function ironMaterial(piece: Readonly<Pick<Workpiece, 'composition'>>, state: BlowState, into?: BilletMaterialState): BilletMaterialState {
  const out = blowMaterial(state, into);
  if (piece.composition) out.composition = piece.composition;
  else delete out.composition;
  return out;
}

/** The carbon in a piece's metal (%): what its iron holds, or without a composition its grade's. */
export const carbonOf = (piece: Readonly<Pick<Workpiece, 'steel' | 'composition'>>): number =>
  piece.composition?.c ?? STEELS[piece.steel].carbonPct;

export interface WorkpieceStore {
  piece(): Readonly<Workpiece>;
  location(): PieceLocation;
  /** Carbon of the piece's metal (`carbonOf`). */
  carbonPct(): number;
  /**
   * Deforms the shape under a blow. A blow that moves metal marks the piece worked. The blow reads the heat, the
   * hardening, the crack, the burn and, from `phases`, the grain and the martensite.
   */
  strike(state: BlowState, blow: StrikeInput): StrikeResult;
  /** Material was removed: the shape is replaced and the finish follows `source` and `slots`. */
  remove(shape: BilletShape, source: Uint8Array, slots?: Uint8Array): void;
  /**
   * M5 (Real damage): a blow crumbled burnt stations, shrinking their sections in place. Returns whether any
   * did. Burn and strain are per station.
   */
  crumble(burn: ArrayLike<number>, strain: ArrayLike<number>): boolean;
  setStatus(patch: Partial<PieceStatus>): void;
  setGuide(guide: Pattern | null): void;
  /** M1: the tongs take a new hold. */
  setGrip(grip: Grip): void;
  /** M6: replace the per-edge finish (length N * R). */
  setFinish(finish: Uint8Array): void;
  /** M6: replace the holes; more than `MAX_HOLES` are ignored. */
  setHoles(holes: readonly Hole[]): void;
  /** Base game: replace the eyes; more than two are ignored. */
  setEyes(eyes: readonly Eye[]): void;
  /** M5: `plunge` says how it went into a quench; it lasts until the next move. */
  move(to: PieceLocation, plunge?: 'edge' | 'flat'): void;
  /** M5: how the piece went into the quench it is in (`edge` anywhere else). */
  plunge(): 'edge' | 'flat';
  /** Discard the piece for fresh stock on the rack, of `steel` (M5) or else the current grade. The guide carries over. */
  fresh(steel?: SteelGrade): void;
  /** Resume a saved piece; `plunge` as in `move`. */
  load(piece: Workpiece, location: PieceLocation, plunge?: 'edge' | 'flat'): void;
  /** Called after every change. Returns a function that unsubscribes. */
  subscribe(listener: (change: PieceChange) => void): () => void;
}

export function createWorkpieceStore(): WorkpieceStore {
  let piece = newPiece();
  let location: PieceLocation = 'rack';
  let plunge: 'edge' | 'flat' = 'edge';
  const listeners = new Set<(change: PieceChange) => void>();
  const changed = (change: PieceChange) => listeners.forEach((listener) => listener(change));
  const setStatus = (patch: Partial<PieceStatus>) => {
    piece.status = { ...piece.status, ...patch };
  };

  return {
    piece: () => piece,
    location: () => location,
    carbonPct: () => carbonOf(piece),
    strike(state, blow) {
      const holes = piece.holes;
      const through = holes?.map((hole) => isThrough(piece.shape, hole));
      const result = forge.applyStrike(piece.shape, ironMaterial(piece, state), blow, carbonOf(piece));
      // A hot blow leaves a hole round, but its depth follows the metal: through stays through, blind stays inside.
      if (holes?.length) piece.holes = holesAfterStrike(holes, piece.shape, through!);
      if (result.peakStrain > 0) setStatus({ worked: true });
      changed('shape');
      return result;
    },
    remove(shape, source, slots) {
      piece.surface = { finish: remapFinish(piece.surface.finish, source, slots) };
      if (piece.holes?.length) piece.holes = remapHoles(piece.holes, piece.shape, shape, source);
      if (piece.eyes?.length) piece.eyes = remapEyes(piece.eyes, piece.shape, shape, source);
      // A sawn tang face stays bare while the tang slab survives (anvil cuts do not carry the flag).
      if (piece.shape.trimmedTang && source[0] === 0 && shape.trimmedTang === undefined) {
        const before = piece.shape.ds[0]!;
        let kept = 0;
        for (let i = 0; i < N && source[i] === 0; i++) kept += shape.ds[i]!;
        if (kept >= before * (1 - 1e-6)) shape.trimmedTang = true;
      }
      piece.shape = shape;
      setStatus({ worked: true });
      // M1: the tongs never bite further up the bar than it allows, whatever took the material off (an anvil cut,
      // a saw, a file): a shorter bar slides them back toward the end. Clamped before anyone hears of the new shape.
      const biteM = maxBiteM(forge.lengthM(shape));
      const slid = piece.grip.fromEndM > biteM;
      if (slid) piece.grip = { ...piece.grip, fromEndM: biteM };
      changed('shape');
      if (slid) changed('grip');
    },
    crumble(burn, strain) {
      if (!crumble(piece.shape, burn, strain)) return false;
      changed('shape');
      return true;
    },
    setStatus(patch) {
      setStatus(patch);
      changed('status');
    },
    setGuide(guide) {
      piece.guide = guide;
      changed('guide');
    },
    setGrip(grip) {
      piece.grip = { ...grip };
      changed('grip');
    },
    setFinish(finish) {
      if (finish.length !== N * R) return;
      piece.surface = { finish: finish.slice() };
      changed('surface');
    },
    setHoles(holes) {
      piece.holes = sortHoles(holes.slice(0, MAX_HOLES).map((hole) => ({ ...hole })));
      changed('holes');
    },
    setEyes(eyes) {
      piece.eyes = eyes.slice(0, 2).map((eye) => ({ ...eye }));
      changed('holes');
    },
    move(to, how = 'edge') {
      location = to;
      plunge = how;
      changed('location');
    },
    plunge: () => plunge,
    fresh(steel) {
      // The guide is the player's goal, not part of the piece: scrapping a failed blade keeps the outline to forge toward.
      const guide = piece.guide;
      piece = newPiece(steel ?? piece.steel);
      piece.guide = guide;
      location = 'rack';
      plunge = 'edge';
      changed('replaced');
    },
    load(saved, at, how = 'edge') {
      piece = saved;
      location = at;
      plunge = how;
      changed('replaced');
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
