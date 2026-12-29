/**
 * What a blow does through a tool that stands between the hammer and the bar: the hardy under it, which parts it, and the
 * eye punch and the drift on it, which open a hole for a handle without losing iron (docs/04 §8.4 and §8.5). Pure.
 *
 * All three are paid from the blow's energy against the flow stress of the metal there, so hot metal gives and cold metal
 * does not, and all three open the bar across its grain, which is where slag shows.
 *
 * **An eye takes no metal away.** `BilletShape` holds only metal, so its outline stays what it was and the hole lies beside
 * it (`Eye`). What is seen is the metal pushed apart by the hole: `swell` gives that outline, for the mesh alone.
 */
import type { BilletMaterialState, BilletShape, StrikeResult } from '../contracts/billet';
import { forgeFloorK } from '../contracts/constants';
import type { Eye } from '../contracts/workpiece';
import { causeOf, impactCrack } from './chemistry';
import { REF_STRAIN_RATE, stationFlowPa } from './flow';
import { damageOf } from './fracture';
import { projectRange } from './section';
import { at as pointAt, lengthM, meanArea, N, R } from './shape';
import { ductilityAt, surfaceAtM } from './strike';
import { PART, STRIKE } from './tuning';

export const EYE = {
  /** The punch's end: an oval along the bar (m). */
  punch: { lengthM: 0.022, widthM: 0.01 },
  /** The drift's fullest part (m). */
  drift: { lengthM: 0.032, widthM: 0.02 },
  /** Iron left on each side of an eye, at least (m). */
  cheekM: 0.004,
  /** Iron between an eye and the end of the bar (m). */
  endM: 0.01,
  /** From one side the punch goes this deep, then stands on metal squeezed against the anvil: it feels solid. */
  solid01: 0.62,
  /** Work to sink the punch, over flow stress × the volume it displaces: the metal is hemmed in all round, and a hand tool bounces. */
  sink: 6,
  /** Pressure on the drift's sides over the flow stress. */
  wall: 3,
  /** Two blows this near along the bar are at the same eye (m). */
  sameM: 0.013,
} as const;

/** Work to drive the hardy in, over flow stress × width × depth × the wedge it opens. */
const HARDY = { work: 5, slope: 0.36, holdsM: 0.0012 } as const;

/** Distance of an eye's middle from the tang (m). */
export function eyeAtM(shape: Readonly<BilletShape>, eye: Readonly<Eye>): number {
  let x = 0;
  for (let i = 0; i < eye.station; i++) x += shape.ds[i]!;
  return x + eye.along01 * shape.ds[eye.station]!;
}

function stationOf(shape: Readonly<BilletShape>, atM: number): { station: number; along01: number } {
  let x = 0;
  for (let i = 0; i < N; i++) {
    if (atM <= x + shape.ds[i]! || i === N - 1) return { station: i, along01: Math.min(1, Math.max(0, (atM - x) / shape.ds[i]!)) };
    x += shape.ds[i]!;
  }
  return { station: N - 1, along01: 1 };
}

export interface ToolBlow {
  atM: number;
  /** As `StrikeInput.rollRad`. */
  rollRad: number;
  energyJ: number;
}

/** What the forge says of a blow through a tool; the damage goes to the worker as a strike's does. */
export type ToolResult = Pick<StrikeResult, 'tempAtHitK' | 'cold' | 'damage' | 'pulled' | 'partAt' | 'partCause'>;

function toolResult(shape: BilletShape, state: BilletMaterialState, blow: ToolBlow, carbonPct: number): ToolResult & { damage: Float32Array } {
  const tempAtHitK = surfaceAtM(shape, state.surfaceK, blow.atM);
  return { tempAtHitK, cold: tempAtHitK < forgeFloorK(carbonPct), damage: new Float32Array(N) };
}

/** Marks where the crack this opened reaches through. */
function breaks(result: ToolResult & { damage: Float32Array }, state: BilletMaterialState, i: number): void {
  if ((state.crack?.[i] ?? 0) + result.damage[i]! < PART.fractureAt) return;
  result.partAt = i;
  result.partCause = causeOf(state.composition, state.surfaceK[i]!, result.pulled?.[i] === 1, state.burn?.[i]);
}

/** Station `i` pulled open by `pull` (strain) across its strings, as a hole is driven into it. */
function pullOpen(result: ToolResult & { damage: Float32Array }, state: BilletMaterialState, i: number, pull: number, carbonPct: number): void {
  result.damage[i] = damageOf(pull, 1, ductilityAt(state, i, carbonPct, true));
  if (state.composition) (result.pulled = new Uint8Array(N))[i] = 1;
  breaks(result, state, i);
}

/**
 * How much deeper a blow drives a bar onto the hardy (m), `depthM` in already. The whole bar's thickness along the blow is
 * `throughM`; less than a parting web left, and it falls. Until then the edge under it is where cold-short iron snaps.
 */
export function cutOnHardy(shape: BilletShape, state: BilletMaterialState, blow: ToolBlow, depthM: number, carbonPct: number): ToolResult & { depthM: number; throughM: number; parts: boolean } {
  const result = toolResult(shape, state, blow, carbonPct);
  const { station: i } = stationOf(shape, blow.atM);
  const nu = -Math.sin(blow.rollRad), nv = Math.cos(blow.rollRad);
  const [low, high] = projectRange(shape.section, i, nu, nv);
  const [left, right] = projectRange(shape.section, i, nv, -nu);
  const throughM = high - low;
  const flow = stationFlowPa(state, i, carbonPct, REF_STRAIN_RATE);
  // Work grows with the square of the depth: the wedge is wider the deeper it is.
  const perM2 = HARDY.work * flow * (right - left) * HARDY.slope;
  const next = Math.min(throughM, Math.sqrt(depthM * depthM + (STRIKE.efficiency * Math.max(0, blow.energyJ)) / perM2));
  const parts = next >= throughM - HARDY.holdsM;
  if (!parts) {
    result.damage[i] = impactCrack(state.composition, state.surfaceK[i]!, Math.max(0, blow.energyJ), meanArea(shape, i));
    breaks(result, state, i);
  }
  return { ...result, depthM: next, throughM, parts };
}

export interface EyeBlow extends ToolResult {
  eyes: Eye[];
  damage: Float32Array;
  /** `sinks` and `opens` are going on; the rest are the moments worth a word. */
  said: 'sinks' | 'solid' | 'through' | 'opens' | 'full';
}

/** The eye at `atM`, or -1. */
export const eyeNear = (shape: Readonly<BilletShape>, eyes: readonly Eye[], atM: number): number =>
  eyes.findIndex((eye) => Math.abs(eyeAtM(shape, eye) - atM) < EYE.sameM);

/** Half the bar's width beside an eye on each side of it, thinned as the hole stretches it around (m): the thinner. */
export function cheekM(shape: Readonly<BilletShape>, eye: Readonly<Eye>): number {
  const [low, high] = projectRange(shape.section as Float32Array, eye.station, -Math.sin(eye.axisRad), Math.cos(eye.axisRad));
  return Math.min(high - eye.acrossM, eye.acrossM - low) / (1 + 0.6 * (eye.widthM / eye.lengthM) ** 2);
}

/** One blow on the punch over the bar. `acrossM` is where it stands from the section's middle, along the blow's own across. */
export function punchEye(
  shape: BilletShape, state: BilletMaterialState, eyes: readonly Eye[], blow: ToolBlow & { acrossM: number }, carbonPct: number,
): EyeBlow | { blocked: string } {
  const result = toolResult(shape, state, blow, carbonPct);
  const next = eyes.map((eye) => ({ ...eye }));
  const nu = -Math.sin(blow.rollRad), nv = Math.cos(blow.rollRad);
  let k = eyeNear(shape, next, blow.atM);
  if (k < 0) {
    if (next.length >= 2) return { blocked: 'Two eyes are as many as one bar will carry.' };
    const { station, along01 } = stationOf(shape, blow.atM);
    const long = EYE.punch.lengthM / 2 + EYE.endM;
    if (blow.atM < long || blow.atM > lengthM(shape) - long) return { blocked: 'Too near the end: it would burst out. An eye wants a centimetre of iron beyond it.' };
    if (next.some((eye) => Math.abs(eyeAtM(shape, eye) - blow.atM) < EYE.drift.lengthM)) return { blocked: 'Too near the other eye.' };
    // Driven down through the face that looks up. Across it, the blow's own (cos, sin) is this axis's across.
    const eye: Eye = { station, along01, axisRad: Math.atan2(-nv, -nu), acrossM: blow.acrossM, ...EYE.punch, depth01: 0 };
    if (cheekM(shape, eye) < EYE.cheekM) return { blocked: 'Too near the edge: leave 4 mm of iron on each side of the eye.' };
    k = next.push(eye) - 1;
  }
  const eye = next[k]!;
  const { station: i } = eye;
  if (eye.depth01 >= 1) return { blocked: 'That eye is through. Open it with the drift (T).' };
  const facing = -(Math.cos(eye.axisRad) * nu + Math.sin(eye.axisRad) * nv);
  if (Math.abs(facing) < 0.7) return { blocked: 'The eye runs the other way through the bar. Turn it (Q).' };
  const first = facing > 0;
  if (first && eye.depth01 >= EYE.solid01) return { ...result, eyes: next, said: 'solid' };
  const [low, high] = projectRange(shape.section, i, nu, nv);
  const volume = (Math.PI / 4) * eye.lengthM * eye.widthM * (high - low);
  const by = (STRIKE.efficiency * Math.max(0, blow.energyJ)) / (EYE.sink * stationFlowPa(state, i, carbonPct, REF_STRAIN_RATE) * volume);
  const was = eye.depth01;
  eye.depth01 = Math.min(first ? EYE.solid01 : 1, was + by);
  // The metal beside the punch is pulled open across its strings, as much as the punch is wide against the bar.
  const [near, far] = projectRange(shape.section, i, nv, -nu);
  const pull = ((eye.depth01 - was) * eye.widthM) / (far - near);
  pullOpen(result, state, i, pull, carbonPct);
  return { ...result, eyes: next, said: eye.depth01 >= 1 ? 'through' : first && eye.depth01 >= EYE.solid01 ? 'solid' : 'sinks' };
}

/** One blow on the drift in the eye at `atM`. */
export function driftEye(shape: BilletShape, state: BilletMaterialState, eyes: readonly Eye[], blow: ToolBlow, carbonPct: number): EyeBlow | { blocked: string } {
  const result = toolResult(shape, state, blow, carbonPct);
  const next = eyes.map((eye) => ({ ...eye }));
  const eye = next[eyeNear(shape, next, blow.atM)];
  if (!eye) return { blocked: 'There is no eye here to open. Punch one first (T).' };
  if (eye.depth01 < 1) return { blocked: 'It is not through yet: punch it from the other side (Q twice).' };
  const { station: i } = eye;
  const nu = -Math.sin(blow.rollRad), nv = Math.cos(blow.rollRad);
  if (Math.abs(Math.cos(eye.axisRad) * nu + Math.sin(eye.axisRad) * nv) < 0.7) return { blocked: 'The eye runs the other way through the bar. Turn it (Q).' };
  if (eye.widthM >= EYE.drift.widthM - 1e-6) return { ...result, eyes: next, said: 'full' };
  const [low, high] = projectRange(shape.section, i, nu, nv);
  const perM = EYE.wall * stationFlowPa(state, i, carbonPct, REF_STRAIN_RATE) * (high - low) * (eye.lengthM + eye.widthM);
  const was = eye.widthM;
  const wide = Math.min(EYE.drift.widthM, was + (STRIKE.efficiency * Math.max(0, blow.energyJ)) / perM);
  const share = (wide - EYE.punch.widthM) / (EYE.drift.widthM - EYE.punch.widthM);
  eye.widthM = wide;
  eye.lengthM = Math.max(eye.lengthM, EYE.punch.lengthM + share * (EYE.drift.lengthM - EYE.punch.lengthM));
  if (cheekM(shape, eye) < EYE.cheekM) return { blocked: 'The cheeks are as thin as they may be. Any wider and the eye would split.' };
  // The thinner cheek takes the stretch.
  const pull = (wide - was) / (was + 2 * cheekM(shape, eye));
  pullOpen(result, state, i, pull, carbonPct);
  return { ...result, eyes: next, said: wide >= EYE.drift.widthM - 1e-6 ? 'full' : 'opens' };
}

/** How far the bar is pushed apart `x` metres along it from the middle of `eye` (m). */
function openedM(eye: Readonly<Eye>, x: number): number {
  // Past the hole the swelling runs out over the same length again as the wall beside it.
  const reach = eye.lengthM / 2 + 0.008;
  return Math.abs(x) >= reach ? 0 : eye.widthM * Math.min(1, eye.depth01) * Math.cos((Math.PI / 2) * (x / reach)) ** 2;
}

/** The bar as it looks with its eyes: the metal on each side of a hole stands out by half the hole. The shape itself without any. */
export function swell(shape: BilletShape, eyes: readonly Eye[] | undefined): BilletShape {
  if (!eyes?.length) return shape;
  const section = shape.section.slice();
  let begins = 0;
  for (let i = 0; i < N; i++) {
    const x = begins + shape.ds[i]! / 2;
    begins += shape.ds[i]!;
    for (const eye of eyes) {
      const out = openedM(eye, x - eyeAtM(shape, eye)) / 2;
      if (!(out > 0)) continue;
      const tu = -Math.sin(eye.axisRad), tv = Math.cos(eye.axisRad);
      for (let j = 0; j < R; j++) {
        const p = pointAt(i, j);
        const side = section[p]! * tu + section[p + 1]! * tv - eye.acrossM;
        const by = Math.abs(side) < 1e-6 ? 0 : Math.sign(side) * out;
        section[p] = section[p]! + by * tu;
        section[p + 1] = section[p + 1]! + by * tv;
      }
    }
  }
  return { ...shape, section };
}

