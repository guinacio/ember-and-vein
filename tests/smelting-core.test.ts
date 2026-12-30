/** The physical claims of docs/04 §9 that are the smelter's, stated on the pure core and the rules of dressing. */
import { describe, expect, it } from 'vitest';
import { BILLET } from '../src/contracts/constants';
import type { Composition, OreMake } from '../src/contracts/item';
import { STUFF } from '../src/contracts/stuff';
import { forge } from '../src/forge';
import { crack, layOut, runsClear, startWash, stepWash, sweepBack, throwOut, unbroken01, washed } from '../src/game/smelting/dressing';
import { createSmeltCore } from '../src/smelt';
import { bears01, cooledK, foldLump, freshDetail, heatLump, LUMP, notReady, partLump, sandLump, strikeLump, turnLump, type Lump } from '../src/smelt/bloom';
import { CLAMP } from '../src/smelt/clamp';
import { newPit, ROAST, woodFor } from '../src/smelt/roast';
import { breaksOpen, newShaft, SHAFT, slagRuns, takesScoop } from '../src/smelt/shaft';
import { BOX } from '../src/smelt/steeling';
import { SMELT, type Pit, type Shaft, type SmeltCommand, type SmeltEvent } from '../src/smelt/types';

type Heap = { massKg: number; ore: OreMake };
type Core = ReturnType<typeof createSmeltCore>;
const raw = (stuff: string, massKg = 25): Heap => ({ massKg, ore: { ...STUFF[stuff]!.ore! } });
const feKg = ({ massKg, ore }: Heap) => (massKg * ore.fe) / 100;
const heard = <T extends SmeltEvent['type']>(core: Core, type: T) => core.events().find((one) => one.type === type) as Extract<SmeltEvent, { type: T }>;

/** Broken to walnuts on the stone; `sorted`: everything pale or brassy is thrown out. */
function broken(heap: Heap, sorted = true): Heap & { waste: number; wasteS: number } {
  let now = heap, waste = 0, wasteS = 0;
  while (unbroken01(now.ore) > 0.01) {
    let spread = layOut(now.massKg, now.ore);
    const taken = spread.pieces.reduce((kg, one) => kg + one.massKg, 0);
    for (const lump of spread.pieces) spread = crack(spread, lump.id, 0.6);
    if (sorted) for (const one of spread.pieces.filter((bit) => bit.is === 'pale' || bit.is === 'brass')) {
      spread = throwOut(spread, one.id).spread;
      waste += one.massKg;
      wasteS += one.s;
    }
    now = sweepBack(now.massKg, now.ore, taken, spread);
  }
  return { ...now, waste, wasteS };
}
function swirled(heap: Heap): Heap {
  let wash = startWash;
  while (!runsClear(wash)) wash = stepWash(wash, wash.speed01 < 0.7, 0.05, heap.ore.size01);
  return washed(heap.massKg, heap.ore, wash);
}
/** An hour on a wood fire, fed as it burns down. `woodKg` is each armful. */
function roasted(heap: Heap, stuff = 'hematite', hours = 1.1, woodKg = 18, again = 8) {
  const core = createSmeltCore();
  core.handle({ type: 'loadPit', unit: 'pit', stuff, ...heap });
  core.handle({ type: 'feedPit', unit: 'pit', massKg: woodKg });
  core.handle({ type: 'lightPit', unit: 'pit' });
  let hottestK = 0, hazed = false, steamed = false;
  for (let h = 0; h < hours; h += 0.05) {
    if (Math.abs(h - 0.4) < 0.01) core.handle({ type: 'feedPit', unit: 'pit', massKg: again });
    core.handle({ type: 'advance', hours: 0.05, resting: false });
    const pit = core.snapshot().state.pits.pit!;
    hottestK = Math.max(hottestK, pit.tempK);
    hazed ||= pit.haze01 > 0.2;
    steamed ||= pit.steam01 > 0.2;
  }
  core.handle({ type: 'emptyPit', unit: 'pit' });
  const { out, roasted: how } = heard(core, 'pitEmptied');
  return { ...(out[0] as Heap), how, hottestK, hazed, steamed };
}
const dressed = (stuff: string, { roast = true } = {}): Heap => {
  const clean = swirled(broken(raw(stuff, 60)));
  return roast ? roasted(clean, stuff) : clean;
};

interface Burn { flow?: number; coalScoop?: number; oreScoop?: number; limeEvery?: number; oreKg?: number; tap?: boolean; stuff?: string; dry?: boolean; endFlow?: number }
/** A burn as a player works it: dried, filled, brought up, charged in turns as it sinks, tapped at the gurgle, burnt down. */
function smelt(heap: Heap, { flow = 0.68, coalScoop = 2, oreScoop = 1.5, limeEvery = 0, oreKg = 20, tap = true, stuff = 'hematite', dry = true, endFlow = 0.6 }: Burn = {}) {
  const core = createSmeltCore();
  const unit = 'f';
  const put = { coal: 0, ore: 0, lime: 0 };
  const tell = (command: SmeltCommand) => core.handle(command);
  const shaft = (): Shaft => core.snapshot().state.shafts[unit]!;
  const events: SmeltEvent[] = [];
  const run = (s: number) => {
    for (let t = 0; t < s; t += SMELT.dt) core.step();
    events.push(...core.events());
  };
  const coal = (massKg = coalScoop) => {
    tell({ type: 'charge', unit, stuff: 'charcoal', massKg });
    put.coal += massKg;
  };
  let seconds = 0;
  const temps: number[] = [];
  coal(4);
  tell({ type: 'lightShaft', unit });
  if (dry) {
    tell({ type: 'blow', unit, flow01: 0.2 });
    while (shaft().wet01 > 0.05) { run(1); seconds++; if (shaft().cells.coal[0]! < 0.6) coal(); }
  }
  while (takesScoop(shaft())) coal();
  tell({ type: 'blow', unit, flow01: flow });
  while (shaft().tempK[0]! < 1380 && seconds < 200) { run(1); seconds++; if (takesScoop(shaft())) coal(); }
  let scoops = 0;
  const hearth = () => {
    run(1);
    seconds++;
    temps.push(shaft().tempK[0]!);
    if (tap && shaft().slag.kg > SHAFT.gurgleKg) {
      tell({ type: 'tap', unit });
      events.push(...core.events());
    }
  };
  while (put.ore < oreKg - 1e-6 && seconds < 900) {
    if (takesScoop(shaft())) {
      const massKg = Math.min(oreScoop, oreKg - put.ore);
      tell({ type: 'charge', unit, stuff, massKg, ore: heap.ore });
      put.ore += massKg;
      scoops++;
      if (limeEvery && scoops % limeEvery === 0) {
        tell({ type: 'charge', unit, stuff: 'limestone', massKg: oreScoop });
        put.lime += oreScoop;
      }
      coal();
    }
    hearth();
  }
  tell({ type: 'blow', unit, flow01: endFlow });
  const oreLeft = () => shaft().cells.oxide.reduce((a, b) => a + b, 0) + shaft().cells.iron.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 400 && oreLeft() > 0.5 && shaft().lit; i++) hearth();
  tell({ type: 'breakOpen', unit });
  events.push(...core.events());
  const open = events.find((one) => one.type === 'brokenOpen') as Extract<SmeltEvent, { type: 'brokenOpen' }>;
  const tapped = events.filter((one) => one.type === 'tapped').reduce((kg, one) => kg + one.massKg, 0);
  const iron = open.bloom?.iron;
  const ironKg = open.bloom ? open.bloom.massKg * (1 - iron!.slag / 100) : 0;
  const inMetal = (pct: number) => (open.bloom ? (pct * open.bloom.massKg) / ironKg : 0);
  return {
    core, put, open, tapped, seconds, events, ironKg, meanK: temps.reduce((a, b) => a + b, 0) / temps.length,
    /** Of the metal alone, as the table gives it. */
    c: inMetal(iron?.c ?? 0), s: inMetal(iron?.s ?? 0), p: inMetal(iron?.p ?? 0),
  };
}

const lump = (over: Partial<Lump> = {}): Lump => ({
  massKg: 7, iron: { c: 0.12, s: 0.012, p: 0.025, slag: 25 }, origin: { ore: 'hematite', smelt: 1 }, solid01: 0.52, tempK: 1500, detail: freshDetail(), ...over,
});
/** Tapped shut, then hit harder, turned after every third blow. `holdK`: it goes back to the fire whenever it falls below. */
function consolidated(from: Lump, holdK?: number): { lump: Lump; blows: number; slagKg: number; scaleKg: number } {
  let now = from, blows = 0, slagKg = 0, scaleKg = 0;
  while (now.solid01 < LUMP.block01 && blows < 120) {
    const struck = strikeLump(now, { energy01: Math.min(0.9, bears01(now) * 0.8), zone: 2 });
    now = struck.lump;
    slagKg += struck.slagKg;
    scaleKg += struck.scaleKg;
    if (++blows % 3 === 0) now = turnLump(now);
    now = { ...now, tempK: holdK ?? cooledK(now.tempK, 1.3, now.massKg) };
  }
  return { lump: now, blows, slagKg, scaleKg };
}
const drawn = (block: Lump, tempK = 1500): Lump => {
  let now: Lump = { ...block, tempK };
  while (now.detail.drawn01 < 1) now = strikeLump(now, { energy01: 0.7, zone: 2 }).lump;
  return now;
};
/** From the middle outward, as a smith welds. */
const OUTWARD = [2, 1, 3, 0, 4];
function welded(block: Lump, tempK: number, { sand = true, order = OUTWARD } = {}) {
  let now = { ...foldLump(drawn(block)), tempK: 1300 };
  if (sand) now = sandLump(now);
  now = { ...now, tempK };
  let weld: 'took' | 'opened' | null = null;
  for (let round = 0; round < 4 && !weld; round++) for (const zone of order) {
    const struck = strikeLump(now, { energy01: 0.6, zone });
    now = struck.lump;
    weld ??= struck.weld;
    if (weld) break;
  }
  return { lump: now, weld };
}

describe('charcoal (docs/04 §2)', () => {
  const burn = (hours: number, patch = true) => {
    const core = createSmeltCore();
    core.handle({ type: 'lightClamp', unit: 'c' });
    for (let h = 0; h < hours; h++) {
      core.handle({ type: 'advance', hours: 1, resting: false });
      if (patch) core.snapshot().state.clamps.c!.cracks.forEach((_, crack) => core.handle({ type: 'patchClamp', unit: 'c', crack }));
    }
    core.handle({ type: 'closeVents', unit: 'c' });
    core.handle({ type: 'advance', hours: 3, resting: true });
    core.handle({ type: 'openClamp', unit: 'c' });
    return heard(core, 'clampOpened');
  };
  it('gives about 60 kg from 300 kg of wood when closed at blue smoke, after two nights', () => {
    const out = burn(36);
    expect(out.when).toBe('right');
    expect(out.charcoalKg).toBeGreaterThan(56);
    expect(out.charcoalKg).toBeLessThan(61);
    expect(out.brandsKg).toBe(0);
  });
  it('is a third half-burnt brands when opened while the smoke is yellow', () => {
    const out = burn(30);
    expect(out.when).toBe('early');
    expect(out.brandsKg / (out.brandsKg + out.charcoalKg)).toBeGreaterThan(0.25);
    expect(out.brandsKg / (out.brandsKg + out.charcoalKg)).toBeLessThan(0.45);
  });
  it('burns away by the hour once the smoke is gone, and at every crack left open', () => {
    expect(burn(60).when).toBe('late');
    expect(burn(56).charcoalKg - burn(60).charcoalKg).toBeCloseTo(4 * CLAMP.glowLossKg, 1);
    expect(burn(36, false).charcoalKg).toBeLessThan(burn(36).charcoalKg - 7);
  });
  it('shut before any wood has turned it only goes out, and lit again it burns as well as ever', () => {
    const core = createSmeltCore();
    const now = () => core.snapshot().state.clamps.c!;
    core.handle({ type: 'lightClamp', unit: 'c' });
    core.handle({ type: 'closeVents', unit: 'c' });
    expect(now()).toMatchObject({ phase: 'laid', woodKg: 240 });
    core.handle({ type: 'lightClamp', unit: 'c' });
    core.handle({ type: 'advance', hours: 13, resting: false });
    core.handle({ type: 'closeVents', unit: 'c' });
    expect(now().phase, 'dry, but still wood').toBe('laid');
    core.handle({ type: 'lightClamp', unit: 'c' });
    core.handle({ type: 'advance', hours: 2, resting: false });
    core.handle({ type: 'closeVents', unit: 'c' });
    expect(now().phase, 'some of it is charcoal').toBe('shut');
  });
});

describe('dressing the ore (docs/04 §3)', () => {
  it('sorting throws out a quarter of the waste rock and up to half the sulphur, and no iron ore', () => {
    for (const stuff of ['bogIron', 'hematite', 'magnetite']) {
      const before = raw(stuff), after = broken(before);
      expect(after.massKg + after.waste, stuff).toBeCloseTo(before.massKg, 9);
      expect((after.ore.silica * after.massKg) / (before.ore.silica * before.massKg), stuff).toBeCloseTo(0.75, 1);
      expect(feKg(after) / feKg(before), stuff).toBeGreaterThan(0.99);
      expect(after.ore.size01).toBeCloseTo(0.5, 1);
    }
    const before = raw('magnetite'), after = broken(before);
    const gone = 1 - (after.ore.s * after.massKg) / (before.ore.s * before.massKg);
    expect(gone).toBeGreaterThan(0.3);
    expect(gone).toBeLessThanOrEqual(0.5);
  });
  it('a walnut struck again goes to dust', () => {
    let spread = crack(layOut(25, raw('hematite').ore), 0, 0.6);
    const walnut = spread.pieces.find((one) => one.is === 'ore')!;
    spread = crack(spread, walnut.id, 0.6);
    expect(spread.pieces.some((one) => one.is === 'dust' && one.massKg === walnut.massKg)).toBe(true);
  });
  it('swirled too hard, the ore goes with the clay', () => {
    const heap = broken(raw('hematite'));
    let wild = startWash;
    for (let t = 0; t < 30; t += 0.05) wild = stepWash(wild, true, 0.05, 0.5);
    expect(feKg(washed(heap.massKg, heap.ore, wild))).toBeLessThan(0.5 * feKg(heap));
    expect(feKg(swirled(heap))).toBeGreaterThan(0.99 * feKg(heap));
  });
  it('a basket lifted out before the water is clear is no cleaner, however often it is dipped', () => {
    const heap = broken(raw('hematite', 20));
    let dipped: Heap = heap;
    for (let dip = 0; dip < 8; dip++) {
      let wash = startWash;
      while (wash.clean01 < 0.84) wash = stepWash(wash, wash.speed01 < 0.7, 0.05, dipped.ore.size01);
      dipped = washed(dipped.massKg, dipped.ore, wash);
      expect(dipped.ore.washed).toBe(false);
    }
    expect(dipped.massKg).toBeCloseTo(heap.massKg, 9);
    expect(dipped.ore.silica).toBeCloseTo(heap.ore.silica, 9);
    expect(swirled(dipped).ore.silica).toBeCloseTo(swirled(heap).ore.silica, 9);
    // What went over the rim is gone all the same.
    let wild = startWash;
    for (let t = 0; t < 4; t += 0.05) wild = stepWash(wild, true, 0.05, 0.5);
    expect(runsClear(wild)).toBe(false);
    expect(washed(heap.massKg, heap.ore, wild).massKg).toBeLessThan(heap.massKg * 0.99);
  });
  it('washing raises the yield', () => {
    const plain = broken(raw('hematite', 60)), clean = swirled(plain);
    expect(smelt(clean).ironKg).toBeGreaterThan(1.05 * smelt(plain).ironKg);
  });
  it('a roast steams, hazes and clears within about an hour, drives off 60 to 85 % of the sulphur, and loses no iron', () => {
    for (const stuff of ['bogIron', 'hematite', 'magnetite']) {
      const before = swirled(broken(raw(stuff))), after = roasted(before, stuff);
      const left = (after.ore.s * after.massKg) / (before.ore.s * before.massKg);
      expect(1 - left, stuff).toBeGreaterThan(0.6);
      expect(1 - left, stuff).toBeLessThanOrEqual(0.8501);
      expect(after.how?.stopped, stuff).toBe('clear');
      expect(feKg(after), stuff).toBeCloseTo(feKg(before), 9);
      expect(after.hazed, stuff).toBe(true);
      // Magnetite is dry from the hill; the brown ores hold their water.
      expect(after.steamed, stuff).toBe(stuff !== 'magnetite');
      expect(after.hottestK).toBeLessThan(ROAST.fuseK);
    }
  });
  it('roasting never raises the sulphur, however it is done', () => {
    const before = broken(raw('magnetite'));
    for (const hours of [0.1, 0.3, 0.6, 2]) for (const wood of [5, 18, 45]) {
      const after = roasted(before, 'magnetite', hours, wood);
      expect(after.ore.s * after.massKg).toBeLessThanOrEqual(before.ore.s * before.massKg + 1e-9);
      expect(roasted(after, 'magnetite', 1).ore.s * after.massKg, 'nor a second time below the floor').toBeGreaterThan(0.1499 * before.ore.s * before.massKg * 0.9);
    }
  });
  it('stopped in the haze it keeps its sulphur; too hot it fuses and locks the rest in', () => {
    const before = broken(raw('magnetite'));
    const early = roasted(before, 'magnetite', 0.4), good = roasted(before, 'magnetite'), hot = roasted(before, 'magnetite', 1.1, 60, 30);
    expect(early.how?.stopped).toBe('haze');
    expect(hot.how?.stopped).toBe('fused');
    for (const bad of [early, hot]) expect(bad.ore.s).toBeGreaterThan(1.5 * good.ore.s);
    expect(hot.ore.size01, 'one lump again').toBeGreaterThan(0.8);
  });
});

describe('lime and brick (docs/04 §3.1)', () => {
  const night = (stuff: string, massKg: number, woodKg: number, dryInH = 0) => {
    const core = createSmeltCore();
    core.handle({ type: 'loadPit', unit: 'pit', stuff, massKg, dryInH });
    core.handle({ type: 'feedPit', unit: 'pit', massKg: woodKg });
    core.handle({ type: 'lightPit', unit: 'pit' });
    core.handle({ type: 'advance', hours: 10, resting: true });
    core.handle({ type: 'emptyPit', unit: 'pit' });
    return Object.fromEntries(heard(core, 'pitEmptied').out.map((one) => [one.stuff, one.massKg]));
  };
  it('limestone burnt overnight in enough wood is lime, and has lost 44 % of its weight', () => {
    expect(night('limestone', 25, 30)).toEqual({ quicklime: expect.closeTo(14, 1) });
  });
  it('too little wood, or stones too big, leave a grey heart', () => {
    expect(night('limestone', 25, 12)).not.toHaveProperty('quicklime');
    const big = night('buildingStone', 34, 45);
    expect(big.limestone).toBeGreaterThan(10);
    expect(big.quicklime).toBeGreaterThan(1);
  });
  it('the pit says before it is lit whether its wood will do, and it is right', () => {
    const words = (load: NonNullable<Pit['load']>, woodKg: number) => woodFor({ ...newPit(), load, woodKg, woodLaidKg: woodKg });
    for (const woodKg of [10, 15, 20, 25, 30, 40]) {
      const lime = night('limestone', 25, woodKg).quicklime ?? 0;
      expect(lime > 10, `${woodKg} kg of wood`).toBe(words({ stuff: 'limestone', massKg: 25 }, woodKg) === 'enough');
    }
    expect(woodFor({ ...newPit(), woodKg: 10, woodLaidKg: 10 })).toBeNull();
  });
  it.each([
    ['broken', 0.3, { little: [10, 15], enough: [20, 25, 30], fierce: [35, 40] }],
    ['as it was dug', 1, { little: [10, 15, 20, 25], enough: [30], fierce: [35, 40] }],
  ] as const)('and so it does for ore, %s', (_, size01, by) => {
    const says = (stuff: string, woodKg: number) => {
      const core = createSmeltCore(), ore = { ...raw(stuff as Parameters<typeof raw>[0]).ore!, size01 };
      core.handle({ type: 'loadPit', unit: 'pit', stuff, massKg: 30, ore });
      core.handle({ type: 'feedPit', unit: 'pit', massKg: woodKg });
      const said = woodFor(core.snapshot().state.pits.pit!);
      core.handle({ type: 'lightPit', unit: 'pit' });
      core.handle({ type: 'advance', hours: 8, resting: true });
      core.handle({ type: 'emptyPit', unit: 'pit' });
      const { stopped } = heard(core, 'pitEmptied').roasted!;
      expect(said, `${stuff}, ${woodKg} kg of wood`).toBe({ haze: 'little', clear: 'enough', fused: 'fierce' }[stopped]);
      return said;
    };
    for (const [word, weights] of Object.entries(by)) for (const kg of weights) expect(says('magnetite', kg), `${kg} kg`).toBe(word);
    for (const stuff of ['bogIron', 'hematite']) for (let kg = 10; kg <= 40; kg += 5) says(stuff, kg);
  });
  it('dry bricks fire; damp ones burst', () => {
    expect(night('rawBrick', 30, 35).firebrick).toBeCloseTo(27.6, 1);
    const burst = night('rawBrick', 30, 35, 1);
    expect(burst.firebrick).toBeLessThan(10);
    expect(burst.oldBrick).toBeGreaterThan(15);
  });
  it('bricks laid damp on the pit dry there while it is unlit, by the hour, and what is poured on them damp makes them damp', () => {
    const nights = (hours: number[], again = 0) => {
      const core = createSmeltCore();
      core.handle({ type: 'loadPit', unit: 'pit', stuff: 'rawBrick', massKg: 20, dryInH: ROAST.brickDriesH });
      core.handle({ type: 'feedPit', unit: 'pit', massKg: 35 });
      for (const h of hours) core.handle({ type: 'advance', hours: h, resting: true });
      if (again) core.handle({ type: 'loadPit', unit: 'pit', stuff: 'rawBrick', massKg: 10, dryInH: again });
      return core;
    };
    const fired = (core: Core) => {
      core.handle({ type: 'lightPit', unit: 'pit' });
      core.handle({ type: 'advance', hours: 10, resting: true });
      core.handle({ type: 'emptyPit', unit: 'pit' });
      return heard(core, 'pitEmptied');
    };
    for (const hours of [[11], [3, 3, 5], new Array<number>(44).fill(0.25)]) expect(fired(nights(hours))).toMatchObject({ burst: false, out: [{ stuff: 'firebrick' }] });
    expect(fired(nights([4])).burst).toBe(true);
    expect(fired(nights([11], 5)).burst).toBe(true);
    // Taken off again, they have the hours they still want.
    const off = nights([4]);
    off.handle({ type: 'emptyPit', unit: 'pit' });
    expect(heard(off, 'pitEmptied').out[0]).toEqual({ stuff: 'rawBrick', massKg: 20, dryInH: expect.closeTo(6, 6) });
  });
  it('nothing raw is laid on what the fire has been at: it lies beside the pit, and the burn is not undone', () => {
    const { ore } = broken(raw('magnetite'));
    for (const load of [{ stuff: 'limestone', massKg: 20 }, { stuff: 'rawBrick', massKg: 20 }, { stuff: 'magnetite', massKg: 20, ore }]) {
      const burnt = (more: boolean) => {
        const core = createSmeltCore();
        core.handle({ type: 'loadPit', unit: 'pit', ...load });
        core.handle({ type: 'feedPit', unit: 'pit', massKg: 25 });
        core.handle({ type: 'lightPit', unit: 'pit' });
        core.handle({ type: 'advance', hours: 10, resting: true });
        expect(core.snapshot().state.pits.pit!.lit).toBe(false);
        core.events();
        if (more) {
          core.handle({ type: 'loadPit', unit: 'pit', ...load, massKg: 1 });
          expect(heard(core, 'pitEmptied').out, 'it comes back as it was').toEqual([{ ...load, massKg: 1 }]);
        }
        core.handle({ type: 'emptyPit', unit: 'pit' });
        return heard(core, 'pitEmptied').out;
      };
      expect(burnt(true), load.stuff).toEqual(burnt(false));
      expect(burnt(true)[0], load.stuff).not.toEqual({ ...load, massKg: 21 });
    }
  });
  it('raked off early, the pit gives back the load and the wood that has not burnt', () => {
    const core = createSmeltCore();
    core.handle({ type: 'loadPit', unit: 'pit', stuff: 'limestone', massKg: 20 });
    core.handle({ type: 'feedPit', unit: 'pit', massKg: 25 });
    core.handle({ type: 'lightPit', unit: 'pit' });
    core.handle({ type: 'emptyPit', unit: 'pit' });
    expect(heard(core, 'pitEmptied').out).toEqual([{ stuff: 'limestone', massKg: 20 }, { stuff: 'cordwood', massKg: 25 }]);
  });
});

describe('the bloomery (docs/04 §4)', () => {
  const TABLE = {
    bogIron: { bloomKg: 5, s: [0, 0.03], p: [0.15, 0.25] },
    hematite: { bloomKg: 7, s: [0, 0.02], p: [0.02, 0.04] },
    magnetite: { bloomKg: 8, s: [0.02, 0.05], p: [0.01, 0.03] },
  } as const;
  for (const [stuff, want] of Object.entries(TABLE)) {
    it(`${stuff}: 20 kg dressed and well burnt give the bloom of the table`, () => {
      const burn = smelt(dressed(stuff), { stuff });
      expect(burn.open.burn).toBe('good');
      expect(burn.open.bloom!.massKg).toBeGreaterThan(want.bloomKg * 0.85);
      expect(burn.open.bloom!.massKg).toBeLessThan(want.bloomKg * 1.15);
      expect(burn.open.bloom!.iron.slag).toBeCloseTo(25, -1);
      for (const key of ['s', 'p'] as const) {
        expect(burn[key], key).toBeGreaterThanOrEqual(want[key][0]);
        expect(burn[key], key).toBeLessThanOrEqual(want[key][1]);
      }
      // Four to six minutes, and about 47 kg of charcoal.
      expect(burn.seconds).toBeGreaterThan(200);
      expect(burn.seconds).toBeLessThan(400);
      expect(burn.put.coal).toBeGreaterThan(40);
      expect(burn.put.coal).toBeLessThan(58);
    });
  }
  it('raw ore gives sulphurous iron: 0.05 % from hematite, 0.15 to 0.25 % from magnetite', () => {
    expect(smelt(dressed('hematite', { roast: false })).s).toBeCloseTo(0.05, 1);
    const magnetite = smelt(dressed('magnetite', { roast: false }), { stuff: 'magnetite' }).s;
    expect(magnetite).toBeGreaterThan(0.12);
    expect(magnetite).toBeLessThan(0.26);
  });
  it('accounts for every kilogram of iron, silica, sulphur and phosphorus', () => {
    const { ore } = dressed('magnetite');
    const core = createSmeltCore(), unit = 'f';
    core.handle({ type: 'lightShaft', unit });
    core.handle({ type: 'blow', unit, flow01: 0.7 });
    let coalKg = 0, oreKg = 0, castKg = 0;
    const out = { fe: 0, silica: 0, s: 0, p: 0 };
    for (let i = 0; i < 80; i++) {
      const before = core.snapshot().state.shafts[unit]!;
      if (takesScoop(before)) {
        core.handle({ type: 'charge', unit, stuff: 'charcoal', massKg: 2 });
        coalKg += 2;
        if (i > 20) { core.handle({ type: 'charge', unit, stuff: 'magnetite', massKg: 1.5, ore }); oreKg += 1.5; }
      }
      for (let t = 0; t < 60; t++) core.step();
      const was = core.snapshot().state.shafts[unit]!;
      if (i % 15 === 14) {
        core.handle({ type: 'tap', unit });
        const now = core.snapshot().state.shafts[unit]!;
        for (const key of ['fe', 'silica', 's', 'p'] as const) out[key] += was.slag[key] - now.slag[key];
      }
      castKg = was.castFe;
    }
    const { cells, slag, bloom } = core.snapshot().state.shafts[unit]!;
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
    expect(oreKg).toBeGreaterThan(20);
    expect(out.fe + slag.fe + bloom.slag.fe + bloom.fe + castKg + sum(cells.oxide) + sum(cells.iron)).toBeCloseTo((oreKg * ore.fe) / 100, 9);
    expect(out.silica + slag.silica + bloom.slag.silica + sum(cells.silica)).toBeCloseTo((oreKg * ore.silica) / 100, 9);
    expect(out.s + slag.s + bloom.slag.s + bloom.s + sum(cells.s)).toBeCloseTo((oreKg * ore.s) / 100, 9);
    expect(out.p + slag.p + bloom.slag.p + bloom.p + sum(cells.p)).toBeCloseTo((oreKg * ore.p) / 100 + coalKg * SHAFT.coalP, 9);
  });
  it('gives back no more than went in', () => {
    const { put, open, tapped } = smelt(dressed('hematite'), { limeEvery: 7 });
    expect(open.bloom!.massKg + open.slagKg + tapped).toBeLessThan(put.ore + put.lime + 0.1);
    expect(open.charcoalKg).toBeLessThan(put.coal);
  });
  it('limestone in the charge saves iron from the slag', () => {
    const heap = dressed('hematite');
    expect(smelt(heap, { limeEvery: 7 }).ironKg).toBeGreaterThan(1.08 * smelt(heap).ironKg);
  });
  it('slag runs in a hot hearth with one part of limestone in seven; at one in two it is stiff, and lime is what is named', () => {
    const taps = (stuff: string, limeEvery: number, flow = 0.68) =>
      smelt(dressed(stuff), { stuff, limeEvery, flow }).events.flatMap((one) => (one.type === 'tapped' && one.tempK > 1400 ? [one.stiff] : []));
    for (const stuff of ['bogIron', 'hematite', 'magnetite']) {
      for (const flow of stuff === 'magnetite' ? [0.6, 0.85] : [0.68]) expect(new Set(taps(stuff, 7, flow)), stuff).toEqual(new Set([null]));
      expect(new Set(taps(stuff, 2)), stuff).toEqual(new Set(['lime']));
    }
    // One in three is too much for a clean ore.
    expect(taps('hematite', 3)).toContain('lime');
    expect(slagRuns({ ...newShaft(), tempK: new Array<number>(SHAFT.cells).fill(1330) }).stiff).toBe('cold');
  });
  it('a shaft filled so that no fire will take can be broken open cold, and all of it comes out as it went in', () => {
    const core = createSmeltCore(), unit = 'f';
    for (let i = 0; i < 8; i++) core.handle({ type: 'charge', unit, stuff: 'limestone', massKg: 1.5 });
    let coalKg = 0;
    while (takesScoop(core.snapshot().state.shafts[unit]!)) {
      core.handle({ type: 'charge', unit, stuff: 'charcoal', massKg: 2 });
      coalKg += 2;
    }
    const shaft = core.snapshot().state.shafts[unit]!;
    expect(shaft.cells.coal[0]).toBeLessThan(0.5);
    expect(breaksOpen(shaft)).toBe(true);
    expect(breaksOpen(newShaft()), 'not an empty one').toBe(false);
    core.handle({ type: 'breakOpen', unit });
    expect(heard(core, 'brokenOpen')).toMatchObject({ ore: '', bloom: null, smelt: 0, slagKg: 0, limestoneKg: expect.closeTo(12, 9), charcoalKg: expect.closeTo(coalKg, 9) });
    expect(core.snapshot().state.shafts[unit]!.breast).toBe('open');
  });
  it('more charcoal for the ore gives more carbon: about 0.05 % at 1.2 parts, 0.5 % at 1.6', () => {
    const heap = dressed('hematite');
    const lean = smelt(heap, { coalScoop: 1.8 }), rich = smelt(heap, { coalScoop: 2.4 });
    expect(lean.c).toBeLessThan(0.12);
    expect(rich.c).toBeGreaterThan(0.4);
    expect(rich.c).toBeLessThan(0.65);
  });
  it('a cold shaft leaves a small ragged bloom, half of it slag; a white one runs the iron to lumps that are lost', () => {
    const heap = dressed('hematite'), good = smelt(heap);
    const cold = smelt(heap, { flow: 0.45, endFlow: 0.45 });
    expect(good.meanK).toBeGreaterThan(1400);
    expect(good.meanK).toBeLessThan(1520);
    expect(cold.meanK).toBeLessThan(1360);
    expect(cold.open.burn).toBe('cold');
    expect(cold.ironKg).toBeLessThan(0.75 * good.ironKg);
    expect(cold.open.bloom!.iron.slag).toBeGreaterThan(1.2 * good.open.bloom!.iron.slag);
    const hot = smelt(heap, { flow: 1.15, endFlow: 1.15 });
    expect(hot.open.burn).toBe('castLumps');
    expect(hot.ironKg).toBeLessThan(0.7 * good.ironKg);
    expect(hot.c).toBeGreaterThan(good.c);
  });
  it('iron that runs off takes its sulphur and phosphorus along: what is left is no worse than from a good burn', () => {
    for (const stuff of ['bogIron', 'hematite', 'magnetite']) {
      const heap = dressed(stuff), good = smelt(heap, { stuff }), hot = smelt(heap, { stuff, flow: 1.15, endFlow: 1.15 });
      expect(hot.open.burn, stuff).toBe('castLumps');
      expect(hot.s, stuff).toBeLessThan(1.1 * good.s);
      expect(hot.p, stuff).toBeLessThan(1.1 * good.p);
    }
  });
  it('charged too fast, or in raw lumps, the ore reaches the hearth unreduced and leaves as slag', () => {
    const heap = dressed('hematite'), good = smelt(heap);
    expect(smelt(heap, { coalScoop: 1, oreScoop: 2.5 }).ironKg).toBeLessThan(0.7 * good.ironKg);
    expect(smelt({ ...heap, ore: { ...heap.ore, size01: 1, roasted01: 0 } }).ironKg).toBeLessThan(0.9 * good.ironKg);
  });
  it('slag left in drowns the bloom and cools the blast', () => {
    const heap = dressed('hematite');
    const left = smelt(heap, { tap: false });
    expect(left.ironKg).toBeLessThan(0.85 * smelt(heap).ironKg);
    expect(left.open.tapped).toBe(false);
  });
  it('wet clay cracks under a full blast, and a small fire first dries it', () => {
    const heap = dressed('hematite');
    expect(smelt(heap).events.some((one) => one.type === 'shaftCracked')).toBe(false);
    const wet = smelt(heap, { dry: false });
    expect(wet.events.some((one) => one.type === 'shaftCracked')).toBe(true);
    expect(wet.meanK).toBeLessThan(smelt(heap).meanK - 20);
  });
});

describe('from bloom to bar (docs/04 §5)', () => {
  it('struck hard at once a bloom breaks; tapped first it does not', () => {
    const hard = strikeLump(lump(), { energy01: 0.9, zone: 2 });
    expect(hard.knocked!.massKg).toBeGreaterThan(0.7);
    const tapped = consolidated(lump());
    expect(strikeLump({ ...tapped.lump, tempK: 1450 }, { energy01: 0.9, zone: 2 }).knocked).toBeNull();
  });
  it('one good heat closes it to a block with about 7 % slag, in time', () => {
    const { lump: block, blows } = consolidated(lump());
    expect(block.solid01).toBeGreaterThanOrEqual(LUMP.block01);
    expect(blows).toBeGreaterThan(12);
    expect(blows).toBeLessThan(35);
    expect(block.iron.slag).toBeGreaterThan(5);
    expect(block.iron.slag).toBeLessThan(9);
    expect(block.detail.flaw01).toBeLessThan(0.1);
  });
  it('below 1420 K the blows shut the slag in, and it cracks', () => {
    const cold = consolidated(lump({ tempK: 1250 }), 1250), hot = consolidated(lump(), 1480);
    expect(cold.lump.iron.slag).toBeGreaterThan(2.5 * hot.lump.iron.slag);
    expect(cold.lump.detail.flaw01).toBeGreaterThan(0.1);
    // Nor do light taps get round it.
    const tapped = (tempK: number, blows = 80) => {
      let now = lump({ tempK });
      for (let i = 1; i <= blows && now.solid01 < LUMP.block01; i++) {
        const { lump: after, knocked } = strikeLump(now, { energy01: 0.19, zone: 2 });
        expect(knocked).toBeNull();
        now = i % 3 === 0 ? turnLump(after) : after;
      }
      return now;
    };
    expect(tapped(1250).detail.flaw01).toBeGreaterThan(0.5);
    expect(tapped(1500).detail.flaw01).toBe(0);
    // Below the heat at which iron gives, nothing closes, and only crumbs come off.
    for (const tempK of [293, 800, 1100]) {
      const black = tapped(tempK);
      expect(black.solid01, `${tempK} K`).toBeCloseTo(lump().solid01, 9);
      expect(black.detail.flaw01).toBe(1);
    }
    expect(tapped(293, 20).massKg).toBeGreaterThan(0.96 * 7);
    expect(tapped(1250, 20).massKg).toBeLessThan(0.85 * 7);
  });
  it('balances: the lump, its slag, its scale and what was knocked off are what there was, at every blow', () => {
    for (const energy01 of [0.2, 0.5, 1]) for (const tempK of [1200, 1500]) {
      const from = lump({ tempK });
      const { lump: to, slagKg, scaleKg, knocked } = strikeLump(from, { energy01, zone: 1 });
      expect(to.massKg + slagKg + scaleKg + (knocked?.massKg ?? 0)).toBeCloseTo(from.massKg, 9);
      expect(Math.min(slagKg, scaleKg)).toBeGreaterThanOrEqual(-1e-9);
      const of = (one: { massKg: number; iron: Composition }, key: keyof Composition) => (one.massKg * one.iron[key]) / 100;
      for (const key of ['c', 's', 'p'] as const) expect(of(to, key) + (knocked ? of(knocked, key) : 0)).toBeLessThanOrEqual(of(from, key) + 1e-12);
    }
  });
  it('each good fold cuts the slag by 40 to 60 % and costs a tenth of the iron', () => {
    let now = consolidated(lump()).lump;
    for (let fold = 1; fold <= 4; fold++) {
      const flat = drawn(now), { lump: after, weld } = welded(now, 1520);
      expect(weld).toBe('took');
      expect(after.origin.folds).toBe(fold);
      expect(after.iron.slag / flat.iron.slag).toBeGreaterThan(0.4);
      expect(after.iron.slag / flat.iron.slag).toBeLessThan(0.6);
      expect(after.massKg / flat.massKg).toBeGreaterThan(0.84);
      expect(after.massKg / flat.massKg).toBeLessThan(0.91);
      expect(after.detail.flaw01).toBeLessThan(0.1);
      now = after;
    }
    expect(now.iron.slag).toBeLessThan(0.8);
  });
  it('below welding heat no fold holds, whatever the player does', () => {
    const block = consolidated(lump()).lump;
    for (const sand of [true, false]) for (const tempK of [1200, 1350, 1419]) {
      const { lump: after, weld } = welded(block, tempK, { sand });
      expect(weld).toBeNull();
      expect(after.origin.folds ?? 0).toBe(0);
      expect(after.detail.seam!.held.every((one) => one === 0)).toBe(true);
    }
  });
  it('a fold without sand opens again, and one struck from the ends inward shuts slag in', () => {
    const block = consolidated(lump()).lump;
    expect(welded(block, 1520, { sand: false }).weld).toBe('opened');
    const inward = welded(block, 1520, { order: [0, 4, 1, 3, 2] });
    expect(inward.lump.detail.flaw01).toBeGreaterThan(0.2);
    expect(inward.lump.iron.slag).toBeGreaterThan(welded(block, 1520).lump.iron.slag);
  });
  it('a fold that springs open says what was wrong with it, whichever blow came last', () => {
    const block = consolidated(lump()).lump;
    const why = (tempK: number, { sand = true, energy01 = 0.6, order = OUTWARD, lastK = tempK } = {}) => {
      let now: Lump = { ...foldLump(drawn(block)), tempK: 1300 };
      if (sand) now = sandLump(now);
      for (const [i, zone] of order.entries()) {
        const struck = strikeLump({ ...now, tempK: i === order.length - 1 ? lastK : tempK }, { energy01, zone });
        if (struck.weld) return struck.weld === 'took' ? 'took' : struck.fault;
        now = struck.lump;
      }
      return null;
    };
    for (const tempK of [1425, 1435, 1445, 1449]) expect(why(tempK), `${tempK} K`).toBe('cold');
    expect(why(1455)).toBe('took');
    expect(why(1520, { sand: false })).toBe('dirty');
    expect(why(1520, { energy01: 0.2 })).toBe('light');
    expect(why(1500, { energy01: 0.27, order: [0, 4, 1, 3, 2] })).toBe('inward');
    expect(why(1610, { energy01: 0.3 })).toBe('burnt');
    // Four parts closed too cold, and the last one hot.
    expect(why(1430, { lastK: 1520 })).toBe('cold');
  });
  it('a bar cut from a cold fold has a flaw in it that opens under the hammer where a sound one holds', () => {
    const block = consolidated(lump()).lump;
    const bar = (from: Lump) => {
      const { flaw01 } = partLump({ ...from, tempK: 1300 });
      const all = (value: number) => new Float32Array(BILLET.stations).fill(value);
      const shape = forge.createStock({ lengthM: 0.3, widthM: 0.024, thicknessM: 0.024 });
      const state = { surfaceK: all(1000), coreK: all(1000), workHardening: all(0), crack: all(0.6 * flaw01), burn: all(0) };
      const { damage } = forge.applyStrike(shape, state, { atM: 0.15, rollRad: 0, energyJ: 90, hammer: 'face' }, 0.1);
      return { flaw01, damage: Math.max(...damage!) + 0.6 * flaw01 };
    };
    const good = bar(drawn(welded(block, 1520).lump)), bad = bar(welded(block, 1400).lump);
    expect(good.flaw01).toBeLessThan(0.1);
    expect(bad.flaw01).toBe(1);
    expect(bad.damage).toBeGreaterThan(good.damage + 0.4);
  });
  it('is cut into bars for the anvil, one to three from a smelt, and none of it is lost', () => {
    for (const [massKg, bars] of [[5.3, 2], [7, 3], [8, 3]] as const) {
      const long = drawn(consolidated(lump({ massKg })).lump);
      expect(notReady(long, 'part')).toBeNull();
      const cut = partLump(long);
      expect(cut.barsM.filter((m) => m === LUMP.barM)).toHaveLength(bars);
      const kg = cut.barsM.reduce((sum, m) => sum + m * LUMP.thickM ** 2 * LUMP.ironKgM3, 0) + cut.scrapKg;
      expect(kg).toBeCloseTo(long.massKg, 9);
    }
  });
  it('in the ruin\'s hearth a block can be drawn out but a sponge cannot be cleaned, nor a fold welded', () => {
    let warm = lump({ tempK: 293 });
    for (let s = 0; s < 120; s++) warm = heatLump(warm, 1350, 1, 1.6);
    expect(warm.tempK).toBeLessThan(LUMP.slagRunsK);
    expect(warm.tempK).toBeGreaterThan(LUMP.worksK);
    let hot = warm;
    for (let s = 0; s < 120; s++) hot = heatLump(hot, 1575, 1, 1);
    expect(hot.tempK).toBeGreaterThan(LUMP.weldK);
  });
  it('cools by the clock the same in one stretch as in many', () => {
    let steps = 1500;
    for (let i = 0; i < 50; i++) steps = cooledK(steps, 2, 7);
    expect(steps).toBeCloseTo(cooledK(1500, 100, 7), 6);
  });
});

describe('the steeling box (docs/04 §6)', () => {
  const steel = (thicknessM: number, { nights = 1, chimneyM = 3, seams = 4, p = 0.02 } = {}) => {
    const core = createSmeltCore();
    let c = 0.05, burn01 = 0;
    for (let night = 0; night < nights; night++) {
      core.handle({ type: 'loadBox', unit: 'b', bar: { id: 1, thicknessM, c, p } });
      core.handle({ type: 'fuelBox', unit: 'b', massKg: 8 });
      for (let i = 0; i < seams; i++) core.handle({ type: 'sealBox', unit: 'b' });
      core.handle({ type: 'lightBox', unit: 'b', chimneyM });
      core.handle({ type: 'advance', hours: 11, resting: true });
      core.handle({ type: 'openBox', unit: 'b' });
      ({ c, burn01 } = heard(core, 'boxOpened').bars[0]!);
    }
    return { c, burn01 };
  };
  it('thickness rules: the table of docs/04, within a tenth of a percent', () => {
    for (const [thicknessM, one, two] of [[0.006, 0.8, 1.1], [0.012, 0.5, 0.75], [0.024, 0.2, 0.35]] as const) {
      expect(Math.abs(steel(thicknessM).c - one)).toBeLessThan(0.1);
      expect(Math.abs(steel(thicknessM, { nights: 2 }).c - two)).toBeLessThan(0.1);
    }
  });
  it('under the ruin\'s stump of a chimney no carbon goes in', () => {
    expect(steel(0.012, { chimneyM: 0.9 }).c).toBeCloseTo(0.05, 6);
    expect(steel(0.012, { chimneyM: 0 }).c).toBeCloseTo(0.05, 6);
  });
  it('says how hot it got, so that a box that only smoked is told from a night in one', () => {
    const opened = (chimneyM: number, hours: number) => {
      const core = createSmeltCore();
      core.handle({ type: 'fuelBox', unit: 'b', massKg: 8 });
      core.handle({ type: 'lightBox', unit: 'b', chimneyM });
      core.handle({ type: 'advance', hours, resting: true });
      core.handle({ type: 'openBox', unit: 'b' });
      return heard(core, 'boxOpened').hottestK;
    };
    expect(opened(0.9, 0)).toBe(293);
    expect(opened(0.9, 0.01)).toBeGreaterThan(293);
    expect(opened(3, 0.05)).toBeLessThan(BOX.softensK);
    expect(opened(0.9, 11), 'long cold again').toBeGreaterThan(BOX.softensK);
    expect(opened(3, 11)).toBeGreaterThan(1150);
  });
  it('a leaking seal burns the bars, and phosphorus slows the carbon', () => {
    expect(steel(0.012, { seams: 2 }).burn01).toBeGreaterThan(0.3);
    expect(steel(0.012, { seams: 2 }).c).toBeLessThan(steel(0.012).c);
    expect(steel(0.012).burn01).toBe(0);
    expect(steel(0.012, { p: 0.2 }).c).toBeLessThan(0.8 * steel(0.012).c);
  });
});

describe('time (docs/07 §6)', () => {
  /** Everything at once, part way through. */
  const busy = () => {
    const core = createSmeltCore();
    const all: SmeltCommand[] = [
      { type: 'lightClamp', unit: 'c' }, { type: 'advance', hours: 13.37, resting: false },
      { type: 'loadPit', unit: 'pit', stuff: 'magnetite', ...raw('magnetite') }, { type: 'feedPit', unit: 'pit', massKg: 40 }, { type: 'lightPit', unit: 'pit' },
      { type: 'loadPit', unit: 'kiln', stuff: 'limestone', massKg: 25 }, { type: 'feedPit', unit: 'kiln', massKg: 30 }, { type: 'lightPit', unit: 'kiln' },
      { type: 'charge', unit: 'f', stuff: 'charcoal', massKg: 15 }, { type: 'lightShaft', unit: 'f' }, { type: 'blow', unit: 'f', flow01: 0.7 },
      { type: 'loadBox', unit: 'b', bar: { id: 1, thicknessM: 0.01, c: 0.1, p: 0.03 } }, { type: 'fuelBox', unit: 'b', massKg: 8 }, { type: 'lightBox', unit: 'b', chimneyM: 3 },
    ];
    all.forEach(core.handle);
    for (let i = 0; i < 800; i++) core.step();
    return core;
  };
  it('advance(9) ends exactly as nine times advance(1)', () => {
    const once = busy(), often = busy();
    once.handle({ type: 'advance', hours: 9, resting: true });
    for (let i = 0; i < 9; i++) often.handle({ type: 'advance', hours: 1, resting: true });
    expect(often.snapshot().state).toEqual(once.snapshot().state);
    expect(often.snapshot().state).not.toEqual(busy().snapshot().state);
  });
  it('loses no time to rounding when the hours come in crumbs', () => {
    const once = busy(), often = busy();
    once.handle({ type: 'advance', hours: 2, resting: false });
    for (let i = 0; i < 720; i++) often.handle({ type: 'advance', hours: 2 / 720, resting: false });
    expect(often.snapshot().state.clamps).toEqual(once.snapshot().state.clamps);
    expect(often.snapshot().state.pits).toEqual(once.snapshot().state.pits);
  });
  it('goes on from a save as if there had been none', () => {
    const straight = busy(), saved = createSmeltCore(structuredClone(busy().snapshot().state));
    for (const core of [straight, saved]) {
      core.handle({ type: 'advance', hours: 3.3, resting: false });
      for (let i = 0; i < 400; i++) core.step();
    }
    expect(saved.snapshot().state).toEqual(straight.snapshot().state);
  });
});
