/**
 * Playtest F1 and F2: what a station still needs against the guide, in marks and words. Pure: it takes the plain
 * numbers `forge/patterns.compareStation` measures (metres, current minus target), the state of the hand and what trying
 * the blows on a copy of the bar found (`Coaching`, round 6 F8), and returns an index into `GUIDE_MARKS` and a line of
 * advice. Under the peen (either way), a web driven under 1.2 mm parts (strike v2 phase C): when the next blow could do
 * it, the line says so first, with a guide or without one.
 */
import { coolingBandK, forgeFloorK } from '../contracts/constants';
import { GUIDE_MARKS, type GuideMark } from '../contracts/presentation';
import type { PieceLocation } from '../contracts/workpiece';
import type { Lie } from './lie';
import type { HammerDie, PowerKey } from './hammering';
import type { SlideKey } from './prop';

/** The numbers for one station; mirrors `StationCompare` in the forge. */
export interface GuideNumbers {
  /** Metres, current minus target: positive is too thick. */
  thicknessErrM: number;
  /** Metres, current minus target: positive is too wide. */
  widthErrM: number;
  /** The section a hammer is asked to reach here (the guide, or the nearest reachable section). */
  targetThicknessM: number;
  targetWidthM: number;
  /** The guide is finer here than a hammer can draw. */
  unreachable: boolean;
}

/**
 * How near counts as "done": 3 % of the target dimension, and never less than half a millimetre. The floor is the
 * blow's resolution: the lightest blow (15 J) at working heat moves a thin section by a few tenths of a millimetre,
 * and a block of stations shares each blow, so a tolerance finer than that could not be reached by hammering
 * (`tests/guidance.test.ts` measures it). The old test, 1 % of the log, asked 0.06 mm of a 6 mm blade.
 */
export const DONE = { relative: 0.03, floorM: 0.0005 } as const;

export const toleranceM = (targetM: number): number => Math.max(DONE.relative * targetM, DONE.floorM);

/** The mark for a station; `none` when it lies outside the guide (`numbers` is null). */
export function markOf(numbers: GuideNumbers | null): GuideMark {
  if (!numbers) return 'none';
  const tT = numbers.targetThicknessM, tW = numbers.targetWidthM;
  const tolT = toleranceM(tT), tolW = toleranceM(tW);
  // Too thick or too wide is work still to do, whatever the other axis: a flat blow thins and widens, an edge blow
  // narrows and thickens, so a station over on one axis and under on the other is struck on the axis that is over.
  // (Fresh stock under a blade guide is too thick and too narrow, and striking flat is exactly the job. It reads
  // 'thick' for as long as it is too thick, even where its area runs out before the width arrives.) Only a station
  // over on neither axis and under on one is past the guide: 'thin'.
  const thick = numbers.thicknessErrM > tolT, wide = numbers.widthErrM > tolW;
  if (thick && wide) return 'thickWide';
  if (thick) return 'thick';
  if (wide) return 'wide';
  if (numbers.thicknessErrM < -tolT || numbers.widthErrM < -tolW) return 'thin';
  return numbers.unreachable ? 'cut' : 'done';
}

/** The index of a mark in `GUIDE_MARKS`, as `AnvilReadout.guideMarks` carries it. */
export const markIndex = (mark: GuideMark): number => GUIDE_MARKS.indexOf(mark);

/** The mark an `AnvilReadout.guideMarks` entry stands for; `none` for anything out of range. */
export const markAt = (index: number): GuideMark => GUIDE_MARKS[index] ?? 'none';

/** What the heat at the aim allows: a blow now, one that will soon not move the steel, or none. */
export type HeatTier = 'ok' | 'cooling' | 'cold';

/** How far the steel must warm past a tier's edge before the tier goes back up (K). */
export const TIER_HOLD_K = 25;

/**
 * The tier for steel of `carbonPct` at `tempK` (strike v2 phase A): cold below the steel's working floor
 * (`forgeFloorK`: mild 850 K, high-carbon 1000 K), cooling up to `coolingBandK` (75 K above it), then ok. The anvil
 * label reads the same tiers, so the label and the advice line cannot disagree.
 *
 * `was` is the tier last read at this spot. The surface gains a few kelvin from each blow and from its own core, so near
 * an edge the words flickered (round 6 F9): a spot once cooling, or cold, stays so until it is `TIER_HOLD_K` past the edge.
 */
export function heatTier(tempK: number, carbonPct: number, was: HeatTier = 'ok'): HeatTier {
  const floorK = forgeFloorK(carbonPct) + (was === 'cold' ? TIER_HOLD_K : 0);
  const bandK = coolingBandK(carbonPct) + (was === 'ok' ? 0 : TIER_HOLD_K);
  return tempK < floorK ? 'cold' : tempK < bandK ? 'cooling' : 'ok';
}

/** Which dimension the next blow squeezes: the thickness (bar flat on the anvil) or the width (turned on edge). */
export type StruckAxis = 'thickness' | 'width';

export interface AdviceFacts {
  /** Null at the handle, which lies outside the guide. */
  numbers: GuideNumbers | null;
  struck: StruckAxis;
  /** The die in the hammer hand: what R has cycled to. */
  hammer: HammerDie;
  heat: HeatTier;
  /** The aim is so near the tongs that it stays outside the coals, however deep the bar is laid. */
  byTongs?: boolean;
  /** The power key the next blow is held to (1–3, `POWER_CAPS`). Omitted, 3: the full swing. */
  power?: PowerKey;
  /**
   * The thinnest section along the blow (m) among the stations the die reaches at the aim (`core/stations/nextBlow`).
   * Omitted, the aim station's own, from `numbers`.
   */
  webM?: number;
  /** What the trial blows found. Read only at a working heat, away from a parting web. */
  coaching: Coaching;
}

/** Whole millimetres; never below 1, since the tolerance is half a millimetre at least and a smaller error reads done. */
const mmOf = (m: number): string => `${Math.max(1, Math.round(Math.abs(m) * 1000))} mm`;

/** The order R cycles the dies in. */
const DIE_ORDER: readonly HammerDie[] = ['face', 'peenAcross', 'peenAlong'];

/** The R presses from die `from` to die `to`, in words: '' when it is already in hand. */
function pressesTo(from: HammerDie, to: HammerDie): string {
  const n = (DIE_ORDER.indexOf(to) - DIE_ORDER.indexOf(from) + DIE_ORDER.length) % DIE_ORDER.length;
  return n === 0 ? '' : n === 1 ? 'R' : 'R twice';
}

/** The peen, turned across the bar or along it: the dies a web can be driven through under. */
export type PeenDie = Exclude<HammerDie, 'face'>;

/**
 * Strike v2 phase C (docs/17 §4.6), round 4 playtest: the thickest web under the peen (m, along the blow) that ONE
 * blow at each power key's full swing drives under the forge's parting thickness (1.2 mm, `PART.throughM`), hot. A
 * web this thin or thinner is a hair from parting: the next blow at that key could part it. Measured through the forge
 * by `tests/parting-web.test.ts`, which holds this table to its measure (game may not import the forge): a thin spot
 * driven by any die, then either peen at each key. It is nearly flat because a hot thin web takes a blow's whole
 * strain cap (`STRIKE.maxStrain`) even at key 1, and one capped blow parts no more than 1.2 mm × e^0.35 ≈ 1.70 mm; it
 * is well under the 3 mm a hammer finishes (`STRIKE.minThicknessM`): near the end a blow thins a web less and less,
 * so even a full 90 J blow on a 3.5 mm web leaves it well over 1.2 mm.
 */
export const PARTING_WEB_M: Record<PowerKey, Record<PeenDie, number>> = {
  1: { peenAcross: 0.0017, peenAlong: 0.0017 },
  2: { peenAcross: 0.0017, peenAlong: 0.0017 },
  3: { peenAcross: 0.0018, peenAlong: 0.0018 },
};
export const PARTING_ADVICE = 'A hair from parting here.';

/** Whether the next blow with `hammer`, at power key `power`, could drive a web `webM` thick (m) through. */
export function partingNear(hammer: HammerDie, webM: number, power: PowerKey = 3): boolean {
  return hammer !== 'face' && webM <= PARTING_WEB_M[power][hammer];
}

/**
 * The one line Freehand shows (round 4 playtest: the peen-breaker played without a guide and was never warned):
 * the parting warning, under the peen either way, when the next blow at the key in use could part the web.
 */
export function freehandAdvice(facts: { hammer: HammerDie; webM: number; power?: PowerKey }): string | null {
  return partingNear(facts.hammer, facts.webM, facts.power) ? PARTING_ADVICE : null;
}

/**
 * Words for the heat; they take the advice line's place. Below the forging heat a blow still lands and moves the
 * metal, only less, and it may crack the steel: the words say that, not that it will not move (round 4 playtest:
 * "too cold to move" read as a refusal, and players never found the cold-crack band).
 */
export const HEAT_ADVICE: Record<Exclude<HeatTier, 'ok'>, string> = {
  cooling: 'Cooling: strike now, then reheat',
  cold: 'Too cold here: it moves little and may crack. Reheat',
};

/** The same where the fire does not reach while the tongs hold that end: heating it again and again would change nothing. */
export const BY_TONGS_ADVICE: Record<Exclude<HeatTier, 'ok'>, string> = {
  cooling: 'Cooling: strike now. To reheat this part, take the other end in the tongs (tap G)',
  cold: 'Too cold here. To reheat this part, take the other end in the tongs (tap G)',
};

/** Said after a blow below the steel's forging heat (`StrikeResult.cold`), keyed `cold`, at most every 8 s. */
export const COLD_BLOW_REMARK = 'A dead clink. Too cold: it moves little and may crack — back to the coals.';

/**
 * The side of the bar that is up, in the strip title's words (`lieOf`): the face, whichever axis of the guide that is. A
 * section near square has none, and there the guide's thickness is struck flat and its width on edge.
 */
export const sideUp = (lie: Lie | null, struck: StruckAxis): Lie => lie ?? (struck === 'thickness' ? 'flat' : 'edge');

const STRIKE: Record<Lie, string> = { flat: 'strike flat', edge: 'strike the edge' };
/** One press of Q squares a bar that is off square, and only the next one turns it: the coach counts them (`game/hands.ts`). */
const TURNS = ['', 'Q', 'Q twice', 'Q three times'] as const;

/** A blow found worth striking at the aim, and what the hand has to do first. */
export interface CoachedBlow {
  die: HammerDie;
  power: PowerKey;
  /** Presses of Q before it. */
  quarters: 0 | 1 | 2 | 3;
  /** The side of the bar that is up after them (`sideUp`). */
  lie: Lie;
}

/** What trying the blows on a copy of the bar found (`core/stations/coach.ts`, round 6 F8). */
export type Coaching =
  /** Nothing yet: the hand is moving, or the blows are still being tried. The numbers at the aim stand alone. */
  | { do: 'look' }
  | ({ do: 'strike' } & CoachedBlow)
  /** The aim is off the anvil, and a blow there is worth striking once these words are followed (`offAnvil`). */
  | { do: 'lay'; words: string }
  | ({ do: 'go' } & BetterSpot)
  /**
   * No blow anywhere brings the bar nearer. `over` and `short`: metal stands over the guide somewhere, or is missing.
   * `bent`: the bar is bent, and part of it cannot lie on the anvil.
   */
  | { do: 'done'; over: boolean; short: boolean; bent: boolean };

/** Where there is more to do than at the aim. */
export interface BetterSpot {
  /** How far to move the aim toward the free end (m); below 0, toward the tongs. */
  moveM: number;
  /** That place is in the tongs' jaws: the other end has to be held to get at it. */
  underTongs: boolean;
  /** No anvil is under it as the bar lies: the key that slides it back over the face. */
  slide: SlideKey | null;
}

/** The steps from the hand as it is to the blow found, in the order the keys are pressed. */
function stepsTo({ die, quarters, power, lie }: Readonly<CoachedBlow>, facts: Readonly<AdviceFacts>): string {
  const press = pressesTo(facts.hammer, die);
  const dieWords = { face: 'the face', peenAcross: 'the peen across the bar', peenAlong: 'the peen along the bar' }[die];
  return [TURNS[quarters], press && `${press} for ${dieWords}`, power === (facts.power ?? 3) ? '' : `press ${power}`]
    .filter(Boolean).concat(STRIKE[lie]).join(', then ');
}

/** The errors at the aim, in words: "8 mm too thick, 3 mm too narrow here". Empty when it is on the guide. */
function errorWords(n: GuideNumbers): string {
  const said = [
    Math.abs(n.thicknessErrM) > toleranceM(n.targetThicknessM) ? `${mmOf(n.thicknessErrM)} too ${n.thicknessErrM > 0 ? 'thick' : 'thin'}` : '',
    Math.abs(n.widthErrM) > toleranceM(n.targetWidthM) ? `${mmOf(n.widthErrM)} too ${n.widthErrM > 0 ? 'wide' : 'narrow'}` : '',
  ].filter(Boolean);
  return said.length ? `${said.join(', ')} here` : 'On the guide here';
}

/** Said when no blow anywhere brings the bar nearer its guide, and what to do about the rest of it (`doneAdvice`). */
export const AS_NEAR_AS_IT_GETS = 'As near the guide as the hammer gets it';

/** The last line goes by what is left: the bench takes metal off, and nothing puts any back. */
export function doneAdvice({ over, short, bent }: { over: boolean; short: boolean; bent: boolean }): string {
  const bench = !over ? AS_NEAR_AS_IT_GETS
    : bent ? `${AS_NEAR_AS_IT_GETS} while it is bent: strike it straight to go on, or cut and grind what stands over at the bench`
      : `${AS_NEAR_AS_IT_GETS}: what stands over is cut or ground at the bench`;
  return short ? `${bench}. Where it is too thin or too narrow it is past the guide, and nothing puts that metal back` : bench;
}

/** Where to move the aim, after what there is to say of this spot. */
export function moveAdvice(here: string, { moveM, underTongs, slide }: Readonly<BetterSpot>): string {
  if (underTongs) return `${here}: the most to do is in the tongs' jaws. Take the other end in them (tap G)`;
  const where = `${here}: the most to do is ${Math.max(1, Math.round(Math.abs(moveM) * 100))} cm toward the ${moveM > 0 ? 'free end' : 'tongs'}`;
  return slide ? `${where}. Hold ${slide} to slide it back over the face` : where;
}

/**
 * The line for the station at the aim, or null when there is nothing to say. At the handle, outside the guide, only
 * where the work is. Too cold comes first: a blow there moves nothing, so nothing else is worth saying. Then the parting
 * warning under a narrow die, since the cooling band is where a smith strikes fast and a hot web parts (review of strike
 * v2 C, item 3). Then the cooling words, and otherwise the guide's advice.
 */
export function adviceFor(facts: Readonly<AdviceFacts>): string | null {
  const { numbers: n, struck, hammer, coaching } = facts, heatWords = facts.byTongs ? BY_TONGS_ADVICE : HEAT_ADVICE;
  if (!n) {
    if (coaching.do === 'go') return moveAdvice('Outside the guide', coaching);
    // Nothing found on a bar gone cold says nothing about the guide.
    return coaching.do === 'done' && facts.heat === 'ok' ? doneAdvice(coaching) : null;
  }
  if (facts.heat === 'cold') return heatWords.cold;
  // The section along the blow: the guide's thickness flat, its width on edge. Under the peen, near the parting web.
  const along = struck === 'thickness' ? n.targetThicknessM + n.thicknessErrM : n.targetWidthM + n.widthErrM;
  if (partingNear(hammer, facts.webM ?? along, facts.power)) return PARTING_ADVICE;
  if (facts.heat === 'cooling') return heatWords.cooling;
  switch (coaching.do) {
    case 'look': return errorWords(n);
    case 'strike': return `${errorWords(n)}: ${stepsTo(coaching, facts)}`;
    case 'lay': return coaching.words;
    case 'go': return moveAdvice('Leave it here', coaching);
    case 'done': return doneAdvice(coaching);
  }
}

/** The status word a mark gives the heat line, so the mark and the label cannot drift apart. */
export function stationStatus(mark: GuideMark): string {
  return mark === 'none' ? 'Outside pattern' : mark === 'done' ? 'Matched here' : 'Workable';
}

/** The fit as the panel prints it: one decimal, and the change the last blow made when there is one. */
export function fitText(percent: number, change: number | null): string {
  const tail = change === null || Math.abs(change) < 0.05 ? '' : ` (${change > 0 ? '+' : '-'}${Math.abs(change).toFixed(1)})`;
  return `${percent.toFixed(1)}% fit${tail}`;
}

/**
 * The guide `P` cycles to, and the remark that says where the cycle stands: the guide now drawn and the one the next
 * press brings, so nobody has to press it blind. The order is the one in `guides`, then Freehand, then round again.
 */
export function nextGuide<G extends string>(guides: readonly G[], current: G | null): G | null {
  return guides[current ? guides.indexOf(current) + 1 : 0] ?? null;
}

/** The guides in their order, from the one that has the piece's own name on: a pick on the anvil is first shown a pick. */
export function guidesFrom<G extends string>(guides: readonly G[], name: string | null): readonly G[] {
  const i = guides.findIndex((guide) => guide === name);
  return i > 0 ? [...guides.slice(i), ...guides.slice(0, i)] : guides;
}

/** The one before, for Shift + P: a Journey has twenty guides. */
export function lastGuide<G extends string>(guides: readonly G[], current: G | null): G | null {
  return (current ? guides[guides.indexOf(current) - 1] : guides.at(-1)) ?? null;
}

export function guideRemark<G extends string>(guides: readonly G[], shown: G | null): string {
  const upcoming = nextGuide(guides, shown);
  return `${shown ? `Guide: ${shown}` : 'No guide: Freehand'}   ·   P next: ${upcoming ?? 'Freehand'}`;
}

/** Where the bar lies, as the words for taking it from there name it. */
const PLACE_WORD: Record<Exclude<PieceLocation, 'anvil' | 'held' | 'vise' | 'grindstone'>, string> = {
  rack: 'rack', hearth: 'hearth', tub: 'tub', oil: 'oil pot', plate: 'temper plate',
};

/**
 * `P` pressed with the bar anywhere but on the anvil, where the guide is drawn: the way there from where the piece is
 * (docs/18 U4: standing at the anvil with the bar in the tongs, "Guides are picked at the anvil" read as false). On
 * the anvil, null: the anvil answers P itself. `inspecting`: the bar is held up close in the inspect view, where I or E
 * first ends the inspection before E can lay it down (docs/18 review).
 */
export function guideAwayRemark(location: PieceLocation, inspecting = false): string | null {
  switch (location) {
    case 'anvil': return null;
    case 'held': return inspecting
      ? 'Put the bar down from inspecting (I or E), lay it on the anvil (E), then P picks a guide.'
      : 'Lay the bar on the anvil (E), then P picks a guide.';
    case 'vise': case 'grindstone': return 'Take the piece out (E) and lay it on the anvil: P picks a guide there.';
    default: return `Take the bar from the ${PLACE_WORD[location]} and lay it on the anvil: P picks a guide there.`;
  }
}
