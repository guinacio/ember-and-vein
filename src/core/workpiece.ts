/**
 * The one piece being made and where it is. Every change goes through here: strike, remove, status, guide,
 * move, fresh stock and loading a save. Readers get the live piece and must not change it.
 */
import type { BilletMaterialState, BilletShape, Pattern, StrikeInput, StrikeResult } from '../contracts/billet';
import { BILLET, STEELS, STOCK } from '../contracts/constants';
import { FRESH_FACET } from '../contracts/station';
import { FINISH, MAX_HOLES, type Hole, type PieceLocation, type PieceStatus, type Workpiece } from '../contracts/workpiece';
import { holesAfterStrike, isThrough, remapHoles, sortHoles } from '../game/holes';
import { forge } from '../forge';
import { TANG_GRIP } from '../game/grip';

const N = BILLET.stations;
const R = BILLET.radial;

/** `shape`: the outline changed. `replaced`: a different piece (fresh stock or a loaded save). */
export type PieceChange = 'shape' | 'replaced' | 'status' | 'guide' | 'location' | 'surface' | 'holes';

/** A mild bar from the rack. */
export function newPiece(): Workpiece {
  return {
    shape: forge.createStock(STOCK),
    steel: 'mild',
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

export interface WorkpieceStore {
  piece(): Readonly<Workpiece>;
  location(): PieceLocation;
  /** Carbon of the piece's steel grade. */
  carbonPct(): number;
  /** Deforms the shape under a blow. A blow that moves metal marks the piece worked. */
  strike(state: BilletMaterialState, blow: StrikeInput): StrikeResult;
  /** Material was removed: the shape is replaced and the finish follows `source` and `slots`. */
  remove(shape: BilletShape, source: Uint8Array, slots?: Uint8Array): void;
  setStatus(patch: Partial<PieceStatus>): void;
  setGuide(guide: Pattern | null): void;
  /** M6: replace the per-edge finish (length N * R). */
  setFinish(finish: Uint8Array): void;
  /** M6: replace the holes; more than `MAX_HOLES` are ignored. */
  setHoles(holes: readonly Hole[]): void;
  move(to: PieceLocation): void;
  /** Discard the piece for fresh stock on the rack. */
  fresh(): void;
  /** Resume a saved piece. */
  load(piece: Workpiece, location: PieceLocation): void;
  /** Called after every change. Returns a function that unsubscribes. */
  subscribe(listener: (change: PieceChange) => void): () => void;
}

export function createWorkpieceStore(): WorkpieceStore {
  let piece = newPiece();
  let location: PieceLocation = 'rack';
  const listeners = new Set<(change: PieceChange) => void>();
  const changed = (change: PieceChange) => listeners.forEach((listener) => listener(change));
  const setStatus = (patch: Partial<PieceStatus>) => {
    piece.status = { ...piece.status, ...patch };
  };

  return {
    piece: () => piece,
    location: () => location,
    carbonPct: () => STEELS[piece.steel].carbonPct,
    strike(state, blow) {
      const holes = piece.holes;
      const through = holes?.map((hole) => isThrough(piece.shape, hole));
      const result = forge.applyStrike(piece.shape, state, blow, STEELS[piece.steel].carbonPct);
      // A hot blow leaves a hole round, but its depth follows the metal: through stays through, blind stays inside.
      if (holes?.length) piece.holes = holesAfterStrike(holes, piece.shape, through!);
      if (result.peakStrain > 0) setStatus({ worked: true });
      changed('shape');
      return result;
    },
    remove(shape, source, slots) {
      piece.surface = { finish: remapFinish(piece.surface.finish, source, slots) };
      if (piece.holes?.length) piece.holes = remapHoles(piece.holes, piece.shape, shape, source);
      // A sawn tang face stays bare while the tang slab survives (anvil cuts do not carry the flag).
      if (piece.shape.trimmedTang && source[0] === 0 && shape.trimmedTang === undefined) {
        const before = piece.shape.ds[0]!;
        let kept = 0;
        for (let i = 0; i < N && source[i] === 0; i++) kept += shape.ds[i]!;
        if (kept >= before * (1 - 1e-6)) shape.trimmedTang = true;
      }
      piece.shape = shape;
      setStatus({ worked: true });
      changed('shape');
    },
    setStatus(patch) {
      setStatus(patch);
      changed('status');
    },
    setGuide(guide) {
      piece.guide = guide;
      changed('guide');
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
    move(to) {
      location = to;
      changed('location');
    },
    fresh() {
      piece = newPiece();
      location = 'rack';
      changed('replaced');
    },
    load(saved, at) {
      piece = saved;
      location = at;
      changed('replaced');
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
