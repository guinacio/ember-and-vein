/** What the smithy says about the piece whatever station has the smith's hands. Pure rules. */
import { SIM } from '../contracts/constants';
import type { StationEffect } from '../contracts/station';
import type { PieceLocation, PieceStatus } from '../contracts/workpiece';

export interface HeatFacts {
  /** Some station is above its burn point. */
  burning: boolean;
  maxSurfaceK: number;
  /**
   * Replay fix B1: the coarsest prior-austenite grain among the stations still hot enough to coarsen it further
   * (1 as supplied, up to 4.5). Omitted means none is.
   */
  growingGrain?: number;
  /** Replay fix B1: the hottest surface minus the steel's burn point (K), negative below it. Omitted means far below. */
  marginK?: number;
  /** How fast the hottest surface is rising (K/s), smoothed over about a second (`followRise`). Omitted means 0. */
  riseKps?: number;
  /**
   * The coal bed minus the steel's burn point (K). In the fire the bar heats toward the bed and no hotter, so a bed
   * below the burn point cannot burn it however fast it is rising. Omitted means no limit.
   */
  bedMarginK?: number;
}

/** The hottest surface the last time it was read, and how fast it was rising: what `followRise` carries along. */
export interface HeatRise {
  /** The sim's reset/cut count and tick when read: a new generation starts over, the same tick changes nothing. */
  generation: number;
  tick: number;
  maxSurfaceK: number;
  riseKps: number;
}

/** The rise rate is smoothed over about this long (s): longer than one stroke of the bellows. */
export const RISE_SMOOTHING_S = 1;

/**
 * Follow the hottest surface from one snapshot to the next and smooth how fast it rises, in sim time
 * (`SIM.dt` a tick), so a slow frame or a snapshot read twice does not change the rate.
 */
export function followRise(prev: HeatRise | null, generation: number, tick: number, maxSurfaceK: number): HeatRise {
  if (!prev || prev.generation !== generation || tick < prev.tick) return { generation, tick, maxSurfaceK, riseKps: 0 };
  if (tick === prev.tick) return prev;
  const dtS = (tick - prev.tick) * SIM.dt;
  const rate = (maxSurfaceK - prev.maxSurfaceK) / dtS;
  const riseKps = prev.riseKps + (rate - prev.riseKps) * (1 - Math.exp(-dtS / RISE_SMOOTHING_S));
  return { generation, tick, maxSurfaceK, riseKps };
}

/** B1: past this grain the steel is too hot to forge well. */
export const COARSE_GRAIN = 2;
/** B1: within this of the burn point (K) the heat reads "too hot" (`heatName`). */
export const NEAR_BURN_K = 30;
/**
 * B1: within this of the burn point (K) a few bright sparks fly whatever the bar is doing. Narrower than
 * `NEAR_BURN_K`: a 30 × 4 mm high-carbon blade at a steady 0.9 strokes/s settles 29 K short of it and never burns.
 */
export const SPARKS_K = 20;
/**
 * B1: in the fire the sparks also fly when the bar, rising as it is, would reach the burn point within this many
 * seconds. Pumped hard (1.1-1.3 strokes/s) a 30 × 4 mm high-carbon blade then hears it about 5 s before it burns.
 */
export const SPARKS_LOOKAHEAD_S = 3;

export const BURNING_REMARK = 'White sparks leap from the coals — the iron is burning!';
export const NEAR_BURN_REMARK = 'A few bright sparks fly — pull it out.';
export const COARSE_GRAIN_REMARK = 'Too hot to forge well — the grain is coarsening.';

/** Where the piece is quenched: the tub, or (M5) the oil pot. */
const QUENCHED_IN: readonly PieceLocation[] = ['tub', 'oil'];

/**
 * The heat warnings, from the most urgent: burning, then a few sparks just short of the burn point or heading for it
 * fast (`nearBurn`), then grain coarsening (B1). At most one a frame, each keyed so it repeats only on its interval.
 * (A quench finishes a worked piece through the quench's own watch, `stepQuench`, with its verdict: review C8.)
 */
export function narrate(heat: HeatFacts, location: PieceLocation): StationEffect[] {
  const effects: StationEffect[] = [];
  if (heat.burning) {
    effects.push({ type: 'remark', key: 'burning', everyS: 12, text: BURNING_REMARK });
  } else if (nearBurn(heat, location)) {
    effects.push({ type: 'remark', key: 'nearBurn', everyS: 10, text: NEAR_BURN_REMARK });
  } else if ((heat.growingGrain ?? 1) > COARSE_GRAIN) {
    effects.push({ type: 'remark', key: 'coarseGrain', everyS: 20, text: COARSE_GRAIN_REMARK });
  }
  return effects;
}

/**
 * B1: the bar is within `SPARKS_K` of the burn point, or in the fire and rising fast enough to reach it within
 * `SPARKS_LOOKAHEAD_S`, as far as the bed allows.
 */
function nearBurn(heat: HeatFacts, location: PieceLocation): boolean {
  const marginK = heat.marginK ?? -Infinity;
  if (marginK > -SPARKS_K) return true;
  if (location !== 'hearth') return false;
  const ahead = marginK + Math.max(0, heat.riseKps ?? 0) * SPARKS_LOOKAHEAD_S;
  return Math.min(ahead, heat.bedMarginK ?? Infinity) > 0;
}

/** Below this the result line calls the piece soft, as the quench's verdict does ("It stayed soft"). */
const RESULT_SOFT_HRC = 20;

/**
 * The result line under a finished piece in hand or in a quench. Round 3: with its hardness, so the quench's verdict
 * can be read again after its remark is gone. Round 3b: `hardestHRC` is the verdict's own reading (`resultHRC`),
 * null until the piece has settled: a piece still hot from the fire shows the plain line, not its austenite.
 * docs/18 Q3: `softestHRC` is the softest of its hardened stations (`resultRange`); a spread of `RESULT_RANGE_HRC` or
 * more shows as a range, e.g. "about 57–63 HRC", so a temper or a dry-ground patch is not hidden by the hardest spot.
 */
export function resultLine(
  location: PieceLocation, status: Readonly<PieceStatus>, lengthM: number, hardestHRC?: number | null,
  softestHRC?: number | null,
): string | null {
  if (!status.finished || (location !== 'held' && !QUENCHED_IN.includes(location))) return null;
  const line = `Finished  ·  ${(lengthM * 100).toFixed(1)} cm  ·  ${status.decorativeGrip ? 'Wood and brass' : 'Bare metal'}`;
  if (hardestHRC === undefined || hardestHRC === null || !Number.isFinite(hardestHRC)) return line;
  if (hardestHRC < RESULT_SOFT_HRC) return `${line}  ·  soft`;
  const hard = Math.round(hardestHRC);
  const soft = softestHRC !== undefined && softestHRC !== null && Number.isFinite(softestHRC) ? Math.round(softestHRC) : hard;
  return `${line}  ·  about ${hard - soft >= RESULT_RANGE_HRC ? `${soft}–${hard}` : hard} HRC`;
}

/** docs/18 Q3: from this spread (HRC) between the softest and the hardest of the hardened, the line gives a range. */
export const RESULT_RANGE_HRC = 2;
