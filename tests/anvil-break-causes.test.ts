/** What broke the iron, told the same by the crack, the break and the ledger (docs/04 §7); and that cold-short iron breaks wherever it is struck. */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape, StrikeInput } from '../src/contracts/billet';
import { BILLET } from '../src/contracts/constants';
import type { BarPose } from '../src/contracts/handling';
import type { Composition } from '../src/contracts/item';
import type { Workpiece } from '../src/contracts/workpiece';
import { breakAfterStrike } from '../src/core/stations/breaks';
import { forge } from '../src/forge';
import { causeOf } from '../src/forge/chemistry';
import { cutOnHardy, punchEye, type ToolResult } from '../src/forge/hotWork';
import { solveContact, strikeRest } from '../src/game/contact';
import { HORN_HOME } from '../src/game/pose';
import { ANVIL_GEOMETRY as ANVIL } from '../src/world/layout';

const N = BILLET.stations;
const CLEAN: Composition = { c: 0.08, s: 0.005, p: 0.02, slag: 0.5 };
const SQUARE = { lengthM: 0.3, widthM: 0.024, thicknessM: 0.024 };
type Blow = (shape: BilletShape, state: BilletMaterialState, n: number) => Parameters<typeof breakAfterStrike>[2];

/** Strikes a bar until it parts or `most` blows have landed, and hears what is said and told of it. */
function strikeOn(iron: Composition | undefined, tempK: number, blow: Blow, { most = 40, burn = 0, stock = SQUARE } = {}) {
  const shape = forge.createStock(stock), all = (x: number) => new Float32Array(N).fill(x);
  const state = { surfaceK: all(tempK), coreK: all(tempK), workHardening: all(0), crack: all(0), burn: all(burn), ...(iron ? { composition: iron } : {}) };
  const piece = { shape, grip: { end: 'tang', fromEndM: 0 }, status: {}, ...(iron ? { composition: iron } : {}) } as unknown as Workpiece;
  const said: string[] = [];
  for (let n = 1; n <= most; n++) {
    const result = blow(shape, state, n);
    const step = breakAfterStrike(piece, state, result, true);
    if (step.remark) said.push(step.remark.text);
    if (step.cut) return { blows: n, said, tore: step.tore?.look, crack: 1 };
    for (let i = 0; i < N; i++) state.crack[i] = Math.min(1, state.crack[i]! + (result.damage?.[i] ?? 0));
  }
  return { blows: most, said, tore: undefined, crack: Math.max(...state.crack) };
}
const forged = (more: (n: number) => Partial<StrikeInput>, carbonPct = 0.08): Blow => (shape, state, n) =>
  forge.applyStrike(shape, state, { atM: 0.2, rollRad: 0, energyJ: 90, hammer: 'face', die: { yawRad: 0 }, ...more(n) }, carbonPct);
/** Drawing out in one place: the peen across the bar. */
const drawing = forged(() => ({ hammer: 'peen' }));
/** As the Journey strikes a bar held by the tang where it lies. */
const laid = (pose: BarPose, atM: number, energyJ: number): Blow => (shape, state, n) => {
  const contact = solveContact(shape, { end: 'tang', fromEndM: 0 }, pose, 0, ANVIL);
  return forged(() => ({ atM, energyJ, bends: true, rest: strikeRest(contact, { end: 'tang', fromEndM: 0 }) }))(shape, state, n);
};
const OVER: BarPose = { x: ANVIL.face.x1 - 0.22, z: 0, tiltRad: 0 };
const onHardy = (energyJ: number): Blow => (shape, state) => {
  const out: ToolResult = cutOnHardy(shape, state, { atM: 0.2, rollRad: 0, energyJ }, 0, 0.08);
  return { ...out, strain: new Float32Array(N), peakStrain: 0 };
};

describe('slag is blamed for what it did, and no more', () => {
  const SLAGGY = { ...CLEAN, slag: 7 };
  it('drawn along its strings, slaggy iron is struck as clean iron is, however deep the neck', () => {
    // Five blows: a deep neck, and not yet spread four times as wide as thick, where the sides would open.
    const clean = strikeOn(CLEAN, 1250, drawing, { most: 5 }), slaggy = strikeOn(SLAGGY, 1250, drawing, { most: 5 });
    expect(slaggy.crack).toBeCloseTo(clean.crack, 9);
  });
  it('worked too cold, it is told of the cold, as clean iron is', () => {
    const clean = strikeOn(CLEAN, 600, drawing, { most: 100 }), slaggy = strikeOn(SLAGGY, 600, drawing, { most: 100 });
    expect(clean.said[0]).toMatch(/too cold for this steel: back to the fire/);
    expect(slaggy.said).toEqual(clean.said);
    expect(slaggy.blows).toBe(clean.blows);
  });
  it('spread thin and wide, or punched, the slag opens and is named', () => {
    const flat = { lengthM: 0.3, widthM: 0.06, thicknessM: 0.006 };
    const spread = forged((n) => ({ hammer: 'peen', die: { yawRad: Math.PI / 2 }, energyJ: 60, atM: 0.18 + 0.01 * (n % 4) }));
    const wide = strikeOn(SLAGGY, 1250, spread, { stock: flat });
    expect(wide.said[0]).toMatch(/There is slag in it/);
    const punched = punchEye(forge.createStock(SQUARE), { surfaceK: new Float32Array(N).fill(1250), coreK: new Float32Array(N).fill(1250), workHardening: new Float32Array(N), composition: SLAGGY }, [], { atM: 0.15, rollRad: 0, energyJ: 90, acrossM: 0 }, 0.08);
    expect('blocked' in punched ? 0 : Math.max(...punched.pulled!)).toBe(1);
  });
});

describe('burnt iron takes the blame only where it broke it', () => {
  it('the worst of the four names the cause, and iron nobody analysed has none', () => {
    expect(causeOf({ ...CLEAN, p: 0.3 }, 293, false, 0.32)).toBe('coldShort');
    expect(causeOf({ ...CLEAN, s: 0.12 }, 1250, false, 0.32)).toBe('hotShort');
    expect(causeOf({ ...CLEAN, s: 0.12 }, 1250, false, 0.9)).toBe('burnt');
    expect(causeOf(CLEAN, 1250, true, 0.5)).toBe('burnt');
    expect(causeOf(CLEAN, 1250, true, 0.05)).toBe('fracture');
    expect(causeOf(undefined, 1250, true, 0.9)).toBe('fracture');
  });
  it('phosphoric iron that was once overheated snaps bright and flat, cold', () => {
    const { said, tore } = strikeOn({ ...CLEAN, p: 0.3 }, 293, forged(() => ({})), { burn: 0.32 });
    expect(said.at(-1)).toMatch(/flat, bright, coarse break/);
    expect(tore).toBe('flatCold');
  });
  it('the crack and the break of one bar have one cause', () => {
    const red = strikeOn({ ...CLEAN, s: 0.12 }, 1250, drawing, { burn: 0.32 });
    expect(red.said[0]).toMatch(/^Ragged dark tears/);
    expect(red.said.at(-1)).toMatch(/ragged and dark/);
    const burnt = strikeOn(CLEAN, 1250, drawing, { burn: 0.75 });
    expect(burnt.said[0]).toBe('Burnt grains open under the hammer.');
    expect(burnt.said.at(-1)).toMatch(/like old mortar/);
    expect(burnt.tore).toBe('burnt');
  });
});

it('sound iron cracked through is torn from overwork, not parted, and says what it always said', () => {
  const { said, tore } = strikeOn(CLEAN, 600, drawing, { most: 200 });
  expect(tore).toBe('overworked');
  expect(said.at(-1)).toBe('It snaps, worked too cold. The tip falls.');
});

describe('cold-short iron snaps wherever a full blow finds it', () => {
  const BRITTLE = { ...CLEAN, p: 0.3 };
  const ways: [string, (energyJ: number) => Blow][] = [
    ['flat on the face', (energyJ) => forged(() => ({ energyJ }))],
    ['over the edge', (energyJ) => laid(OVER, 0.28, energyJ)],
    ['across the horn', (energyJ) => laid(HORN_HOME, 0.28, energyJ)],
    ['on the hardy', onHardy],
  ];
  it.each(ways)('%s', (_name, blow) => {
    const full = strikeOn(BRITTLE, 293, blow(90));
    expect(full.blows).toBeLessThan(3);
    expect(full.tore).toBe('flatCold');
    // Bog iron stays usable: medium blows, cold, and clean iron under any (docs/04 §7).
    for (const p of [0.15, 0.25]) expect(strikeOn({ ...CLEAN, p }, 293, blow(60), { most: 3 }).crack, `${p}`).toBeLessThan(0.7);
    expect(strikeOn(CLEAN, 293, blow(90), { most: 10 }).crack).toBeLessThan(0.3);
    // Warm, it is no more brittle than any other iron.
    expect(strikeOn(BRITTLE, 500, blow(90), { most: 3 }).crack).toBeLessThan(0.3);
  });
});
