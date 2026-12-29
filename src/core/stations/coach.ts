/**
 * Round 6 F8: the blow that brings the bar nearest its guide, found by trying each one through the forge on a copy.
 *
 * The advice line used to reason from the errors at the aim alone. Followed to the letter it sent a player round in
 * circles: a blow that mends one station's thickness spoils its width and its neighbours, and the next line undid it
 * (`tests/anvil-guide-sitting.test.ts` plays it: before, 46 % of the Knife in 700 blows). The forge knows what a blow does, so it
 * is asked: every die, the bar as it lies and after one and two presses of Q, every power key, judged by the whole bar.
 *
 * The line promises only what was tried as it would be struck, and sends the player to a spot only once (review of
 * round 6: before, it sent them back and forth between two spots, or to metal with no anvil under it):
 * - a blow counts on what the bar would rest on when it lands (`blowAt`), at the aim and anywhere else, and is the very
 *   blow the anvil would strike (`blowOn`);
 * - off the anvil, the way out is given only when a blow is worth striking once it is taken (`workAt`);
 * - the other spots are ranked by a blow on the bar lying flat under it (`rank`), which goes on in the background and
 *   depends on the bar alone, then tried from the best down as they would be struck (`find`). A bent bar lies flat
 *   nowhere, so there they are ranked by how far off the guide they are;
 * - a spot with nothing worth striking, one the player was sent to, and a way out they took are not named again until
 *   the bar changes or comes back from the fire (`Walk`, `clear`). So the line walks along the bar at most once, and
 *   then says that it is done.
 *
 * It never tries more than 18 blows in a frame: each `yield` below ends one frame's share.
 */
import type { AnvilGeometry } from '../../contracts/anvil';
import type { BilletMaterialState, BilletShape, Pattern } from '../../contracts/billet';
import { BILLET } from '../../contracts/constants';
import type { BarContact, BarPose } from '../../contracts/handling';
import type { Grip, Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { compareStation, HANDLE_TO, measure, type StationCompare } from '../../forge/patterns';
import { newContact, solveContact, strikeMovesMetal, strikeSupport } from '../../game/contact';
import { sideUp, toleranceM, type CoachedBlow, type Coaching, type StruckAxis } from '../../game/guidance';
import { fromHeld, otherEnd, TANG_GRIP } from '../../game/grip';
import { blowEnergyJ, HAMMERING, PEEN_YAW_RAD, POWER_CAPS, type HammerDie, type PowerKey } from '../../game/hammering';
import { quarterFrom } from '../../game/hands';
import { lieOf } from '../../game/lie';
import { ANVIL_HOME, lieAbout } from '../../game/pose';
import { slideToFace, type Stance } from '../../game/prop';
import { turnOf } from '../../game/spine';
import { blowOn, materialRoll, offAnvil, stationAt, type OffAnvil } from '../../game/stations/anvil';
import { ironMaterial, type BlowState } from '../workpiece';
import { copyShapeInto, createShapeTracker, emptyShape, TRIAL_REFRESH_S } from './nextBlow';

const N = BILLET.stations;
const QUARTER = Math.PI / 2;

export const COACH = {
  /** A blow that brings the whole bar nearer the guide by less than this share is not worth striking. */
  worthGain: 0.0015,
  /** Weight of the squared errors beside the fit (`nearness`). */
  errorShare: 0.45,
  /**
   * Weight of how straight a blow leaves the bar (`waver`), past what nobody would see. It chooses between blows; one that
   * brings the bar nearer its guide is struck all the same when no other does, unless it costs more than `waverGive`.
   */
  waverShare: 1.5,
  waverUnseen: 0.01,
  waverGive: 0.0015,
  /** The die, the lie and the key in hand are kept while they give this share of the best blow's gain. */
  keepShare: 0.75,
  /** Work this many times as good elsewhere is worth moving the aim for: spread along the bar it leaves no waves. */
  moveShare: 2,
  /** A hand sent to a spot has reached it within this (m): its own error, and the whole centimetres it is told. */
  sameSpotM: 0.012,
  /** How far apart the spots along the bar are (m): a lump and the hollow beside it are not one spot. */
  spotApartM: 0.01,
  /** A bar that turns more than this along its length (rad) lies flat nowhere: a blow on a flat bar says nothing of it. */
  bentRad: 0.1,
  /** Blows are tried at the aim once it, the bar and its roll have been still this long (s). */
  stillS: 0.1,
} as const;

export interface CoachAsk {
  shape: Readonly<BilletShape>;
  state: BlowState;
  composition?: Workpiece['composition'];
  grip: Readonly<Grip>;
  pose: Readonly<BarPose>;
  /** The roll the hand asks for, and whether the bar has come round to it. */
  rollTargetRad: number;
  rollSettled: boolean;
  aimM: number;
  /** Where across the bar the hammer stands (m), and whether the bar can bend under it: a Journey's anvil. */
  acrossM: number;
  journey: boolean;
  /** The tongs go after the hammer (`tongsHand.ts`), so the bar will lie some other way where the aim is sent. */
  follows: boolean;
  /** The aim is off the anvil as the bar is shown now (`offAnvil`), as the caption beside the line says it. */
  off: boolean;
  die: HammerDie;
  power: PowerKey;
  pattern: Pattern;
  carbonPct: number;
}

/**
 * How little a bar runs straight: the mean square of the slope of the line through its sections' middles, about its own mean. A blow
 * leaves the side on the anvil where it is, so a narrow end squeezed again and again on the same edge walks off to that side.
 * The turns of a bar bent on purpose are left out (`bent`).
 */
export function waver({ ds, offset, bend }: Readonly<BilletShape>, bent = false): number {
  let length = ds[0]!, square = 0, meanU = 0, meanV = 0, turnU = 0, turnV = 0;
  for (let i = 1; i < N; i++) {
    const w = ds[i]!, joinM = (w + ds[i - 1]!) / 2;
    if (bend && !bent) {
      turnV += bend[2 * i]!;
      turnU += bend[2 * i + 1]!;
    }
    const u = (offset[2 * i]! - offset[2 * i - 2]!) / joinM + turnU, v = (offset[2 * i + 1]! - offset[2 * i - 1]!) / joinM + turnV;
    length += w;
    square += w * (u * u + v * v);
    meanU += w * u;
    meanV += w * v;
  }
  return square / length - (meanU / length) ** 2 - (meanV / length) ** 2;
}

/**
 * How near a bar is to its guide, to choose blows by: the fit the player reads, less a share of the squared errors. The
 * fit counts only the worst of a station's two spans, so alone it calls a blow useless that mends the other, and stalls.
 */
function nearness(shape: Readonly<BilletShape>, pattern: Pattern): number {
  const { fit, squaredError } = measure(shape as BilletShape, pattern);
  return fit - COACH.errorShare * squaredError;
}

/** What a bar's waver takes off that. */
const crooked = (shape: Readonly<BilletShape>, bent: boolean): number => COACH.waverShare * Math.max(0, waver(shape, bent) - COACH.waverUnseen);

/** `gain`: how much nearer its guide the bar comes; `worth`: that, and how much straighter. */
interface Trial { die: HammerDie; quarters: CoachedBlow['quarters']; power: PowerKey; gain: number; worth: number }

/** What is worth doing at a spot: a blow, or the way out to one. */
interface Work { gain: number; blow: Trial | null; off: OffAnvil | null }

const DIES: readonly HammerDie[] = ['face', 'peenAcross', 'peenAlong'];
const KEYS: readonly PowerKey[] = [1, 2, 3];
/** Enough to tell whether a spot is worth going to. */
const KEYS_ELSEWHERE: readonly PowerKey[] = [1, 3];

type Found =
  | ({ do: 'strike' } & CoachedBlow)
  | { do: 'lay'; words: string; way: OffAnvil['way'] }
  | { do: 'go'; atM: number; slide: boolean }
  | Extract<Coaching, { do: 'done' }>;

/** `aim`: the station under it, the grip and the roll; `pose`: how the bar lies; `hand`: the die and the key. */
interface Answer { found: Found; aimM: number; aim: string; pose: string; hand: string; atS: number }

/** What the search knows of the bar between two blows. */
interface Walk {
  bar: string;
  bent: boolean;
  nearness: number;
  crooked: number;
  /**
   * The spots along the bar, most to gain first once `ranking` is through; 0 once nothing was found there on the rest it
   * has, or the player was sent there.
   */
  spots: { atM: number; gain: number }[];
  ranking: Generator<undefined, void> | null;
  /** Ways out the player took, and where. */
  taken: { atM: number; way: OffAnvil['way'] }[];
}

/** For a blow that no contact goes with, how the bar is held and laid makes no difference. */
const ANYHOW = { grip: TANG_GRIP, pose: ANVIL_HOME } as const;

const near = (a: number, b: number): boolean => Math.abs(a - b) <= COACH.sameSpotM;

/** The span a blow squeezes on a bar at this roll in its own frame (`materialRoll`). */
const struckAt = (rollRad: number): StruckAxis => (Math.round(rollRad / QUARTER) % 2 === 0 ? 'thickness' : 'width');

/** That span is short of the guide already, and nothing puts that metal back. */
const squeezesShort = (c: Readonly<StationCompare>, rollRad: number): boolean => (struckAt(rollRad) === 'thickness'
  ? c.thicknessErrM < -toleranceM(c.targetThicknessM) : c.widthErrM < -toleranceM(c.targetWidthM));

/** How far a station is off the guide, in the larger of its two spans, as a share: more than any blow can win there. */
const offGuide = (c: Readonly<StationCompare>): number =>
  Math.max(Math.abs(c.thicknessErrM) / c.targetThicknessM, Math.abs(c.widthErrM) / c.targetWidthM);

/** The hammer cannot reach it: the tongs' jaws are there. */
const underTongs = (shape: Readonly<BilletShape>, grip: Readonly<Grip>, atM: number): boolean =>
  fromHeld(grip, forge.lengthM(shape as BilletShape), atM) < grip.fromEndM + HAMMERING.jawClearM;

/** Bent enough to matter. A curl from a blow beside the middle is less (`contracts/spine.ts` `isBent` counts any). */
const bentBar = (shape: Readonly<BilletShape>): boolean => turnOf(shape) > COACH.bentRad;

/** What no hammer mends as the bar is: metal that stands over the guide, and metal that is missing. */
function leftOver(shape: Readonly<BilletShape>, pattern: Pattern): { over: boolean; short: boolean; bent: boolean } {
  let over = false, short = false;
  for (let i = HANDLE_TO + 1; i < N; i++) {
    const c = compareStation(shape as BilletShape, pattern, i)!;
    const thickM = toleranceM(c.targetThicknessM), wideM = toleranceM(c.targetWidthM);
    over ||= c.unreachable || c.thicknessErrM > thickM || c.widthErrM > wideM;
    short ||= c.thicknessErrM < -thickM || c.widthErrM < -wideM;
  }
  return { over, short, bent: bentBar(shape) };
}

export interface Coach {
  /**
   * One frame's share of the search, and the last whole answer that is still true for the aim: a blow or a way out stands
   * only for the station it was found at; a better spot is a place on the bar, whose distance follows the aim.
   */
  look(ask: Readonly<CoachAsk>, nowS: number): Coaching;
  /** The bar is laid down anew, hot again, or is another bar: forget all of it. */
  clear(): void;
}

export function createCoach(anvil: AnvilGeometry): Coach {
  const track = createShapeTracker();
  const material = {} as BilletMaterialState;
  let trial: BilletShape | null = null;
  const contact = newContact();
  /** This frame's question; the search reads it afresh after every `yield`. */
  let asked: Readonly<CoachAsk>;
  let walk: Walk | null = null;
  let still = { aim: '', pose: '', sinceS: 0 };
  let search: { hand: string; steps: Generator<undefined, Found> } | null = null;
  let answer: Answer | null = null;
  /** The aim, the bar and its roll are as they were when it was found. */
  const stands = ({ aim, pose }: Readonly<Answer>): boolean => aim === still.aim && pose === still.pose;

  /** Every die at `keys`, struck at `atM` on a copy of the bar held so; with no `on`, as if it lay flat under the blow. */
  function strike(atM: number, quarters: Trial['quarters'], held: Readonly<Stance>, on: Readonly<BarContact> | null, keys: readonly PowerKey[], into: Trial[]) {
    const { shape, pattern, carbonPct, acrossM, journey } = asked;
    for (const die of DIES) for (const power of keys) {
      const yawRad = die === 'peenAlong' ? PEEN_YAW_RAD.along : PEEN_YAW_RAD.across;
      const swing = { aimM: atM, acrossM, kind: die === 'face' ? 'face' : 'peen', yawRad } as const;
      const blow = blowOn({ shape, anvil, journey }, held, on, swing, blowEnergyJ(POWER_CAPS[power]));
      copyShapeInto(trial!, shape);
      const { partAt } = forge.applyStrike(trial!, material, blow, carbonPct);
      if (partAt !== undefined) continue;
      const gain = nearness(trial!, pattern) - walk!.nearness;
      into.push({ die, quarters, power, gain, worth: gain + walk!.crooked - crooked(trial!, walk!.bent) });
    }
  }

  /** The other spots, by what a blow would gain there with the bar flat on the anvil; a bent one, by what is wrong there. */
  function* rank(): Generator<undefined, void> {
    const { shape, pattern } = asked, { spots, bent } = walk!;
    let start = 0, last = -Infinity, lies = 0;
    for (let i = 0; i < N; i++) {
      const atM = start + shape.ds[i]! / 2;
      start += shape.ds[i]!;
      if (i <= HANDLE_TO || atM - last < COACH.spotApartM) continue;
      last = atM;
      const compare = compareStation(shape as BilletShape, pattern, i)!, tried: Trial[] = [];
      for (const rollRad of bent ? [] : [0, QUARTER]) {
        if (squeezesShort(compare, rollRad)) continue;
        strike(atM, 0, { ...ANYHOW, rollRad }, null, KEYS_ELSEWHERE, tried);
        if (++lies % 3 === 0) yield;
      }
      spots.push({ atM, gain: bent ? offGuide(compare) : tried.reduce((best, { gain }) => Math.max(best, gain), 0) });
    }
    spots.sort((a, b) => b.gain - a.gain);
  }

  /**
   * The best blow at `atM` with the bar held and laid so, as it lies or after Q or Q Q, or the hand's own where that is
   * nearly as good. The side that takes Q three times is asked only when no other gives anything. Null when none is
   * worth striking.
   */
  function* blowAt(atM: number, { grip, pose, rollRad }: Readonly<Stance>, keys: readonly PowerKey[]): Generator<undefined, Trial | null> {
    const { shape, pattern } = asked, at = stationAt(shape, atM);
    const compare = compareStation(shape as BilletShape, pattern, at)!, tried: Trial[] = [];
    const best = () => tried.reduce((most, { worth }) => Math.max(most, worth), 0);
    let roll = rollRad;
    for (const quarters of [0, 1, 2, 3] as const) {
      if (quarters === 3 && best() >= COACH.worthGain) break;
      if (quarters) roll = quarterFrom(roll);
      if (squeezesShort(compare, materialRoll(grip, roll))) continue;
      solveContact(shape, grip, pose, roll, anvil, contact);
      if (!strikeMovesMetal(strikeSupport(shape, grip, pose, contact, at))) continue;
      strike(atM, quarters, { grip, pose, rollRad: roll }, contact, keys, tried);
      yield;
    }
    if (best() < COACH.worthGain) for (const t of tried) if (t.worth > t.gain - COACH.waverGive) t.worth = t.gain;
    const most = best();
    if (most < COACH.worthGain) return null;
    // Fewest changes of the hand first: as it is, then the key alone, then a turn, then the die.
    const { die, power } = asked;
    const cost = (t: Trial) => 8 * Number(t.die !== die) + 2 * t.quarters + Number(t.power !== power);
    return tried.filter((t) => t.worth >= most * COACH.keepShare).sort((a, b) => cost(a) - cost(b) || b.worth - a.worth)[0]!;
  }

  /** What is worth doing at `atM`: a blow; or, where the bar is held off the anvil, the way out if it leads to as good a one. */
  function* workAt(
    atM: number, stance: Readonly<Stance>, keys: readonly PowerKey[], tookAlready: (way: OffAnvil['way']) => boolean = () => false,
  ): Generator<undefined, Work | null> {
    const { shape } = asked, { grip, pose, rollRad } = stance;
    const found = yield* blowAt(atM, stance, keys);
    const off = offAnvil(shape, stance, rollRad, anvil, stationAt(shape, atM), solveContact(shape, grip, pose, rollRad, anvil, contact));
    if (off?.to && !tookAlready(off.way)) {
      yield;
      const then = yield* blowAt(atM, off.to, KEYS_ELSEWHERE);
      if (then && then.worth >= COACH.keepShare * (found?.worth ?? 0)) return { gain: then.worth, blow: null, off };
    }
    return found && { gain: found.worth, blow: found, off: null };
  }

  function* find(): Generator<undefined, Found> {
    const { shape, grip, pose, rollTargetRad, aimM, pattern, follows } = asked, { spots, taken } = walk!;
    const stance: Stance = { grip, pose, rollRad: rollTargetRad }, station = stationAt(shape, aimM);
    // What the hand has done since the last answer: gone where it was sent, or taken a way out.
    const last = answer && !stands(answer) ? answer : null;
    const sentTo = last?.found.do === 'go' && near(last.found.atM, aimM) ? last.found.atM : null;
    for (const spot of spots) if (spot.atM === sentTo) spot.gain = 0;
    const way = last?.found.do === 'lay' && near(last.aimM, aimM) ? last.found.way : null;
    if (way) taken.push({ atM: aimM, way });
    /** A slide is one way out however many times the key is pressed on the way. */
    const tookAlready = (again: OffAnvil['way']) => taken.some((t) => t.way === again && near(t.atM, aimM))
      && !(again === way && (way === 'A' || way === 'D' || way === 'slideHeel'));
    const as = ({ blow: found, off }: Work): Found => {
      if (!found) return { do: 'lay', words: off!.words, way: off!.way };
      let roll = rollTargetRad;
      for (let q = 0; q < found.quarters; q++) roll = quarterFrom(roll);
      const lie = sideUp(lieOf(shape, grip, station, roll), struckAt(materialRoll(grip, roll)));
      return { do: 'strike', die: found.die, power: found.power, quarters: found.quarters, lie };
    };

    const here = station > HANDLE_TO ? yield* workAt(aimM, stance, KEYS, tookAlready) : null;
    if (here && sentTo !== null) return as(here);
    const enough = here ? Math.max(2 * COACH.worthGain, COACH.moveShare * here.gain) : COACH.worthGain;
    for (const spot of spots) {
      const { atM, gain } = spot;
      if (Math.abs(atM - aimM) < COACH.spotApartM) {
        // The aim stands on it, and what is there is known.
        if (!here) spot.gain = 0;
        continue;
      }
      if (gain <= enough) continue;
      const held = underTongs(shape, grip, atM) ? otherEnd(grip) : grip;
      const lies = follows ? { ...pose, tiltRad: lieAbout(atM, pose, { shape, grip: held, rollRad: rollTargetRad, anvil, overFace: true }) } : pose;
      const there = yield* workAt(atM, { ...stance, grip: held, pose: lies }, KEYS_ELSEWHERE);
      if (there && there.gain > enough) return { do: 'go', atM, slide: there.off?.way === 'A' || there.off?.way === 'D' };
      if (!there) spot.gain = 0;
    }
    return here ? as(here) : { do: 'done', ...leftOver(shape, pattern) };
  }

  /** The answer as it stands for the aim now. */
  function say(): Coaching {
    if (!answer) return { do: 'look' };
    const { shape, grip, pose, rollTargetRad, aimM, off } = asked, { found } = answer;
    switch (found.do) {
      case 'go': {
        if (!stands(answer) && near(found.atM, aimM)) return { do: 'look' };
        const slide = found.slide ? slideToFace(shape, { grip, pose, rollRad: rollTargetRad }, anvil, stationAt(shape, found.atM)) : null;
        return {
          do: 'go', moveM: (found.atM - aimM) * (grip.end === 'tang' ? 1 : -1), underTongs: underTongs(shape, grip, found.atM), slide: slide?.key ?? null,
        };
      }
      // Followed, the words stand until the bar lies on the anvil: a slide takes a while.
      case 'lay': return off && answer.aim === still.aim ? { do: 'lay', words: found.words } : { do: 'look' };
      default: return stands(answer) ? found : { do: 'look' };
    }
  }

  return {
    look(ask, nowS) {
      asked = ask;
      trial ??= emptyShape(ask.shape);
      ironMaterial(ask, ask.state, material);
      const bar = [track(ask.shape), ask.pattern, ask.carbonPct].join();
      if (walk?.bar !== bar) {
        const bent = bentBar(ask.shape);
        walk = { bar, bent, nearness: nearness(ask.shape, ask.pattern), crooked: crooked(ask.shape, bent), spots: [], ranking: null, taken: [] };
        walk.ranking = rank();
        search = answer = null;
      }
      const aim = [stationAt(ask.shape, ask.aimM), ask.grip.end, ask.grip.fromEndM, ask.rollTargetRad].join();
      const pose = [ask.pose.x, ask.pose.z, ask.pose.tiltRad, ask.pose.across].join();
      const hand = [ask.die, ask.power, ask.journey && Math.round(ask.acrossM * 1000)].join();
      if (aim !== still.aim || pose !== still.pose || !ask.rollSettled || nowS < still.sinceS) {
        still = { aim, pose, sinceS: nowS };
        search = null;
      }
      if (search?.hand !== hand) search = null;
      if (walk.ranking) {
        if (walk.ranking.next().done) walk.ranking = null;
      } else if (nowS - still.sinceS >= COACH.stillS) {
        // A blow or a way out is looked at again as the bar cools and the hand changes; a place to go is kept.
        const fresh = answer && stands(answer) && (answer.found.do === 'go' || answer.found.do === 'done'
          || (answer.hand === hand && nowS - answer.atS < TRIAL_REFRESH_S));
        if (!search && !fresh) search = { hand, steps: find() };
        const step = search?.steps.next();
        if (step?.done) {
          answer = { found: step.value, aimM: ask.aimM, aim, pose, hand, atS: nowS };
          search = null;
        }
      }
      return say();
    },
    clear() {
      walk = answer = search = null;
      still = { aim: '', pose: '', sinceS: 0 };
    },
  };
}
