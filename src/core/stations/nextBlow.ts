/**
 * Round 4 playtest: what the anvil can know of the next blow before it lands, for the advice line (docs/17 §4.6).
 *
 * - `webUnderDie`: the thinnest section along the blow among the stations the die's contact length overlaps at the
 *   aim. That is the forge's own reach for a web driven through (`strike.ts`, the through rule), so the parting
 *   warning reads the web the blow can part, not only the station under the aim.
 * - `trialBlow`: one blow through the forge on a copy of the bar, and the guide's errors it would leave at a station.
 *   The forge is the measure of how far a blow goes; nothing here guesses at it.
 * - `createNextBlow`: both for the anvil's readout, which is built every frame. They are kept until what they read
 *   changes, and the trial blows strike one bar kept for them, so a frame where nothing moved strikes nothing and
 *   allocates nothing.
 * - `createDeadAim`: the words for an aim where a blow would move nothing (docs/18 U14), kept the same way, since
 *   finding the way out can solve the contact several times.
 */
import type {
  BilletMaterialState, BilletShape, HammerKind, Pattern, StrikeInput, StrikeRest,
} from '../../contracts/billet';
import { BILLET } from '../../contracts/constants';
import type { BarContact, BarPose } from '../../contracts/handling';
import type { Grip } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { extentAlong } from '../../forge/bench';
import { compareStation } from '../../forge/patterns';
import type { LighterBlow } from '../../game/guidance';
import { blowEnergyJ, POWER_CAPS, type PowerKey } from '../../game/hammering';
import { blowMaterial, type BlowState } from '../workpiece';

const N = BILLET.stations;

/** The guide's errors at a station after a trial blow (m, current minus target, as `GuideNumbers`). */
export interface BlowTrial {
  thicknessErrM: number;
  widthErrM: number;
}

/** What a tap and each key up to the one in use would leave at the station, as `AdviceFacts.afterBlow`. */
export type AfterBlows = Partial<Record<LighterBlow, BlowTrial>>;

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

const emptyShape = (from: Readonly<BilletShape>): BilletShape => ({
  ds: new Float32Array(from.ds.length),
  section: new Float32Array(from.section.length),
  offset: new Float32Array(from.offset.length),
});

/** Writes `from` over `into`, arrays by value (into the arrays `into` has) and the rest as `{ ...from }` would. */
function copyShapeInto(into: BilletShape, from: Readonly<BilletShape>): void {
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
    && sameArray(a.ds, b.ds) && sameArray(a.offset, b.offset) && sameArray(a.section, b.section);
}

/**
 * `blow` struck on a copy of `shape` (the bar is left as it is), and what it leaves of the guide `pattern` at
 * `station`; null when the station lies outside the guide. A one-off: it copies the bar. The anvil's readout uses
 * `createNextBlow`, which keeps its copy.
 */
export function trialBlow(
  shape: Readonly<BilletShape>,
  material: Readonly<BilletMaterialState>,
  blow: StrikeInput,
  carbonPct: number,
  pattern: Pattern,
  station: number,
): BlowTrial | null {
  const trial = emptyShape(shape);
  copyShapeInto(trial, shape);
  return strikeTrial(trial, material, blow, carbonPct, pattern, station);
}

function strikeTrial(
  trial: BilletShape, material: Readonly<BilletMaterialState>, blow: StrikeInput, carbonPct: number, pattern: Pattern,
  station: number,
): BlowTrial | null {
  forge.applyStrike(trial, material as BilletMaterialState, blow, carbonPct);
  const after = compareStation(trial, pattern, station);
  return after ? { thicknessErrM: after.thicknessErrM, widthErrM: after.widthErrM } : null;
}

/**
 * How long a set of trial blows stands while nothing but the metal's state under them changes (s): its heat, and
 * what the worker carries with it (work hardening, crack, grain). A bar on the anvil loses a few kelvin a frame, which
 * moves a blow's reach by little, and the snapshot that follows a blow (its hardening) comes a frame or two after
 * the shape: four times a second keeps the line on the metal as it is without striking every frame. Anything else
 * the trial reads, below, starts a fresh one at once.
 */
export const TRIAL_REFRESH_S = 0.25;

/** The blow the trials are for, but for its energy, and the guide station they are read at. */
export interface TrialAsk {
  atM: number;
  /** The roll the blow would meet the bar at (`materialRoll`): as the hammer would strike it this frame. */
  rollRad: number;
  hammer: HammerKind;
  yawRad: number;
  /** The key in use: a tap and every key up to it are tried. */
  power: PowerKey;
  pattern: Pattern;
  /** The station the advice is for: the one under the aim. */
  station: number;
  carbonPct: number;
}

export interface NextBlow {
  /** `webUnderDie`, kept while the bar, the aim, the die's length and the roll stay as they were. */
  web(shape: Readonly<BilletShape>, atM: number, dieAlongM: number, rollRad: number): number;
  /**
   * What a tap and a full blow at each key up to `ask.power` would leave of the guide at `ask.station`, struck now on
   * the bar resting as `contact` holds it from the `held` end, on metal in `state`. Kept, and handed back as the same
   * object, while the bar, the aim station, the die, the roll, the rest, the key, the guide and the steel stay as
   * they were and less than `TRIAL_REFRESH_S` has passed on `nowS`; struck afresh otherwise.
   */
  afterBlows(
    shape: Readonly<BilletShape>, state: BlowState, contact: Readonly<BarContact>, held: StrikeRest['held'],
    ask: Readonly<TrialAsk>, nowS: number,
  ): AfterBlows;
  /** Forget what is kept: the next call strikes afresh. */
  clear(): void;
}

const BLOWS = ['tap', 1, 2, 3] as const;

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
  let kept: { generation: number; x: number; z: number; tiltRad: number; rollRad: number; rollTargetRad: number;
    station: number; end: Grip['end']; fromEndM: number; words: string; } | null = null;
  return {
    words(shape, { pose, rollRad, rollTargetRad, station, grip }, say) {
      const generation = track(shape);
      if (kept && kept.generation === generation && kept.x === pose.x && kept.z === pose.z && kept.tiltRad === pose.tiltRad
        && kept.rollRad === rollRad && kept.rollTargetRad === rollTargetRad && kept.station === station
        && kept.end === grip.end && kept.fromEndM === grip.fromEndM) {
        return kept.words;
      }
      kept = {
        generation, x: pose.x, z: pose.z, tiltRad: pose.tiltRad, rollRad, rollTargetRad, station, end: grip.end,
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

  /** The bar each trial is struck on: the live one copied in before every blow. */
  let trial: BilletShape | null = null;
  const material = {} as BilletMaterialState;
  const rest: StrikeRest = {
    held: 'tang', clearanceM: new Float32Array(N), contact01: new Float32Array(N), support: new Uint8Array(N),
  };
  const blow: StrikeInput = { atM: 0, rollRad: 0, energyJ: 0, hammer: 'face', die: { yawRad: 0 }, rest };
  const out: AfterBlows = {};
  /** What `out` was struck for; null before the first trial or after `clear`. */
  let kept: (TrialAsk & { generation: number; atS: number }) | null = null;

  /** Whether `rest` already holds `contact` from `held`; copies it in when not. */
  const sameRest = (contact: Readonly<BarContact>, held: StrikeRest['held']): boolean => {
    const same = rest.held === held && sameArray(rest.clearanceM, contact.clearanceM)
      && sameArray(rest.contact01, contact.contact01) && sameArray(rest.support, contact.support);
    if (!same) {
      rest.held = held;
      rest.clearanceM.set(contact.clearanceM);
      rest.contact01.set(contact.contact01);
      rest.support.set(contact.support);
    }
    return same;
  };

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
    afterBlows(shape, state, contact, held, ask, nowS) {
      const gen = track(shape);
      const restSame = sameRest(contact, held);
      if (kept && restSame && kept.generation === gen && kept.station === ask.station && kept.rollRad === ask.rollRad
        && kept.hammer === ask.hammer && kept.yawRad === ask.yawRad && kept.power === ask.power
        && kept.pattern === ask.pattern && kept.carbonPct === ask.carbonPct
        && nowS >= kept.atS && nowS - kept.atS < TRIAL_REFRESH_S) {
        return out;
      }
      trial ??= emptyShape(shape);
      blowMaterial(state, material);
      blow.atM = ask.atM;
      blow.rollRad = ask.rollRad;
      blow.hammer = ask.hammer;
      blow.die!.yawRad = ask.yawRad;
      for (const key of BLOWS) {
        delete out[key];
        if (key !== 'tap' && key > ask.power) continue;
        blow.energyJ = blowEnergyJ(key === 'tap' ? 0 : POWER_CAPS[key]);
        copyShapeInto(trial, shape);
        const after = strikeTrial(trial, material, blow, ask.carbonPct, ask.pattern, ask.station);
        if (after) out[key] = after;
      }
      kept = { ...ask, generation: gen, atS: nowS };
      return out;
    },
    clear() {
      kept = null;
      webKey.generation = 0;
    },
  };
}
