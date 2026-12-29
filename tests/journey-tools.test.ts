/** Pieces as tools: the edge a piece really has, how it wears, bends and chips, and how a head comes loose (docs/05 §6, docs/06 §9). */
import { describe, expect, it } from 'vitest';
import type { ToolWear } from '../src/contracts/tool';
import type { Hole } from '../src/contracts/workpiece';
import { holeAtM, isThrough, locate, throughDepthM } from '../src/game/holes';
import { forge } from '../src/forge';
import { broken } from '../src/core/journey/pieces';
import { TOOL_PATTERNS } from '../src/contracts/billet';
import { fit } from '../src/forge/patterns';
import { called, edgeAt, nameFor, workingEnd } from '../src/game/tools/edge';
import { feel, fitted, handleWood, loosened, startFitting, stroke, tryOn, wedged } from '../src/game/tools/handle';
import { coldShort, toughness01 } from '../src/game/tools/strength';
import { strikeTool, struckBody } from '../src/game/tools/struck';
import { endHalfM, wearWords, wornShape, type EndState } from '../src/game/tools/wear';
import { ironHardness } from '../src/forge/chemistry';
import { hvToHrc } from '../src/sim/phases';
import { createSimCore } from '../src/sim/simCore';
import { startingItems } from '../src/core/journey/start';
import type { PieceItem } from '../src/contracts/item';
import { asItem, CLEAN, drawnTo, make, type Make, reading, RIGHT, STEEL } from './helpers/madePieces';

const DRILL = [[0, 0.024, 0.024], [0.8, 0.022, 0.022], [1, 0.028, 0.004]] as const;
const drill = (more = {}) => asItem(make({ name: 'Drill', lengthM: 0.3, outline: DRILL, iron: STEEL, ...more }));
const edge = (item: PieceItem) => edgeAt(reading(item), workingEnd(reading(item)), 1.3);
const NONE: ToolWear = { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 };

/** The drill through the real heat model: hardened in water, then tempered for a minute at `temperK`. */
function treated(temperK: number | null): PieceItem {
  const item = drill();
  const core = createSimCore();
  const N = item.piece.shape.ds.length;
  const hot = (k: number) => new Float32Array(N).fill(k);
  const geometry = forge.summarize(item.piece.shape);
  const run = (s: number) => { for (let i = 0; i < s * 20; i++) core.step(); };
  const at = (k: number, phases = core.snapshot().phases) =>
    core.handle({ type: 'restore', state: { geometry, carbonPct: STEEL.c, bar: { ...item.rest.bar, surfaceK: hot(k), coreK: hot(k) }, phases, hearth: { lit: false, fire01: 0, bedK: 293 } } });
  core.handle({ type: 'reset', geometry, carbonPct: STEEL.c });
  at(1090);
  // Held at the heat until it is all austenite, then into the water.
  for (let i = 0; i < 20; i++) { at(1090); run(1); }
  at(1090);
  core.handle({ type: 'placement', placement: { medium: 'water', from01: 0.2, to01: 1, airSpeed: 0 } });
  run(30);
  if (temperK) {
    core.handle({ type: 'placement', placement: { medium: 'air', from01: 0, to01: 1, airSpeed: 0 } });
    for (let i = 0; i < 60; i++) { at(temperK); run(1); }
  }
  const { phases, surfaceK, coreK, crack } = core.snapshot();
  return { ...item, rest: { ...item.rest, phases, bar: { ...item.rest.bar, surfaceK, coreK, crack } } };
}

describe('the edge of a piece', () => {
  it('two drills that look alike and were tempered differently have different edges', () => {
    const [untempered, straw, grey] = [treated(null), treated(500), treated(870)].map(edge);
    expect(untempered!.radiusM).toBe(straw!.radiusM);
    expect(untempered!.hardnessHV).toBeGreaterThan(straw!.hardnessHV + 40);
    expect(straw!.hardnessHV).toBeGreaterThan(grey!.hardnessHV + 100);
    expect(untempered!.toughness01).toBeLessThan(straw!.toughness01);
    expect(straw!.toughness01).toBeLessThan(grey!.toughness01);
    expect(straw!.hardnessHV).toBeGreaterThan(450);
  });

  it('is what the end is: a thin end is keen, a thick one blunt, and the thinner end works', () => {
    const keen = drill(), blunt = drill({ outline: [[0, 0.024, 0.024], [1, 0.024, 0.014]] });
    expect(edge(keen).radiusM).toBeLessThan(edge(blunt).radiusM / 2);
    expect(edge(keen).widthM).toBeGreaterThan(0.024);
    const turned = reading(drill({ outline: [[0, 0.026, 0.004], [1, 0.024, 0.024]] }));
    expect(workingEnd(turned)).toBe('tang');
  });

  it('a wedge whose last blows left its point even opens as a wedge does all the same', () => {
    const even = drill({ lengthM: 0.15, outline: [[0, 0.026, 0.024], [0.75, 0.025, 0.003], [1, 0.025, 0.003]] });
    expect(edge(even).angleRad).toBeGreaterThan(0.05);
    expect(edge(drill({ outline: [[0, 0.024, 0.024], [1, 0.024, 0.024]] })).angleRad).toBeLessThan(0.01);
  });

  it('phosphorus makes plain iron harder, and brittle in the cold', () => {
    const clean = edge(drill({ iron: CLEAN })), bog = edge(drill({ iron: { ...CLEAN, p: 0.25 } }));
    expect(bog.hardnessHV - clean.hardnessHV).toBeCloseTo(88, 0);
    expect(bog.toughness01).toBeLessThan(clean.toughness01 * 0.55);
    expect(coldShort(0.03)).toBeGreaterThan(0.95);
    expect(coldShort(0.3)).toBeLessThan(0.4);
  });

  it('phosphoric iron is as hard in the hand as the anvil said it was', () => {
    const iron = { ...CLEAN, p: 0.25 }, item = asItem(make({ lengthM: 0.3, outline: [[0, 0.024, 0.024], [1, 0.024, 0.024]], iron }));
    const sim = createSimCore();
    sim.handle({ type: 'restore', state: { geometry: forge.summarize(item.piece.shape), carbonPct: iron.c, bar: item.rest.bar, hearth: { lit: false, fire01: 0, bedK: 293 }, ...ironHardness(iron) } });
    expect(hvToHrc(reading(item).stations[24]!.hv)).toBeCloseTo(sim.snapshot().hardnessHRC[24]!, 4);
  });

  it('a crack, burning and coarse grain cost toughness and nothing gives it back', () => {
    const sound = { hv: 500, grain: 1, crack: 0, burn: 0, p: 0, slag: 0 };
    for (const flaw of [{ crack: 0.5 }, { burn: 0.5 }, { grain: 3 }, { p: 0.2 }, { hv: 700 }]) expect(toughness01({ ...sound, ...flaw })).toBeLessThan(toughness01(sound));
  });
});

describe('what a piece is called', () => {
  it('follows from its shape', () => {
    const name = (item: PieceItem, was?: string) => nameFor(reading(item), was);
    expect(name(asItem(make({ lengthM: 0.3, outline: [[0, 0.024, 0.024], [1, 0.024, 0.024]] })))).toBe('Bar');
    expect(name(drill())).toBe('Drill');
    expect(name(asItem(RIGHT.alden()))).toBe('Wedge');
    expect(name(asItem(RIGHT.mara()))).toBe('Pruning hook');
    expect(name(asItem(RIGHT.miller()))).toBe('Strap hinge');
    expect(name(asItem(RIGHT.corin()))).toBe('Flat spring');
    expect(name(asItem(make({ lengthM: 0.3, outline: [[0, 0.024, 0.024], [0.6, 0.02, 0.02], [1, 0.005, 0.005]] })))).toBe('Gad');
    expect(name(asItem(make({ lengthM: 0.32, outline: [[0, 0.016, 0.01], [0.3, 0.034, 0.006], [1, 0.03, 0.005]], bevelRad: 0.5 })))).toBe('Knife');
  });

  it('is the guide it was worked to, unless it is plainly no blade or still a bar', () => {
    expect(called('Gad', 'Drill', 0.2)).toBe('Drill');
    expect(called('Knife', 'Short sword', 1)).toBe('Short sword');
    expect(called('Wedge', 'Knife', 1)).toBe('Wedge');
    expect(called('Bar', 'Drill', 0.3), 'only begun').toBe('Bar');
    expect(called('Bar', 'Crank', 0.8), 'a crank is no more than a drawn bar').toBe('Crank');
    expect(called('Bar', 'Knife', 0.8)).toBe('Bar');
    expect(called('Pick', 'Knife', 1)).toBe('Pick');
    expect(called('Wedge', null, 0)).toBe('Wedge');
  });

  it.each(TOOL_PATTERNS)('drawn to the guide of a %s it is one, whole and parted from its bar', (pattern) => {
    for (const item of [drawnTo(pattern, 0.3), drawnTo(pattern, 0.3, 0.15)]) {
      expect(called(nameFor(reading(item)), pattern, fit(item.piece.shape, pattern))).toBe(pattern);
    }
    const stock = asItem(make({ lengthM: 0.3, outline: [[0, 0.024, 0.024], [1, 0.024, 0.024]] }));
    expect(called(nameFor(reading(stock)), pattern, fit(stock.piece.shape, pattern)), 'a fresh bar under it is a bar').toBe('Bar');
  });

  it('a hinge laid down half made, with the bar still on it, is a hinge once its hook is bent', () => {
    const half = asItem(make({ lengthM: 0.4, outline: [[0, 0.03, 0.008], [0.5, 0.03, 0.008], [0.52, 0.024, 0.024], [1, 0.024, 0.024]], eye: {} }));
    const was = nameFor(reading(half));
    expect(was, 'an eye in a tapered bar').toBe('Pick');
    expect(nameFor(reading(asItem(RIGHT.miller())), was)).toBe('Strap hinge');
  });

  it('the old pick stays a pick, whatever the forge did to its eye', () => {
    const pick = startingItems().find(({ item }) => item.kind === 'piece' && item.name === 'Pick')!.item as PieceItem;
    const { eyes: _eyes, ...piece } = pick.piece;
    expect(nameFor(reading({ ...pick, piece }), 'Pick')).toBe('Pick');
  });
});

describe('wear', () => {
  const volume = (item: PieceItem) => forge.volumeM3(item.piece.shape);

  it('rounds the edge by what the blow took, and no iron comes from nowhere', () => {
    for (const item of [drill(), { ...drill(), piece: { ...drill().piece, shape: { ...drill().piece.shape, endScale: 0.5 } } }]) {
      const { shape } = item.piece;
      const worn = wornShape(shape, 'tip', { ...NONE, dullM: 5e-4 });
      expect(endHalfM(worn, 'tip') - endHalfM(shape, 'tip')).toBeCloseTo(5e-4, 5);
      expect(forge.volumeM3(worn)).toBeCloseTo(volume(item), 11);
      expect(forge.lengthM(worn)).toBeLessThan(forge.lengthM(shape));
      expect(shape.ds, 'the old shape is not touched').toEqual(item.piece.shape.ds);
    }
  });

  it.each([
    ['Wedge', make({ name: 'Wedge', lengthM: 0.15, outline: [[0, 0.026, 0.024], [0.97, 0.024, 0.0006], [1, 0.024, 0.0006]] })],
    ['Drill', make({ name: 'Drill', lengthM: 0.3, outline: [[0, 0.024, 0.024], [0.8, 0.022, 0.022], [0.97, 0.028, 0.0006], [1, 0.028, 0.0006]] })],
  ])('a flat edge thickens as it dulls and never gets wider: a keen %s stays one until its point has rolled over', (name, made) => {
    for (const endScale of [undefined, 0.8]) {
      const item = asItem(made);
      let shape = { ...item.piece.shape, ...(endScale ? { endScale } : {}) };
      const at = () => reading({ ...item, piece: { ...item.piece, shape } });
      const [volumeM3, widthM] = [forge.volumeM3(shape), edgeAt(at(), 'tip', 1).widthM];
      let halfM = endHalfM(shape, 'tip');
      expect(halfM).toBeLessThan(0.00031);
      while (halfM < 0.0044) {
        shape = wornShape(shape, 'tip', { ...NONE, dullM: 1e-4 });
        expect(endHalfM(shape, 'tip') - halfM).toBeCloseTo(1e-4, 7);
        halfM = endHalfM(shape, 'tip');
        expect(edgeAt(at(), 'tip', 1).widthM).toBeLessThanOrEqual(widthM + 1e-7);
        expect(forge.volumeM3(shape) / volumeM3).toBeCloseTo(1, 5);
        expect(nameFor(at(), name)).toBe(name);
      }
    }
  });

  it('a square point stays square, and an end with no iron left behind it stops instead of making some', () => {
    const point = asItem(make({ lengthM: 0.3, outline: [[0, 0.024, 0.024], [0.6, 0.02, 0.02], [1, 0.002, 0.002]] }));
    for (const endScale of [undefined, 0.2]) {
      let shape = { ...point.piece.shape, ...(endScale ? { endScale } : {}) };
      for (let i = 0; i < 40; i++) shape = wornShape(shape, 'tip', { ...NONE, dullM: 1e-4 });
      const end = reading({ ...point, piece: { ...point.piece, shape } }).stations.at(-1)!;
      expect(end.wideM / end.thickM).toBeCloseTo(1, 3);
      expect(forge.volumeM3(shape) / volume(point)).toBeCloseTo(forge.volumeM3({ ...point.piece.shape, ...(endScale ? { endScale } : {}) }) / volume(point), 5);
    }
    let shape = drill().piece.shape;
    for (let i = 0; i < 400; i++) {
      const next = wornShape(shape, 'tip', { ...NONE, dullM: 1e-3, chipM: i % 9 ? 0 : 1e-3 });
      expect(forge.volumeM3(next)).toBeLessThanOrEqual(forge.volumeM3(shape) * (1 + 1e-6));
      shape = next;
    }
  });

  it('a chip takes iron away, a spread head only moves it, a bend moves nothing', () => {
    const item = drill();
    const { shape } = item.piece;
    expect(forge.volumeM3(wornShape(shape, 'tip', { ...NONE, chipM: 1e-3 }))).toBeLessThan(volume(item));
    const spread = wornShape(shape, 'tip', { ...NONE, mushroomM: 1e-3 });
    expect(endHalfM(spread, 'tang') - endHalfM(shape, 'tang')).toBeCloseTo(5e-4, 5);
    expect(forge.volumeM3(spread)).toBeCloseTo(volume(item), 11);
    const bent = wornShape(shape, 'tip', { ...NONE, bendRad: 0.1 });
    expect(bent.bend!.reduce((a, b) => a + b, 0)).toBeCloseTo(0.1, 6);
    expect(bent.bend!.filter((_, k) => k % 2 === 0).reduce((a, b) => a + b, 0), 'the way it is thin').toBeCloseTo(0.1, 6);
    // The same drill lying on its side: it is thin along u, and gives that way.
    const onSide = { ...shape, section: Float32Array.from(shape.section, (_, k) => (k % 2 ? 1 : -1) * shape.section[k ^ 1]!) };
    const other = wornShape(onSide, 'tip', { ...NONE, bendRad: 0.1 }).bend!;
    expect(Math.abs(other.filter((_, k) => k % 2 === 1).reduce((a, b) => a + b, 0))).toBeCloseTo(0.1, 6);
    expect(wornShape(shape, 'tip', NONE), 'nothing happened').toBe(shape);
  });

  it('is said when it is worth a word, once', () => {
    const words = (from: Partial<EndState>, to: Partial<EndState>, wear: Partial<ToolWear> = {}) =>
      wearWords({ halfM: 0.002, bentRad: 0, ...from }, { halfM: 0.002, bentRad: 0, ...to }, { ...NONE, ...wear });
    expect(words({ halfM: 0.002 }, { halfM: 0.0021 })).toBeNull();
    expect(words({ halfM: 0.0029 }, { halfM: 0.0031 })).toMatchObject({ how: 'dulled' });
    expect(words({ halfM: 0.0031 }, { halfM: 0.0032 })).toBeNull();
    expect(words({}, {}, { chipM: 1e-3 })).toMatchObject({ how: 'chipped', text: expect.stringContaining('too brittle') });
    // A bend is said when it has added up, and once more when it is bad.
    expect(words({ bentRad: 0.01 }, { bentRad: 0.018 }, { bendRad: 0.008 })).toBeNull();
    expect(words({ bentRad: 0.018 }, { bentRad: 0.026 }, { bendRad: 0.008 })).toMatchObject({ how: 'bent', text: 'It has taken a bend.' });
    expect(words({ bentRad: 0.03 }, { bentRad: 0.038 }, { bendRad: 0.008 })).toBeNull();
    expect(words({ bentRad: 0.145 }, { bentRad: 0.155 }, { bendRad: 0.01 })?.text).toContain('badly bent');
  });

  it('the salvaged pick can always be drawn out sharp again: hammering brings back what dulling took', () => {
    const pick = startingItems().find(({ item }) => item.kind === 'piece' && item.name === 'Pick')!.item as PieceItem;
    let { shape } = pick.piece;
    for (let i = 0; i < 40; i++) shape = wornShape(shape, 'tip', { ...NONE, dullM: 1e-4 });
    const bluntM = endHalfM(shape, 'tip');
    expect(bluntM).toBeGreaterThan(0.006);
    const N = shape.ds.length;
    const state = { surfaceK: new Float32Array(N).fill(1350), coreK: new Float32Array(N).fill(1350), workHardening: new Float32Array(N) };
    const before = forge.volumeM3(shape);
    for (let blow = 0; blow < 60; blow++) {
      forge.applyStrike(shape, state, { atM: forge.lengthM(shape) - 0.004 - 0.01 * (blow % 4), rollRad: blow % 8 < 4 ? 0 : Math.PI / 2, energyJ: 45, hammer: 'face' }, 0.2);
    }
    expect(endHalfM(shape, 'tip')).toBeLessThan(0.003);
    expect(forge.volumeM3(shape) / before).toBeCloseTo(1, 4);
  });
});

describe('a struck tool', () => {
  it('snaps when a blow is more than that piece can take, and not from a count of blows', () => {
    const bog = struckBody(reading(asItem(RIGHT.alden({ iron: { ...CLEAN, p: 0.25 } }))));
    for (let i = 0; i < 500; i++) expect(strikeTool(bog, 30).broke).toBeUndefined();
    expect(strikeTool(bog, 90).broke).toBe('body');
    expect(strikeTool(struckBody(reading(asItem(RIGHT.alden()))), 90).broke).toBeUndefined();
  });

  it('loses a piece of its head where only that is hard, and a soft one spreads', () => {
    const struck = (hv: NonNullable<Make['hv']>) => strikeTool(struckBody(reading(asItem(RIGHT.alden({ iron: STEEL, hv })))), 100);
    expect(struck((t) => (t < 0.1 ? 750 : 220)).broke).toBe('head');
    expect(struck(750).broke, 'hard all through: the body is thinner').toBe('body');
    expect(struck((t) => (t < 0.1 ? 220 : 750)).broke, 'and with a soft head').toBe('body');
    expect(strikeTool(struckBody(reading(asItem(RIGHT.alden()))), 100).mushroomM).toBeGreaterThan(0);
  });

  it('breaks in two halves that weigh what it did', () => {
    const item = drill();
    const halves = broken(item, 30)!;
    const otherM3 = halves.other.kind === 'piece' ? forge.volumeM3(halves.other.piece.shape) : halves.other.massKg / 7850;
    expect(forge.volumeM3(halves.kept.piece.shape) + otherM3).toBeCloseTo(forge.volumeM3(item.piece.shape), 10);
    expect(halves.other.kind, 'ten centimetres are a bar').toBe('piece');
    expect(broken(item, 40)!.other).toMatchObject({ kind: 'heap', stuff: 'scrap', iron: STEEL });
  });
});

it('a broken piece keeps the holes that were drilled in what is left of it', () => {
  const strap = asItem(make({ lengthM: 0.3, outline: [[0, 0.034, 0.008], [1, 0.034, 0.008]] }));
  const { shape } = strap.piece;
  const drilled = [0.1, 0.18].map((atM) => {
    const hole: Hole = { ...locate(shape, atM), axisRad: Math.PI / 2, acrossM: 0, diameterM: 0.005, depthM: 1 };
    return { ...hole, depthM: throughDepthM(shape, hole) };
  });
  const item = { ...strap, piece: { ...strap.piece, holes: drilled } };
  /** From the tip end, which both halves of these breaks keep. */
  const at = (piece: PieceItem['piece']) => (piece.holes ?? []).map((hole) => forge.lengthM(piece.shape) - holeAtM(piece.shape, hole));
  const near = (m: number) => expect.closeTo(m, 6);
  const { kept } = broken(item, 8)!;
  expect(at(kept.piece)).toEqual([near(0.2), near(0.12)]);
  expect(kept.piece.holes!.every((hole) => isThrough(kept.piece.shape, hole))).toBe(true);
  const { kept: longer, other } = broken(item, 22)!;
  expect(at(longer.piece)).toEqual([near(0.12)]);
  expect(other.kind === 'piece' && other.piece.holes).toHaveLength(1);
});

describe('a handle', () => {
  const ash = { wood: 'ash', moisture01: 0.12, shaped: false };
  const shaveTo = (enough: (f: 'tight' | 'loose' | 'right') => boolean) => {
    let state = startFitting('eye', ash);
    while (state.step === 'split') state = stroke(state, 1);
    while (!enough(feel(state))) state = stroke(state, 0.3);
    return state;
  };

  it('is split, shaved until it fills the eye, and driven home', () => {
    const tight = tryOn(shaveTo(() => true));
    expect(tight.step, 'too thick to go on').toBe('shave');
    let state = tryOn(shaveTo((f) => f !== 'tight'));
    expect(feel(state)).toBe('right');
    while (state.step === 'drive') state = stroke(state, 1);
    expect(state.step).toBe('done');
    expect(fitted(state)).toMatchObject({ wood: 'ash', kind: 'eye', loose01: 0 });
  });

  it('shaved too thin is loose from the start', () => {
    let state = shaveTo((f) => f === 'loose');
    for (let i = 0; i < 2; i++) state = stroke(state, 1);
    expect(fitted(state).loose01).toBeGreaterThan(0.3);
  });

  it('of green wood lets go far sooner than of dry ash, and can be wedged again', () => {
    const lasts = (moisture01: number, wood = 'ash') => {
      let handle = { wood, moisture01, kind: 'eye' as const, loose01: 0 };
      let blows = 0;
      for (; handle.loose01 < 1; blows++) handle = { ...loosened(handle), kind: 'eye' };
      return blows;
    };
    expect(lasts(0.12)).toBeGreaterThan(400);
    expect(lasts(0.8)).toBeLessThan(lasts(0.12) / 4);
    expect(lasts(0.12, 'oak')).toBeLessThan(lasts(0.12));
    expect(wedged({ ...ash, kind: 'eye', loose01: 0.9 }).loose01).toBe(0);
    expect(wedged({ wood: 'ash', moisture01: 0.8, kind: 'eye', loose01: 0.9 }).loose01).toBeGreaterThan(0);
  });

  it('comes from a billet or an old handle, not from a post', () => {
    const timber = { id: 1, kind: 'timber' as const, wood: 'ash', lengthM: 0.9, widthM: 0.06, thicknessM: 0.06, moisture01: 0.1, where: { at: 'hands' as const } };
    expect(handleWood({ ...timber, form: 'billet' })).toMatchObject({ shaped: false });
    expect(handleWood({ ...timber, form: 'handle' })).toMatchObject({ shaped: true });
    expect(handleWood({ ...timber, form: 'post' })).toBeNull();
  });
});
