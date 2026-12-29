/** The physical claims of docs/03 §11 about the roof: claims 6, 7 and 12, and the promise of §5.2. */
import { describe, expect, it } from 'vitest';
import type { PropSpec, RockEvent, Vec3 } from '../src/contracts/rock';
import { ROCK } from '../src/contracts/rock';
import { kgOfBody } from '../src/rock/bodies';
import { layerOf, THE_HILL, type Box, type Hill } from '../src/rock/hill';
import { createRoof, safetyOf, WARNS_S, type Roof } from '../src/rock/roof';
import { blow } from '../src/rock/work';
import { tryFree } from '../src/rock/world';
import { EDGES, openBench, type Bench } from './helpers/rockBench';

/** A drift 6 m long under a band of this rock, cut `widthM` wide. Its roof lies along the beds as nearly as a flat one can. */
const drift = (y: number, widthM: number, x = 30): Box => ({ min: [x - 3, y - 2, 12 - widthM / 2], max: [x + 3, y, 12 + widthM / 2] });
/** One mass of one rock, so that a test asks about that rock and nothing else. */
const hillOf = (layer: string, room: Box, wet = false): Hill => ({
  ...THE_HILL, openings: [room], props: [], air: () => false, airIn: [], mouths: [],
  masses: [{ ...THE_HILL.masses[1]!, bounds: THE_HILL.masses[1]!.bounds.filter((plane) => plane.outside), lenses: [], column: [{ layer, toM: 14 }] }],
  wet: wet ? [{ at: [30, 0, 12], radii: [9, 9, 9] }] : [],
});
interface Room { bench: Bench; roof: Roof; run(seconds: number): RockEvent[] }
function open(hill: Hill, feet: Vec3): Room {
  const bench = openBench(hill);
  bench.player.at = feet;
  const roof = createRoof(bench);
  return {
    bench, roof,
    run(seconds) {
      const from = bench.heard.length;
      for (let t = 0; t < seconds * ROCK.hz; t++) {
        for (const key of [...bench.unsure]) {
          bench.unsure.delete(key);
          for (const block of [...bench.mass.blocks(bench.mass.cells.at(key)!)]) tryFree(bench, block);
        }
        roof.step();
        bench.bodies.step(ROCK.dt);
      }
      return bench.heard.slice(from);
    },
  };
}
const weakest = (roof: Roof) => Math.min(Infinity, ...[...roof.hanging.values()].map((one) => one.safety));
/** Safety of the middle of a drift this wide. */
const safetyIn = (layer: string, widthM: number, wet = false, props: PropSpec[] = []) => {
  const room = open(hillOf(layer, drift(1, widthM), wet), [30, -1, 12]);
  room.bench.opened.push([30, 0.5, 12]);
  for (const prop of props) room.roof.setProp(prop);
  room.run(ROCK.dt);
  return weakest(room.roof);
};
const set = (id: number, x: number, widthM: number, wood = 'larch'): PropSpec =>
  ({ id, at: [x, -1, 12], yaw: 0, kind: 'set', heightM: 2, widthM, thicknessM: 0.15, wood, moisture01: 0.8, tight01: 0.8 });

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
});

describe('the warning', () => {
  const falling = () => {
    const room = open(hillOf('shale', drift(1, 2)), [30, -1, 12]);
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

describe('claim 7: a fall', () => {
  it('stops at an arch: each bed that goes is narrower, and then it stands', () => {
    const room = open(hillOf('shale', drift(1, 2)), [30, -1, 12]);
    room.bench.opened.push([30, 0.5, 12]);
    const fell: number[] = [];
    // The player stands off to the side of what falls, near enough to hear.
    room.bench.player.at = [26, -1, 12];
    for (let i = 0; i < 24; i++) for (const event of room.run(10)) if (event.type === 'fell') fell.push(event.massKg);
    expect(fell.length).toBeGreaterThan(1);
    expect(room.run(40).filter((event) => event.type === 'fell'), 'it has stopped').toEqual([]);
    expect(weakest(room.roof)).toBeGreaterThanOrEqual(1);
    let top = 1;
    while (room.bench.mass.isOpen([30, top + 0.05, 12])) top += 0.1;
    expect(top, 'before it reached the sky').toBeLessThan(4);
  });
});

describe('claim 12: after any fall', () => {
  /** Whatever blocks the drift, worked away with the salvaged pick and bare hands. */
  const dig = (room: Room) => {
    const { bench } = room;
    let strokes = 0;
    for (; strokes < 5000 && bench.bodies.all.size; strokes++) {
      const body = [...bench.bodies.all.values()].sort((a, b) => kgOfBody(a) - kgOfBody(b))[0]!;
      if (!body.block || kgOfBody(body) <= 25) {
        bench.bodies.all.delete(body.id);
        continue;
      }
      blow(bench, { type: 'blow', at: body.at, dir: [0, -1, 0], energyJ: 90, edge: EDGES.salvagedPick });
    }
    return strokes;
  };
  it('the player digs out what was buried, starting with the salvaged pick alone', () => {
    for (const [layer, feet] of [['shale', [26, -1, 12]], ['limestone', [26, -1, 12]]] as const) {
      const room = open(hillOf(layer, drift(1, layer === 'shale' ? 2 : 4)), feet as unknown as Vec3);
      room.bench.opened.push([30, 0.5, 12]);
      const heard = room.run(30);
      expect(heard.some((event) => event.type === 'fell'), layer).toBe(true);
      expect(dig(room), layer).toBeLessThan(5000);
      expect(room.bench.bodies.all.size).toBe(0);
    }
  });
  it('and what falls on the player lands as rubble that hands can clear', () => {
    const room = open(hillOf('limestone', drift(1, 4)), [30, -1, 12]);
    room.bench.opened.push([30, 0.5, 12]);
    let fell: RockEvent | undefined;
    for (let t = 0; t < 30 * ROCK.hz && !fell; t++) fell = room.run(ROCK.dt).find((event) => event.type === 'fell');
    expect(fell).toMatchObject({ hitPlayer: true });
    const bodies = [...room.bench.bodies.all.values()];
    expect(bodies.length).toBeGreaterThan(0);
    expect(bodies.every((body) => !body.block)).toBe(true);
    const loose = bodies.reduce((sum, body) => sum + kgOfBody(body), 0);
    expect(loose).toBeCloseTo(room.bench.heard.reduce((sum, event) => sum + (event.type === 'fell' ? event.massKg : 0), 0), 3);
  });
});

describe('timber', () => {
  it('of larch talks for half a minute before it fails, and oak bears more but breaks without a word', () => {
    const fails = (wood: string) => {
      const room = open(hillOf('shale', drift(1, 4)), [27.5, -1, 12]);
      room.bench.opened.push([30, 0.5, 12]);
      room.roof.setProp({ ...set(1, 30, 0, wood), kind: 'prop', thicknessM: 0.07 });
      const heard = room.run(60);
      const broke = heard.findIndex((event) => event.type === 'propBroke');
      return { broke, creaks: heard.slice(0, Math.max(0, broke)).filter((event) => event.type === 'propCreaks').length };
    };
    const larch = fails('larch'), oak = fails('oak');
    expect(larch.broke).toBeGreaterThan(-1);
    expect(larch.creaks).toBeGreaterThan(5);
    expect(oak.broke).toBeGreaterThan(-1);
    expect(oak.creaks).toBe(0);
    const load = (wood: string) => {
      const room = open(hillOf('shale', drift(1, 2)), [27.5, -1, 12]);
      room.roof.setProp(set(1, 30, 2, wood));
      return room.roof.props.get(1)!.load01;
    };
    expect(load('larch')).toBeGreaterThan(load('oak'));
  });
  it('that does not reach the roof, or is too long for it, is refused in words', () => {
    const room = open(hillOf('shale', drift(1, 2)), [30, -1, 12]);
    room.roof.setProp({ ...set(1, 30, 2), heightM: 1.5 });
    room.roof.setProp({ ...set(2, 30, 2), heightM: 2.5 });
    expect(room.bench.heard).toMatchObject([{ type: 'refused' }, { type: 'refused' }]);
    expect(room.roof.props.size).toBe(0);
  });
});
