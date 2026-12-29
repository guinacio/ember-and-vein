/**
 * Playtest F1 and F2: what a station still needs against the guide, in marks and words. Pure: it takes the plain
 * numbers `forge/patterns.compareStation` measures (metres, current minus target) and the state of the hand, and
 * returns an index into `GUIDE_MARKS` and a line of advice. The words promise only what the strike model does
 * (strike v2, docs/17 §5): a blow squeezes one axis and sends that strain into the other axis and into length, split
 * by the die's contact patch. The face sends about half into each on stock (less sideways on a wide bar), the peen
 * across the bar about three quarters into length (it draws), and the peen along the bar about three quarters
 * sideways (it spreads); R cycles the three. A quarter turn (Q) hands the next blow to the other axis, and a section
 * that has gone thinner or narrower than the guide can be given some back only at the other dimension's cost. Under the
 * peen (either way), a web driven under 1.2 mm parts (strike v2 phase C): when the next blow could do it, the line says
 * so first, with a guide or without one. And when the next full blow at the power key in use would carry the station
 * past the guide, the line says to strike lighter before it names a die or a turn (round 4 playtest).
 */
import { coolingBandK, forgeFloorK } from '../contracts/constants';
import { GUIDE_MARKS, type GuideMark } from '../contracts/presentation';
import type { PieceLocation } from '../contracts/workpiece';
import type { Lie } from './lie';
import { blowEnergyJ, POWER_CAPS, type HammerDie, type PowerKey } from './hammering';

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
  numbers: GuideNumbers;
  struck: StruckAxis;
  /**
   * How the bar lies at the aim as struck now (`lieOf`), as the strip's title says it: the words "flat" and "edge"
   * name the face that is up, not the guide's axis. Null for a section near square, where the guide's thickness is
   * struck flat and its width on edge. Omitted, null.
   */
  lie?: Lie | null;
  /** The die in the hammer hand: what R has cycled to. */
  hammer: HammerDie;
  heat: HeatTier;
  /** A station nearer the tip than the aim still needs hammering (F2: work from the tip back). */
  tipwardWork: boolean;
  /**
   * The share of a blow's squeeze that goes into width at the aim, for the flat face and for the peen along the bar,
   * as the forge's spread rule gives them for the bar's width there (strike v2 phase B). Omitted: `STOCK_SPREAD`.
   */
  spread?: DieSpread;
  /** The power key the next blow is held to (1–3, `POWER_CAPS`). Omitted, 3: the full swing. */
  power?: PowerKey;
  /**
   * The thinnest section along the blow (m) among the stations the die reaches at the aim (`core/stations/nextBlow`).
   * Omitted, the aim station's own, from `numbers`.
   */
  webM?: number;
  /**
   * The guide's errors at the aim after one full blow at each power key, and after a tap (the least blow, a short
   * wind-up), struck as the bar lies now with the die in hand: trial blows through the forge
   * (`core/stations/nextBlow`). The line reads the key in use and the lighter ones, and the tap: when the tap goes past
   * too and the line would hand over to the face, it names the face instead of a tap. Omitted, it never says to
   * strike lighter.
   */
  afterBlow?: Partial<Record<LighterBlow, { thicknessErrM: number; widthErrM: number }>>;
}

/** A lighter blow the line can ask for: a power key, or a tap (the least blow: a short wind-up). */
export type LighterBlow = PowerKey | 'tap';

/** Spread shares by die: the part of a blow's squeeze that goes into width, 0..1. */
export interface DieSpread { face: number; peenAlong: number }

/** Whole millimetres; never below 1, since the tolerance is half a millimetre at least and a smaller error reads done. */
const mmOf = (m: number): string => `${Math.max(1, Math.round(Math.abs(m) * 1000))} mm`;

/** Error above which the cross-peen's faster draw is worth a mention, and below which the face dresses (m). */
const DRAW_FASTER_M = 0.004;
const DRESS_M = 0.0015;
/**
 * The spread shares on the 24 mm stock, for facts that leave them out: the forge's rule (docs/17 §5.2) gives the face
 * 0.506 (its 30 mm along the bar on 24 mm across) and the peen along the bar 0.739 (32 mm on its 10 mm edge).
 */
const STOCK_SPREAD: DieSpread = { face: 0.506, peenAlong: 0.739 };
/** The least more spread the peen along must give than the face before the line names it. */
const SPREAD_GAIN = 0.05;

/**
 * Whether a station too thick and too narrow, wanting `wanted` of width per unit of thickness (in logs), is the peen
 * along the bar's: a die whose share is above what is wanted leaves the station wanting less after each blow, one
 * below it leaves it wanting more. Taken up only once the need is past the midpoint of the face's share and the peen
 * along's (0.62 on stock, 0.57 at 38 mm across, where the face gives 0.39), where the peen along is the nearer of the
 * two. Held while the need is above the face's own share: the face would leave it wanting more and the line would
 * name the peen along again, and back. At or below the face's share the face alone gets there and the need only falls,
 * so the line never comes back to the peen along: one change each way for the whole draw (review of strike v2 B).
 */
function wantsPeenAlong(wanted: number, hammer: HammerDie, spread: DieSpread): boolean {
  // On the horn's 10 mm strip both patches are 10 mm across and the shares come within 0.01 (0.734 and 0.739): less
  // than SPREAD_GAIN more spread is not worth two presses of R.
  if (spread.peenAlong - spread.face < SPREAD_GAIN) return false;
  if (hammer === 'peenAlong') return wanted > spread.face;
  return wanted >= (spread.face + spread.peenAlong) / 2;
}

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

/** Whether a blow takes an axis past the guide: from over it to more than the tolerance under, or the other way. */
function goesPast(errM: number, afterM: number, tolM: number): boolean {
  return (errM > 0 && afterM < -tolM) || (errM < 0 && afterM > tolM);
}

/** Whether a trial blow's errors `after` carry the station `n` past the guide on either axis; false without a trial. */
function pastGuide(n: GuideNumbers, after: { thicknessErrM: number; widthErrM: number } | undefined): boolean {
  return !!after && (goesPast(n.thicknessErrM, after.thicknessErrM, toleranceM(n.targetThicknessM))
    || goesPast(n.widthErrM, after.widthErrM, toleranceM(n.targetWidthM)));
}

/**
 * The lighter blow to ask for, when a full blow at the key in use would carry the station past the guide on either
 * axis (`afterBlow`): the heaviest lighter key whose full blow does not, else a tap, the least blow there is. Null when
 * the full blow does not go past (round 4 playtest: at 90 J the line flipped between too wide and too narrow).
 */
function lighterBlow(n: GuideNumbers, facts: AdviceFacts): LighterBlow | null {
  const power = facts.power ?? 3;
  const past = (after: { thicknessErrM: number; widthErrM: number } | undefined) => pastGuide(n, after);
  if (!past(facts.afterBlow?.[power])) return null;
  for (let key = power - 1; key >= 1; key--) {
    const after = facts.afterBlow?.[key as PowerKey];
    if (after && !past(after)) return key as PowerKey;
  }
  return 'tap';
}

/** The line that asks for a lighter blow: the key to press, or a tap; and why. */
export function lighterAdvice(blow: LighterBlow, power: PowerKey): string {
  const why = `a full ${Math.round(blowEnergyJ(POWER_CAPS[power]))} J one goes past the guide here`;
  return blow === 'tap' ? `Tap it, a short wind-up: ${why}` : `Press ${blow} for a lighter blow: ${why}`;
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

/**
 * The way out of a station past the guide on both axes, with its keys (docs/18 U6): C, then 3, is the trim, and a cut
 * needs the tang in the tongs (`CUT_NEEDS_TANG`); Backspace twice scraps the piece for fresh stock.
 */
export const CUT_IT_BACK = 'cut it back (C, then 3 to trim, with the tang in the tongs) or start a new bar (Backspace twice)';

/** Said after a blow below the steel's forging heat (`StrikeResult.cold`), keyed `cold`, at most every 8 s. */
export const COLD_BLOW_REMARK = 'A dead clink. Too cold: it moves little and may crack — back to the coals.';

const FLIP: Record<Lie, Lie> = { flat: 'edge', edge: 'flat' };
const STRIKE: Record<Lie, string> = { flat: 'strike flat', edge: 'strike the edge' };
const ON: Record<Lie, string> = { flat: 'on the flat', edge: 'on the edge' };
const BLOW: Record<Lie, string> = { flat: 'a flat blow', edge: 'an edge blow' };

/**
 * How the bar lies when the guide's `axis` is struck: as it lies now when that is the axis struck now, else as a
 * quarter turn leaves it. A section near square (`lie` null) has the guide's thickness struck flat, its width on edge.
 */
function lieWhenStruck(axis: StruckAxis, struck: StruckAxis, lie: Lie | null | undefined): Lie {
  if (!lie) return axis === 'thickness' ? 'flat' : 'edge';
  return axis === struck ? lie : FLIP[lie];
}

/**
 * The line for the station at the aim, or null when there is nothing to say (the handle, which lies outside the
 * guide: `facts` is null). Too cold comes first: a blow there moves nothing, so nothing else is worth saying. Then
 * the parting warning under a narrow die, since the cooling band is where a smith strikes fast and a hot web parts
 * (review of strike v2 C, item 3). Then the cooling words, and otherwise the guide's advice.
 */
export function adviceFor(facts: AdviceFacts | null): string | null {
  if (!facts) return null;
  if (facts.heat === 'cold') return HEAT_ADVICE.cold;
  const { numbers: n, struck, hammer } = facts;
  const flat = struck === 'thickness';
  // The section along the blow: the guide's thickness flat, its width on edge. Under the peen, near the parting web.
  const along = flat ? n.targetThicknessM + n.thicknessErrM : n.targetWidthM + n.widthErrM;
  if (partingNear(hammer, facts.webM ?? along, facts.power)) return PARTING_ADVICE;
  if (facts.heat === 'cooling') return HEAT_ADVICE.cooling;
  const mark = markOf(n);
  // The face up when the guide's thickness, or its width, is struck: the words follow the title (round 3).
  const T = lieWhenStruck('thickness', struck, facts.lie), W = lieWhenStruck('width', struck, facts.lie);
  const rest = n.unreachable ? '; the rest is cut or ground at the bench' : '';

  if (mark === 'cut') return 'Cut or grind this part at the bench: a hammer cannot draw it this fine';
  if (mark === 'done') return 'On the guide here: leave it';
  if (mark === 'thin') {
    // Neither shortfall is lost for good, but a blow only trades one for the other: a flat blow widens a bar by
    // thinning it, an edge blow thickens it by narrowing it. The words say that and no more.
    const t = n.thicknessErrM < -toleranceM(n.targetThicknessM), w = n.widthErrM < -toleranceM(n.targetWidthM);
    if (t && w) return `${mmOf(Math.max(-n.thicknessErrM, -n.widthErrM))} too thin and narrow here: no blow gives both back; ${CUT_IT_BACK}`;
    if (t) return `${mmOf(n.thicknessErrM)} too thin here: ${BLOW[W]} thickens it, but only by narrowing it`;
    // The width back by the die that spreads most for the thickness it costs.
    return `${mmOf(n.widthErrM)} too narrow here: ${spreadBy(hammer, flat, T)}, but only by thinning it`;
  }
  const worst = Math.max(n.thicknessErrM, n.widthErrM);
  const tip = facts.tipwardWork ? '; start nearer the tip' : '';
  // Short on the other axis, the blow's sideways spread is wanted.
  const short = n.thicknessErrM < -toleranceM(n.targetThicknessM) || n.widthErrM < -toleranceM(n.targetWidthM);
  // The die to name, if not the one in hand: the peen across draws a thick station fast; the face dresses the last
  // millimetre and spreads where spread is wanted; the peen along, which spreads, is wrong for any line here.
  const draw = worst >= DRAW_FASTER_M && !short;
  const want: HammerDie | null = hammer === 'face' ? (draw ? 'peenAcross' : null)
    : hammer === 'peenAcross' ? (worst <= DRESS_M || short ? 'face' : null)
    : draw ? 'peenAcross' : 'face';
  const press = want ? pressesTo(hammer, want) : '';
  // Still work to do on the axis struck as the bar lies, but a full blow would go past the guide: lighter first, before
  // any die or turn. (Struck on an axis with nothing to lose, the line's turn is the answer, not a lighter blow.) A tap
  // its own trial says goes past too is no answer where the line below hands over to the face, which lands: that line
  // is said instead (round 4 review). Elsewhere the tap still comes first; falling through on every such tap left
  // more stations thin.
  const excess = flat ? n.thicknessErrM > toleranceM(n.targetThicknessM) : n.widthErrM > toleranceM(n.targetWidthM);
  const lighter = excess ? lighterBlow(n, facts) : null;
  const tapPast = lighter === 'tap' && pastGuide(n, facts.afterBlow?.tap);
  if (lighter && !(tapPast && want === 'face')) return lighterAdvice(lighter, facts.power ?? 3);

  // The face to dress the last millimetre or so; further off, only the die to change to.
  const peen = !press ? '' : want === 'peenAcross' ? `; ${press}, the peen across the bar, draws faster`
    : worst <= DRESS_M ? `; ${press}, then dress it with the face` : `; ${press}, then the face`;
  if (mark === 'thick') {
    if (n.widthErrM < -toleranceM(n.targetWidthM)) {
      const head = `${mmOf(n.thicknessErrM)} too thick, ${mmOf(n.widthErrM)} too narrow here: `;
      // How much width the station wants for the thickness it has to lose: more than the face gives, the peen
      // along the bar is the die (docs/17 §5.2).
      const h = n.targetThicknessM + n.thicknessErrM, w = n.targetWidthM + n.widthErrM;
      const wanted = Math.log(n.targetWidthM / w) / Math.log(h / n.targetThicknessM);
      if (wantsPeenAlong(wanted, hammer, facts.spread ?? STOCK_SPREAD)) return `${head}${spreadBy(hammer, flat, T)} as it thins${tip}${rest}`;
      const how = `${flat ? '' : 'Q, then '}${STRIKE[T]}: it widens as it thins`;
      return `${head}${how}${peen}${tip}${rest}`;
    }
    const how = flat ? `${STRIKE[T]}, then Q and knock the width back ${ON[W]}` : `Q, then ${STRIKE[T]}`;
    return `${mmOf(n.thicknessErrM)} too thick here: ${how}${peen}${tip}${rest}`;
  }
  if (mark === 'wide') {
    if (n.thicknessErrM < -toleranceM(n.targetThicknessM)) {
      const how = `${flat ? 'Q, then ' : ''}${STRIKE[W]}: it thickens as it narrows`;
      return `${mmOf(n.widthErrM)} too wide, ${mmOf(n.thicknessErrM)} too thin here: ${how}${peen}${tip}${rest}`;
    }
    const how = `${flat ? 'Q, then ' : ''}${STRIKE[W]}`;
    return `${mmOf(n.widthErrM)} too wide here: ${how}${peen}${tip}${rest}`;
  }
  const both = flat ? `${STRIKE[T]}, Q, ${STRIKE[W]}, in turn` : `${STRIKE[W]}, Q, ${STRIKE[T]}, in turn`;
  return `${mmOf(n.thicknessErrM)} too thick, ${mmOf(n.widthErrM)} too wide here: ${both}${peen}${tip}${rest}`;
}

/**
 * The words that spread a narrow station with the peen along the bar, from the die in hand and the bar's lie:
 * "R, the peen along the bar, spreads it" (docs/17 §5.2), or, with that die in hand, "strike flat: the peen along the
 * bar spreads it". `lie` is the face up when the guide's thickness is struck (`T`), so the words follow the title.
 */
function spreadBy(hammer: HammerDie, flat: boolean, lie: Lie): string {
  const press = pressesTo(hammer, 'peenAlong');
  if (!press) return `${flat ? '' : 'Q, then '}${STRIKE[lie]}: the peen along the bar spreads it`;
  return `${flat ? '' : 'Q, then '}${press}, the peen along the bar, spreads it`;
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
