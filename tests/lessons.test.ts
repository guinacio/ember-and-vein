/** Keys are taught where they are met: one at a time, in the order a first piece needs them, and never again (docs/06 §2.1). */
import { describe, expect, it } from 'vitest';
import type { GameMode, Prompt } from '../src/contracts/presentation';
import { createTeacher, learntKey } from '../src/core/teacher';
import { hearthHints } from '../src/game/heat';
import { bathHints } from '../src/game/quench';
import {
  anvilHints, byName, furnaceHints, grindstoneHints, joined, NOTHING_LEARNT, SEP, stoneHints, stumpHints, told, TURN_S, viseHints, WALK,
} from '../src/game/lessons';
import { controlsAt, controlsIn } from '../src/ui/logic';

function pupil({ mode = 'journey', fresh = true, storage = shelf() }: { mode?: GameMode; fresh?: boolean; storage?: ReturnType<typeof shelf> } = {}) {
  const down = new Set<string>();
  const teacher = createTeacher({
    pressed: (code) => down.has(code), leftPressed: () => down.has('left'), rightPressed: () => down.has('right'), wheelDelta: () => Number(down.has('wheel')),
  }, { mode, fresh, storage });
  return {
    storage,
    /** A frame at a place: what is shown there, after these keys were used on what was shown before. */
    at(prompt: Prompt, keys: string[] = [], dtS = 0.05) {
      for (const key of keys) down.add(key);
      teacher.practise(dtS);
      down.clear();
      return teacher.words(prompt);
    },
  };
}
function shelf() {
  const kept = new Map<string, string>();
  return { kept, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
}
const anvil = anvilHints(true, false);

describe('a lesson', () => {
  it('is one key, with the way out and the way to all the others', () => {
    expect(told(anvil, NOTHING_LEARNT)).toBe(['Mouse — aim', 'Hold left mouse, then let go — strike', 'E — lift it off', 'K — every key'].join(SEP));
  });

  it('gives way to the next once its key has been used often enough', () => {
    const one = pupil();
    one.at(anvil);
    one.at(anvil, ['left']);
    expect(one.at(anvil, ['left'])).toContain('strike');
    expect(one.at(anvil, ['left'])).toMatch(/^A \/ D — slide/);
    expect(one.at(anvil, ['KeyD'])).toMatch(/^Q — a quarter turn/);
  });

  it('is not given to somebody who used the key before its turn', () => {
    const one = pupil();
    one.at(anvil);
    one.at(anvil, ['KeyA']);
    for (let i = 0; i < 2; i++) one.at(anvil, ['left']);
    expect(one.at(anvil, ['left'])).toMatch(/^Q — a quarter turn/);
  });

  it('is learnt only where it is offered: the same key does something else elsewhere', () => {
    const one = pupil();
    one.at('E — read the letter');
    for (let i = 0; i < 5; i++) one.at('E — read the letter', ['left', 'KeyA', 'KeyQ']);
    expect(one.at(anvil)).toContain('strike');
    // The bellows are worked with the button that strikes at the anvil.
    const hearth = hearthHints({ inFireM: 0.2, canDeeper: false, canDrawBack: true });
    one.at(hearth);
    for (let i = 0; i < 3; i++) one.at(hearth, ['left']);
    expect(one.at(hearth)).not.toContain('bellows');
    expect(one.at(anvil)).toContain('strike');
  });

  it('that nobody has a use for lets the others have their turn, and comes round again', () => {
    const one = pupil();
    one.at(anvil);
    const firsts = new Set<string>();
    for (let i = 0; i < 9; i++) firsts.add(one.at(anvil, [], TURN_S)!.split(SEP).at(-3)!);
    expect(firsts.size).toBe(9);
    expect(one.at(anvil)).toContain('strike');
  });

  it('leaves only the way out and the way to every key when all are known', () => {
    const one = pupil();
    one.at(anvil);
    for (let i = 0; i < 3; i++) one.at(anvil, ['left', 'KeyA', 'KeyQ', 'Digit1', 'KeyR', 'KeyP', 'KeyW', 'KeyG', 'KeyT']);
    expect(one.at(anvil)).toBe(`E — lift it off${SEP}K — every key`);
    expect(one.at(anvilHints(true, true))).toContain('F — go on with a finished piece');
  });
});

describe('what was learnt', () => {
  const walked = (one: ReturnType<typeof pupil>) => {
    one.at(WALK);
    for (let i = 0; i < 3; i++) one.at(WALK, ['KeyW']);
    return one.at(WALK);
  };

  it('is still known after the page is loaded again', () => {
    const { storage } = pupil();
    // Whoever knows it is left with the view, without a line about K alone.
    expect(walked(pupil({ storage }))).toBeNull();
    expect(pupil({ storage, fresh: false }).at(WALK)).toBeNull();
  });

  it('is forgotten when that game starts from nothing, and each game teaches for itself', () => {
    const storage = shelf();
    walked(pupil({ storage }));
    expect(pupil({ storage, fresh: false, mode: 'forge' }).at(WALK)).toContain('walk');
    expect(pupil({ storage }).at(WALK)).toContain('walk');
    expect(pupil({ storage, fresh: false }).at(WALK), 'also after a reload before the first save').toContain('walk');
  });

  it.each(['no json', '[]', 'null', '{"walk":"often"}'])('is taught again when what was kept cannot be read: %s', (kept) => {
    const storage = shelf();
    storage.setItem(learntKey('journey'), kept);
    expect(pupil({ storage, fresh: false }).at(WALK)).toContain('walk');
  });

  it('is known for the visit where nothing can be kept', () => {
    const blocked = { kept: new Map(), getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(walked(pupil({ storage: blocked as never }))).toBeNull();
  });
});

describe('prompts together', () => {
  it('stay words while they are words, and keep their lessons', () => {
    expect(joined('E — set it down', null, undefined, 'B — on the belt')).toBe(`E — set it down${SEP}B — on the belt`);
    expect(joined(null, undefined, '', [])).toBeNull();
    expect(told(joined('E — set it down', WALK), NOTHING_LEARNT)).toContain('walk');
  });
});

describe('what is said of the bar', () => {
  it('is said of the piece by its name, in words and in lessons, and of nothing that only sounds like it', () => {
    expect(byName('Put the bar down first.', 'Pick')).toBe('Put the pick down first.');
    expect(byName('The bar is sliding off the horn. Take the bar, or the bark, or the pry bar.', 'Strap hinge'))
      .toBe('The strap hinge is sliding off the horn. Take the strap hinge, or the bark, or the pry bar.');
    expect(byName('Lay the bar on the anvil', "The miller's hinge")).toBe('Lay the hinge on the anvil');
    expect(told(byName(anvil, 'Pick'), { ...NOTHING_LEARNT, uses: { strike: 3 } })).toContain('slide the pick along the anvil');
  });

  it('stays as it is for a plain bar and in Free forge', () => {
    expect(byName('Put the bar down first.', 'Bar')).toBe('Put the bar down first.');
    expect(byName(anvil, null)).toBe(anvil);
    expect(byName(null, 'Pick')).toBeNull();
  });
});

/** A key as the lists name it. */
const NAMES: Record<string, RegExp> = {
  left: /left mouse/i, right: /right mouse/i, wheel: /scroll|wheel/i, Space: /Space/, ShiftLeft: /Shift/, ShiftRight: /Shift/,
};
describe('every key that is taught', () => {
  const places: [string, GameMode, Prompt][] = [
    ['anvil', 'journey', anvilHints(true, true)], ['anvil', 'forge', anvilHints(false, true)], ['vise', 'journey', viseHints('stone')], ['grindstone', 'journey', grindstoneHints(false)],
    ['roam', 'forge', WALK], ['roam', 'forge', hearthHints({ inFireM: 0.1, canDeeper: true, canDrawBack: true })],
    ['furnace', 'journey', furnaceHints('', { lit: true, limestone: true, breaksOpen: true })], ['furnace', 'journey', furnaceHints('', { lit: false, limestone: true, breaksOpen: false })],
    ...(['sponge', 'block', 'flat', 'folded'] as const).map((is): [string, GameMode, Prompt] => ['stump', 'journey', stumpHints('', is)]),
    ['dress', 'journey', stoneHints('Dust', true)],
    ...(['journey', 'forge'] as const).map((mode): [string, GameMode, Prompt] => ['roam', mode, bathHints('E', { underM: 0.03, canDeeper: true, canLift: true, inBath: false }, null)]),
  ];
  it.each(places)('at the %s (%s) stands in the list that K opens there', (at, mode, prompt) => {
    const listed = controlsAt(mode, at).flatMap((group) => group.controls.map(([keys]) => keys));
    for (const hint of prompt as Exclude<Prompt, string | null>) for (const press of hint.teaches?.by ?? []) {
      const name = NAMES[press] ?? new RegExp(`\\b${press.replace(/^Key|^Digit/, '')}\\b`);
      expect(listed.some((keys) => name.test(keys)), `${press}: ${hint.words}`).toBe(true);
    }
  });

  it('has one lesson of its own, wherever it is taught', () => {
    const words = new Map<string, string>();
    for (const [, , prompt] of places) for (const { teaches, words: said } of prompt as Exclude<Prompt, string | null>) {
      if (!teaches || teaches.id === 'drawBack') continue;
      expect(words.get(teaches.id) ?? said, teaches.id).toBe(said);
      words.set(teaches.id, said);
    }
  });
});

describe('the list that K opens', () => {
  it('is that of the station or the work, and the general one everywhere else', () => {
    const headings = (at: string) => controlsAt('journey', at).map((group) => group.heading);
    expect(headings('anvil')).toEqual(['At the anvil']);
    expect(headings('mine')).toEqual(['In the hill']);
    for (const work of ['furnace', 'dress', 'bricks', 'wash', 'stump']) expect(headings(work)).toEqual(['At the furnace, the stone and the stump']);
    for (const other of ['roam', 'build', 'barrow', 'place']) expect(headings(other)).toEqual(['In the smithy', 'On your back and in your hands']);
    expect(controlsAt('forge', 'roam')).toHaveLength(1);
    expect(controlsIn('journey').flatMap((group) => group.at ?? []).length).toBe(9);
  });
});
