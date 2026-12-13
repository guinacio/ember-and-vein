/**
 * Hammer strike deformation.
 *
 * Each station near the hit receives a compressive log strain e, applied to its cross-section as
 * a linear map: scale exp(-e) along the blow axis n, exp((1 - a) e) along the perpendicular t,
 * and the slab length by exp(a e), where a is the hammer's elongation share (less once the station
 * nears its maximum length). The map has
 * determinant exp(-a e), so area * ds (station volume) is conserved exactly, and a linear map keeps
 * a convex outline convex with the same orientation. A separate translation pins the
 * lower surface to its pre-impact height in freehand mode. The optional pattern
 * die works about the local centre and does not apply this translation.
 */
import type { BilletMaterialState, BilletShape, StrikeInput, StrikeResult } from '../contracts/billet';
import { TEMP_K } from '../contracts/constants';
import { N, R, at, meanArea, minWidth, recentre, stationCentres } from './shape';
import { press } from './patterns';
import { FLOW, HAMMERS, STRIKE } from './tuning';

/** Flow stress (Pa) at temperature `tempK`, docs/07 §3.2. */
export function flowStressPa(tempK: number, workHardening: number, carbonPct: number): number {
  const t01 = Math.min(Math.max((tempK - FLOW.refK) / FLOW.spanK, 0), FLOW.maxT01);
  const wh = Math.min(Math.max(workHardening, 0), 1);
  return (
    FLOW.sigma0Pa *
    (1 + FLOW.carbonGainPerPct * Math.max(carbonPct, 0)) *
    (1 + FLOW.hardeningGain * wh) *
    Math.exp(-FLOW.decay * t01)
  );
}

// Scratch, reused across calls (forge runs on one thread).
const centres = new Float64Array(N);
const weights = new Float64Array(N);
const mapped = new Float64Array(R * 2);

/** Surface temperature at `x` metres along the bar, interpolated between station centres. */
function surfaceAt(surfaceK: Float32Array, x: number): number {
  if (x <= centres[0]!) return surfaceK[0]!;
  for (let i = 1; i < N; i++) {
    if (x <= centres[i]!) {
      const t = (x - centres[i - 1]!) / (centres[i]! - centres[i - 1]!);
      return surfaceK[i - 1]! + (surfaceK[i]! - surfaceK[i - 1]!) * t;
    }
  }
  return surfaceK[N - 1]!;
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

// Lowest projection relative to the section centre in the current hammer frame.
function underside(section: Float32Array, i: number, nu: number, nv: number) {
  let low = Infinity;
  for (let j = 0; j < R; j++) {
    const k = at(i, j);
    low = Math.min(low, section[k]! * nu + section[k + 1]! * nv);
  }
  return low;
}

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
  const tempAtHitK = surfaceAt(state.surfaceK, onBar ? x0 : Math.min(Math.max(x0 || 0, 0), length));
  if (!onBar) return { strain, peakStrain: 0, cold: false, tempAtHitK };

  const cold = tempAtHitK < TEMP_K.plasticFloor;
  const energy = Number.isFinite(strike.energyJ) ? Math.max(strike.energyJ, 0) : 0;
  const roll = Number.isFinite(strike.rollRad) ? strike.rollRad : 0;
  const hammer = HAMMERS[strike.hammer] ?? HAMMERS.face;
  const a = hammer.elongation;
  const sigmaX = hammer.footprintSigmaM;
  const cutoff = STRIKE.cutoffSigmas * sigmaX;

  // Resistance of the material under the footprint: sum of flow stress * slab volume * weight.
  // Plastic work of strain e_i = e0 * w_i is sum(sigma_i * V_i * e_i), which must equal the
  // usable blow energy, so smaller (thinner) and hotter sections take more strain.
  let resistance = 0;
  for (let i = 0; i < N; i++) {
    // The final tapered slab can span more than a hammer footprint.
    const dx = i === N-1 && shape.endScale !== undefined
      ? Math.max(0, length - shape.ds[i] - x0) : centres[i]! - x0;
    if (Math.abs(dx) > cutoff) {
      weights[i] = 0;
      continue;
    }
    const w = Math.exp((-dx * dx) / (2 * sigmaX * sigmaX));
    weights[i] = w;
    const tEff = (1 - FLOW.coreWeight) * state.surfaceK[i]! + FLOW.coreWeight * state.coreK[i]!;
    const sigma = flowStressPa(tEff, state.workHardening[i]!, carbonPct);
    resistance += sigma * meanArea(shape, i) * shape.ds[i]! * w;
  }
  if (!(energy > 0) || !(resistance > 0)) return { strain, peakStrain: 0, cold, tempAtHitK };
  const e0 = (STRIKE.efficiency * energy) / resistance;

  // Blow axis in (u, v).
  const nu = -Math.sin(roll);
  const nv = Math.cos(roll);
  let peak = 0;
  for (let i = 0; i < N; i++) {
    const w = weights[i]!;
    if (w <= 0) continue;
    let e = Math.min(STRIKE.maxStrain, e0 * w);
    if (!(e > 1e-9)) continue;
    // A station that is nearly fully drawn out takes the rest of the blow as sideways spread.
    const room = Math.max(0, Math.log(STRIKE.maxStationM / shape.ds[i]!));
    const share = Math.min(a, room / e);
    const support = underside(shape.section, i, nu, nv);
    const volume = meanArea(shape, i) * shape.ds[i]!;
    if (strike.pattern) {
      if (cold || state.surfaceK[i]! < TEMP_K.plasticFloor) continue;
      e = press(shape, strike.pattern, i, e);
    } else {
      e = limitByThickness(shape.section, i, nu, nv, e, share);
      mapSection(shape.section, i, nu, nv, e, share, shape.section, at(i, 0));
    }
    if (!(e > 1e-9)) continue;
    recentre(shape.section, i);
    // The assisted die already scales around the section centroid. Pinning its
    // underside as well would bend straight stock and bias it toward one face.
    // Keep any prior freehand displacement when the player enables assistance.
    if (!strike.pattern) {
      const shift = support - underside(shape.section, i, nu, nv);
      shape.offset[2 * i]! += shift * nu;
      shape.offset[2 * i + 1]! += shift * nv;
    }
    // ds *= exp(a e) analytically; dividing the stored volume by the stored area instead keeps
    // float32 rounding from drifting the volume over many blows.
    shape.ds[i] = volume / meanArea(shape, i);
    strain[i] = e;
    if (strain[i]! > peak) peak = strain[i]!;
  }
  return { strain, peakStrain: peak, cold, tempAtHitK };
}
