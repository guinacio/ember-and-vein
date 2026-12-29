/** The physical claims of docs/03 §11 about falls: claims 7 and 12, and the timber of §5.4. */
import { describe, expect, it } from 'vitest';
import { ROCK, type RockEvent, type Vec3 } from '../src/contracts/rock';
import { kgOfBody } from '../src/rock/bodies';
import { THE_HILL } from '../src/rock/hill';
import { blow } from '../src/rock/work';
import { EDGES } from './helpers/rockBench';
import { drift, hillOf, NICHE, openRoom, set, shortDrift, weakest, type Room } from './helpers/rockRooms';

describe('claim 7: a fall', () => {
  it('stops at an arch: each bed that goes is narrower, and then it stands', () => {
    const room = openRoom(hillOf('shale', [shortDrift(1, 1.8), NICHE]), [26, -1, 12]);
    room.bench.opened.push([29, 0.5, 12]);
    const fell: number[] = [];
    // Each bed talks for its twenty seconds before it goes: after forty without a fall it is over.
    let quietS = 0;
    for (let s = 0; s < 600 && quietS < 40; s += 10) {
      const now = room.run(10).flatMap((event) => (event.type === 'fell' ? [event.massKg] : []));
      quietS = now.length ? 0 : quietS + 10;
      fell.push(...now);
    }
    expect(fell.length).toBeGreaterThan(1);
    expect(quietS, 'it has stopped').toBe(40);
    expect(weakest(room.roof)).toBeGreaterThanOrEqual(1);
    const loose = [...room.bench.bodies.all.values()].reduce((sum, body) => sum + kgOfBody(body), 0);
    const freed = room.bench.heard.reduce((sum, event) => sum + (event.type === 'freed' ? event.massKg : 0), 0);
    expect(loose, 'claim 2: and all that came down lies there').toBeCloseTo(freed, 3);
    let top = 1;
    while (room.bench.mass.isOpen([29, top + 0.05, 12])) top += 0.1;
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
      const room = openRoom(hillOf(layer, [shortDrift(1, layer === 'shale' ? 2 : 4), NICHE]), feet as unknown as Vec3);
      room.bench.opened.push([29, 0.5, 12]);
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

describe('what hits the player', () => {
  const played = (room: Room, seconds: number) => {
    const heard = room.run(seconds), kinds = new Set(heard.map((event) => event.type));
    return { heard, said: kinds.has('roof') || kinds.has('fell'), came: kinds.has('freed') };
  };
  /** The feet are in a pit in the bog cut, `deepM` down, beside a bank that is undercut to `underM` over them. */
  const pit = (deepM: number, underM: number): Room => {
    const room = openRoom({ ...THE_HILL, props: [], openings: [{ min: [5, -deepM, 11.2], max: [6, 0, 12.4] }, { min: [4.3, -deepM, 11.2], max: [5.01, underM - deepM, 12.4] }] }, [5.2, -deepM, 11.8]);
    room.bench.opened.push([5, -deepM / 2, 11.8]);
    return room;
  };
  it('is no clod on the boots: the bank of a pit in the bog comes down as earth, without a word of a roof', () => {
    for (const [deepM, underM] of [[0.4, 0.21], [0.7, 0.34], [0.75, 0.2]] as const) {
      const { said, came } = played(pit(deepM, underM), 30);
      expect(said, `a bank ${deepM} m high is no roof`).toBe(false);
      expect(came, `a bank ${deepM} m high comes down`).toBe(true);
    }
  });
  it('nor a ledge too low to stand under, though it weighs more than the player', () => {
    const room = openRoom(hillOf('limestone', [drift(1, 0.6), { min: [28.6, -1, 12.2], max: [31.4, -0.2, 14.8] }]), [30, -1, 12]);
    room.bench.opened.push([30, -0.4, 13.5]);
    const { heard, said } = played(room, 30);
    expect(heard.reduce((sum, event) => sum + (event.type === 'freed' ? event.massKg : 0), 0)).toBeGreaterThan(185);
    expect(said).toBe(false);
  });
  it('is a roof over the head, also of somebody who crouches under a low one', () => {
    for (const [height, heightM] of [[2, 1.75], [1.4, 1.2]] as const) {
      const room = openRoom(hillOf('shale', { min: [27, 1 - height, 11], max: [33, 1, 13] }), [30, 1 - height, 12]);
      room.bench.player.heightM = heightM;
      room.bench.opened.push([30, 0.5, 12]);
      expect(played(room, 25).heard, `${height} m high`).toContainEqual(expect.objectContaining({ type: 'fell', hitPlayer: true }));
    }
  });
});

describe('while the player rests elsewhere', () => {
  it('what comes down hits nobody, lands as blocks, and lies still when they come back', () => {
    for (const [layer, widthM] of [['shale', 1.2], ['shale', 1.6], ['shale', 2], ['limestone', 2.8], ['limestone', 4]] as const) {
      // Their last place is still the one under the roof: the hours pass before the game says where they are now.
      const room = openRoom(hillOf(layer, shortDrift(1, widthM)), [29, -1, 12]);
      room.bench.opened.push([29, 0.5, 12]);
      room.run(2);
      const from = room.bench.heard.length;
      room.roof.advance(9);
      const fell = room.bench.heard.slice(from).filter((event) => event.type === 'fell');
      expect(fell.length, `${layer} ${widthM} m`).toBeGreaterThan(0);
      expect(fell.filter((event) => event.hitPlayer)).toEqual([]);
      const bodies = [...room.bench.bodies.all.values()], kg = (which: typeof bodies) => which.reduce((sum, body) => sum + kgOfBody(body), 0);
      expect(kg(bodies.filter((body) => body.block)) / kg(bodies)).toBeGreaterThan(0.9);
      expect(bodies.filter((body) => !body.resting)).toEqual([]);
    }
  }, 90_000);
  it('a timbered room whose sets were knocked out comes to rest within the one command, and every gram is there', () => {
    const room = openRoom(hillOf('limestone', { min: [28, -1, 10.6], max: [32, 1, 13.4] }), [30, -1, 12]), { bench, roof } = room;
    const sets = [28.4, 29.2, 30, 30.8, 31.6].map((x, i) => set(i + 1, x, 2.8, 'oak'));
    for (const one of sets) roof.setProp(one);
    room.run(10);
    expect(bench.heard.filter((event) => event.type === 'fell')).toEqual([]);
    for (const { id } of sets) roof.knock(id);
    roof.advance(9);
    expect(bench.bodies.all.size).toBeGreaterThan(10);
    expect([...bench.bodies.all.values()].filter((body) => !body.resting)).toEqual([]);
    expect(bench.bodies.step(ROCK.dt)).toEqual([]);
    const freed = bench.heard.reduce((sum, event) => sum + (event.type === 'freed' ? event.massKg : 0), 0);
    expect([...bench.bodies.all.values()].reduce((sum, body) => sum + kgOfBody(body), 0)).toBeCloseTo(freed, 6);
  });
  it('a prop that bears too much is gone by the morning, and nothing it held still hangs', () => {
    const room = openRoom(hillOf('shale', { min: [29, -1, 10], max: [31, 1, 14] }), [30, -1, 10.5]);
    room.bench.opened.push([30, 0.5, 12]);
    room.roof.setProp({ ...set(1, 30, 0), kind: 'prop', thicknessM: 0.07 });
    room.run(1);
    expect(room.roof.props.get(1)!.load01).toBeGreaterThan(1);
    room.roof.advance(10);
    expect(room.bench.heard.filter((event) => event.type === 'propBroke')).toHaveLength(1);
    expect(room.roof.props.size).toBe(0);
    expect(weakest(room.roof)).toBeGreaterThanOrEqual(1);
    expect(room.run(40).filter((event) => event.type === 'fell')).toEqual([]);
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
