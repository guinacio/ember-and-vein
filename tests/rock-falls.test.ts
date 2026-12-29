/** The physical claims of docs/03 §11 about falls: claims 7 and 12, and the timber of §5.4. */
import { describe, expect, it } from 'vitest';
import { ROCK, type RockEvent, type Vec3 } from '../src/contracts/rock';
import { kgOfBody } from '../src/rock/bodies';
import { blow } from '../src/rock/work';
import { EDGES } from './helpers/rockBench';
import { drift, hillOf, openRoom, set, weakest, type Room } from './helpers/rockRooms';

describe('claim 7: a fall', () => {
  it('stops at an arch: each bed that goes is narrower, and then it stands', () => {
    const room = openRoom(hillOf('shale', drift(1, 2)), [30, -1, 12]);
    room.bench.opened.push([30, 0.5, 12]);
    const fell: number[] = [];
    // The player stands off to the side of what falls, near enough to hear.
    room.bench.player.at = [26, -1, 12];
    for (let i = 0; i < 24; i++) for (const event of room.run(10)) if (event.type === 'fell') fell.push(event.massKg);
    expect(fell.length).toBeGreaterThan(1);
    expect(room.run(40).filter((event) => event.type === 'fell'), 'it has stopped').toEqual([]);
    expect(weakest(room.roof)).toBeGreaterThanOrEqual(1);
    const loose = [...room.bench.bodies.all.values()].reduce((sum, body) => sum + kgOfBody(body), 0);
    const freed = room.bench.heard.reduce((sum, event) => sum + (event.type === 'freed' ? event.massKg : 0), 0);
    expect(loose, 'claim 2: and all that came down lies there').toBeCloseTo(freed, 3);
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
      const room = openRoom(hillOf(layer, drift(1, layer === 'shale' ? 2 : 4)), feet as unknown as Vec3);
      room.bench.opened.push([30, 0.5, 12]);
      const heard = room.run(30);
      expect(heard.some((event) => event.type === 'fell'), layer).toBe(true);
      expect(dig(room), layer).toBeLessThan(5000);
      expect(room.bench.bodies.all.size).toBe(0);
    }
  });
  it('and what falls on the player lands as rubble that hands can clear', () => {
    const room = openRoom(hillOf('limestone', drift(1, 4)), [30, -1, 12]);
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
      const room = openRoom(hillOf('shale', drift(1, 4)), [27.5, -1, 12]);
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
      const room = openRoom(hillOf('shale', drift(1, 2)), [27.5, -1, 12]);
      room.roof.setProp(set(1, 30, 2, wood));
      return room.roof.props.get(1)!.load01;
    };
    expect(load('larch')).toBeGreaterThan(load('oak'));
  });
  it('that does not reach the roof, or is too long for it, is refused in words', () => {
    const room = openRoom(hillOf('shale', drift(1, 2)), [30, -1, 12]);
    room.roof.setProp({ ...set(1, 30, 2), heightM: 1.5 });
    room.roof.setProp({ ...set(2, 30, 2), heightM: 2.5 });
    expect(room.bench.heard).toMatchObject([{ type: 'refused' }, { type: 'refused' }]);
    expect(room.roof.props.size).toBe(0);
  });
});
