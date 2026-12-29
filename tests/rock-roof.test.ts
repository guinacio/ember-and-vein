/** The physical claims of docs/03 §11 about the roof: claim 6, and the promise of §5.2. */
import { describe, expect, it } from 'vitest';
import { ROCK, type RockCore, type RockEvent, type RockSave } from '../src/contracts/rock';
import { layerOf, THE_HILL, type Box } from '../src/rock/hill';
import { createRock } from '../src/rock/rockCore';
import { WARNS_S } from '../src/rock/roof';
import { safetyOf, spanAt } from '../src/rock/span';
import { drift, dugHill, hillOf, openRoom, safetyIn, set } from './helpers/rockRooms';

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
    const { run } = falling(), levels: number[] = [], atS: Partial<Record<'first' | 'crack' | 'fell', number>> = {};
    for (let t = 0; t < 30 * ROCK.hz && atS.fell === undefined; t++) for (const event of run(ROCK.dt)) {
      if (event.type === 'fell') atS.fell = t / ROCK.hz;
      if (event.type !== 'roof') continue;
      atS.first ??= t / ROCK.hz;
      if (event.level === 3) atS.crack ??= t / ROCK.hz;
      else levels.push(event.level);
    }
    expect(atS.first).toBeLessThan(1);
    expect(atS.crack! - atS.first!).toBeGreaterThan(WARNS_S - 0.1);
    expect(atS.crack! - atS.first!).toBeLessThan(WARNS_S + 2);
    expect(atS.fell! - atS.crack!).toBeCloseTo(1.5, 1);
    expect(levels.length).toBeGreaterThan(4);
    expect(levels[0]).toBe(1);
    expect(levels.at(-1)).toBe(2);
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

  /** The player's own heading from the old face to the first ore, and what lies past it: the choked old working by the air shaft. */
  const HEADING: Box = { min: [20.1, 0, 4.5], max: [23.4, 1.9, 5.9] }, THROUGH: Box = { min: [23.3, 1, 5], max: [25.6, 2, 5.8] };
  const farRoof = (...more: Box[]) => {
    const { bench, run } = openRoom({ ...THE_HILL, openings: [...THE_HILL.openings, HEADING, ...more] }, [21.8, 0, 5.2]);
    bench.opened.push([22.8, 1, 5.2], [23.3, 1, 5.2]);
    return run(60).filter((event) => (event.type === 'roof' || event.type === 'fell') && event.at[0] > 24.5);
  };
  it('is not given for a roof in a space of its own behind the rock, which stays as it is', () => {
    expect(farRoof()).toEqual([]);
    expect(farRoof(THROUGH).length, 'once there is a way through it is heard').toBeGreaterThan(5);
  });
  it('is given for each bad roof there is: none comes down that only its neighbour was told of', () => {
    const LOW: Box = { min: [30.9, -1, 11.7], max: [33.1, 0, 12.3] };
    for (const widthM of [1, 1.2]) {
      const { bench, roof, run } = openRoom(hillOf('shale', [drift(1, 2, 28), LOW, drift(1, widthM, 36)]), [35, -1, 12]);
      bench.opened.push([28, 0.5, 12], [30, 0.5, 12], [34, 0.5, 12], [36, 0.5, 12]);
      const here = (event: RockEvent) => (event.type === 'roof' || event.type === 'fell') && event.at[0] > 33;
      let firstS = Infinity, fellS = Infinity, dusty = 0, ticks = 0, there = 0;
      for (let t = 0; t < 60 * ROCK.hz && fellS === Infinity; t++) {
        const now = run(ROCK.dt);
        there += now.filter((event) => event.type === 'roof' && !here(event)).length;
        for (const event of now.filter(here)) event.type === 'fell' ? (fellS = t / ROCK.hz) : (firstS = Math.min(firstS, t / ROCK.hz));
        if (firstS < Infinity) {
          ticks++;
          if (roof.dust(12, 14).some((one) => one.at[0] > 33)) dusty++;
        }
      }
      expect(there, 'the other one is told of too').toBeGreaterThan(5);
      expect(fellS, `${widthM} m wide`).toBeLessThan(Infinity);
      expect(fellS - firstS).toBeGreaterThan(WARNS_S);
      expect(dusty / ticks, 'grit trickles where it will come down').toBeGreaterThan(0.95);
    }
  });
});

describe('a roof that comes down', () => {
  it('goes the same way whatever was dug first, and after the hill was saved in the middle of it', () => {
    const HILL = { scene: 'hill', drillGain: 8 } as const, HZ = ROCK.hz, END = 47 * HZ;
    const dug = () => dugHill([19, 0, 5.2], { min: [20.1, 0, 3.8], max: [23.5, 2, 6.6] });
    const go = (one: RockCore, from: number, to: number) => {
      for (let tick = from; tick < to; tick++) one.step();
      return one.events();
    };
    const core = createRock(HILL, dug()), events: RockEvent[] = [], saves = new Map<number, RockSave>();
    let now = 0;
    for (const s of [21.6, 24]) {
      events.push(...go(core, now, (now = s * HZ)));
      saves.set(now, structuredClone(core.save()));
    }
    events.push(...go(core, now, END));
    expect(events.filter((event) => event.type === 'fell' && event.tick < 21.6 * HZ).length).toBeGreaterThan(0);
    expect(events.filter((event) => event.type === 'freed' && event.tick > 24 * HZ).length).toBeGreaterThan(5);
    for (const [tick, save] of saves) {
      const again = createRock(HILL, save);
      expect(go(again, tick, END), `saved in tick ${tick}`).toEqual(events.filter((event) => event.tick > tick));
      expect(again.save()).toEqual(core.save());
    }
    const otherWay = dug();
    (otherWay.data as { blocks: unknown[] }).blocks.reverse();
    expect(go(createRock(HILL, otherWay), 0, END), 'dug the other way round').toEqual(events);
  });
});
