/**
 * What the game teaches, where it is met (docs/06 §2.1): one key at a time, in the order a first piece needs them, and
 * no more of it once it has been used. Everything else a station can do is a press of `K` away.
 */
import type { Hint, Press, Prompt } from '../contracts/presentation';

export const SEP = '   ·   ';
/** Unused for this long (s), a hint lets the next one have its turn, and comes round again after the others. */
export const TURN_S = 25;
export const ALL_KEYS: Hint = { words: 'K — every key' };

export const teach = (id: string, by: readonly Press[], words: string, times?: number): Hint =>
  ({ words, teaches: { id, by, ...(times ? { times } : {}) } });

/** On the first steps in. */
export const WALK: readonly Hint[] = [teach('walk', ['KeyW', 'KeyA', 'KeyS', 'KeyD'], `W A S D — walk${SEP}Mouse — look round`, 3)];

export const PUMP: Hint = teach('pump', ['left'], 'Left mouse, in a slow rhythm — pump the bellows', 3);

/** At the anvil. `tools`: the hardy, the eye punch and the drift of a Journey, where Free forge has a drawn line. */
export const anvilHints = (tools: boolean, finished: boolean): readonly Hint[] => [
  teach('strike', ['left'], `Mouse — aim${SEP}Hold left mouse, then let go — strike`, 3),
  teach('slide', ['KeyA', 'KeyD'], 'A / D — slide the bar along the anvil'),
  teach('quarter', ['KeyQ'], 'Q — a quarter turn, to strike it square', 2),
  teach('power', ['Digit1', 'Digit2', 'Digit3'], '1 / 2 / 3 — light, medium or full blows'),
  teach('face', ['KeyR'], 'R — turn the hammer: the peen draws the bar out'),
  teach('guide', ['KeyP'], 'P — an outline to forge to'),
  teach('push', ['KeyW', 'KeyS'], 'W / S — push the bar across the face, or draw it back'),
  teach('otherEnd', ['KeyG'], 'G — take it by the other end'),
  tools ? teach('anvilTool', ['KeyT'], 'T — hardy, eye punch, drift') : teach('cut', ['KeyC'], 'C — cut'),
  ...(finished ? [{ words: 'F — go on with a finished piece' }] : []),
  { words: 'E — lift it off' },
];

/** At the vise. `more`: what the tool in the hand has to say. */
export const viseHints = (more?: string): readonly Hint[] => [
  teach('file', ['left'], `Mouse — along the piece${SEP}Hold left mouse — one stroke`, 3),
  teach('benchTool', ['Digit1', 'Digit2', 'Digit3', 'Digit4'], '1 saw   2 file   3 drill   4 stones'),
  teach('jaws', ['KeyA', 'KeyD'], 'A / D — slide the piece in the jaws'),
  teach('viseTurn', ['KeyQ'], 'Q — a quarter turn'),
  teach('toolTilt', ['wheel'], 'Wheel — tilt the tool'),
  teach('bearDown', ['ShiftLeft', 'ShiftRight'], 'Shift — bear down'),
  ...(more ? [{ words: more }] : []),
  { words: 'E — take it out' },
];

export const grindstoneHints = (wet: boolean): readonly Hint[] => [
  teach('treadle', ['Space'], 'Space, in a rhythm — tread the pedal', 3),
  teach('grind', ['left'], `Hold left mouse — press the piece to the wheel${SEP}Mouse — along it`, 2),
  ...(wet ? [] : [teach('trough', ['KeyT'], 'T — fill the trough: a wet wheel keeps the temper')]),
  teach('wheelTilt', ['wheel'], 'Wheel — tilt the piece'),
  teach('wheelTurn', ['KeyQ'], 'Q — a quarter turn'),
  { words: 'E — take it away' },
];

/** At a fire that is worked by hand. `signs`: what the smoke and the flame look like. */
export const furnaceHints = (signs: string, now: { lit: boolean; limestone: boolean; breaksOpen: boolean }): readonly Hint[] => [
  { words: signs },
  ...(now.breaksOpen ? [{ words: 'Hold G — break it open' }] : []),
  teach('charcoal', ['right'], 'Right mouse — a scoop of charcoal', 2),
  now.lit ? teach('blow', ['left'], 'Left mouse, in a slow rhythm — blow', 3) : teach('light', ['KeyF'], 'F — light it'),
  ...(now.lit ? [teach('ore', ['KeyR'], 'R — a scoop of ore', 2)] : []),
  ...(now.lit && now.limestone ? [teach('limestone', ['KeyT'], 'T — limestone, for the slag')] : []),
  ...(now.lit ? [teach('tap', ['KeyF'], 'F — tap the slag')] : []),
  { words: 'E — step back' },
];

/** At the stump with a bloom. `state`: its heat and its looks. */
export const stumpHints = (state: string, now: 'sponge' | 'block' | 'flat' | 'folded'): readonly Hint[] => [
  { words: state },
  teach('bloomStrike', ['left'], 'Hold left mouse, then let go — strike', 3),
  ...(now === 'folded'
    ? [teach('sand', ['KeyR'], 'R — sand on the seam'), teach('along', ['KeyA', 'KeyD'], 'A / D — along the seam')]
    : [teach('bloomTurn', ['right'], 'Right mouse — turn it', 2)]),
  ...(now === 'flat' ? [teach('fold', ['KeyF'], 'F — cut it half through and fold it')] : []),
  ...(now === 'flat' || now === 'folded' ? [{ words: 'G — cut it into bars' }] : []),
  { words: 'E — lift it' },
];

/** At the dressing stone. `aimed`: what the piece under the hammer is. */
export const stoneHints = (aimed: string | undefined, sorted: boolean): readonly Hint[] => [
  ...(aimed ? [{ words: aimed }] : []),
  teach('breakOre', ['left'], 'Hold left mouse, then let go — break a lump', 3),
  teach('throwOut', ['right'], 'Right mouse — throw a piece out', 2),
  ...(sorted ? [{ words: 'F — sweep up and lay out more' }] : []),
  { words: 'E — leave it' },
];

/** What a player knows by now. */
export interface Learnt {
  /** How often each lesson's key was used. */
  uses: Readonly<Record<string, number>>;
  /** How long each lesson has been on show (s). */
  shownS: Readonly<Record<string, number>>;
}
export const NOTHING_LEARNT: Learnt = { uses: {}, shownS: {} };

const known = ({ teaches }: Hint, { uses }: Learnt): boolean => !teaches || (uses[teaches.id] ?? 0) >= (teaches.times ?? 1);

/** The lesson a prompt gives now: the first that is not known, among those that had the fewest turns. */
export function lessonOf(prompt: Prompt, learnt: Learnt): Hint | null {
  if (!prompt || typeof prompt === 'string') return null;
  const turns = (hint: Hint) => Math.floor((learnt.shownS[hint.teaches!.id] ?? 0) / TURN_S);
  const open = prompt.filter((hint) => !known(hint, learnt));
  return open.length ? open.reduce((best, hint) => (turns(hint) < turns(best) ? hint : best)) : null;
}

/** The words of a prompt for somebody who knows this much. */
export function told(prompt: Prompt, learnt: Learnt): string | null {
  if (!prompt || typeof prompt === 'string') return prompt || null;
  const lesson = lessonOf(prompt, learnt);
  const open = ({ after }: Hint) => prompt.some((one) => one.teaches?.id === after && !known(one, learnt));
  const said = prompt.filter((hint) => (hint.teaches ? hint === lesson : !hint.after || !open(hint)));
  // Not by itself: whoever walks about and knows how is left with the view.
  if (said.length && prompt.some((hint) => hint.teaches)) said.push(ALL_KEYS);
  return said.map((hint) => hint.words).join(SEP) || null;
}

/**
 * A frame's keys at a place that said `prompt`. Every key it offers counts, also one whose turn has not come. Gives the
 * same object when nothing was learnt and nothing was on show.
 */
export function practised(prompt: Prompt, learnt: Learnt, used: (press: Press) => boolean, dtS: number): Learnt {
  if (!prompt || typeof prompt === 'string') return learnt;
  const pressed = prompt.filter((hint) => !known(hint, learnt) && hint.teaches!.by.some(used));
  const lesson = lessonOf(prompt, learnt);
  if (!lesson && !pressed.length) return learnt;
  const uses = { ...learnt.uses }, shownS = { ...learnt.shownS };
  for (const { teaches } of pressed) uses[teaches!.id] = (uses[teaches!.id] ?? 0) + 1;
  if (lesson) shownS[lesson.teaches!.id] = (shownS[lesson.teaches!.id] ?? 0) + dtS;
  return { uses: pressed.length ? uses : learnt.uses, shownS };
}

/**
 * What the forge says of "the bar", said of the piece by its name: in a Journey it is a pick or a hinge. `name`: as
 * `itemName` gives it, or null for a bar that has none. Of somebody's hook only "the hook" is said.
 */
export function byName(said: string, name: string | null): string;
export function byName(said: Prompt, name: string | null): Prompt;
export function byName(said: Prompt, name: string | null): Prompt {
  if (!said || name === null) return said;
  const word = name.replace(/^.*'s /, '').toLowerCase();
  const put = (text: string) => text.replace(/\b([Tt]he) bar\b/g, `$1 ${word}`);
  return typeof said === 'string' ? put(said) : said.map((hint) => ({ ...hint, words: put(hint.words) }));
}

/** Several prompts as one. */
export function joined(...prompts: (Prompt | undefined)[]): Prompt {
  const there = prompts.filter((one): one is string | readonly Hint[] => !!one && one.length > 0);
  if (there.every((one) => typeof one === 'string')) return there.join(SEP) || null;
  return there.flatMap((one): readonly Hint[] => (typeof one === 'string' ? [{ words: one }] : one));
}
