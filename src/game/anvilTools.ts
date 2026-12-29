/** What is said at the anvil in a Journey: at the hardy, the eye punch and the drift, and the step after the hammering. Pure. */
import { TOOL_PATTERNS, type Pattern, type ToolPattern } from '../contracts/billet';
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
  /** That last step hardens it, which only iron with carbon in it does. */
  hardens?: true;
}
/** Carbon (%) from which a quench does something (docs/00). */
const HARDENS_FROM_C = 0.3;
const STEEL_FIRST = 'This iron will not harden: there is too little carbon in it. Steel it first.';
const EDGE = 'harden the last 3 cm: heat it to cherry, until the magnet lets go, and dip only the edge. Then temper it to';
const WHOLE = 'harden it all: heat it to cherry, until the magnet lets go, and plunge it. Then temper it to';
/** The last step of a tool that is hardened. */
const hard = (last: string) => ({ last, hardens: true }) as const;
const PART: Step = { last: 'Now part it: aim behind the shape, T for the hardy, and strike.', parts: true };
const OVER_EDGE = 'aim past where it turns, slide it (D) until that hangs over the heel of the anvil, and strike.';
const STEPS: Readonly<Record<ToolPattern, Step>> = {
  Drill: hard(`Now ${EDGE} straw. Leave the struck end soft.`),
  Gad: hard(`Now ${EDGE} bronze.`),
  Chisel: hard(`Now ${EDGE} purple.`),
  Wedge: PART,
  Feather: PART,
  Nail: PART,
  Pin: PART,
  Strap: { last: 'Now drill its holes at the vise.' },
  Bracket: { bendRad: 1.2, bend: `Now bend it square: ${OVER_EDGE}`, last: 'Now drill its two holes at the vise.' },
  'Strap hinge': { eye: true, bendRad: 1, bend: 'Now bend the hook: B lays it across the horn. Strike what hangs past.', last: 'Now drill its holes at the vise.' },
  Pick: { eye: true, bendRad: 0.12, bend: 'Now give it a slight curve: B lays it across the horn. Two light blows past it.', ...hard(`Now ${EDGE} bronze. The eye stays soft.`) },
  'Pry bar': { bendRad: 0.4, bend: `Now bend the foot: ${OVER_EDGE}`, ...hard(`Now ${WHOLE} blue: it must spring, not snap.`) },
  Crank: { bendRad: 1.2, bend: `Now bend it square: ${OVER_EDGE}`, last: 'A crank needs no hardening.' },
  'Pruning hook': { bendRad: 0.8, bend: 'Now curve it: B lays it across the horn. Strike what hangs past, a little at a time.', ...hard(`Now ${EDGE} purple, and grind the edge.`) },
  'Flat spring': hard(`Now ${WHOLE} blue.`),
  Touchmark: hard(`Now cut the mark into its end, while it is soft. After that, ${EDGE} straw.`),
};

const stepOf = (pattern: Pattern | null): Step | null =>
  ((TOOL_PATTERNS as readonly (string | null)[]).includes(pattern) ? STEPS[pattern as ToolPattern] : null);

/** A part that is finished by cutting it from the end of its bar. */
export const madeByParting = (pattern: Pattern | null): pattern is ToolPattern => stepOf(pattern)?.parts === true;

/** What the chosen tool still wants once the hammer has brought it near its outline; null for Free forge's guides. */
export function nextStep(pattern: Pattern, piece: { eye: boolean; turnedRad: number; carbonPct: number }): string | null {
  const step = stepOf(pattern);
  if (!step) return null;
  if (step.eye && !piece.eye) return 'Now its eye: aim where the handle goes, T twice for the punch, and strike.';
  if (step.bendRad && piece.turnedRad < step.bendRad) return step.bend!;
  return step.hardens && piece.carbonPct < HARDENS_FROM_C ? STEEL_FIRST : step.last;
}
