/**
 * The trials (docs/06 §3.1): each is a few acts done by the player to the real piece, and ends as its iron and its shape
 * say. The laws are those of `game/tools`, which the mine reads too. No trial asks what the piece is called or how it was made.
 *
 * The wedge's trial is in `core/journey/wedgeTrial.ts`, because it drives a rock core.
 */
import { breaking, type ToolWear } from '../../contracts/tool';
import type { PieceEnd, PieceReading, PieceStation } from '../tools/reading';
import { fromEnd, turned, turnOf } from '../tools/reading';
import { otherEnd, workingEnd } from '../tools/edge';
import { slagBond, toughness01, yieldPa, yieldStrain } from '../tools/strength';

/** How a piece came through. The owner's words and what is wrong with it follow from this. */
export type Outcome =
  | 'held' | 'heldButSpread'
  | 'snapped' | 'bent' | 'blunt' | 'headBroke'
  | 'edgeRolled' | 'edgeChipped' | 'noHook'
  | 'noPin' | 'opened' | 'tore'
  | 'tookSet' | 'splitAlong' | 'springSnapped';

export const passes = (how: Outcome): boolean => how === 'held' || how === 'heldButSpread';

/** What the trial did to the piece, for the shape to keep. */
export type Damage =
  | { type: 'snap'; station: number }
  | { type: 'crack'; station: number }
  | { type: 'bend'; station: number; rad: number }
  /** These places in a bend gave way: it is half as much of a bend now. */
  | { type: 'open'; stations: readonly number[] };

export type TrialSound = 'strike' | 'cut' | 'creak' | 'crack' | 'ring' | 'thud';

/** What one act did. */
export interface Beat {
  text?: string;
  sound: TrialSound;
  /** How far the thing in the picture has moved: the cut's depth, the gate's swing, the spring's bend, the wedge's way in. */
  moved: number;
  /** What the act did to the piece, which keeps it whether the trial is played to its end or not. */
  wear?: ToolWear;
  /** What it is tried on has given way, and stays so however the trial ends. */
  gaveWay?: true;
  end?: { how: Outcome; damage?: Damage };
}

export interface Trial {
  prompt(): string;
  /** The player let go after a wind-up of this much. */
  act(power01: number): Beat;
}

export const NO_WEAR: Readonly<ToolWear> = { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 };

const indexOf = (reading: PieceReading, one: PieceStation) => reading.stations.indexOf(one);
const worst = <T>(list: readonly T[], by: (one: T) => number): T => list.reduce((a, b) => (by(b) < by(a) ? b : a));

// ---------------------------------------------------------------- the pruning hook

/** Strokes through green ash. A hook that is any good takes two branches off in this many. */
export const HOOK_STROKES = 12;
const BRANCH_M = 0.024;
const STROKE_M = 0.004;
/** It still cuts, if a stroke goes this deep. */
const STILL_CUTS_M = 0.002;
/** Less of a curve than this around the branch, and it slides off the end. */
const HOOK_RAD = 0.6;

/** The stretch that cuts: the sharpest part of the outer two thirds. */
function blade(reading: PieceReading): PieceStation[] {
  const outer = fromEnd(reading, workingEnd(reading)).filter((_, i, all) => i < (all.length * 2) / 3);
  const sharp = Math.min(...outer.map((one) => one.cornerRad));
  return outer.filter((one) => one.cornerRad < sharp + 0.15);
}

/** How far the piece curves in the plane of the blade's width, toward its edge (rad). With two edges, toward either. */
function hooked(reading: PieceReading, edge: readonly PieceStation[]): number {
  const [u, v] = turnOf(reading);
  const [eu, ev] = edge.reduce(([a, b], { edgeTo }) => [a + edgeTo[0], b + edgeTo[1]], [0, 0]);
  const sides = Math.hypot(eu, ev);
  if (sides > edge.length / 2) return Math.max(0, (u * eu + v * ev) / sides);
  const [nu, nv] = edge[0]!.thin;
  return Math.abs(u * nv - v * nu);
}

/** Roundness of an edge ground or cut to this corner (m). A square corner does not cut. */
const keenness = (cornerRad: number) => 0.0002 + 0.003 * Math.min(1, Math.max(0, ((cornerRad * 180) / Math.PI - 40) / 50));

export function hookTrial(reading: PieceReading): Trial {
  const edge = blade(reading);
  const mean = (of: (one: PieceStation) => number) => edge.reduce((sum, one) => sum + of(one), 0) / edge.length;
  const hv = mean((one) => one.hv);
  const weak = worst(edge, toughness01);
  const holds = Math.min(1, 0.35 + (0.65 * hooked(reading, edge)) / HOOK_RAD);
  let radiusM = keenness(mean((one) => one.cornerRad)) + mean((one) => one.flatM) / 2;
  let strokes = 0, cutM = 0;
  return {
    prompt: () => 'Hold left mouse, then let go — draw it through the ash',
    act() {
      strokes++;
      const deepM = STROKE_M * holds * Math.min(1, 0.0006 / radiusM);
      cutM += deepM;
      // An edge softer than it should be rolls over the wood's grain.
      radiusM += 2.5e-4 * (200 / hv) ** 2;
      const through = Math.floor(cutM / BRANCH_M) > Math.floor((cutM - deepM) / BRANCH_M);
      const beat: Beat = { sound: through ? 'thud' : 'cut', moved: (cutM % BRANCH_M) / BRANCH_M, ...(through ? { text: 'The branch drops.' } : {}) };
      if (strokes >= 3 && toughness01(weak) < 0.2) {
        return { ...beat, sound: 'crack', text: 'A piece breaks out of the edge.', end: { how: 'edgeChipped', damage: { type: 'crack', station: indexOf(reading, weak) } } };
      }
      if (strokes < HOOK_STROKES) {
        if (holds < 1 && strokes === 2) return { ...beat, text: 'The branch slides along it and off the end.' };
        return deepM < STILL_CUTS_M && strokes > 2 ? { ...beat, text: 'It rubs more than it cuts.' } : beat;
      }
      const how = deepM >= STILL_CUTS_M ? 'held' : holds < 1 && radiusM < 0.0012 ? 'noHook' : 'edgeRolled';
      return { ...beat, text: how === 'held' ? 'The last stroke goes as deep as the first.' : 'It only bruises the bark now.', end: { how } };
    },
  };
}

// ---------------------------------------------------------------- the hinge

/** The gate's pull on its upper hinge (N) as it hangs, as heavy as a grown man, and how far from the bend it acts (m). */
const GATE_N = 800;
const LEVER_M = 0.035;
/** Swung to its stop, it pulls so much harder. A hinge drawn to the anvil's guide and bent there bears that. */
const SLAMMED = 1.5;
const BEND_RAD = 0.8;
const CHEEK_M = 0.002;
const SWINGS = 3;

export function hingeTrial(reading: PieceReading): Trial {
  const eye = reading.eyes.find((one) => one.depth01 >= 1);
  const turnRad = (one: PieceStation) => Math.hypot(...one.turn);
  const steepest = Math.max(...reading.stations.map(turnRad));
  const bend = reading.stations.filter((one) => turnRad(one) > steepest / 3);
  /** Turning force that opens the bend at its weakest place (N·m). A crack leaves less iron, and slag lets the layers slide. */
  const holdsNm = (one: PieceStation) => (yieldPa(one.hv) * one.wideM * one.thickM ** 2 * (1 - one.crack) ** 2 * Math.sqrt(slagBond(one.slag))) / 6;
  const weak = worst(bend.length ? bend : reading.stations, holdsNm);
  let acts = 0;
  const load = (n: number, moved: number, text: string): Beat => {
    const cheekM = eye ? (reading.stations[eye.station]!.wideM - eye.widthM) / 2 - Math.abs(eye.acrossM) : 0;
    if (cheekM < CHEEK_M) return { sound: 'crack', moved, text: 'The eye tears out at its thin side.', end: { how: 'tore', damage: { type: 'crack', station: eye!.station } } };
    const gives = (one: PieceStation) => n * LEVER_M > holdsNm(one);
    if (!gives(weak)) return { sound: 'creak', moved, text };
    return weak.crack >= 0.3 || toughness01(weak) < 0.25
      ? { sound: 'crack', moved, text: 'It tears at the bend, and the gate comes down.', end: { how: 'tore', damage: { type: 'snap', station: indexOf(reading, weak) } } }
      : { sound: 'creak', moved, text: 'The bend opens slowly, and the gate slides off.', end: { how: 'opened', damage: { type: 'open', stations: bend.filter(gives).map((one) => indexOf(reading, one)) } } };
  };
  return {
    prompt: () => ['Click — hang it on the pin', 'Click — let the gate down on it'][acts] ?? 'Click — swing the gate to its stop',
    act() {
      acts++;
      if (acts === 1) {
        return eye && turned(reading) >= BEND_RAD ? { sound: 'ring', moved: 0, text: 'It sits on the pin.' }
          : { sound: 'thud', moved: 0, text: eye ? 'There is no hook to take the bar. It falls off.' : 'There is no eye for the pin.', end: { how: 'noPin' } };
      }
      if (acts === 2) return load(GATE_N, 0, 'It takes the weight.');
      const beat = load(SLAMMED * GATE_N, acts % 2 ? 1 : 0, 'The gate swings and stops.');
      return beat.end || acts < 2 + SWINGS ? beat : { ...beat, text: 'The gate swings and stops. The bend is as it was.', end: { how: 'held' } };
    },
  };
}

// ---------------------------------------------------------------- the spring

const SPRING_RAD = Math.PI / 6;
/** Of the length, how much the clamp holds. */
const CLAMPED = 0.25;
/** It has to come back to within this (rad): 1 degree. */
const TRUE_RAD = Math.PI / 180;
/** Strain at which hard steel breaks, times what is left of its toughness. Tougher iron only bends. */
const BREAKS_AT = 0.012;
/** Strain at which it parts along its layers, with one percent of slag between them. With none there are no layers. */
const PARTS_AT = 0.008;

export interface Sprung {
  /** What is left of the bend when it is let go (rad). */
  setRad: number;
  how: Outcome;
  station: number;
}

/** Bends the free length by `rad`, each part as its own stiffness allows, and lets go. */
export function spring(reading: PieceReading, rad: number, held: PieceEnd = otherEnd(workingEnd(reading))): Sprung {
  const all = fromEnd(reading, held);
  let at = 0;
  const free: { one: PieceStation; toTipM: number }[] = [];
  for (const one of all) {
    const middle = at + one.ds / 2;
    if (middle > CLAMPED * reading.lengthM) free.push({ one, toTipM: reading.lengthM - middle });
    at += one.ds;
  }
  // Pulled at the tip, a place bends by its distance from the tip over its stiffness.
  const bends = free.map(({ one, toTipM }) => ({ one, k: toTipM / (one.wideM * one.thickM ** 3) }));
  const scale = rad / bends.reduce((sum, { one, k }) => sum + k * one.ds, 0);
  let setRad = 0;
  let how: Outcome = 'held';
  let station = 0, most = 0;
  for (const { one, k } of bends) {
    const curve = k * scale;
    const strain = (curve * one.thickM) / 2;
    const yields = yieldStrain(one.hv);
    if (strain > yields) setRad += (curve * (1 - yields / strain)) * one.ds;
    const breaks = strain / (BREAKS_AT * breaking(toughness01(one))), parts = (strain * one.slag) / PARTS_AT;
    if (Math.max(breaks, parts) > Math.max(1, most)) {
      most = Math.max(breaks, parts);
      how = breaks >= parts ? 'springSnapped' : 'splitAlong';
      station = indexOf(reading, one);
    }
  }
  if (how === 'held' && setRad > TRUE_RAD) {
    how = 'tookSet';
    station = indexOf(reading, bends.reduce((a, b) => (b.k * b.one.thickM > a.k * a.one.thickM ? b : a)).one);
  }
  return { setRad, how, station };
}

export function springTrial(reading: PieceReading): Trial {
  let acts = 0;
  return {
    prompt: () => ['Click — clamp it', 'Click — bend it half way', 'Click — bend it to the mark'][acts] ?? 'Click — let it go',
    act() {
      acts++;
      if (acts === 1) return { sound: 'thud', moved: 0, text: 'The jaws hold one end.' };
      if (acts < 4) {
        const rad = (SPRING_RAD * (acts - 1)) / 2;
        const { how, station } = spring(reading, rad);
        if (how === 'springSnapped') return { sound: 'crack', moved: rad, text: 'It snaps.', end: { how, damage: { type: 'snap', station } } };
        if (how === 'splitAlong') return { sound: 'crack', moved: rad, text: 'It opens along its length, like a wet board.', end: { how, damage: { type: 'crack', station } } };
        return { sound: 'creak', moved: rad, text: acts === 2 ? 'It pushes back.' : 'It stands at the mark.' };
      }
      const { setRad, how, station } = spring(reading, SPRING_RAD);
      return how === 'tookSet'
        ? { sound: 'thud', moved: setRad, text: `It comes part of the way back and stays there.`, end: { how, damage: { type: 'bend', station, rad: setRad } } }
        : { sound: 'ring', moved: 0, text: 'It returns straight, and hums.', end: { how: 'held' } };
    },
  };
}
