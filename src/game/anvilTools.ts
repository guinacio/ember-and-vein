/** What is said at the anvil in a Journey: at the hardy, the eye punch and the drift, and the step after the hammering. Pure. */
import type { Pattern, ToolPattern } from '../contracts/billet';
import { HARDENS_FROM_C } from './quench';
import type { TemperColour } from './runBack';
import type { AnvilTool } from './stations/anvil';

interface Remark { text: string; key?: string; everyS?: number }

export function hardyRemark(what: 'cold' | 'begun' | 'short'): Remark {
  switch (what) {
    case 'cold': return { text: 'Too cold to part: it only blunts the hardy. Back to the fire.', key: 'hardy-cold', everyS: 8 };
    case 'begun': return { text: 'The hardy bites. Keep striking the same place.', key: 'hardy-begun', everyS: 60 };
    case 'short': return { text: 'Too little would be left in the tongs. Take the other end (tap G), or slide the bar.', key: 'hardy-short', everyS: 6 };
  }
}

/** What the smith feels through the punch or the drift, when it changes. */
export function eyeBlowRemark(said: 'sinks' | 'solid' | 'through' | 'opens' | 'full', cold: boolean): Remark | null {
  if (cold) return { text: 'Too cold: the punch cracks the bar rather than sink. Back to the fire.', key: 'eye-cold', everyS: 6 };
  switch (said) {
    case 'solid': return { text: 'It feels solid under the punch. Turn the bar over (Q twice) and punch the dark spot.', key: 'eye-solid', everyS: 6 };
    case 'through': return { text: 'A small slug drops through the hole. The eye is through: open it with the drift (T).' };
    case 'full': return { text: 'The drift is home, and the cheeks stand out around it. The eye is ready for a handle.', key: 'eye-full', everyS: 8 };
    default: return null;
  }
}

export interface AnvilToolFacts {
  tool: Exclude<AnvilTool, 'hammer'>;
  cold: boolean;
  /** Cut on the hardy so far, 0..1, what would fall (m), and whether the cut runs into an eye, which ends it. */
  kerf01: number;
  fallsM: number;
  throughEye: boolean;
  /** The eye under the punch or the drift. */
  eye: { depth01: number; widthM: number; cheekM: number; full: boolean; faceUp: 'first' | 'other' | 'side' } | null;
}

/** The advice line while a tool is in use: one line, what to do next. */
export function toolLine({ tool, cold, kerf01, fallsM, throughEye, eye }: AnvilToolFacts): string {
  if (cold) return 'Too cold here: back to the fire, to a bright orange.';
  if (tool === 'hardy') {
    if (kerf01 === 0 && fallsM < 0.01) return 'Nothing lies past the hardy. Hold D to slide the bar over it.';
    const line = kerf01 > 0 ? `${Math.round(kerf01 * 100)} % through. Keep striking.` : `${Math.round(fallsM * 100)} cm would fall. A / D moves the cut, then strike.`;
    return throughEye ? `That goes through the eye. ${line}` : line;
  }
  const mm = (m: number) => (m * 1000).toFixed(0);
  if (!eye) return tool === 'punch' ? 'A / D and the mouse set the place. Strike to start an eye.' : 'No eye here. Press T until the punch is in hand.';
  if (eye.faceUp === 'side') return 'The eye runs the other way through the bar: turn it (Q).';
  if (tool === 'drift' && eye.full) return `Eye ${mm(eye.widthM)} mm wide, cheeks ${mm(eye.cheekM)} mm: as wide as the drift opens it. T for the hammer.`;
  if (eye.depth01 >= 1) return tool === 'punch' ? 'The eye is through. T for the drift.' : `Eye ${mm(eye.widthM)} mm wide, cheeks ${mm(eye.cheekM)} mm. Strike to open it.`;
  if (tool === 'drift') return 'Not through yet. Punch it from the other side.';
  return eye.faceUp === 'first' && eye.depth01 >= 0.6 ? 'Solid from this side: Q twice, then punch the dark spot.' : `${Math.round(eye.depth01 * 100)} % through. Keep striking.`;
}

interface Step {
  /** An eye belongs in it, and how far it is turned in all (rad). */
  eye?: boolean;
  bendRad?: number;
  bend?: string;
  /** Once it is shaped. */
  last: string;
  /** It is made on the end of a bar, and that last step parts it from the bar. */
  parts?: true;
  /** That last step hardens it, which only iron with carbon in it does, and this is the colour it is tempered to. */
  temper?: TemperColour;
  /** All of it is hardened, and not its end alone. */
  whole?: true;
}
const STEEL_FIRST = 'This iron will not harden: there is too little carbon in it. Steel it first.';
/** The last step of a tool that is hard at its end alone. The heat left in the rest of it draws the end (`game/runBack.ts`). */
const hardEnd = (temper: TemperColour, more = '', first = 'Now') => ({
  last: `${first} harden the last 3 cm: heat it to cherry, until the magnet lets go, and dip only the tip (Q at the water). Out again, and back in when it shows ${temper}.${more}`, temper,
}) as const;
/** And of one that is hard all through. */
const hardAll = (temper: TemperColour, more = '') => ({
  last: `Now harden it all: heat it to cherry, until the magnet lets go, and plunge it. Then temper it to ${temper}${more}.`, temper, whole: true,
}) as const;
const PART: Step = { last: 'Now part it: aim behind the shape, T for the hardy, and strike.', parts: true };
const OVER_EDGE = 'aim past where it turns, slide it (D) until that hangs over the heel of the anvil, and strike.';
const BLADE: Step = hardAll('bronze', ', and grind its edge');
const STEPS: Readonly<Record<ToolPattern, Step> & Partial<Record<Pattern, Step>>> = {
  Drill: hardEnd('golden straw', ' Leave the struck end soft, and grind the edge thin.'),
  Gad: hardEnd('bronze'),
  Chisel: hardEnd('purple'),
  Wedge: PART,
  Feather: PART,
  Nail: PART,
  Pin: PART,
  Strap: { last: 'Now drill its holes at the vise.' },
  Bracket: { bendRad: 1.2, bend: `Now bend it square: ${OVER_EDGE}`, last: 'Now drill its two holes at the vise.' },
  'Strap hinge': { eye: true, bendRad: 1, bend: 'Now bend the hook: B lays it across the horn. Strike what hangs past.', last: 'Now drill its holes at the vise.' },
  Pick: { eye: true, ...hardEnd('bronze', ' The eye stays soft.') },
  'Pry bar': { bendRad: 0.4, bend: `Now bend the foot: ${OVER_EDGE}`, ...hardAll('blue', ': it must spring, not snap') },
  Crank: { bendRad: 1.2, bend: `Now bend it square: ${OVER_EDGE}`, last: 'A crank needs no hardening.' },
  'Pruning hook': { bendRad: 0.8, bend: 'Now curve it: B lays it across the horn. Strike what hangs past, a little at a time.', ...hardEnd('purple', ' Then grind the edge.') },
  'Flat spring': hardAll('blue'),
  Touchmark: hardEnd('golden straw', '', 'Now cut the mark into its end, while it is soft. After that,'),
  Knife: BLADE,
  'Short sword': BLADE,
};

const stepOf = (pattern: Pattern | null): Step | null => (pattern && STEPS[pattern]) ?? null;
/** A piece that should be straight has turned so far along its length that anyone would see it (rad). */
const SEEN_BENT_RAD = 0.2;

/** A part that is finished by cutting it from the end of its bar. */
export const madeByParting = (pattern: Pattern | null): pattern is ToolPattern => stepOf(pattern)?.parts === true;

/** The colour a piece of this name is tempered to. A piece with no use of its own yet stops where most tools do. */
export const temperFor = (name: string | null): TemperColour => stepOf(name as Pattern | null)?.temper ?? 'bronze';

/** What to do about a piece that was hardened and not tempered, and has chipped for it. */
export function untemperedRemark(name: string | null): string {
  const to = temperFor(name), what = (name ?? 'edge').toLowerCase();
  const again = stepOf(name as Pattern | null)?.whole ? `plunge it, and temper it to ${to}` : `dip only the tip, and let the colours run to ${to}`;
  return `That ${what} was hardened and never tempered, so it chips. Heat it again, ${again}.`;
}

/** What a piece still wants in a Journey once the hammer has brought it near its outline. Null where its guide is all there is to it. */
export function nextStep(pattern: Pattern, piece: { eye: boolean; turnedRad: number; carbonPct: number }): string | null {
  const step = stepOf(pattern);
  if (!step) return null;
  if (step.eye && !piece.eye) return 'Now its eye: aim where the handle goes, T twice for the punch, and strike.';
  if (step.bendRad && piece.turnedRad < step.bendRad) return step.bend!;
  if (!step.bendRad && piece.turnedRad > SEEN_BENT_RAD) return 'It is bent. Turn it (Q) until the hump is up, aim at the hump, and strike it down.';
  return step.temper && piece.carbonPct < HARDENS_FROM_C ? STEEL_FIRST : step.last;
}
