/** The physical claims of docs/03 §11 about the roof: claim 6, and the promise of §5.2. */
import { describe, expect, it } from 'vitest';
import { layerOf } from '../src/rock/hill';
import { safetyOf, spanAt, WARNS_S } from '../src/rock/roof';
import { drift, hillOf, openRoom, safetyIn, set } from './helpers/rockRooms';

describe('claim 6: how wide a roof stands', () => {
  it('limestone 0.35 m thick stands to about 2.3 m, and shale 0.12 m thick to about 0.9 m', () => {
    const widest = (thick: number, layer: string) => Math.sqrt((2 * thick * layerOf(layer).roof) / 26_000);
    expect(widest(0.35, 'limestone')).toBeCloseTo(2.3, 1);
    expect(widest(0.12, 'shale')).toBeCloseTo(0.86, 1);
    expect(safetyOf(0.35, layerOf('limestone').roof, 2.3)).toBeCloseTo(1, 1);
  });
  it('limestone stands wider than shale', () => {
    expect(safetyIn('limestone', 1.6)).toBeGreaterThan(1);
    expect(safetyIn('shale', 1.6)).toBeLessThan(1);
    expect(safetyIn('shale', 0.6)).toBeGreaterThan(1);
  });
  it('dry stands wider than wet', () => {
    expect(safetyIn('shale', 0.8, true)).toBeLessThan(safetyIn('shale', 0.8));
    expect(safetyIn('limestone', 2, true) / safetyIn('limestone', 2)).toBeCloseTo(2 / 3, 1);
  });
  it('a timbered span stands wider than a bare one', () => {
    const bare = safetyIn('shale', 1.8);
    const timbered = safetyIn('shale', 1.8, false, [27.6, 28.4, 29.2, 30, 30.8, 31.6, 32.4].map((x, i) => set(i + 1, x, 1.8)));
    expect(bare).toBeLessThan(0.6);
    expect(timbered).toBeGreaterThan(1);
  });
  it('a set stands across the way it faces: turned to the wall, its cap leaves the sides of the drift bare', () => {
    const { mass } = openRoom(hillOf('shale', drift(1, 1.8)), [30, -1, 12]).bench, { w } = mass.hill.masses[0]!.frame;
    const beside: [number, number, number] = [30, 1, 12.7];
    expect(spanAt(mass, [set(1, 30, 1.8)], beside, w), 'the cap is over it').toBeCloseTo(0.35, 6);
    expect(spanAt(mass, [{ ...set(1, 30, 1.8), yaw: 0 }], beside, w)).toBeGreaterThan(0.55);
  });
});

describe('the warning', () => {
  const falling = () => {
    const room = openRoom(hillOf('shale', drift(1, 2)), [30, -1, 12]);
    room.bench.opened.push([30, 0.5, 12]);
    return room;
  };
  it('lasts 20 s even when the roof goes at one blow, and ends in a crack 1.5 s before the fall', () => {
    const { run } = falling();
    const early = run(WARNS_S - 0.2);
    expect(early.some((event) => event.type === 'fell')).toBe(false);
    const levels = early.flatMap((event) => (event.type === 'roof' ? [event.level] : []));
    expect(levels.length).toBeGreaterThan(4);
    expect(levels[0]).toBe(1);
    expect(levels.at(-1)).toBe(2);
    const crack = run(1);
    expect(crack.some((event) => event.type === 'roof' && event.level === 3)).toBe(true);
    expect(crack.some((event) => event.type === 'fell')).toBe(false);
    expect(run(2).some((event) => event.type === 'fell')).toBe(true);
  });
  it('is not used up while nobody is there to hear it', () => {
    const { bench, run } = falling();
    bench.player.at = [0, 0, 5];
    expect(run(40).some((event) => event.type === 'fell')).toBe(false);
    bench.player.at = [30, -1, 12];
    expect(run(WARNS_S - 1).some((event) => event.type === 'fell')).toBe(false);
  });
  it('is ended by timber set in time', () => {
    const { roof, run } = falling();
    run(10);
    [27.4, 28.1, 28.8, 29.5, 30.2, 30.9, 31.6, 32.3, 32.8].forEach((x, i) => roof.setProp(set(i + 1, x, 2, 'oak')));
    expect(run(30).filter((event) => event.type === 'fell')).toEqual([]);
  });
  it('does not come when the player knocks out what holds the roof: it cracks at once', () => {
    const { bench, roof, run } = falling();
    [27.4, 28.1, 28.8, 29.5, 30.2, 30.9, 31.6, 32.3, 32.8].forEach((x, i) => roof.setProp(set(i + 1, x, 2, 'oak')));
    run(1);
    const from = bench.heard.length;
    roof.knock(5);
    roof.knock(4);
    roof.knock(6);
    expect(bench.heard.slice(from).some((event) => event.type === 'roof' && event.level === 3)).toBe(true);
    expect(run(2).some((event) => event.type === 'fell')).toBe(true);
  });
});
