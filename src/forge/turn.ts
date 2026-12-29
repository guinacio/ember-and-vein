/**
 * Bending a bar over an edge or the horn, and back (docs/04 §8.3). The yield rule and the hinges are `bend.ts`'s; what
 * differs is that the stations beyond a hinge turn with it (`BilletShape.bend`) and are not only shifted. Sections and
 * slab lengths are untouched, so the metal's volume is exact however often a bar is bent.
 *
 * - **Down** (the bar rests only toward the hand): the joints past the last rest turn, the nearest first, each as far as
 *   the edge's or the horn's own curve lets it. So the horn gives its curve, and the anvil's edge a tight corner.
 * - **Back** (it rests on both sides, a hump): the joints about the hammer turn the other way. A joint that was bent
 *   gives back its bend before a straight one takes a new one.
 *
 * Only a blow with `StrikeInput.bends` comes here. The arm that holds the bar cannot stand against a stout cold section:
 * the blow then lifts the tongs and springs the bar, and nothing stays bent.
 */
import type { BilletMaterialState, BilletShape, StrikeRest } from '../contracts/billet';
import { newSpine, spineOf } from '../contracts/spine';
import { plasticMomentNm, type Hinge } from './bend';
import { projectRange } from './section';
import { meanArea, N, stationCentres } from './shape';
import { upAt } from './spine';
import { STRIKE, SUPPORT } from './tuning';

export const TURN = {
  /** The bending moment the tongs and the bar's own weight stand against at half a blow's worth (N·m). */
  heldNm: 600,
  /** Young's modulus, cold and at a red heat (Pa): what the bar stores and gives back before anything stays bent. */
  coldE: 200e9,
  hotE: 100e9,
  /** Share of a blow that a part standing upright still takes. */
  fromSide: 0.4,
  /** Less than this is only sprung (rad). */
  leastRad: 0.012,
  /** One blow turns the bar no further than this (rad): then the hammer has slid off. */
  mostRad: 0.7,
  /**
   * Curl: the difference in lengthening between the struck edge and the other, as a share of the blow's own, for a bar
   * at least `flat` times as wide as thick struck farther out than `from` of its half width.
   */
  curl: 0.6,
  flat: 2.2,
  from: 0.45,
} as const;

/** The curve a bend follows over an edge (m), where `StrikeRest.radiusM` names none. */
const EDGE_RADIUS_M = 0.007;

export interface Turned {
  hinges: Hinge[];
  /** The station the blow loads most, whether the bar bent there or only sprang; -1 where nothing holds it. */
  at: number;
  /** Blow energy it used (J). */
  bendJ: number;
  /** How far the struck station went down (m). */
  downM: number;
}

const centres = new Float64Array(N);
const spine = newSpine();

/**
 * The share of a blow that meets station `i` square on. A part that hangs steeply takes little of it, with the anvil in
 * the way. One that stands up is struck over from the side, though never with a full swing.
 */
export function squareShare(shape: Readonly<BilletShape>, i: number, held: StrikeRest['held'], nu: number, nv: number): number {
  const [along] = upAt(spineOf(shape, spine), i, held, nu, nv);
  const standing = (held === 'tip' ? -along : along) > 0;
  return Math.max(standing ? TURN.fromSide : 0, 1 - along * along);
}

/**
 * Turns the bar under a blow of `energyJ` at station `aim`, and lowers `gaps` by what that closes. (nu, nv) is up at the
 * held end.
 */
export function turnBar(
  shape: BilletShape, state: BilletMaterialState, rest: Readonly<StrikeRest>, gaps: Float64Array, aim: number,
  nu: number, nv: number, energyJ: number, carbonPct: number,
): Turned {
  const nothing: Turned = { hinges: [], at: -1, bendJ: 0, downM: 0 };
  const { held } = rest;
  const toFree = held === 'tip' ? -1 : 1;
  const restToward = (side: 1 | -1) => {
    for (let i = aim + side * toFree; i >= 0 && i < N; i += side * toFree) if (gaps[i]! <= SUPPORT.restM) return i;
    return -1;
  };
  let from = restToward(-1);
  const beyond = restToward(1);
  if (from < 0) return nothing;
  stationCentres(shape.ds, centres);
  spineOf(shape, spine);
  const span = (i: number, j: number) => Math.abs(centres[i]! - centres[j]!);
  const bend = shape.bend ?? new Float32Array(N * 2);
  /** The joint between station `i` and the one before it on the hand's side, as an index into `bend`. */
  const jointOf = (i: number) => (toFree > 0 ? i : i + 1);
  /** Up across the bar at station `i`. */
  const across = (i: number): [number, number] => {
    const [, v, u] = upAt(spine, i, held, nu, nv);
    const size = Math.hypot(v, u) || 1;
    return [u / size, v / size];
  };
  const [au, av] = across(aim);
  const moment = (i: number) => plasticMomentNm(shape, state, i, ...across(i), carbonPct);
  const thickness = (i: number) => {
    const [low, high] = projectRange(shape.section, i, ...across(i));
    return high - low;
  };
  const back = beyond >= 0;
  // Down turns the free end toward the anvil, back turns both sides up about the hammer.
  const way = back ? 1 : -1;
  const turned = (i: number, [u, v]: [number, number]) => way * (bend[2 * jointOf(i)]! * v + bend[2 * jointOf(i) + 1]! * u);

  // A slab that begins on the face and stands up from there touches it too: what holds the bar is the one before.
  while (!back && from - toFree >= 0 && from - toFree < N && gaps[from - toFree]! <= SUPPORT.restM && turned(from, across(from)) < -1e-9) from -= toFree;

  // The hinge: where the lever over the moment it takes is largest.
  let hinge = aim, arm = 0;
  if (!back) {
    let best = -1;
    for (let i = from + toFree; ; i += toFree) {
      const lever = span(aim, i) + shape.ds[i]! / 2;
      const score = lever / moment(i);
      if (score > best) [best, hinge, arm] = [score, i, lever];
      if (i === aim) break;
    }
  } else arm = (span(aim, from) * span(aim, beyond)) / (span(aim, from) + span(aim, beyond));
  const mp = moment(hinge);
  const h = thickness(hinge);
  const stiffness = (state.surfaceK[hinge]! > 900 ? TURN.hotE : TURN.coldE) * (meanArea(shape, hinge) * h * h) / 12;
  const sprungJ = (mp * mp * arm) / (6 * stiffness);
  const workJ = STRIKE.bendEfficiency * energyJ * (back ? 1 : TURN.heldNm / (TURN.heldNm + mp)) - sprungJ;
  const angle = Math.min(TURN.mostRad, workJ / mp);
  if (!(angle >= TURN.leastRad)) return { hinges: [], at: hinge, bendJ: energyJ, downM: 0 };

  const hinges: Hinge[] = [];
  let left = angle, downM = 0;
  const radiusM = rest.radiusM ?? EDGE_RADIUS_M;
  /** Turns the joint at `i` by up to `most`, no further than lets anything beyond it land. Gives what it turned. */
  const turnAt = (i: number, most: number): void => {
    let by = Math.min(left, most);
    const a = Math.max(1e-6, span(i, from)), b = back ? Math.max(1e-6, span(beyond, i)) : 0;
    /** How far station `k` goes down for each radian. */
    const drop = (k: number) => {
      if (!back) return toFree * (k - i) < 0 ? 0 : span(k, i) + shape.ds[i]! / 2;
      if (toFree * (k - from) <= 0 || toFree * (beyond - k) <= 0) return 0;
      const share = toFree * (k - i) <= 0 ? span(k, from) / a : span(beyond, k) / b;
      return share * ((a * b) / (a + b));
    };
    // A slab that slopes is nearest the anvil where it begins, and its gap was read there: that end is what lands.
    const lands = (k: number) => (back ? drop(k) : drop(k) - shape.ds[k]! / 2);
    for (let k = 0; k < N; k++) if (lands(k) > 1e-4 && Number.isFinite(gaps[k]!)) by = Math.min(by, gaps[k]! / lands(k));
    if (!(by > 0)) return;
    const [u, v] = across(i);
    const j = 2 * jointOf(i);
    bend[j] = bend[j]! + way * v * by;
    bend[j + 1] = bend[j + 1]! + way * u * by;
    for (let k = 0; k < N; k++) gaps[k] = Math.max(0, gaps[k]! - Math.max(0, lands(k)) * by);
    downM += drop(aim) * by;
    left -= by;
    hinges.push({ kind: back ? 'threePoint' : 'cantilever', station: i, angleRad: by, dropM: drop(aim) * by, workJ: mp * by });
  };
  const inReach = (i: number) => i !== (toFree > 0 ? 0 : N - 1);
  if (back) {
    // Bent joints give back first, the nearest to the hammer before the others; what is left bends the bar at the hammer.
    const bent: number[] = [];
    for (let i = from + toFree; i !== beyond + toFree; i += toFree) if (inReach(i) && turned(i, across(i)) < -1e-9) bent.push(i);
    bent.sort((p, q) => span(p, aim) - span(q, aim));
    for (const i of bent) turnAt(i, -turned(i, across(i)));
    if (inReach(aim)) turnAt(aim, Math.max(0, shape.ds[aim]! / thickness(aim) - Math.max(0, turned(aim, [au, av]))));
  } else {
    // A bend that stands up comes down where it was made, before the bar bends anywhere new.
    for (let i = from + toFree; left > 0; i += toFree) {
      const was = inReach(i) ? turned(i, across(i)) : 0;
      if (was < -1e-9) turnAt(i, -was);
      if (i === aim) break;
    }
    for (let i = hinge; left > 0; i += toFree) {
      if (inReach(i)) {
        const was = turned(i, across(i));
        // No corner tighter than what the bar bends over, and over the anvil no further than flat on it.
        const corner = Math.max(0, shape.ds[i]! / (radiusM + thickness(i) / 2) - Math.max(0, was));
        turnAt(i, Math.min(corner, gaps[i]! / shape.ds[i]!));
      }
      if (i === aim) break;
    }
  }
  if (hinges.length === 0) return nothing;
  shape.bend = bend;
  return { hinges, at: hinge, bendJ: Math.min(energyJ, energyJ * ((angle - left) / angle)), downM };
}

/**
 * A blow near one edge of a flat bar lengthens that edge, so the bar curls away from it (`e`: the station's strain, `share`:
 * how much of it went into length, `acrossM`: where the hammer landed toward the held bar's near side, `widthM`: the
 * section's width). (tu, tv) points to that side.
 */
export function curl(shape: BilletShape, i: number, e: number, share: number, acrossM: number, widthM: number, thickM: number, tu: number, tv: number): void {
  const out = Math.abs(acrossM) / (widthM / 2);
  if (i === 0 || !(out > TURN.from) || widthM < TURN.flat * thickM) return;
  const by = (TURN.curl * Math.min(1, (out - TURN.from) / (1 - TURN.from)) * share * e * shape.ds[i]!) / widthM;
  const bend = shape.bend ??= new Float32Array(N * 2);
  const side = -Math.sign(acrossM);
  bend[2 * i] = bend[2 * i]! + side * tv * by;
  bend[2 * i + 1] = bend[2 * i + 1]! + side * tu * by;
}
