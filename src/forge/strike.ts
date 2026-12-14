/**
 * Hammer strike deformation.
 *
 * Each station near the hit receives a compressive log strain e, applied to its cross-section as
 * a linear map: scale exp(-e) along the blow axis n, exp((1 - a) e) along the perpendicular t,
 * and the slab length by exp(a e), where a is the hammer's elongation share (less once the station
 * nears its maximum length). The map has
 * determinant exp(-a e), so area * ds (station volume) is conserved exactly, and a linear map keeps
 * a convex outline convex with the same orientation. A separate translation pins the
 * lower surface to its pre-impact height.
 *
 * With `StrikeInput.rest` (playtest S1 and F7, docs/15) the support under the bar bounds the blow from below:
 * - a station standing off the anvil over a finite gap is first set down onto it (bend.ts), and what energy that
 *   leaves forges it;
 * - a station under the hammer that hangs over more air than a blow reaches takes no strain, so a half-face blow
 *   over the heel end or the step edge sets a shoulder, and the blow's energy goes into the metal that is carried;
 * - over the horn the bar spreads: less of the strain goes into length.
 * A bar lying flat, every station under the hammer touching, is struck exactly as without `rest`.
 *
 * Strike v2 phase A (docs/17 §3): each station resists with its flow stress at the blow's strain rate (the hammer's
 * speed over the station's thickness), times the friction hill of the die's contact patch, so a thin section under a
 * wide die resists and the last millimetres come slowly. A blow is flagged cold below the steel's working floor,
 * `forgeFloorK(carbonPct)`.
 *
 * Strike v2 phase B (docs/17 §5.1): with `StrikeInput.die.yawRad` the share `a` is no longer fixed per hammer. Each
 * station's comes from its contact patch (`dies.ts`): the die's length along the bar over its width across, cut to
 * the bar's width and, along the horn, to the horn's strip. The face on 24 mm stock lands on the old 0.5; the peen
 * across the bar draws (a 0.72), turned along it it spreads (a 0.26), and a wide bar spreads less under the face.
 * Without a die (or a yaw) a blow keeps the fixed shares of `HAMMERS`.
 */
import type { BilletMaterialState, BilletShape, StrikeInput, StrikeRest, StrikeResult } from '../contracts/billet';
import { forgeFloorK } from '../contracts/constants';
import { SUPPORT_KINDS } from '../contracts/handling';
import { setDown } from './bend';
import { dieOf, dieSpread, frictionHill } from './dies';
import { stationFlowPa, strikeStrainRate } from './flow';
import { projectRange } from './section';
import { N, R, at, meanArea, minWidth, recentre, stationCentres } from './shape';
import { HAMMERS, STRIKE, SUPPORT } from './tuning';

export { flowStressPa } from './flow';

// Scratch, reused across calls (forge runs on one thread).
const centres = new Float64Array(N);
const weights = new Float64Array(N);
const mapped = new Float64Array(R * 2);
const gaps = new Float64Array(N);
const widths = new Float64Array(N);
const HORN = SUPPORT_KINDS.indexOf('horn');

/** `rest` when it describes this bar (arrays of one entry per station), else nothing: the blow is the M1 strike. */
const usable = (rest: StrikeRest | undefined): StrikeRest | undefined =>
  rest && rest.clearanceM?.length === N && rest.contact01?.length === N && rest.support?.length === N ? rest : undefined;

/**
 * The share of its blow a station takes when it hangs `gapM` over the surface under it: all of it close to the
 * surface, none beyond a blow's reach, and a straight line between (`SUPPORT` says why it is soft).
 */
export function reach01(gapM: number): number {
  if (gapM <= SUPPORT.reachFullM) return 1;
  if (!(gapM < SUPPORT.reachM)) return 0;
  return (SUPPORT.reachM - gapM) / (SUPPORT.reachM - SUPPORT.reachFullM);
}

function surfaceAtCentres(surfaceK: ArrayLike<number>, x: number): number {
  if (x <= centres[0]!) return surfaceK[0]!;
  for (let i = 1; i < N; i++) {
    if (x <= centres[i]!) {
      const t = (x - centres[i - 1]!) / (centres[i]! - centres[i - 1]!);
      return surfaceK[i - 1]! + (surfaceK[i]! - surfaceK[i - 1]!) * t;
    }
  }
  return surfaceK[N - 1]!;
}

/**
 * Surface temperature at `x` metres from the tang, interpolated between station centres: what a blow there
 * strikes, so a readout that wants to agree with the blow reads it too.
 */
export function surfaceAtM(shape: BilletShape, surfaceK: ArrayLike<number>, x: number): number {
  stationCentres(shape.ds, centres);
  return surfaceAtCentres(surfaceK, x);
}

/** Writes station `i`'s outline mapped by strain `e` into `out` (packed u, v). */
function mapSection(
  section: Float32Array,
  i: number,
  nu: number,
  nv: number,
  e: number,
  a: number,
  out: Float64Array | Float32Array,
  outOffset: number,
): void {
  const c = Math.exp(-e);
  const s = Math.exp((1 - a) * e);
  // t = n rotated -90 degrees: (nv, -nu) = (cos roll, sin roll).
  const tu = nv;
  const tv = -nu;
  const base = at(i, 0);
  for (let j = 0; j < R; j++) {
    const u = section[base + j * 2]!;
    const v = section[base + j * 2 + 1]!;
    const pn = (u * nu + v * nv) * c;
    const pt = (u * tu + v * tv) * s;
    out[outOffset + j * 2] = pn * nu + pt * tu;
    out[outOffset + j * 2 + 1] = pn * nv + pt * tv;
  }
}

/**
 * Largest strain in [0, e] that keeps the section at least `STRIKE.minThicknessM` wide in every
 * direction (or no thinner than it already is, if it started below that).
 */
function limitByThickness(section: Float32Array, i: number, nu: number, nv: number, e: number, a: number): number {
  const floor = Math.min(STRIKE.minThicknessM, minWidth(section, at(i, 0))) * (1 - 1e-6);
  mapSection(section, i, nu, nv, e, a, mapped, 0);
  if (minWidth(mapped) >= floor) return e;
  let lo = 0;
  let hi = e;
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    mapSection(section, i, nu, nv, mid, a, mapped, 0);
    if (minWidth(mapped) >= floor) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Station `i`'s extent along (du, dv) (m), without allocating. */
function extentAlong(section: Float32Array, i: number, du: number, dv: number): number {
  let low = Infinity, high = -Infinity;
  const base = at(i, 0);
  for (let j = 0; j < R; j++) {
    const d = section[base + j * 2]! * du + section[base + j * 2 + 1]! * dv;
    if (d < low) low = d;
    if (d > high) high = d;
  }
  return high - low;
}

// Lowest projection relative to the section centre in the current hammer frame.
const underside = (section: Float32Array, i: number, nu: number, nv: number) => projectRange(section, i, nu, nv)[0];

export function applyStrike(
  shape: BilletShape,
  state: BilletMaterialState,
  strike: StrikeInput,
  carbonPct: number,
): StrikeResult {
  const strain = new Float32Array(N);
  const length = stationCentres(shape.ds, centres);
  const x0 = strike.atM;
  const onBar = Number.isFinite(x0) && x0 >= 0 && x0 <= length;
  const tempAtHitK = surfaceAtCentres(state.surfaceK, onBar ? x0 : Math.min(Math.max(x0 || 0, 0), length));
  if (!onBar) return { strain, peakStrain: 0, cold: false, tempAtHitK };

  const cold = tempAtHitK < forgeFloorK(carbonPct);
  let energy = Number.isFinite(strike.energyJ) ? Math.max(strike.energyJ, 0) : 0;
  const roll = Number.isFinite(strike.rollRad) ? strike.rollRad : 0;
  const hammer = HAMMERS[strike.hammer] ?? HAMMERS.face;
  // A die with a yaw: the spread rule. Without one: the fixed shares, as before phase B.
  const yaw = strike.die?.yawRad;
  const directed = typeof yaw === 'number' && Number.isFinite(yaw);
  const die = dieOf(strike.hammer, directed ? yaw : 0);
  let a = hammer.elongation;
  let onHorn = false;
  const sigmaX = die.footprintSigmaM;
  const cutoff = STRIKE.cutoffSigmas * sigmaX;
  // Blow axis in (u, v), and t across it.
  const nu = -Math.sin(roll);
  const nv = Math.cos(roll);
  const tu = nv;
  const tv = -nu;
  const result: StrikeResult = { strain, peakStrain: 0, cold, tempAtHitK };

  // The lower die. Without it every station under the hammer counts as carried, as before.
  const rest = usable(strike.rest);
  if (rest) {
    // A gap that is not a number is no support at all.
    for (let i = 0; i < N; i++) gaps[i] = rest.clearanceM[i]! >= 0 ? rest.clearanceM[i]! : Infinity;
    // The station whose slab holds the blow, found as the anvil rule finds it.
    let aim = N - 1;
    for (let i = 0, end = 0; i < N; i++) {
      end += shape.ds[i]!;
      if (x0 <= end) {
        aim = i;
        break;
      }
    }
    if (energy > 0 && gaps[aim]! > SUPPORT.contactM && Number.isFinite(gaps[aim]!)) {
      const bend = setDown(shape, state, rest.held, gaps, aim, nu, nv, energy, carbonPct);
      if (bend.bendJ > 0) {
        result.setDownM = bend.setDownM;
        result.bendJ = bend.bendJ;
        energy = Math.max(0, energy - bend.bendJ);
      }
    }
    if (rest.support[aim] === HORN) {
      onHorn = true;
      a = hammer.hornElongation;
    }
  }

  // Resistance of the material under the footprint: sum of die pressure * slab volume * weight, the die pressure
  // being the flow stress at the blow's strain rate times the friction hill. Plastic work of strain e_i = e0 * w_i
  // is sum(p_i * V_i * e_i), which must equal the usable blow energy, so smaller and hotter sections take more
  // strain, and a section thin under a wide die takes less. The rate reads the energy left after a set-down: the
  // bend has slowed the hammer by what it took, so a blow that lands forges as a blow of what is left.
  let resistance = 0;
  for (let i = 0; i < N; i++) {
    // The final tapered slab can span more than a hammer footprint.
    const dx = i === N-1 && shape.endScale !== undefined
      ? Math.max(0, length - shape.ds[i] - x0) : centres[i]! - x0;
    if (Math.abs(dx) > cutoff) {
      weights[i] = 0;
      continue;
    }
    let w = Math.exp((-dx * dx) / (2 * sigmaX * sigmaX));
    if (rest) {
      const carried = reach01(gaps[i]!);
      if (carried < 1) w *= carried;
    }
    weights[i] = w;
    const h = extentAlong(shape.section, i, nu, nv);
    widths[i] = extentAlong(shape.section, i, tu, tv);
    const pressure = stationFlowPa(state, i, carbonPct, strikeStrainRate(energy, h)) *
      frictionHill(die, widths[i]!, h, onHorn);
    resistance += pressure * meanArea(shape, i) * shape.ds[i]! * w;
  }
  if (!(energy > 0) || !(resistance > 0)) return result;
  const e0 = (STRIKE.efficiency * energy) / resistance;

  let peak = 0;
  for (let i = 0; i < N; i++) {
    const w = weights[i]!;
    if (w <= 0) continue;
    let e = Math.min(STRIKE.maxStrain, e0 * w);
    if (!(e > 1e-9)) continue;
    // A station that is nearly fully drawn out takes the rest of the blow as sideways spread.
    const room = Math.max(0, Math.log(STRIKE.maxStationM / shape.ds[i]!));
    const share = Math.min(directed ? 1 - dieSpread(die, widths[i]!, onHorn) : a, room / e);
    const support = underside(shape.section, i, nu, nv);
    const volume = meanArea(shape, i) * shape.ds[i]!;
    e = limitByThickness(shape.section, i, nu, nv, e, share);
    mapSection(shape.section, i, nu, nv, e, share, shape.section, at(i, 0));
    if (!(e > 1e-9)) continue;
    recentre(shape.section, i);
    const shift = support - underside(shape.section, i, nu, nv);
    shape.offset[2 * i]! += shift * nu;
    shape.offset[2 * i + 1]! += shift * nv;
    // ds *= exp(a e) analytically; dividing the stored volume by the stored area instead keeps
    // float32 rounding from drifting the volume over many blows.
    shape.ds[i] = volume / meanArea(shape, i);
    strain[i] = e;
    if (strain[i]! > peak) peak = strain[i]!;
  }
  result.peakStrain = peak;
  return result;
}
