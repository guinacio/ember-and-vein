/**
 * Round 6 F8: the blow that brings the bar nearest its guide, found by trying each one through the forge on a copy.
 *
 * The advice line used to reason from the errors at the aim alone. Followed to the letter it sent a player round in
 * circles: a blow that mends one station's thickness spoils its width and its neighbours, and the next line undid it
 * (`tests/anvil-guide-sitting.test.ts` plays it: before, 46 % of the Knife in 700 blows). The forge knows what a blow does, so it
 * is asked: every die, the bar as it lies and a quarter turned, every power key, judged by the fit of the whole bar.
 */
import type { AnvilGeometry } from '../../contracts/anvil';
import type { BilletMaterialState, BilletShape, Pattern, StrikeInput, StrikeRest } from '../../contracts/billet';
import { BILLET } from '../../contracts/constants';
import type { BarContact, BarPose } from '../../contracts/handling';
import type { Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { difference, fit, HANDLE_TO, squaredError } from '../../forge/patterns';
import { newContact, solveContact, strikeMovesMetal, strikeSupport } from '../../game/contact';
import type { Coaching } from '../../game/guidance';
import { fromHeld } from '../../game/grip';
import { blowEnergyJ, HAMMERING, PEEN_YAW_RAD, POWER_CAPS, type HammerDie, type PowerKey } from '../../game/hammering';
import { materialRoll, stationAt } from '../../game/stations/anvil';
import { ironMaterial, type BlowState } from '../workpiece';
import { copyShapeInto, createShapeTracker, emptyShape, TRIAL_REFRESH_S } from './nextBlow';

const N = BILLET.stations;
const QUARTER = Math.PI / 2;

export const COACH = {
  /** A blow that brings the whole bar nearer the guide by less than this share is not worth striking. */
  worthGain: 0.0015,
  /** Weight of the squared errors beside the fit (`nearness`). */
  errorShare: 0.45,
  /** The die, the lie and the key in hand are kept while they give this share of the best blow's gain. */
  keepShare: 0.75,
  /** Work this many times as good elsewhere is worth moving the aim for: spread along the bar it leaves no waves. */
  moveShare: 2,
  /** Spots nearer the aim than this are the same spot (m). */
  sameSpotM: 0.012,
  /** How far apart the other spots tried are (m). */
  spotApartM: 0.02,
  /** How many other spots are tried when nothing is left at the aim. */
  spots: 6,
} as const;

export interface CoachAsk {
  piece: Readonly<Workpiece>;
  state: BlowState;
  pose: Readonly<BarPose>;
  /** The roll the hand asks for. */
  rollTargetRad: number;
  aimM: number;
  die: HammerDie;
  power: PowerKey;
  pattern: Pattern;
  carbonPct: number;
}

/**
 * How near a bar is to its guide, to choose blows by: the fit the player reads, less a share of the squared errors. The
 * fit counts only the worst of a station's two spans, so alone it calls a blow useless that mends the other, and stalls.
 */
const nearness = (shape: Readonly<BilletShape>, pattern: Pattern): number =>
  fit(shape as BilletShape, pattern) - COACH.errorShare * squaredError(shape as BilletShape, pattern);

interface Trial { die: HammerDie; turned: boolean; power: PowerKey; gain: number }

const DIES: readonly HammerDie[] = ['face', 'peenAcross', 'peenAlong'];
const KEYS: readonly PowerKey[] = [1, 2, 3];
/** Enough to tell whether another spot is worth going to. */
const KEYS_ELSEWHERE: readonly PowerKey[] = [1, 3];

/** The hammer cannot reach it: the tongs' jaws are there. */
const underTongs = ({ piece: { shape, grip } }: Readonly<CoachAsk>, atM: number): boolean =>
  fromHeld(grip, forge.lengthM(shape as BilletShape), atM) < grip.fromEndM + HAMMERING.jawClearM;

export interface Coach {
  /** Kept, and handed back as it was, while nothing it reads changes but the heat, for `TRIAL_REFRESH_S`. */
  look(ask: Readonly<CoachAsk>, nowS: number): Coaching;
  clear(): void;
}

export function createCoach(anvil: AnvilGeometry): Coach {
  const track = createShapeTracker();
  const material = {} as BilletMaterialState;
  let trial: BilletShape | null = null;
  const contacts: [BarContact, BarContact] = [newContact(), newContact()];
  const rests: [StrikeRest, StrikeRest] = [0, 1].map(() => ({
    held: 'tang', clearanceM: new Float32Array(N), contact01: new Float32Array(N), support: new Uint8Array(N),
  })) as unknown as [StrikeRest, StrikeRest];
  const blow: StrikeInput = { atM: 0, rollRad: 0, energyJ: 0, hammer: 'face', die: { yawRad: 0 } };
  let kept: { key: string; atS: number; out: Coaching } | null = null;

  /**
   * The best blow at `atM`, or the hand's own where that is nearly as good. `laid`: with the bar flat on the
   * anvil there, else on what it rests on now.
   */
  const bestAt = (ask: Readonly<CoachAsk>, atM: number, now: number, laid: boolean): Trial | null => {
    const { piece: { shape, grip }, pose } = ask;
    const at = stationAt(shape, atM);
    let best: Trial | null = null;
    const tried: Trial[] = [];
    for (const turned of [false, true]) {
      if (!laid && !strikeMovesMetal(strikeSupport(shape, grip, pose, contacts[Number(turned)]!, at))) continue;
      blow.atM = atM;
      blow.rollRad = materialRoll(grip, ask.rollTargetRad + (turned ? QUARTER : 0));
      if (!laid) blow.rest = rests[Number(turned)]!;
      else delete blow.rest;
      for (const die of DIES) for (const power of laid ? KEYS_ELSEWHERE : KEYS) {
        blow.hammer = die === 'face' ? 'face' : 'peen';
        blow.die!.yawRad = die === 'peenAlong' ? PEEN_YAW_RAD.along : PEEN_YAW_RAD.across;
        blow.energyJ = blowEnergyJ(POWER_CAPS[power]);
        copyShapeInto(trial!, shape);
        const { partAt } = forge.applyStrike(trial!, material, blow, ask.carbonPct);
        if (partAt !== undefined) continue;
        const one = { die, turned, power, gain: nearness(trial!, ask.pattern) - now };
        tried.push(one);
        if (!best || one.gain > best.gain) best = one;
      }
    }
    if (!best || best.gain < COACH.worthGain) return null;
    // Fewest changes of the hand first: as it is, then the key alone, then the turn, then the die.
    const enough = best.gain * COACH.keepShare;
    const cost = (t: Trial) => 4 * Number(t.die !== ask.die) + 2 * Number(t.turned) + Number(t.power !== ask.power);
    return tried.filter((t) => t.gain >= enough).sort((a, b) => cost(a) - cost(b) || b.gain - a.gain)[0]!;
  };

  const look = (ask: Readonly<CoachAsk>): Coaching => {
    const { piece: { shape, grip }, pose, pattern } = ask;
    trial ??= emptyShape(shape);
    ironMaterial(ask.piece, ask.state, material);
    for (const turned of [0, 1] as const) {
      const contact = solveContact(shape, grip, pose, ask.rollTargetRad + turned * QUARTER, anvil, contacts[turned]);
      const rest = rests[turned];
      rest.held = grip.end;
      rest.clearanceM.set(contact.clearanceM);
      rest.contact01.set(contact.contact01);
      rest.support.set(contact.support);
    }
    const now = nearness(shape, pattern);
    const here = bestAt(ask, ask.aimM, now, false);
    // Nothing to gain here as the bar hangs, but there would be if it lay on the anvil.
    const lay = here ? null : bestAt(ask, ask.aimM, now, true);
    // The spots with the most to do, each tried at its middle.
    const spots: { atM: number; left: number }[] = [];
    let start = 0;
    for (let i = 0; i < N; i++) {
      const atM = start + shape.ds[i]! / 2;
      start += shape.ds[i]!;
      if (Math.abs(atM - ask.aimM) > COACH.sameSpotM && i > HANDLE_TO) spots.push({ atM, left: difference(shape, pattern, i) });
    }
    spots.sort((a, b) => b.left - a.left);
    let next: number | null = null, gain = Math.max(2 * COACH.worthGain, (lay?.gain ?? 0));
    // Spots apart from each other: the worst few stations are often one lump that no blow mends.
    const apart = spots.filter((a, k) => spots.findIndex((b) => Math.abs(a.atM - b.atM) < COACH.spotApartM) === k);
    for (const { atM } of apart.slice(0, here ? 1 : COACH.spots)) {
      const there = bestAt(ask, atM, now, true);
      if (there && there.gain > gain) {
        gain = there.gain;
        next = atM;
      }
    }
    if (here && gain <= here.gain * COACH.moveShare) next = null;
    if (next !== null) return { blow: null, moveM: (next - ask.aimM) * (grip.end === 'tang' ? 1 : -1), lay: false, underTongs: underTongs(ask, next) };
    return { blow: here, moveM: null, underTongs: false, lay: !here && lay !== null && lay.gain > 2 * COACH.worthGain };
  };

  return {
    look(ask, nowS) {
      const key = [track(ask.piece.shape), ask.piece.grip.end, ask.piece.grip.fromEndM, ask.pose.x, ask.pose.z, ask.pose.tiltRad, ask.rollTargetRad,
        stationAt(ask.piece.shape, ask.aimM), ask.die, ask.power, ask.pattern, ask.carbonPct].join();
      if (kept && kept.key === key && nowS >= kept.atS && nowS - kept.atS < TRIAL_REFRESH_S) return kept.out;
      kept = { key, atS: nowS, out: look(ask) };
      return kept.out;
    },
    clear() {
      kept = null;
    },
  };
}
