/** The record of a piece, in words (docs/06 §4.1). Every line comes from one fact that was counted, and says which. */
import type { Composition, PieceRecord, Origin } from '../../contracts/item';
import type { Handle } from '../../contracts/tool';
import { STUFF, WOODS } from '../../contracts/stuff';
import { colourName, FILM_FROM } from '../temper';
import { isGreen } from '../tools/handle';

export interface RecordLine {
  text: string;
  /** The field it was read from. */
  from: string;
}

const FEW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const ORDER = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const count = (n: number) => FEW[n] ?? String(n);
export const nth = (n: number): string => ORDER[n] ?? `${n}th`;
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${count(n)} times`);
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const cap = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const a = (word: string) => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;

/** Hottest heat, in a smith's colours. */
const colour = (k: number) => (k < 750 ? 'black' : k < 950 ? 'dull red' : k < 1150 ? 'cherry' : k < 1300 ? 'orange' : k < 1500 ? 'bright yellow' : 'white');
/** The film a temper of a minute or so leaves on bright steel. */
const minuteAt = (k: number) => (k < 480 ? 'pale straw' : k < 505 ? 'straw' : k < 530 ? 'bronze' : k < 553 ? 'purple' : k < 590 ? 'blue' : 'grey, past the colours');
/** What it was tempered to, by the colour its edge came to: the heat behind a hard edge is always further on. */
const temper = ({ temperedK, temperFilm01: film }: Readonly<PieceRecord>): string => {
  if (temperedK === undefined) return 'not tempered';
  if (film === undefined) return `tempered to ${minuteAt(temperedK)}`;
  return film <= FILM_FROM ? 'hardly tempered' : `tempered to ${colourName(film) ?? 'grey, past the colours'}`;
};
const slagWords = (slag: number) => (slag < 1 ? 'clean' : slag < 2.5 ? 'a little slag left' : slag < 5 ? 'streaks of slag in it' : 'full of slag');

export interface PieceFacts {
  record: Readonly<PieceRecord>;
  origin?: Readonly<Origin> | undefined;
  composition?: Readonly<Composition> | undefined;
  handle?: Readonly<Handle> | undefined;
}

export function recordLines({ record, origin, composition, handle }: PieceFacts): RecordLine[] {
  const lines: RecordLine[] = [];
  const say = (from: string, text: string) => void lines.push({ from, text });
  if (origin?.ore) say('origin.ore', `${STUFF[origin.ore]?.name ?? origin.ore}${origin.from ? ` from ${origin.from}` : ''}${origin.smelt ? `, ${nth(origin.smelt)} smelt` : ''}.`);
  else if (origin?.from) say('origin.from', `From ${origin.from}.`);
  if (origin?.folds) say('origin.folds', `Folded ${times(origin.folds)}${composition ? `, ${slagWords(composition.slag)}` : ''}.`);
  if (origin?.steeled) say('origin.steeled', `Steeled ${plural(origin.steeled, 'night')}.`);
  if (record.blows > 0) {
    say('record.blows', `${record.blows} ${record.blows === 1 ? 'blow' : 'blows'}${record.heats > 0 ? ` in ${plural(record.heats, 'heat')}, hottest ${a(colour(record.hottestK))}` : ''}.`);
  }
  const last = record.quenches.at(-1);
  if (last) say('record.quenches', `${cap(last)}, ${temper(record)}.`);
  if (record.dressings > 0) say('record.dressings', `Dressed ${times(record.dressings)}.`);
  const { split = 0, drilledM = 0, trial = 0 } = record.uses;
  if (drilledM >= 0.01) say('record.uses.drilledM', `Drilled ${drilledM < 1 ? `${Math.round(drilledM * 100)} cm` : `${drilledM.toFixed(1)} m`} of rock.`);
  if (split > 0) say('record.uses.split', `Split ${plural(split, 'block')}.`);
  if (trial > 0) say('record.uses.trial', `Tried ${times(trial)} at the gate.`);
  if (record.marked) say('record.marked', 'It has my mark.');
  if (handle) say('handle', `${isGreen(handle.moisture01) ? 'Green' : 'Dry'} ${(WOODS[handle.wood]?.name ?? handle.wood).toLowerCase()} handle${handle.loose01 >= 0.5 ? ', loose' : ''}.`);
  return lines;
}

/** The back of the page, for those who want the numbers. */
export function recordNumbers({ composition }: PieceFacts, lengthM: number, massKg: number, hardest: { hrc: number; hv: number } | null): string[] {
  const pct = (value: number) => `${value.toFixed(value < 0.1 ? 3 : 2)} %`;
  return [
    `${Math.round(lengthM * 1000)} mm, ${massKg.toFixed(2)} kg`,
    ...(composition ? [`carbon ${pct(composition.c)}, slag ${composition.slag.toFixed(1)} %`, `sulphur ${pct(composition.s)}, phosphorus ${pct(composition.p)}`] : []),
    ...(hardest ? [hardest.hrc >= 20 ? `hardest ${Math.round(hardest.hrc)} HRC` : `hardest ${Math.round(hardest.hv)} HV`] : []),
  ];
}
