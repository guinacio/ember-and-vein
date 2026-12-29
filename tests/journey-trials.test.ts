/** The four trials (docs/06 §3.1 and §9.3): the right piece passes, the old flaw fails, by the laws the mine and the anvil use. */
import { describe, expect, it } from 'vitest';
import type { PieceItem } from '../src/contracts/item';
import { BROKEN } from '../src/core/journey/pieces';
import { wedgeTrial } from '../src/core/journey/wedgeTrial';
import { COMMISSION, COMMISSIONS, comesOn, meantFor, startCommissions } from '../src/game/journey/commissions';
import { hingeTrial, hookTrial, passes, spring, springTrial, type Beat, type Trial } from '../src/game/journey/trials';
import { edgeAt, nameFor, partEdge, workingEnd } from '../src/game/tools/edge';
import { firstOf } from '../src/game/tools/sets';
import { struckBody, struckPart } from '../src/game/tools/struck';
import { createRockCore } from '../src/rock';
import { asItem, CLEAN, ground, make, type Make, reading, RIGHT, STEEL } from './helpers/madePieces';

const trials: Readonly<Record<keyof typeof RIGHT, (item: PieceItem) => Trial>> = {
  alden: (item) => { const read = reading(item); return wedgeTrial(createRockCore, edgeAt(read, workingEnd(read), 0.4), struckBody(read)); },
  mara: (item) => hookTrial(reading(item)),
  miller: (item) => hingeTrial(reading(item)),
  corin: (item) => springTrial(reading(item)),
};
/** Plays a trial to its end, in at most a minute of strokes, full ones unless it is said how hard. */
function play(trial: Trial, power01 = 1): Beat & { acts: number; end: NonNullable<Beat['end']> } {
  for (let acts = 1; acts <= 45; acts++) {
    const beat = trial.act(power01);
    if (beat.end) return { ...beat, acts, end: beat.end };
  }
  throw new Error('The trial has no end');
}
const how = (id: keyof typeof RIGHT, more: Partial<Make> = {}, power01 = 1) => play(trials[id](asItem(RIGHT[id](more))), power01).end.how;

describe('a piece made the right way', () => {
  it.each(COMMISSIONS)('passes for %s, and its owner has a word for it', (id) => {
    const outcome = how(id);
    expect(passes(outcome), outcome).toBe(true);
    expect(COMMISSION[id].answers[outcome]).toBeTruthy();
  });
});

describe('the old flaw', () => {
  it('phosphorus snaps the wedge, flat, under a cold full blow', () => {
    expect(how('alden', { iron: { ...CLEAN, p: 0.28 } })).toBe('snapped');
    expect(how('alden', { iron: { ...CLEAN, p: 0.2 } })).toBe('snapped');
  });
  it('plain iron cannot hold the hook\'s edge, and neither can steel that was never hardened', () => {
    expect(how('mara', { iron: CLEAN, hv: 115 })).toBe('edgeRolled');
    expect(how('mara', { hv: 220 })).toBe('edgeRolled');
  });
  it('sulphur left a crack at the bend, and the hinge tears there', () => {
    expect(how('miller', { iron: { ...CLEAN, s: 0.12 }, crack: (i) => (i >= 31 && i <= 36 ? 0.6 : 0) })).toBe('tore');
  });
  it('slag opens the spring into leaves, and too soft a temper leaves it bent', () => {
    expect(how('corin', { iron: { ...STEEL, slag: 6 } })).toBe('splitAlong');
    expect(how('corin', { hv: 200 })).toBe('tookSet');
  });
});

describe('an edge off the wheel', () => {
  it.each([10, 12, 15, 20, 25])('ground at %i degrees until it takes no more is an edge, by its name and in the ash', (tiltDeg) => {
    const hook = ground(asItem(RIGHT.mara({ bevelRad: 0 })), tiltDeg);
    expect(nameFor(reading(hook))).toBe('Pruning hook');
    expect(play(trials.mara(hook)).end.how).toBe('held');
    const blade = ground(asItem(make({ lengthM: 0.32, outline: [[0, 0.016, 0.01], [0.3, 0.034, 0.006], [1, 0.03, 0.005]] })), tiltDeg);
    expect(nameFor(reading(blade))).toBe('Knife');
  });

  it('with a flat left on it cuts a little less than one that was honed to the same angle', () => {
    const hook = { bevelRad: 0, hv: 250 };
    const wheel = ground(asItem(RIGHT.mara(hook)), 10), honed = asItem(RIGHT.mara({ ...hook, bevelRad: (20 * Math.PI) / 180 }));
    const [flat, none] = [wheel, honed].map((item) => reading(item).stations.at(-1)!);
    expect(flat!.cornerRad).toBeCloseTo(none!.cornerRad, 1);
    expect(flat!.flatM).toBeGreaterThan(5e-5);
    expect(flat!.flatM).toBeLessThan(3e-4);
    expect(none!.flatM).toBeLessThan(1e-5);
    const depth = (item: PieceItem) => {
      const trial = trials.mara(item);
      for (let i = 0; i < 4; i++) trial.act(1);
      return trial.act(1).moved;
    };
    expect(depth(wheel)).toBeLessThan(depth(honed));
    expect(depth(wheel)).toBeGreaterThan(depth(honed) * 0.9);
  });

  it('a face a millimetre wide is a face, however many sides it is drawn with', () => {
    const { stations } = reading(asItem(make({ lengthM: 0.3, outline: [[0, 0.02, 0.001], [1, 0.02, 0.001]] })));
    expect(stations[10]!.cornerRad).toBeCloseTo(Math.PI / 2, 3);
  });
});

describe('the struck wedge', () => {
  const SLIM = [[0, 0.024, 0.018], [1, 0.024, 0.003]] as const;
  /** As the anvil's guide draws one: the bar as it is, then an even taper. */
  const GUIDED = [[0, 0.024, 0.024], [0.42, 0.024, 0.024], [0.594, 0.025, 0.021], [1, 0.029, 0.004]] as const;
  const POWERS = [0, 0.35, 0.7, 1];

  it.each([0.15, 0.2, 0.25])('of bog iron with %f %% of phosphorus never comes through, however lightly the player strikes', (p) => {
    for (const outline of [SLIM, GUIDED]) for (const power01 of POWERS) {
      expect(how('alden', { outline, iron: { ...CLEAN, p, slag: 3.5 } }, power01), `${outline === SLIM ? 'slim' : 'guided'} at ${power01}`).toBe('snapped');
    }
  });

  const HARD = 700, SOFT = 220;
  it.each([
    ['hard only at the struck end', (t: number) => (t < 0.1 ? HARD : SOFT), 'headBroke'],
    ['hardest at the struck end, and softer from there on', (t: number) => Math.max(SOFT, 760 - 2000 * t), 'headBroke'],
    ['hard all through', () => HARD, 'snapped'],
    ['hard but for its head', (t: number) => (t < 0.1 ? SOFT : HARD), 'snapped'],
    ['soft all through', () => SOFT, 'held'],
  ] as const)('%s ends so at any power, by the player\'s blow or by his', (_, hv, end) => {
    for (const power01 of [0, 0.5, 1]) expect(how('alden', { outline: GUIDED, iron: STEEL, hv }, power01), `at ${power01}`).toBe(end);
  });

  it('of soft clean iron bends when there is too little of it, and never snaps', () => {
    for (const hv of [110, 120, 130]) {
      const ends = [0.006, 0.009, 0.012, 0.016, 0.02, 0.024].map((thickM) => how('alden', { iron: { ...CLEAN, p: 0.02 }, hv, outline: [[0, 0.024, thickM], [1, 0.024, 0.003]] }));
      expect(ends.slice(0, 2)).toEqual(['bent', 'bent']);
      expect(ends.slice(-2)).toEqual(['held', 'held']);
      expect(ends).not.toContain('snapped');
    }
  });

  it('that is sound is accepted after light strokes and full ones alike, and after a blow of his own', () => {
    for (const power01 of POWERS) for (const outline of [SLIM, GUIDED]) expect(how('alden', { outline }, power01)).toBe('held');
    const trial = trials.alden(asItem(RIGHT.alden()));
    let beat = trial.act(1);
    for (let i = 0; i < 40 && !beat.gaveWay; i++) beat = trial.act(1);
    expect(beat.end).toBeUndefined();
    expect(beat.text).toContain('Alden');
    expect(trial.prompt()).toContain('Alden');
    expect(trial.act(0)).toMatchObject({ end: { how: 'held' }, text: expect.stringContaining('He strikes it once') });
    const bog = play(trials.alden(asItem(RIGHT.alden({ iron: { ...CLEAN, p: 0.2 } }))), 0);
    expect(bog, 'the stone stays in two when his blow breaks the wedge').toMatchObject({ gaveWay: true, end: { how: 'snapped' } });
  });

  it('goes over from glass to rope by degrees: a hair more phosphorus is a hair weaker', () => {
    const limitJ = (p: number) => {
      const { snapsJ, bendsJ } = struckBody(reading(asItem(RIGHT.alden({ iron: { ...CLEAN, p } }))));
      return Math.min(snapsJ, bendsJ);
    };
    for (let p = 0.02; p < 0.3; p += 0.001) expect(limitJ(p + 0.001) / limitJ(p)).toBeGreaterThan(0.88);
    expect(limitJ(0.05)).toBeGreaterThan(2 * limitJ(0.16));
  });
});

describe('other ways to be wrong', () => {
  it('each fails as its own iron or shape says', () => {
    expect(how('alden', { outline: [[0, 0.024, 0.024], [1, 0.024, 0.02]] }), 'no taper').toBe('blunt');
    expect(how('alden', { outline: [[0, 0.024, 0.006], [1, 0.024, 0.003]] }), 'thin and soft').toBe('bent');
    expect(how('alden', { iron: STEEL, hv: 760 }), 'hard all through').toBe('snapped');
    expect(how('mara', { hv: 800 }), 'never tempered').toBe('edgeChipped');
    expect(how('mara', { bend: { from: 26, to: 44, rad: 0 } }), 'straight').toBe('noHook');
    const curve = { from: 26, to: 44, rad: 1.5 };
    expect(how('mara', { bend: { ...curve, rad: -1.5 } }), 'the edge on the outside of the curve').toBe('noHook');
    for (const rad of [1.5, -1.5]) expect(how('mara', { bend: { ...curve, rad, flat: true } }), 'curled the flat way').toBe('noHook');
    expect(how('mara', { bevelRad: 0 }), 'no edge at all').toBe('edgeRolled');
    expect(how('miller', { bend: { from: 30, to: 38, rad: 0 } })).toBe('noPin');
    expect(how('miller', { outline: [[0, 0.034, 0.005], [1, 0.02, 0.005]] }), 'too thin').toBe('opened');
    expect(how('miller', { eye: { acrossM: 0.009 } }), 'one thin cheek').toBe('tore');
    expect(how('corin', { hv: 830 }), 'never tempered').toBe('springSnapped');
    const thick = { lengthM: 0.25, outline: [[0, 0.02, 0.009], [1, 0.02, 0.008]] } as const;
    expect(how('corin', thick), 'too thick for its length').toBe('springSnapped');
    expect(how('corin', { ...thick, hv: 250, iron: { ...STEEL, slag: 0 } }), 'and softer').toBe('tookSet');
  });

  it('a spring opens in leaves only where there is slag between them', () => {
    const thick = { lengthM: 0.3, outline: [[0, 0.02, 0.004], [1, 0.02, 0.0035]] } as const;
    const clean = [115, 250, 380, 450, 600].map((hv) => how('corin', { ...thick, hv, iron: { ...STEEL, slag: 0 } }));
    expect(clean, 'too thick: soft iron stays bent, and only hard iron snaps').toEqual(['tookSet', 'tookSet', 'tookSet', 'tookSet', 'springSnapped']);
    expect(how('corin', { iron: { ...STEEL, slag: 0 } })).toBe('held');
    expect([1, 2, 4, 6].map((slag) => how('corin', { iron: { ...STEEL, slag } }))).toEqual(['held', 'splitAlong', 'splitAlong', 'splitAlong']);
  });

  it('a good copy of the spring that broke would do', () => {
    const { shape } = BROKEN.corin();
    const copy = asItem(RIGHT.corin());
    expect(play(trials.corin({ ...copy, piece: { ...copy.piece, shape } })).end.how).toBe('held');
  });

  it('a hook with both sides sharp is one whichever way it curves', () => {
    for (const rad of [1.5, -1.5]) {
      const item = asItem(RIGHT.mara({ bend: { from: 26, to: 44, rad } }));
      const { section } = item.piece.shape;
      // The other side bevelled as well: as thin at -u as it is at +u.
      for (let k = 24 * 32; k < section.length; k += 2) {
        const across = Math.max(...section.slice(k - (k % 32), k - (k % 32) + 32).filter((_, i) => i % 2 === 0));
        section[k + 1] = Math.sign(section[k + 1]!) * Math.min(Math.abs(section[k + 1]!), Math.tan(0.25) * (across - Math.abs(section[k]!)));
      }
      expect(play(trials.mara(item)).end.how).toBe('held');
    }
  });

  it('every way to end has words from the owner', () => {
    const seen: Record<keyof typeof RIGHT, string[]> = {
      alden: ['snapped', 'bent', 'blunt', 'headBroke', 'held', 'heldButSpread'], mara: ['edgeRolled', 'edgeChipped', 'noHook', 'held'],
      miller: ['noPin', 'opened', 'tore', 'held'], corin: ['tookSet', 'splitAlong', 'springSnapped', 'held'],
    };
    for (const id of COMMISSIONS) expect(Object.keys(COMMISSION[id].answers).sort()).toEqual(seen[id].sort());
  });

  it('no trial asks what a piece is called: any name and any history give the same end', () => {
    for (const id of COMMISSIONS) expect(how(id, { name: 'Bar', origin: { ore: 'bogIron' } })).toBe(how(id));
  });
});

describe('a trial', () => {
  it('takes a minute at most, at about a second and a half a stroke', () => {
    for (const id of COMMISSIONS) expect(play(trials[id](asItem(RIGHT[id]()))).acts, id).toBeLessThanOrEqual(40);
  });

  it('of one wedge of a set goes by the set\'s own numbers', () => {
    const set = (p: number) => ({ hardnessHV: 115 + 400 * p, toughness01: 0.95 / (1 + (p / 0.17) ** 2), fit01: 0.95, c: 0.1, s: 0.01, p, slag: 2 });
    const run = (p: number) => play(wedgeTrial(createRockCore, partEdge(set(p), 0.35), struckPart(set(p)))).end.how;
    expect(passes(run(0.03))).toBe(true);
    expect(run(0.25)).toBe('snapped');
  });

  it.each([0.012, 0.01, 0.006])('of one of a set made from a first %f m thick ends as badly as the first one\'s', (thickM) => {
    const first = asItem(RIGHT.alden({ outline: [[0, 0.024, thickM], [1, 0.024, 0.003]] }));
    const quality = firstOf(reading(first), 'wedge', 1);
    expect(quality.fit01).toBeLessThan(0.7);
    const how = play(wedgeTrial(createRockCore, partEdge(quality, 0.35), struckPart(quality))).end.how;
    expect(passes(play(trials.alden(first)).end.how)).toBe(false);
    expect(passes(how), how).toBe(false);
  });

  it('bends a spring by the same law at any angle: what comes back from half way comes back from less', () => {
    const read = reading(asItem(RIGHT.corin({ hv: 260 })));
    let last = 0;
    for (let rad = 0.05; rad < 1; rad += 0.05) {
      const { setRad } = spring(read, rad);
      expect(setRad).toBeGreaterThanOrEqual(last);
      last = setRad;
    }
    expect(spring(read, 0.05).setRad).toBe(0);
    expect(last).toBeGreaterThan(0.1);
  });

  it('does not mind which end was the tang', () => {
    const flipped = make({ name: 'Wedge', lengthM: 0.15, outline: [[0, 0.024, 0.004], [1, 0.026, 0.022]], iron: { ...CLEAN, p: 0.04 } });
    expect(passes(play(trials.alden(asItem(flipped))).end.how)).toBe(true);
  });
});

describe('parcels', () => {
  const day = (list = startCommissions(), seen = {}, morning = 1) => comesOn(morning, list, seen);

  it('come in the morning after what they are about has been met, the first after a smelt', () => {
    expect(day()).toBeNull();
    expect(day(startCommissions(), { smelted: 1 })).toBe('alden');
  });

  it('come one at a time, days apart, and in order', () => {
    const list = startCommissions();
    Object.assign(list[0]!, { stage: 'open', came: 3 });
    const all = { smelted: 1, split: 1, folded: 1, steeled: 1 };
    expect(day(list, all, 4)).toBeNull();
    expect(day(list, all, 5)).toBe('mara');
  });

  it('never stop coming: a finished one always brings the next', () => {
    const list = startCommissions();
    let morning = 1;
    const seen = { smelted: 1 };
    for (const id of COMMISSIONS) {
      let came = null;
      for (let i = 0; i < 4 && !came; i++) came = comesOn(morning++, list, seen);
      expect(came).toBe(id);
      Object.assign(list.find((one) => one.id === id)!, { stage: 'done', came: morning - 1 });
    }
    expect(comesOn(99, list, seen)).toBeNull();
  });

  it('a letter says what happened and never the cause', () => {
    for (const id of COMMISSIONS) {
      const text = [...COMMISSION[id].letter, COMMISSION[id].seen, ...Object.values(COMMISSION[id].answers)].join(' ').toLowerCase();
      for (const word of ['phosph', 'sulph', 'carbon', 'slag', 'roast', '%']) expect(text, `${id}: ${word}`).not.toContain(word);
    }
  });

  it('offers the trial the piece is meant for, and the oldest open one for anything else', () => {
    const list = startCommissions();
    expect(meantFor('Wedge', list)).toBeNull();
    for (const one of list) one.stage = 'open';
    expect([meantFor('Wedge', list), meantFor('Pruning hook', list), meantFor('Strap hinge', list), meantFor('Flat spring', list), meantFor('Paddle', list)])
      .toEqual(['alden', 'mara', 'miller', 'corin', 'alden']);
  });
});
