/** When it goes wrong in the mine: the roof comes down, the air runs out, a pit is too deep. The rock's word is given by the test. */
import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NewItem, Where } from '../src/contracts/item';
import type { Happening, JourneySave } from '../src/contracts/journey';
import type { RockEvent } from '../src/contracts/rock';
import { SITE } from '../src/contracts/site';
import type { Activity } from '../src/core/areas/area';
import type { NearRock, RockClient, RockListener } from '../src/core/rockClient';
import { TOO_WIDE, UNDER_IT, dugOut } from './helpers/dugOut';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 60_000 });
const { rock, scenes, told } = vi.hoisted(() => ({
  rock: { listeners: [] as RockListener[], air: null as NearRock['air'] | null },
  scenes: { mine: null as THREE.Scene | null },
  /** What the ledger was told. */
  told: [] as Happening[],
}));
vi.mock('../src/core/journey', async (actual) => {
  const real = await actual<typeof import('../src/core/journey')>();
  return {
    ...real,
    createJourneyArea: (...args: Parameters<typeof real.createJourneyArea>) => {
      const area = real.createJourneyArea(...args);
      return { ...area, happened: (what: Happening) => void (told.push(what), area.happened(what)) };
    },
  };
});
vi.mock('../src/world/mine', async (actual) => {
  const real = await actual<typeof import('../src/world/mine')>();
  return { ...real, createMineScene: () => (scenes.mine = real.createMineScene()) };
});
vi.mock('../src/core/rockClient', async (actual) => {
  const real = await actual<typeof import('../src/core/rockClient')>();
  return {
    ...real,
    createRockClient: (...args: Parameters<typeof real.createRockClient>): RockClient => {
      const client = real.createRockClient(...args);
      return {
        ...client,
        near: () => (rock.air ? { ...client.near(), air: rock.air } : client.near()),
        subscribe(listener) {
          rock.listeners.push(listener);
          return client.subscribe(listener);
        },
      };
    },
  };
});
const says = (event: object) => rock.listeners.forEach((listener) => listener.event?.({ tick: 1, ...event } as RockEvent));

let rig: JourneyRig;
const open = (saved: JourneySave | null = null) => {
  rock.listeners = [];
  rock.air = null;
  rig = openJourney({ saved });
};
afterEach(() => rig.close());
const items = () => rig.journey.items;
const thing = (name: string) => items().all().find((item) => item.kind === 'thing' && item.thing === name)!;
const pick = () => items().all().find((item) => item.kind === 'piece' && item.name === 'Pick')!;
const give = (item: NewItem) => {
  const done = items().add(item, 'gift');
  if (!done.ok) throw new Error(done.why);
  return done.id;
};
const floor = (where: Where) => where as Extract<Where, { at: 'floor' }>;
const toFace = () => {
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [19.4, 5.2]] as const) rig.walkTo(x, z);
};
const FALL = { type: 'fell', at: [19.6, 2, 5.2], massKg: 400, hitPlayer: true };

describe('a roof that falls on the player', () => {
  it('wakes them at the mouth next morning with the pick in hand, and the rest under the rock', () => {
    open();
    const hammer = give({ kind: 'thing', thing: 'hammer', where: { at: 'belt', slot: 0 } });
    const basket = give({ kind: 'thing', thing: 'basket', where: { at: 'back' } });
    const ore = give({ kind: 'heap', stuff: 'hematite', massKg: 12, where: { at: 'basket' } });
    rig.use(`item:${thing('lamp').id}`);
    rig.use(`item:${pick().id}`);
    toFace();
    says(FALL);
    rig.frame(2);
    expect(rig.state().black).toBe(true);
    const { x } = rig.player;
    rig.hold('KeyW');
    rig.seconds(1);
    rig.hold();
    expect(rig.player.x, 'nobody walks in the dark of it').toBeCloseTo(x, 6);
    rig.seconds(4);
    expect(rig.state()).toMatchObject({ place: 'smithy', black: false });
    expect(rig.player.x).toBeLessThan(SITE.adit.line[0][0] + 0.5);
    expect(rig.journey.hoursNow() % 24).toBeCloseTo(6, 1);
    expect(rig.journey.hoursNow()).toBeGreaterThan(24);
    expect(items().inHands()?.id).toBe(pick().id);
    for (const id of [hammer, basket]) {
      const { where } = items().get(id)!;
      expect(where).toMatchObject({ at: 'floor', place: 'mine' });
      expect(Math.hypot(floor(where).pose.x - 19.6, floor(where).pose.z - 5.2)).toBeLessThan(0.5);
    }
    expect(items().get(ore)!.where, 'still in the basket').toEqual({ at: 'basket' });
    expect(rig.state().lamp, 'and light to go and dig them out by').toMatchObject({ carried: true });
    expect(rig.said.join(' ')).toContain('under the rock');
  });

  it('leaves a pick with someone who held another tool and had laid the pick down there', () => {
    open();
    toFace();
    items().move(pick().id, { at: 'floor', place: 'mine', pose: { x: 18.4, y: 0, z: 5.2, yaw: 0 } });
    items().move(thing('sledge').id, { at: 'hands' });
    says(FALL);
    rig.seconds(5);
    expect(items().inHands()?.id).toBe(pick().id);
    expect(thing('sledge').where).toMatchObject({ at: 'floor', place: 'mine' });
  });

  it('takes the hands from whatever work has them: nobody walks out in the black, and nothing is left where it cannot be reached', () => {
    open();
    const hammer = give({ kind: 'thing', thing: 'hammer', where: { at: 'belt', slot: 0 } });
    toFace();
    // As the barrow does: the work has begun, and the player walks on with it.
    let over = 0;
    const pushing: Activity = {
      id: 'barrow', view: null, rooted: () => false, begin() {}, end: () => void over++, release() {}, step() {}, pose() {},
      hud: () => ({ prompt: null, reticle: 'idle', charge01: null }),
    };
    rig.walkTo(15.5, 5.2);
    expect(rig.journey.runner.begin(pushing)).toBe(true);
    Object.assign(rig.player, { yaw: Math.atan2(-(12.6 - 15.5), -(7 - 5.2)), pitch: 0 });
    rig.hold('KeyW');
    says({ ...FALL, at: [15.5, 2, 5.2] });
    rig.seconds(2);
    rig.hold();
    expect(rig.state(), 'still under it').toMatchObject({ place: 'mine', black: true });
    expect(over, 'the barrow is let go, once').toBe(1);
    rig.seconds(3);
    expect(rig.state()).toMatchObject({ place: 'smithy', black: false, work: null });
    expect(rig.said).not.toContain('You are in the middle of something.');
    expect(items().get(hammer)!.where).toMatchObject({ at: 'floor', place: 'mine' });
  });

  it('is only a fright when it misses', () => {
    open();
    toFace();
    says({ ...FALL, hitPlayer: false });
    rig.seconds(4);
    expect(rig.state()).toMatchObject({ place: 'mine', black: false });
    expect(rig.state().happened).toContain('roofFell');
  });
});

describe('bad air', () => {
  it('sinks the lamp first, then puts it out, and it lights again only where there is air', () => {
    open();
    rig.use(`item:${thing('lamp').id}`);
    toFace();
    rock.air = { oxygen: 18.5, smoke01: 0, draught: [0, 0, 0] };
    rig.seconds(1);
    expect(rig.state().happened).toContain('lampSank');
    rock.air = { oxygen: 15, smoke01: 0, draught: [0, 0, 0] };
    says({ type: 'air', what: 'lampOut' });
    rig.frame(2);
    expect(rig.state().lamp).toEqual({ carried: true, lit: false });
    rig.press('KeyL');
    rig.frame();
    expect(rig.said.at(-1)).toContain('will not light');
    rock.air = null;
    rig.frame(2);
    rig.press('KeyL');
    rig.frame(2);
    expect(rig.state().lamp).toEqual({ carried: true, lit: true });
  });

  describe('round a lamp that hangs', () => {
    const airOf = (oxygen: number) => void (rock.air = { oxygen, smoke01: 0, draught: [0, 0, 0] });
    /** What it gives now, once it has settled. */
    const light = () => {
      rig.seconds(1);
      return (scenes.mine!.getObjectByName('mine:lamp') as THREE.PointLight).intensity;
    };
    const lampNow = () => rig.state().lamp;
    const hung = (x: number) => {
      open();
      rig.use(`item:${thing('lamp').id}`);
      toFace();
      items().move(thing('lamp').id, { at: 'floor', place: 'mine', pose: { x, y: 1.2, z: 5.9, yaw: 0 } });
      expect(light()).toBeGreaterThan(3);
    };
    it('shows the air there and not where the player stands, who is told of theirs in words', () => {
      hung(16.4);
      airOf(14.5);
      says({ type: 'air', what: 'lampOut' });
      expect(light(), 'as it was').toBeGreaterThan(3);
      expect(lampNow()).toEqual({ carried: false, lit: true });
      expect(rig.said.at(-1)).toContain('No flame would burn here');
    });

    it('goes out beside the player, who is told, and stays out until it is lit again', () => {
      hung(18.8);
      airOf(17);
      expect(light(), 'sinks').toBeLessThan(2);
      airOf(14.5);
      says({ type: 'air', what: 'lampOut' });
      expect(light()).toBeCloseTo(0, 2);
      expect(rig.said.at(-1)).toContain('The lamp goes out');
      airOf(20.9);
      expect(light(), 'by itself it does not come back').toBeCloseTo(0, 2);
      rig.press('KeyL');
      rig.frame(2);
      expect(lampNow(), 'taken down dead').toEqual({ carried: true, lit: false });
      airOf(16);
      rig.press('KeyL');
      rig.frame(2);
      expect(rig.said.at(-1)).toContain('will not light');
      airOf(20.9);
      rig.press('KeyL');
      rig.frame(2);
      expect(lampNow()).toEqual({ carried: true, lit: true });
    });

    it('goes out when the player walks up to it with the air they were already told of', () => {
      hung(16.4);
      airOf(14.5);
      says({ type: 'air', what: 'lampOut' });
      rig.frame(2);
      rig.walkTo(17.2, 5.2);
      expect(light()).toBeCloseTo(0, 2);
      expect(lampNow()).toEqual({ carried: false, lit: false });
      expect(rig.said.at(-1)).toContain('The lamp goes out');
    });
  });

  it('wakes who faints at the mouth, with everything they carried', () => {
    open();
    rig.use(`item:${thing('lamp').id}`);
    items().move(thing('sledge').id, { at: 'hands' });
    toFace();
    says({ type: 'air', what: 'fainted' });
    rig.seconds(5);
    expect(rig.state().place).toBe('smithy');
    expect(items().inHands()?.id).toBe(thing('sledge').id);
    expect(rig.state().happened).toContain('fainted');
  });

  it('takes nothing from who fainted under a roof that comes down in the night: they were carried out before', async () => {
    open(await dugOut(UNDER_IT, TOO_WIDE));
    const hammer = give({ kind: 'thing', thing: 'hammer', where: { at: 'belt', slot: 0 } });
    const basket = give({ kind: 'thing', thing: 'basket', where: { at: 'back' } });
    const fell: boolean[] = [];
    rig.rock.subscribe({ event: (event) => void (event.type === 'fell' && fell.push(event.hitPlayer)) });
    says({ type: 'air', what: 'fainted' });
    rig.seconds(9);
    expect(fell.length, 'the roof did come down').toBeGreaterThan(0);
    expect(fell).not.toContain(true);
    expect(rig.state()).toMatchObject({ place: 'smithy', black: false });
    expect(rig.journey.hoursNow(), 'one night').toBeCloseTo(30, 1);
    expect(items().get(hammer)!.where.at).toBe('belt');
    expect(items().get(basket)!.where.at).toBe('back');
  });
});

describe('a Journey saved in the black', () => {
  /** Saved half a second into it, and opened again. */
  const again = async (change: (saved: JourneySave) => void = () => {}) => {
    rig.seconds(0.5);
    expect(rig.state().black).toBe(true);
    const saved = await rig.leaveAndSave();
    rig.close();
    change(saved);
    open(saved);
  };
  it('goes on with it: what was carried is still under the rock in the morning', async () => {
    open();
    const hammer = give({ kind: 'thing', thing: 'hammer', where: { at: 'belt', slot: 0 } });
    toFace();
    says(FALL);
    await again();
    expect(rig.state()).toMatchObject({ place: 'mine', black: true, work: 'lying' });
    rig.seconds(6);
    expect(rig.state()).toMatchObject({ place: 'smithy', black: false, work: null });
    expect(rig.journey.hoursNow()).toBeCloseTo(30, 1);
    expect(items().get(hammer)!.where).toMatchObject({ at: 'floor', place: 'mine' });
    expect(rig.said.join(' ')).toContain('under the rock');
    expect((await rig.leaveAndSave()).parts.mine, 'and is over then').toMatchObject({ data: { black: null } });
  });

  it('keeps the lamp dead that the air put out, and who fainted wakes at the mouth', async () => {
    open();
    rig.use(`item:${thing('lamp').id}`);
    toFace();
    says({ type: 'air', what: 'lampOut' });
    says({ type: 'air', what: 'fainted' });
    await again();
    expect(rig.state().lamp).toEqual({ carried: true, lit: false });
    rig.seconds(6);
    expect(rig.state()).toMatchObject({ place: 'smithy', black: false });
    expect(rig.said.join(' ')).toContain('Morning, at the mouth');
  });

  it('opens as it always did when it was saved before the mine kept anything', async () => {
    open();
    toFace();
    says(FALL);
    await again((saved) => void delete saved.parts.mine);
    rig.seconds(4);
    expect(rig.state()).toMatchObject({ place: 'mine', black: false, saves: true });
  });

  it('is left alone when its part cannot be read', async () => {
    open();
    toFace();
    says(FALL);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await again((saved) => void (saved.parts.mine = { version: 1, data: { black: { why: 3, under: null }, lampOut: false } }));
    expect(rig.state()).toMatchObject({ black: false, saves: false });
  });
});

describe('the way out', () => {
  const BAD = /No way out|too high to climb/;
  it.each(['with nothing but the lamp', 'with the pick in hand'])('is behind who pushes against the untouched face, %s: no advice, and Space passes no day', (how) => {
    open();
    rig.use(`item:${thing('lamp').id}`);
    if (how.includes('pick')) rig.use(`item:${pick().id}`);
    toFace();
    const hour = rig.journey.hoursNow();
    for (const [x, yaw] of [[19.4, -Math.PI / 2], [17, 0], [14.4, 0]] as const) {
      rig.walkTo(x, 5.2);
      Object.assign(rig.player, { yaw, pitch: 0 });
      rig.hold('KeyW');
      rig.seconds(6);
      rig.hold();
      expect(rig.said.filter((line) => BAD.test(line)), `at ${x}`).toEqual([]);
      rig.press('Space');
      rig.seconds(1);
      expect(rig.state()).toMatchObject({ place: 'mine', black: false });
    }
    expect(rig.journey.hoursNow() - hour).toBeLessThan(1);
  });

  it.each([['short', 20], ['long', 27]])('is closed by a fall: who has nothing to dig with in a %s drift is fetched', async (_name, end) => {
    open(end > 20 ? await dugOut([19, 0, 5.2], [[20, 0, 4.5], [end, 1.9, 5.9]]) : null);
    if (end === 20) toFace();
    for (const z of [4.4, 5.2, 6]) rig.rock.send({ type: 'put', stuff: 'rubble', massKg: 8000, at: [16.6, 0.1, z] });
    rig.seconds(1);
    Object.assign(rig.player, { yaw: 0, pitch: 0 });
    rig.hold('KeyW');
    rig.seconds(4);
    rig.hold();
    expect(rig.said.filter((line) => BAD.test(line)).at(-1)).toContain('No way out');
    rig.press('Space');
    rig.seconds(5);
    expect(rig.state()).toMatchObject({ place: 'smithy', black: false });
    expect(rig.journey.hoursNow()).toBeCloseTo(30, 1);
  });
});

describe('a pit', () => {
  /** A shaft in the middle of the bog, as deep as it goes, with the player at its foot. */
  const intoPit = () => {
    for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [5.5, 9.4], [5.5, 11.5]] as const) rig.walkTo(x, z);
    const edge = { hardnessHV: 250, toughness01: 0.8, radiusM: 0.001, angleRad: 0.7, widthM: 0.02, massKg: 2 };
    for (let y = -0.1; y > -1.2; y -= 0.2) for (let dx = -0.4; dx <= 0.41; dx += 0.2) for (let dz = -0.4; dz <= 0.41; dz += 0.2) {
      rig.rock.send({ type: 'blow', at: [5.5 + dx, y + 0.1, 11.5 + dz], dir: [0, -1, 0], energyJ: 100, edge });
    }
    rig.seconds(1);
    Object.assign(rig.player, { x: 5.5, y: -1.2, z: 11.5 });
    rig.frame(2);
  };
  it('can be climbed out of with Space, with full hands, and the game says so to who pushes at its side', () => {
    open();
    rig.use(`item:${pick().id}`);
    intoPit();
    expect(rig.player.y).toBeLessThan(-0.9);
    rig.player.yaw = Math.PI;
    rig.player.pitch = 0;
    rig.hold('KeyW');
    rig.seconds(2);
    expect(rig.player.y, 'too high to walk up').toBeLessThan(-0.9);
    expect(rig.said).toContain('Space — climb up');
    const eyeY = rig.host.cameraRig.camera.position.y;
    rig.hold();
    rig.press('Space');
    rig.frame();
    expect(rig.player.y).toBeCloseTo(0, 6);
    expect(rig.host.cameraRig.camera.position.y - eyeY, 'the eye rises with the body and does not jump').toBeLessThan(0.7);
    expect(items().inHands()?.id).toBe(pick().id);
    rig.frame(2);
    for (const [x, z] of [[7, 12.4], [7, 9]] as const) expect(rig.walkTo(x, z)).toBe(true);
  });
  it('is known for one in the bog too, where the yard is the way out', () => {
    open();
    intoPit();
    // Walking backwards into its side: nothing to climb is before them.
    Object.assign(rig.player, { yaw: 0, pitch: 0 });
    rig.hold('KeyS');
    rig.seconds(5);
    expect(rig.said).toContain('It can be climbed where the side is lowest. Space — climb.');
  });
});

it('rock that parts is written down as it went: along the crack, through the block beside it, or across the grain', () => {
  open();
  toFace();
  told.length = 0;
  const split = { type: 'split', at: [20.2, 1.4, 5.2], normal: [0, 1, 0], holes: [], clean: true };
  says({ ...split, plane: 'bed', beside: false });
  says({ ...split, plane: 'bed', beside: true });
  says({ ...split, plane: 'broken', beside: false, clean: false });
  expect(told.flatMap((what) => (what.type === 'split' ? [what.plane] : []))).toEqual(['along', 'beside', 'across']);
});

describe('a wedge in the rock', () => {
  const quality = { hardnessHV: 200, toughness01: 0.8, fit01: 1, c: 0.1, s: 0.02, p: 0.1, slag: 2 };
  const edge = { hardnessHV: 650, toughness01: 0.8, radiusM: 0.0005, angleRad: 1.2, widthM: 0.03, massKg: 2 };
  const holes = () => rig.rock.near().holes;

  it('comes back as it was, once and with a word, when a blow takes the rock its hole was in', () => {
    open();
    toFace();
    const at = [20.2, 1.5, 5.1] as const, dir = [1, 0, 0] as const;
    for (let i = 0; i < 200 && !(holes()[0]?.depthM! > 0.13); i++) {
      rig.rock.send({ type: 'drill', hole: holes()[0]?.id ?? null, at, dir, energyJ: 45, turnRad: 0.4, edge, wet: true });
      rig.frame();
    }
    const { id } = holes()[0]!;
    rig.rock.send({ type: 'setWedge', hole: id, edge });
    const wedge = give({ kind: 'part', part: 'wedge', count: 1, quality, where: { at: 'away', why: `wedge:${id}` } });
    rig.frame(3);
    expect(items().get(wedge)!.where.at).toBe('away');
    for (let i = 0; i < 40 && holes().length; i++) {
      rig.rock.send({ type: 'blow', at: [at[0] + 0.02 * i, at[1], at[2]], dir, energyJ: 2500, edge });
      rig.frame(2);
    }
    expect(items().get(wedge)).toMatchObject({ kind: 'part', part: 'wedge', count: 1, where: { at: 'floor', place: 'mine' } });
    expect(rig.said.filter((line) => line.includes('went with the rock'))).toEqual(['Your drill hole went with the rock it was in. The wedge lies at its foot.']);
    rig.standAt(`item:${wedge}`);
    rig.press('KeyE');
    rig.frame();
    expect(items().inHands()?.id).toBe(wedge);
  });

  it('that broke lies before its hole, and one set by hand is not dropped before the rock has it', () => {
    open();
    const wedge = give({ kind: 'part', part: 'wedge', count: 1, quality, where: { at: 'away', why: 'wedge:41' } });
    toFace();
    const hole = { id: 41, at: [20.1, 1.3, 5.2] as const, dir: [1, 0, 0] as const, depthM: 0.1, radiusM: 0.014, wedge: { load01: 0.4, bentRad: 0 } };
    const tells = (seen: object[]) => rock.listeners.forEach((listener) => listener.changed?.({
      tick: 1, handled: 1e6, chunks: [], opens: [], dropped: [], bodies: [], holes: seen, props: [], fires: [], dust: [], drips: [], air: { oxygen: 20.9, smoke01: 0, draught: [0, 0, 0] }, needleYaw: 0,
    } as never));
    tells([hole]);
    tells([]);
    expect(items().get(wedge)!.where.at, 'out of the rock\'s sight it still stands').toBe('away');
    tells([{ ...hole, wedge: null }]);
    expect(items().get(wedge)!.where).toMatchObject({ at: 'floor', place: 'mine', pose: { x: 20.1, z: 5.2 } });
  });
});
