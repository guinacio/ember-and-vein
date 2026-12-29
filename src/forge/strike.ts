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
 *
 * Strike v2 phase C (docs/17 §4): each blow reports the crack damage it does per station (`fracture.ts`), and where
 * it parts the bar, whatever the Real damage setting (the game decides what follows). The 3 mm no-op floor is gone:
 * the friction hill slows the last millimetres, a narrow die parts a web driven under `PART.throughM`, and
 * `PART.floorM` only keeps the geometry valid.
 */
import type { BilletMaterialState, BilletShape, StrikeInput, StrikeRest, StrikeResult } from '../contracts/billet';
import { forgeFloorK } from '../contracts/constants';
import { SUPPORT_KINDS } from '../contracts/handling';
import { isBent } from '../contracts/spine';
import { setDown, type Hinge } from './bend';
import { causeOf, chemistryFactor, impactCrack } from './chemistry';
import { dieOf, dieSpread, frictionHill } from './dies';
import { stationFlowPa, strikeStrainRate } from './flow';
import { bendDamage, damageOf, ductility, edgeTension, tension } from './fracture';
import { projectRange } from './section';
import { N, R, at, meanArea, minWidth, recentre, stationCentres } from './shape';
import { curl, squareShare, turnBar } from './turn';
import { HAMMERS, PART, STRIKE, SUPPORT } from './tuning';

export { flowStressPa } from './flow';

// Scratch, reused across calls (forge runs on one thread).
const centres = new Float64Array(N);
const weights = new Float64Array(N);
const mapped = new Float64Array(R * 2);
const gaps = new Float64Array(N);
const widths = new Float64Array(N);
/** Per station, as the blow met it: thickness along the blow, section area, and the share of strain into length. */
const thick = new Float64Array(N);
const areas = new Float64Array(N);
const shares = new Float64Array(N);
const HORN = SUPPORT_KINDS.indexOf('horn');
/** A lower die narrow across the bar: the hardy (M4). */
const HARDY = SUPPORT_KINDS.indexOf('hardy');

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
 * Largest strain in [0, e] that keeps the section at least `PART.floorM` wide in every direction (or no thinner than
 * it already is, if it started below that). A numerical floor: the friction hill and the parting rule act long
 * before it.
 */
function limitByThickness(section: Float32Array, i: number, nu: number, nv: number, e: number, a: number): number {
  const floor = Math.min(PART.floorM, minWidth(section, at(i, 0))) * (1 - 1e-6);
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
  // Phase C: every blow on the bar runs the damage law, so the worker never falls back on its old one.
  const damage = new Float32Array(N);
  /** Stations this blow pulls open across the slag's strings. */
  const pulled = new Uint8Array(N);

  const cold = tempAtHitK < forgeFloorK(carbonPct);
  let energy = Number.isFinite(strike.energyJ) ? Math.max(strike.energyJ, 0) : 0;
  const roll = Number.isFinite(strike.rollRad) ? strike.rollRad : 0;
  const hammer = HAMMERS[strike.hammer] ?? HAMMERS.face;
  // A die with a yaw: the spread rule. Without one: the fixed shares, as before phase B.
  const yaw = strike.die?.yawRad;
  const directed = typeof yaw === 'number' && Number.isFinite(yaw);
  const die = dieOf(strike.hammer, directed ? yaw : 0);
  // Read now: `die` may be a shared scratch (dies.ts). A die this narrow cuts (docs/17 §4.3).
  const dieAlongM = die.alongM;
  const cuts = Math.min(die.alongM, die.acrossM) <= PART.narrowDieM;
  let a = hammer.elongation;
  let onHorn = false;
  const sigmaX = die.footprintSigmaM;
  const cutoff = STRIKE.cutoffSigmas * sigmaX;
  // Blow axis in (u, v), and t across it.
  const nu = -Math.sin(roll);
  const nv = Math.cos(roll);
  const tu = nv;
  const tv = -nu;
  const result: StrikeResult = { strain, peakStrain: 0, cold, tempAtHitK, damage, ...(state.composition ? { pulled } : {}) };
  let hinges: Hinge[] | null = null;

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
    const bent = strike.bends === true && isBent(shape);
    // A part that hangs steeply takes only what falls square on it.
    if (bent) energy *= squareShare(shape, aim, rest.held, nu, nv);
    // A straight bar with the anvil under it is set down as ever: hammering a guide out must not kink a thin tip.
    if (strike.bends === true && energy > 0 && (bent ? gaps[aim]! > SUPPORT.contactM : gaps[aim] === Infinity)) {
      const turned = turnBar(shape, state, rest, gaps, aim, nu, nv, energy, carbonPct);
      // Cold-short iron feels the blow where the bar would bend, whether it bends there or only springs.
      if (turned.at >= 0) damage[turned.at] = impactCrack(state.composition, state.surfaceK[turned.at]!, turned.bendJ, meanArea(shape, turned.at));
      result.setDownM = turned.downM;
      result.bendJ = turned.bendJ;
      energy = Math.max(0, energy - turned.bendJ);
      if (turned.hinges.length > 0) hinges = turned.hinges;
    } else if (energy > 0 && gaps[aim]! > SUPPORT.contactM && Number.isFinite(gaps[aim]!)) {
      const bend = setDown(shape, state, rest.held, gaps, aim, nu, nv, energy, carbonPct);
      if (bend.bendJ > 0) {
        result.setDownM = bend.setDownM;
        result.bendJ = bend.bendJ;
        energy = Math.max(0, energy - bend.bendJ);
        hinges = bend.hinges;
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
  for (let i = 0; i < N; i++) areas[i] = meanArea(shape, i);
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
    thick[i] = h;
    widths[i] = extentAlong(shape.section, i, tu, tv);
    const pressure = stationFlowPa(state, i, carbonPct, strikeStrainRate(energy, h)) *
      frictionHill(die, widths[i]!, h, onHorn);
    resistance += pressure * areas[i]! * shape.ds[i]! * w;
  }
  if (!(energy > 0) || !(resistance > 0)) {
    if (hinges) addBendDamage(damage, pulled, hinges, state, carbonPct);
    return part(result, shape, state, nu, nv, x0, dieAlongM, cuts, rest);
  }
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
    const volume = areas[i]! * shape.ds[i]!;
    shares[i] = share;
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
    if (strike.bends === true && rest && strike.die?.acrossM) {
      // Measured toward the smith, which is the section's other side when the tip is held.
      curl(shape, i, e, share, rest.held === 'tip' ? -strike.die.acrossM : strike.die.acrossM, widths[i]!, thick[i]!, tu, tv);
    }
    if (strain[i]! > peak) peak = strain[i]!;
  }
  result.peakStrain = peak;

  // The crack damage of the blow, on the section it met: strain × tension / ductility (docs/17 §4.2).
  for (let i = 0; i < N; i++) {
    const e = strain[i]!;
    if (!(e > 0)) continue;
    const neighbour = Math.max(i > 0 ? areas[i - 1]! : 0, i < N - 1 ? areas[i + 1]! : 0);
    const tau = tension(shares[i]!, widths[i]!, thick[i]!, areas[i]!, neighbour);
    // Only the sides pulled open are pulled across the strings. A neck is pulled along them, which does no harm.
    pulled[i] = Number(edgeTension(shares[i]!, widths[i]!, thick[i]!) > ACROSS_EDGE);
    const worked = damageOf(e, tau, ductilityAt(state, i, carbonPct, pulled[i] === 1));
    // Cold phosphoric iron: the blow itself, as hard as it falls on this station.
    damage[i] = damage[i]! + worked + impactCrack(state.composition, state.surfaceK[i]!, energy * weights[i]!, areas[i]!);
  }
  if (hinges) addBendDamage(damage, pulled, hinges, state, carbonPct);
  return part(result, shape, state, nu, nv, x0, dieAlongM, cuts, rest);
}

/** Optional per-station state, read as sound steel where absent or short. */
const read = (values: Float32Array | undefined, i: number, sound: number): number =>
  values && i < values.length ? values[i]! : sound;

/** Edge tension above which a blow opens the bar's sides across the slag's strings. */
const ACROSS_EDGE = 0.2;

/**
 * The ductility left in station `i` as the blow meets it, at its surface heat (cracks open at the surface), and with
 * what is in the iron (`chemistry.ts`): a factor of exactly 1 for a clean bar.
 */
export function ductilityAt(state: BilletMaterialState, i: number, carbonPct: number, acrossGrain = false): number {
  return chemistryFactor(state.composition, state.surfaceK[i]!, acrossGrain) * ductility(state.surfaceK[i]!, carbonPct, state.workHardening[i]!, read(state.burn, i, 0), read(state.grain, i, 1),
    read(state.martensite, i, 0));
}

/** A set-down's hinges bend their stations' outer fibres open (docs/17 §4.2, §6 M3). */
function addBendDamage(damage: Float32Array, pulled: Uint8Array, hinges: readonly Hinge[], state: BilletMaterialState, carbonPct: number): void {
  for (const hinge of hinges) {
    const i = hinge.station;
    pulled[i] = 1;
    damage[i] = damage[i]! + bendDamage(hinge.angleRad, ductilityAt(state, i, carbonPct, true));
  }
}

/**
 * Where the blow parts the bar, if it does (docs/17 §4.3), written into `result`. Only a station the blow worked can
 * part, and a part through the web outranks a fracture: it always parts, whatever Real damage says.
 * - Through: under a die that cuts (the upper die's short side, or a hardy under the station), a station inside the
 *   die's contact patch now thinner along the blow than `PART.throughM`. Of several, the thinnest; on a tie, the one
 *   nearer the aim.
 * - Fracture: a station whose crack and this blow's damage reach `PART.fractureAt`. Of several, the one with the
 *   most; on a tie, the one nearer the aim.
 */
function part(
  result: StrikeResult,
  shape: BilletShape,
  state: BilletMaterialState,
  nu: number,
  nv: number,
  x0: number,
  dieAlongM: number,
  cuts: boolean,
  rest: StrikeRest | undefined,
): StrikeResult {
  const { strain, damage } = result;
  let through = -1, thinnest = Infinity;
  let fracture = -1, most = 0;
  // Stations are visited from the tang, so on a tie the later one wins only when it is nearer the aim.
  for (let i = 0; i < N; i++) {
    const worked = strain[i]! > 0;
    const dD = damage![i]!;
    if (!worked && !(dD > 0)) continue;
    const off = Math.abs(centres[i]! - x0);
    const underDie = cuts && off < (dieAlongM + shape.ds[i]!) / 2;
    if (worked && (underDie || (rest !== undefined && rest.support[i] === HARDY))) {
      const h = extentAlong(shape.section, i, nu, nv);
      if (h < PART.throughM && (h < thinnest || (h === thinnest && off < Math.abs(centres[through]! - x0)))) {
        through = i;
        thinnest = h;
      }
    }
    if (dD > 0) {
      const d = read(state.crack, i, 0) + dD;
      if (d >= PART.fractureAt && (d > most || (d === most && off < Math.abs(centres[fracture]! - x0)))) {
        fracture = i;
        most = d;
      }
    }
  }
  if (through >= 0) {
    result.partAt = through;
    result.partCause = 'through';
  } else if (fracture >= 0) {
    result.partAt = fracture;
    result.partCause = causeOf(state.composition, state.surfaceK[fracture]!, result.pulled?.[fracture] === 1, read(state.burn, fracture, 0));
  }
  return result;
}
