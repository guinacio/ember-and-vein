/**
 * Round 4 playtest: what the anvil can know of the next blow before it lands, for the advice line (docs/17 §4.6). The
 * blows themselves are tried in `coach.ts`.
 *
 * - `webUnderDie`: the thinnest section along the blow among the stations the die's contact length overlaps at the
 *   aim. That is the forge's own reach for a web driven through (`strike.ts`, the through rule), so the parting
 *   warning reads the web the blow can part, not only the station under the aim.
 * - `createNextBlow`: the same for the anvil's readout, which is built every frame, kept until what it reads changes.
 * - `createDeadAim`: the words for an aim where a blow would move nothing (docs/18 U14), kept the same way, since
 *   finding the way out can solve the contact several times.
 */
import type { BilletShape } from '../../contracts/billet';
import type { BarPose } from '../../contracts/handling';
import type { Grip } from '../../contracts/workpiece';
import { extentAlong } from '../../forge/bench';

/**
 * The thinnest section along a blow at roll `rollRad` (m) among the stations whose slab overlaps a die `dieAlongM`
 * long centred at `atM`; Infinity off the bar.
 */
export function webUnderDie(shape: Readonly<BilletShape>, atM: number, dieAlongM: number, rollRad: number): number {
  const nu = -Math.sin(rollRad), nv = Math.cos(rollRad);
  let start = 0, thinnest = Infinity;
  for (let i = 0; i < shape.ds.length; i++) {
    const ds = shape.ds[i]!;
    if (Math.abs(start + ds / 2 - atM) < (dieAlongM + ds) / 2) {
      thinnest = Math.min(thinnest, extentAlong(shape as BilletShape, i, nu, nv));
    }
    start += ds;
  }
  return thinnest;
}

export const emptyShape = (from: Readonly<BilletShape>): BilletShape => ({
  ds: new Float32Array(from.ds.length),
  section: new Float32Array(from.section.length),
  offset: new Float32Array(from.offset.length),
});

/** Writes `from` over `into`, arrays by value (into the arrays `into` has) and the rest as `{ ...from }` would. */
export function copyShapeInto(into: BilletShape, from: Readonly<BilletShape>): void {
  if (into.section.length !== from.section.length || into.ds.length !== from.ds.length || into.offset.length !== from.offset.length) {
    Object.assign(into, emptyShape(from));
  }
  into.ds.set(from.ds);
  into.section.set(from.section);
  into.offset.set(from.offset);
  if (from.endScale === undefined) delete into.endScale; else into.endScale = from.endScale;
  if (from.endBias === undefined) delete into.endBias; else into.endBias = from.endBias;
  if (from.cutEdges === undefined) delete into.cutEdges; else into.cutEdges = from.cutEdges;
  if (from.trimmed === undefined) delete into.trimmed; else into.trimmed = from.trimmed;
  if (from.trimmedTang === undefined) delete into.trimmedTang; else into.trimmedTang = from.trimmedTang;
  if (from.bend === undefined) delete into.bend; else into.bend = from.bend.slice();
}

const sameArray = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/** `a` and `b` are the same outline: every array by value, the taper and the cut faces. */
function sameShape(a: Readonly<BilletShape>, b: Readonly<BilletShape>): boolean {
  return a.endScale === b.endScale && a.endBias?.[0] === b.endBias?.[0] && a.endBias?.[1] === b.endBias?.[1]
    && a.cutEdges === b.cutEdges && a.trimmed === b.trimmed && a.trimmedTang === b.trimmedTang
    && (a.bend === b.bend || (!!a.bend && !!b.bend && sameArray(a.bend, b.bend)))
    && sameArray(a.ds, b.ds) && sameArray(a.offset, b.offset) && sameArray(a.section, b.section);
}

/**
 * How long a set of trial blows stands while nothing but the metal's state under them changes (s): its heat, and
 * what the worker carries with it (work hardening, crack, grain). A bar on the anvil loses a few kelvin a frame, which
 * moves a blow's reach by little, and the snapshot that follows a blow (its hardening) comes a frame or two after
 * the shape: four times a second keeps the line on the metal as it is without striking every frame.
 */
export const TRIAL_REFRESH_S = 0.25;

export interface NextBlow {
  /** `webUnderDie`, kept while the bar, the aim, the die's length and the roll stay as they were. */
  web(shape: Readonly<BilletShape>, atM: number, dieAlongM: number, rollRad: number): number;
  /** Forget what is kept: the next call measures afresh. */
  clear(): void;
}

/**
 * A generation number for the bar, by value: the same while the outline is the same, one more each time it differs.
 * Generation 0 is never handed out. A blow changes the outline in place (`WorkpieceStore.strike`), so a kept result
 * cannot go by the object.
 */
export function createShapeTracker(): (shape: Readonly<BilletShape>) => number {
  let seen: BilletShape | null = null;
  let generation = 0;
  return (shape) => {
    if (seen && sameShape(seen, shape)) return generation;
    seen ??= emptyShape(shape);
    copyShapeInto(seen, shape);
    return ++generation;
  };
}

/** Where the bar is and how it is held, which settles what is under a station: the dead aim's words are kept by it. */
export interface DeadAimAsk {
  pose: Readonly<BarPose>;
  /** The roll shown, which the contact is solved at, and the one the hand asks for, which Q reads. */
  rollRad: number;
  rollTargetRad: number;
  /** The station under the aim. */
  station: number;
  grip: Readonly<Grip>;
}

export interface DeadAim {
  /**
   * The words for a dead aim (`say`, which may solve the contact several times: `wayOut`), kept and handed back while
   * the bar, its pose, both rolls, the aim station and the grip stay as they were (docs/18 U14).
   */
  words(shape: Readonly<BilletShape>, ask: Readonly<DeadAimAsk>, say: () => string): string;
  /** Forget what is kept. */
  clear(): void;
}

export function createDeadAim(): DeadAim {
  const track = createShapeTracker();
  let kept: { generation: number; x: number; z: number; tiltRad: number; across?: boolean; rollRad: number; rollTargetRad: number;
    station: number; end: Grip['end']; fromEndM: number; words: string; } | null = null;
  return {
    words(shape, { pose, rollRad, rollTargetRad, station, grip }, say) {
      const generation = track(shape);
      if (kept && kept.generation === generation && kept.x === pose.x && kept.z === pose.z && kept.tiltRad === pose.tiltRad && kept.across === pose.across
        && kept.rollRad === rollRad && kept.rollTargetRad === rollTargetRad && kept.station === station
        && kept.end === grip.end && kept.fromEndM === grip.fromEndM) {
        return kept.words;
      }
      kept = {
        generation, x: pose.x, z: pose.z, tiltRad: pose.tiltRad, across: pose.across, rollRad, rollTargetRad, station, end: grip.end,
        fromEndM: grip.fromEndM, words: say(),
      };
      return kept.words;
    },
    clear() {
      kept = null;
    },
  };
}

export function createNextBlow(): NextBlow {
  /** The bar the kept results were read from, by value. */
  const track = createShapeTracker();

  /** What the kept web was measured for; generation 0 is none (`track` starts at 1). */
  const webKey = { generation: 0, atM: 0, dieAlongM: 0, rollRad: 0, value: Infinity };

  return {
    web(shape, atM, dieAlongM, rollRad) {
      const gen = track(shape);
      if (webKey.generation === gen && webKey.atM === atM && webKey.dieAlongM === dieAlongM && webKey.rollRad === rollRad) {
        return webKey.value;
      }
      webKey.generation = gen;
      webKey.atM = atM;
      webKey.dieAlongM = dieAlongM;
      webKey.rollRad = rollRad;
      return (webKey.value = webUnderDie(shape, atM, dieAlongM, rollRad));
    },
    clear() {
      webKey.generation = 0;
    },
  };
}
