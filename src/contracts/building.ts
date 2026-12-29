/**
 * What building gives the rest of the game (docs/05, docs/07 §8). W owns the builds; the others read only `Provides`,
 * never the name of a build.
 *
 * Frozen for the base game (docs/19).
 */
import type { PlaceId, Stance } from './place';
import type { InteractableId } from './world';

/** The curve that turns the bellows' air into bed temperature. Free forge's is `FINISHED_HEARTH`. */
export interface HearthCurve {
  /** Bed with no air (K). */
  embersK: number;
  /** Bed at full air (K). */
  peakK: number;
  /** Raw air reaching the steel, 1 as in the finished hearth: how fast it scales. */
  rawAir: number;
}

/** Today's hearth, exactly (`HEARTH.embersK`, `HEARTH.peakK` in sim/tuning). */
export const FINISHED_HEARTH: Readonly<HearthCurve> = { embersK: 950, peakK: 1720, rawAir: 1 };
export const RUINED_HEARTH: Readonly<HearthCurve> = { embersK: 950, peakK: 1350, rawAir: 1.6 };

/**
 * A thing the smelting track works at, once it is built and dry. From then on S draws it, and says what floor it covers:
 * its look changes with the work. W draws it only while it is being built or mended.
 */
export type SmeltUnitKind = 'clamp' | 'roastPit' | 'bloomery' | 'stump' | 'steelBox' | 'dressingStone';

export interface SmeltUnit {
  id: string;
  kind: SmeltUnitKind;
  place: PlaceId;
  /** Its foot, and the way it faces: with yaw 0 whoever works it stands on its -Z side. */
  pose: Omit<Stance, 'pitch'>;
  /** It is used up, as a clamp is once it has burnt: no unit any more, and free ground to build on again. S calls it. */
  spent(): void;
}

/** A build as the ledger shows it: what it is, and what is still missing. */
export interface Plan {
  /** The `build` of the `built` happening. */
  id: string;
  name: string;
  state: 'open' | 'begun' | 'done';
  /** `whence`: a sentence on where it comes from, while there is none of it anywhere. */
  needs: readonly { what: string; unit: 'kg' | 'pieces'; want: number; have: number; whence?: string }[];
}

/** Where things can be put down in order: a rack, a shelf, a bin, a hook, the pegs over the hearth. */
export interface Holder {
  id: string;
  name: string;
  place: PlaceId;
  takes: readonly ('bar' | 'tool' | 'blade' | 'small' | 'heap' | 'timber')[];
  /** Where each slot is, for drawing what lies in it. A bin has one slot. */
  slots: readonly { x: number; y: number; z: number; yaw: number; roll: number }[];
  maxKg: number;
}

/** The sum of everything finished so far. A new object whenever anything changes. */
export interface Provides {
  hearth: HearthCurve;
  /** Cooling of a bar in the smithy's air against a closed room: 1.2 with the roof open, 1 when it is shut. */
  draught: number;
  /** Stations of the smithy that work: the hearth, bellows, anvil and tub do from the start. */
  stations: ReadonlySet<InteractableId>;
  units: readonly SmeltUnit[];
  holders: readonly Holder[];
  barrow: boolean;
  /** Height of the finished chimney (m): it draws the steeling fire overnight. */
  chimneyM: number;
}
