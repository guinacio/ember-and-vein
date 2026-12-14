/**
 * The set-down bend (playtest S1, docs/15 Part 3).
 *
 * A blow on a station that stands off the anvil over a finite gap first bends the bar down onto it. The bar is a
 * rigid-plastic beam: it yields at a plastic hinge once the blow's moment there reaches the plastic moment
 *   Mp = flow stress × area × thickness along the blow / 4        (σ·b·h²/4 for a rectangle)
 * and turning a hinge by θ takes the work Mp·θ, paid from the blow's usable energy.
 *
 * - Cantilever (the bar rests only toward the held end): the hinge forms where lever arm / Mp is largest between
 *   the last rest and the blow, and everything beyond it turns down.
 * - Three-point (it rests on both sides): the hinge is under the hammer and the drop is a tent, zero at both
 *   rests; a drop d turns the hinge by d·(1/a + 1/b), a and b being the distances to the rests.
 *
 * A hinge turns until the energy is spent, the aim station lands, or another station lands first. That station is
 * then a rest and the next hinge forms against it: a cantilever whose end has touched goes on as three-point.
 * With no rest toward the held end there is no hinge: the tongs carry that part, and they give.
 *
 * A carried station is the exception. Hovering no deeper than a blow reaches, with every rest it has within a
 * face width, the hammer's own face bears on the rest beside it (M1's bridged and overhung blows: a dent turned
 * down). Such a blow forges, and it sets the station down only when that takes a small share of it, as a thin
 * hot tip does. Bending stout stock over so short a span would swallow the blow, and turning the bar back would
 * swallow the next: measured, hit-and-turn drawing lost half its length that way.
 *
 * Carrying ends where forging does. A station hovering deeper than `carriedDepth` times the thickness it has left
 * to forge is not carried: the blow could do little to it where it hangs, so it bends it down whatever that
 * takes. Without this a thin tip half set down, arched 8 mm up between two near rests, was a dead end: too dear
 * to land for a tenth of a blow, and nearly too thin for the blow to do anything else.
 *
 * The drop is written to `shape.offset` only, along −n (n is the blow axis, which points away from the anvil for
 * either grip). Sections and `ds` are untouched, so the volume is exact. The bar's tilt is ignored, as the strike
 * ignores it: a drop along the bar's own normal closes cos(tilt) of it in height, so a station never goes below
 * the surface. M3 replaces this last step (a hinge angle on a station frame instead of an offset ramp); the yield
 * rule and the hinge choice carry over.
 */
import type { BilletMaterialState, BilletShape, StrikeRest } from '../contracts/billet';
import { REF_STRAIN_RATE, stationFlowPa } from './flow';
import { projectRange } from './section';
import { N, meanArea, stationCentres } from './shape';
import { STRIKE, SUPPORT } from './tuning';

export interface Hinge {
  kind: 'cantilever' | 'threePoint';
  /** The station the hinge formed at. */
  station: number;
  /** How far it turned (rad); for three-point, both sides together. */
  angleRad: number;
  /** The largest drop it gave any station (m). */
  dropM: number;
  /** The plastic work it took (J). */
  workJ: number;
}

export interface SetDown {
  /** The largest drop of any station (m). */
  setDownM: number;
  /** Blow energy the set-down used (J). */
  bendJ: number;
  /** The aim station ended on the anvil. */
  landed: boolean;
  /** The hammer's face bore on a rest beside the blow: set down only if that was cheap, else left to be forged. */
  carried: boolean;
  /** The hinges, in the order they formed. */
  hinges: Hinge[];
}

/** A set-down bends slower than a blow squeezes (`STRIKE.bendRateShare`). */
const BEND_RATE = REF_STRAIN_RATE * STRIKE.bendRateShare;

/** Plastic moment (N·m) of station `i` about the axis across the blow (nu, nv). */
export function plasticMomentNm(
  shape: Readonly<BilletShape>,
  state: BilletMaterialState,
  i: number,
  nu: number,
  nv: number,
  carbonPct: number,
): number {
  const [low, high] = projectRange(shape.section, i, nu, nv);
  return (stationFlowPa(state, i, carbonPct, BEND_RATE) * meanArea(shape as BilletShape, i) * (high - low)) / 4;
}

// Scratch, reused across calls (forge runs on one thread).
const centres = new Float64Array(N);
const dropped = new Float64Array(N);
const before = new Float64Array(N);

/**
 * Sets the bar down toward the anvil under a blow of `energyJ` on station `at`, along −(nu, nv).
 *
 * `gaps` is each station's clearance (m, Infinity over nothing) and is updated in place to what the set-down
 * leaves, so the caller can go on to forge what has landed. Only a finite gap is closed: with nothing under the
 * aim station there is nothing to set it down onto.
 */
export function setDown(
  shape: BilletShape,
  state: BilletMaterialState,
  held: StrikeRest['held'],
  gaps: Float64Array,
  at: number,
  nu: number,
  nv: number,
  energyJ: number,
  carbonPct: number,
): SetDown {
  const hinges: Hinge[] = [];
  stationCentres(shape.ds, centres);
  dropped.fill(0);
  // Station indices run from the tang; the free end is at the high ones unless the tip is held.
  const toFree = held === 'tip' ? -1 : 1;
  const onBar = (i: number) => i >= 0 && i < N;
  const rests = (i: number) => gaps[i]! <= SUPPORT.restM;
  const span = (i: number, j: number) => Math.abs(centres[i]! - centres[j]!);
  /** The nearest rest from the aim station toward the free end (+1) or the held end (−1), or −1. */
  const restToward = (side: 1 | -1) => {
    for (let i = at + side * toFree; onBar(i); i += side * toFree) if (rests(i)) return i;
    return -1;
  };

  const nearHeld = restToward(-1), nearFree = restToward(1);
  // What the blow could still forge away here: with little of it left, a blow on the station can only bend it.
  const [low, high] = projectRange(shape.section, at, nu, nv);
  const depth = Math.min(SUPPORT.reachM, SUPPORT.carriedDepth * (high - low - STRIKE.minThicknessM));
  const carried = gaps[at]! <= depth && (nearHeld >= 0 || nearFree >= 0) &&
    (nearHeld < 0 || span(at, nearHeld) <= SUPPORT.spanM) && (nearFree < 0 || span(nearFree, at) <= SUPPORT.spanM);
  const budget = STRIKE.bendEfficiency * Math.max(energyJ, 0) * (carried ? SUPPORT.carriedShare : 1);
  let left = budget;
  if (carried) before.set(gaps);
  const moment = (i: number) => plasticMomentNm(shape, state, i, nu, nv, carbonPct);
  const lower = (i: number, d: number) => {
    dropped[i] = dropped[i]! + d;
    gaps[i] = Math.max(0, gaps[i]! - d);
  };

  while (hinges.length < SUPPORT.maxHinges && left > 0 && gaps[at]! > SUPPORT.contactM && Number.isFinite(gaps[at]!)) {
    const heldRest = restToward(-1), freeRest = restToward(1);
    if (heldRest < 0) break;

    if (freeRest < 0) {
      // Cantilever: the blow's moment at h is force × lever, so the bar yields first where lever / Mp is largest.
      let hinge = heldRest, mp = 0, best = -1;
      for (let i = heldRest; i !== at; i += toFree) {
        const m = moment(i);
        const score = span(at, i) / m;
        if (score > best) {
          best = score;
          hinge = i;
          mp = m;
        }
      }
      let angle = left / mp;
      let spent = true;
      for (let i = hinge + toFree; onBar(i); i += toFree) {
        const most = gaps[i]! / span(i, hinge);
        if (most < angle) {
          angle = most;
          spent = false;
        }
      }
      let dropM = 0;
      for (let i = hinge + toFree; onBar(i); i += toFree) {
        const d = angle * span(i, hinge);
        lower(i, d);
        if (d > dropM) dropM = d;
      }
      const workJ = spent ? left : mp * angle;
      left = spent ? 0 : left - workJ;
      hinges.push({ kind: 'cantilever', station: hinge, angleRad: angle, dropM, workJ });
    } else {
      // Three-point: a tent between the rests, its ridge under the hammer.
      const a = span(at, heldRest), b = span(freeRest, at);
      const mp = moment(at);
      const turn = 1 / a + 1 / b;
      let d = left / (mp * turn);
      let spent = true;
      const share = (i: number) => (toFree * (i - at) < 0 ? span(i, heldRest) / a : span(freeRest, i) / b);
      for (let i = heldRest + toFree; i !== freeRest; i += toFree) {
        const most = gaps[i]! / share(i);
        if (most < d) {
          d = most;
          spent = false;
        }
      }
      for (let i = heldRest + toFree; i !== freeRest; i += toFree) lower(i, d * share(i));
      const workJ = spent ? left : mp * turn * d;
      left = spent ? 0 : left - workJ;
      hinges.push({ kind: 'threePoint', station: at, angleRad: d * turn, dropM: d, workJ });
    }
  }

  const landed = gaps[at]! <= SUPPORT.contactM;
  if (carried && !landed) {
    // Not cheap: nothing is bent, and the blow forges the bar where it hovers.
    gaps.set(before);
    return { setDownM: 0, bendJ: 0, landed, carried, hinges: [] };
  }
  let setDownM = 0;
  for (let i = 0; i < N; i++) {
    const d = dropped[i]!;
    if (!(d > 0)) continue;
    shape.offset[2 * i] = shape.offset[2 * i]! - d * nu;
    shape.offset[2 * i + 1] = shape.offset[2 * i + 1]! - d * nv;
    if (d > setDownM) setDownM = d;
  }
  const bendJ = budget > 0 ? Math.min(energyJ, (budget - left) / STRIKE.bendEfficiency) : 0;
  return { setDownM, bendJ, landed, carried, hinges };
}
