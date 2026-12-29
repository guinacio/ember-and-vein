/** The ledger (docs/06 §4 and §9): it notes what was seen, concludes only after three times, and invents nothing. */
import { describe, expect, it } from 'vitest';
import type { PieceRecord } from '../src/contracts/item';
import type { Happening } from '../src/contracts/journey';
import { STUFF } from '../src/contracts/stuff';
import { nothingKnown, noted, TELLS_AT, type Known } from '../src/game/journey/known';
import { ENDING, FIRST_LETTER, TOOL_PAGES } from '../src/game/journey/pages';
import { recordLines, type PieceFacts } from '../src/game/journey/record';
import { COMMISSION, COMMISSIONS } from '../src/game/journey/commissions';
import { notTheBlade } from '../src/game/journey/ending';
import { called, nameFor } from '../src/game/tools/edge';
import { asItem, CLEAN, make, reading, STEEL } from './helpers/madePieces';

/** One of every happening there is, and the variants that read differently. */
const ALL: Happening[] = [
  ...Object.keys(STUFF).map((stuff): Happening => ({ type: 'dug', stuff, massKg: 5 })),
  ...(['along', 'beside', 'across'] as const).map((plane): Happening => ({ type: 'split', plane, clean: true, tools: [] })),
  ...(['ring', 'knock', 'drum', 'rattle'] as const).map((sound): Happening => ({ type: 'tapped', sound, x: 20, y: 1, z: 5 })),
  ...([1, 2, 3] as const).map((level): Happening => ({ type: 'roofWarned', level })),
  { type: 'roofFell', hitPlayer: true }, { type: 'roofFell', hitPlayer: false }, { type: 'fainted' }, { type: 'fireSet', massKg: 40 }, { type: 'lampSank', oxygen: 18 },
  ...(['dulled', 'chipped', 'bent', 'snapped', 'headSpread', 'cameLoose'] as const).map((how): Happening => ({ type: 'toolFailed', tool: 1, how })),
  ...(['early', 'right', 'late'] as const).map((when): Happening => ({ type: 'clampOpened', when, charcoalKg: 40 })),
  ...(['haze', 'clear', 'fused'] as const).map((stopped): Happening => ({ type: 'roasted', stuff: 'magnetite', stopped })),
  ...(['cold', 'good', 'castLumps'] as const).map((burn): Happening => ({ type: 'smelted', smelt: 1, ore: 'bogIron', bloomKg: 5, burn, tapped: true })),
  { type: 'bloomBroke', hard: true }, { type: 'bloomBroke', hard: false }, { type: 'folded', took: true, folds: 1 }, { type: 'folded', took: false, folds: 0 },
  { type: 'steeled', thicknessM: 0.006, sealed: true }, { type: 'steeled', thicknessM: 0.006, sealed: false },
  ...(['raggedHot', 'flatCold', 'alongTheBar', 'burnt', 'overworked'] as const).map((look): Happening => ({ type: 'tore', item: 1, tempK: 1250, look })),
  { type: 'parted', item: 1 }, { type: 'quenched', item: 1, in: 'water', cracked: true, came: 'hard' },
  ...(['hard', 'partly', 'soft'] as const).map((came): Happening => ({ type: 'quenched', item: 1, in: 'oil', cracked: false, came })), { type: 'tempered', item: 1, peakK: 530 },
  { type: 'built', build: 'bloomery' }, { type: 'mortarFailed' }, { type: 'handled', item: 1, wood: 'ash', green: false }, { type: 'handled', item: 1, wood: 'ash', green: true },
  { type: 'hung', item: 1, holder: 'pegs' },
];
const after = (list: readonly Happening[], from: Known = nothingKnown()) => list.reduce((known, what, i) => noted(known, what, i), from);
const text = (known: Known) => known.notes.map((note) => `${note.text} ${note.advice ?? ''}`).join(' ').toLowerCase();
/** Things a note may name only once they have been met. */
const NAMES: Readonly<Record<string, (what: Happening) => boolean>> = {
  ...Object.fromEntries(['bogIron', 'hematite', 'magnetite'].map((ore) => [STUFF[ore]!.name.toLowerCase(), (what: Happening) => ('stuff' in what && what.stuff === ore) || ('ore' in what && what.ore === ore)])),
  roast: (what) => what.type === 'roasted', haze: (what) => what.type === 'roasted', bloom: (what) => what.type === 'smelted' || what.type === 'bloomBroke',
  clamp: (what) => what.type === 'clampOpened', 'fold and': (what) => what.type === 'folded',
};

describe('a note', () => {
  it('names nothing the player has not met, whatever happens three times in any order', () => {
    for (const what of ALL) {
      const said = text(after([what, what, what]));
      for (const [name, met] of Object.entries(NAMES)) if (said.includes(name)) expect(met(what), `${what.type} speaks of ${name}`).toBe(true);
    }
  });

  it('never gives the chemistry or a number the player could not have read', () => {
    const all = text(after([...ALL, ...ALL, ...ALL]));
    for (const word of ['phosph', 'sulph', 'carbon', '%', ' hv', 'hrc', 'kelvin', 'joint strength']) expect(all).not.toContain(word);
  });

  it('gives what was seen first, and says what to change the third time', () => {
    const tore: Happening = { type: 'tore', item: 1, tempK: 1250, look: 'raggedHot' };
    let known = nothingKnown();
    for (let n = 1; n <= TELLS_AT; n++) {
      known = noted(known, tore, n);
      expect(known.notes).toHaveLength(1);
      expect(known.notes[0]!.times).toBe(n);
      expect(known.notes[0]!.advice === undefined, `after ${n}`).toBe(n < TELLS_AT);
    }
  });

  it('tells the three ways out of a bath apart, and iron that was only worked too far from iron with a flaw in it', () => {
    const texts = (list: readonly Happening[]) => list.map((what) => text(after([what, what, what])));
    const baths = texts((['hard', 'partly', 'soft'] as const).map((came) => ({ type: 'quenched', item: 1, in: 'water', cracked: false, came })));
    expect(new Set(baths).size).toBe(3);
    expect(baths[1]).toContain('a file still bites');
    const [overworked, coldShort] = texts((['overworked', 'flatCold'] as const).map((look) => ({ type: 'tore', item: 1, tempK: 700, look })));
    expect(overworked).toContain('worked too far, or too cold');
    expect(overworked).not.toContain('iron that');
    expect(coldShort).not.toContain('too far');
  });

  it('follows the iron back to a roast that was stopped too soon, when it was', () => {
    const smelted = (stopped: 'haze' | 'clear') => after([{ type: 'roasted', stuff: 'magnetite', stopped }, { type: 'smelted', smelt: 2, ore: 'magnetite', bloomKg: 7, burn: 'good', tapped: true }]);
    const torn = (known: Known, smelt?: number) => text(noted(known, { type: 'tore', item: 1, tempK: 1100, look: 'raggedHot' }, 9, smelt === undefined ? undefined : { smelt }));
    expect(torn(smelted('haze'), 2)).toContain('the haze was still on that ore');
    expect(torn(smelted('clear'), 2)).not.toContain('the haze was still on');
    expect(torn(smelted('haze'), 1), 'another smelt').not.toContain('the haze was still on');
  });

  it('has a drawing, and does not praise or joke', () => {
    const { notes } = after([...ALL, ...ALL, ...ALL]);
    const words = [text({ ...nothingKnown(), notes }), ...FIRST_LETTER.body, ...ENDING.body, ...TOOL_PAGES.flatMap((page) => page.body), ...COMMISSIONS.flatMap((id) => [...COMMISSION[id].letter, COMMISSION[id].page, ...Object.values(COMMISSION[id].answers)])].join(' ');
    for (const note of notes) expect(note.drawing).toBeTruthy();
    expect(words).not.toMatch(/!|great|perfect|well done|excellent|congrat|amazing|oops|whoops/i);
  });

  it('is kept once however often it is seen, and the taps are a bounded list', () => {
    const known = after(Array.from({ length: 200 }, (): Happening => ({ type: 'tapped', sound: 'ring', x: 1, y: 1, z: 1 })));
    expect(known.notes).toHaveLength(1);
    expect(known.taps.length).toBeLessThanOrEqual(60);
  });
});

describe('the record of a piece', () => {
  const record = (more: Partial<PieceRecord> = {}): PieceRecord => ({ blows: 0, heats: 0, hottestK: 293, quenches: [], dressings: 0, uses: {}, ...more });
  const full: PieceFacts = {
    record: record({ blows: 212, heats: 9, hottestK: 1420, quenches: ['water'], temperedK: 520, dressings: 1, uses: { split: 11, drilledM: 1.2, trial: 1 }, marked: true }),
    origin: { ore: 'hematite', from: 'the first lens', smelt: 2, folds: 2, steeled: 1 }, composition: { c: 0.5, s: 0.01, p: 0.03, slag: 1.8 },
    handle: { wood: 'ash', moisture01: 0.1, kind: 'eye', loose01: 0 },
  };

  it('tells the story in the order it happened', () => {
    expect(recordLines(full).map((line) => line.text).join(' ')).toBe(
      'Hematite from the first lens, second smelt. Folded twice, a little slag left. Steeled one night. 212 blows in nine heats, hottest a bright yellow. '
      + 'Water, tempered to bronze. Dressed once. Drilled 1.2 m of rock. Split eleven blocks. Tried once at the gate. It has my mark. Dry ash handle.');
  });

  it('has no line without a fact: taking the fact away takes the line away', () => {
    expect(recordLines({ record: record() })).toEqual([]);
    for (const { from } of recordLines(full)) {
      const less = structuredClone(full) as unknown as Record<string, Record<string, unknown>>;
      const path = from.split('.');
      let at: Record<string, unknown> = less;
      for (const key of path.slice(0, -1)) at = at[key] as Record<string, unknown>;
      const last = path.at(-1)!;
      expect(at[last], from).toBeTruthy();
      if (last === 'quenches') at[last] = [];
      else if (last === 'blows' || last === 'dressings') at[last] = 0;
      else delete at[last];
      expect(recordLines(less as unknown as PieceFacts).map((line) => line.from), from).not.toContain(from);
    }
  });
});

describe('the blade over the hearth', () => {
  const knife = (more = {}) => asItem(make({ name: 'Knife', lengthM: 0.35, outline: [[0, 0.016, 0.01], [0.3, 0.034, 0.006], [1, 0.02, 0.004]], iron: STEEL, hv: 600, bevelRad: 0.6, ...more }));
  const mine = { ore: 'hematite', smelt: 3, steeled: 1 };

  it('is one of steel the player made from ore they dug, hardened, straight, whole and ground to an edge', () => {
    expect(notTheBlade('Knife', mine, STEEL, reading(knife()))).toBeNull();
    for (const why of [
      notTheBlade('Strap', mine, STEEL, reading(knife())), notTheBlade('Knife', { from: "the old smith's rack" }, STEEL, reading(knife())),
      notTheBlade('Knife', mine, CLEAN, reading(knife())), notTheBlade('Knife', mine, STEEL, reading(knife({ hv: 200 }))),
      notTheBlade('Knife', mine, STEEL, reading(knife({ crack: () => 0.5 }))),
      notTheBlade('Knife', mine, STEEL, reading(knife({ bend: { from: 20, to: 30, rad: 0.5 } }))), notTheBlade('Knife', mine, STEEL, reading(knife({ bevelRad: undefined }))),
    ]) expect(why).toBeTruthy();
  });

  it("has edge enough with two places of it ground: the wheel takes over a minute at each", () => {
    const edgedFrom = (from01: number) => {
      const item = knife({ bevelRad: undefined }), bevelled = knife().piece.shape.section, { section } = item.piece.shape;
      section.set(bevelled.subarray(Math.round(from01 * section.length)), Math.round(from01 * section.length));
      return notTheBlade('Knife', mine, STEEL, reading(item));
    };
    expect(edgedFrom(0.875)).toBeNull();
    expect(edgedFrom(0.95)).toMatch(/no edge yet/);
  });

  it('is a blade still when it has bent under the hammer, and a hook only when it is bent like one', () => {
    const name = (rad: number) => called(nameFor(reading(knife({ bend: { from: 20, to: 30, rad } }))), 'Knife', 0.8);
    expect([0, 0.4, 0.7, 1.4].map(name)).toEqual(['Knife', 'Knife', 'Knife', 'Pruning hook']);
  });
});
