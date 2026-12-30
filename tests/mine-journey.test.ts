/** The mine played without a browser (`journeyRig.ts`): the lamp, the tools and their digits, loads, falls and ways out. */
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeapItem, NewItem, PieceItem, Where } from '../src/contracts/item';
import type { Happening } from '../src/contracts/journey';
import type { RockCommand, Vec3 } from '../src/contracts/rock';
import { SITE } from '../src/contracts/site';
import { STUFF } from '../src/contracts/stuff';
import type { AreaHost } from '../src/core/areas/area';
import { createMine } from '../src/core/mine';
import { endOf } from '../src/core/mine/grips';
import { GROUND_IDS } from '../src/render/rock/grounds';
import { IN_HAND } from '../src/world/mine';
import { wedgeOutM } from '../src/world/mine/fittings';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { make, STEEL } from './helpers/madePieces';
import * as workshop from './helpers/workshop';

vi.setConfig({ testTimeout: 60_000 });
/** Everything the ledger was told, whole, and what the areas are lent. */
const { told, lent } = vi.hoisted(() => ({ told: [] as Happening[], lent: {} as { host: AreaHost } }));
vi.mock('../src/core/journey', async (actual) => {
  const real = await actual<typeof import('../src/core/journey')>();
  return {
    ...real,
    createJourneyArea: (...args: Parameters<typeof real.createJourneyArea>) => {
      const area = real.createJourneyArea(...args);
      lent.host = args[0];
      told.length = 0;
      return { ...area, happened: (what: Happening) => void (told.push(what), area.happened(what)) };
    },
  };
});
let rig: JourneyRig;
const open = (options?: Parameters<typeof openJourney>[0]) => (rig = openJourney(options));
afterEach(() => rig.close());

const items = () => rig.journey.items;
const thing = (name: string) => items().all().find((item) => item.kind === 'thing' && item.thing === name)!;
const pick = () => items().all().find((item) => item.kind === 'piece' && item.name === 'Pick')!;
const lamp = () => rig.state().lamp as { carried: boolean; lit: boolean };
const give = (item: NewItem) => {
  const done = items().add(item, 'gift');
  if (!done.ok) throw new Error(done.why);
  return done.id;
};
const kg = () => items().all().reduce((sum, item) => sum + items().massKg(item), 0);
const owed = () => {
  const { in: came, out } = items().ledger();
  const sum = (by: object) => Object.values(by).reduce((a: number, b: number) => a + b, 0);
  return sum(came) - sum(out);
};
/** Before the bare face of the old adit, looking at it. */
const toFace = () => {
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [19.4, 5.2]] as const) expect(rig.walkTo(x, z), `to ${x}, ${z}`).toBe(true);
  rig.lookAt(21, 1.3, 5.2);
  rig.frame(2);
};
const at = (where: Where) => where as Extract<Where, { at: 'floor' }>;
/** Commands sent to the rock from now on. */
const watch = () => {
  const send = vi.spyOn(rig.rock, 'send');
  return () => send.mock.calls.map(([command]) => command as RockCommand);
};
describe('the lamp', () => {
  it('goes to the other hand when it is picked up, and leaves the hands free for a tool', () => {
    open();
    rig.use(`item:${thing('lamp').id}`);
    expect(items().inHands()).toBeNull();
    expect(lamp()).toEqual({ carried: true, lit: true });
    rig.use(`item:${pick().id}`);
    expect(items().inHands()?.id).toBe(pick().id);
  });

  it('is taken off its nail on the way out, with the pick in the hand', () => {
    open();
    items().move(pick().id, { at: 'hands' });
    rig.standAt(`item:${thing('lamp').id}`);
    expect(rig.hud.setPrompt).toContain('E — take the lamp in the other hand');
    rig.press('KeyE');
    rig.frame(2);
    expect(lamp()).toEqual({ carried: true, lit: true });
    expect(items().inHands()?.id).toBe(pick().id);
    // The basket goes on the back, and a second one does not.
    const basket = thing('basket');
    rig.standAt(`item:${basket.id}`);
    expect(rig.hud.setPrompt).toContain('E — take the basket on your back');
    rig.press('KeyE');
    rig.frame(2);
    expect(thing('basket').where.at).toBe('back');
    expect(items().inHands()?.id).toBe(pick().id);
  });

  it('hangs on the rock with L, lights it from there, and is taken back', async () => {
    open();
    rig.use(`item:${thing('lamp').id}`);
    toFace();
    rig.press('KeyL');
    rig.frame(2);
    const { where } = thing('lamp');
    expect(where).toMatchObject({ at: 'floor', place: 'mine' });
    expect(at(where).pose.y, 'on the wall, not on the ground').toBeGreaterThan(0.5);
    expect(lamp()).toEqual({ carried: false, lit: true });
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    expect(lamp(), 'it hangs there after a reload').toEqual({ carried: false, lit: true });
    rig.press('KeyL');
    rig.frame(2);
    expect(lamp().carried).toBe(true);
  });

  it('is taken back by a tap of L however long the finger rests on it, and hung again only by the next', () => {
    open();
    rig.use(`item:${thing('lamp').id}`);
    toFace();
    for (const frames of [1, 2, 3, 4]) {
      rig.press('KeyL', frames);
      rig.frame(2);
      expect(lamp().carried, `hung by a tap of ${frames} frames`).toBe(false);
      rig.press('KeyL', frames);
      rig.frame(2);
      expect(lamp().carried, `taken back by a tap of ${frames} frames`).toBe(true);
    }
  });

  it('held out with L is not hung', () => {
    open();
    rig.use(`item:${thing('lamp').id}`);
    toFace();
    rig.hold('KeyL');
    rig.seconds(0.6);
    rig.hold();
    rig.frame(2);
    expect(lamp().carried).toBe(true);
  });

  describe('out of doors at night', () => {
    const atNight = async () => {
      open();
      const saved = await rig.leaveAndSave();
      rig.close();
      open({ saved: { ...saved, atH: 21, ...(saved.rockAtH === undefined ? {} : { rockAtH: 21 }) } });
    };
    const light = () => (lent.host.scenes.smithy.getObjectByName('mine:lamp') as THREE.PointLight).intensity;
    it('burns on the ground of the bog, and at the bottom of a pit in it, where it was stood', async () => {
      await atNight();
      rig.use(`item:${thing('lamp').id}`);
      for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [5.5, 9.4], [5.5, 11.5]] as const) rig.walkTo(x, z);
      const stand = () => {
        rig.lookAt(rig.player.x + 0.3, rig.player.y, rig.player.z + 0.4);
        rig.press('KeyL');
        rig.seconds(0.5);
        expect(lamp()).toEqual({ carried: false, lit: true });
        expect(light()).toBeGreaterThan(2);
        return at(thing('lamp').where).pose;
      };
      expect(stand().y).toBeCloseTo(0, 1);
      rig.press('KeyL');
      rig.frame(2);
      const edge = { hardnessHV: 250, toughness01: 0.8, radiusM: 0.001, angleRad: 0.7, widthM: 0.02, massKg: 2 };
      for (let y = -0.1; y > -1.2; y -= 0.2) for (let dx = -0.4; dx <= 0.41; dx += 0.2) for (let dz = -0.4; dz <= 0.41; dz += 0.2) {
        rig.rock.send({ type: 'blow', at: [5.5 + dx, y + 0.1, 11.5 + dz], dir: [0, -1, 0], energyJ: 100, edge });
      }
      rig.seconds(1);
      Object.assign(rig.player, { x: 5.5, y: -1.2, z: 11.5 });
      rig.frame(2);
      expect(rig.player.y).toBeLessThan(-0.9);
      expect(stand().y).toBeLessThan(0.1);
      items().move(thing('lamp').id, { at: 'floor', place: 'smithy', pose: { x: 5.7, y: -1.2, z: 11.5, yaw: 0 } });
      rig.frame(2);
      expect(lamp().lit, 'right down on its floor').toBe(true);
    });
    it('is dark on the smithy\'s floor until somebody has taken it along', async () => {
      await atNight();
      rig.seconds(0.5);
      expect(lamp()).toEqual({ carried: false, lit: false });
      expect(light()).toBeCloseTo(0, 3);
    });
  });

  it('is missed at the mouth by one who left it behind, once', () => {
    open();
    toFace();
    expect(rig.said.filter((text) => text.includes('The lamp is not with you'))).toEqual(['It is black in there. The lamp is not with you: it hangs in the smithy, on the wall by the door.']);
  });
});

it('the compass needle points north whichever way the player faces, and its ends can be told apart', () => {
  open();
  const id = give({ kind: 'thing', thing: 'compass', where: { at: 'hands' } });
  const compass = lent.host.look(items().get(id)!), needle = compass.getObjectByName('needle')!;
  const off = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  for (const pitch of [0, -0.3]) for (const yaw of [0, 1.57, -1.57, 2.5]) {
    Object.assign(rig.player, { yaw, pitch });
    rig.frame(2);
    const north = new THREE.Vector3(0, 0, -1).transformDirection(needle.matrixWorld);
    expect(off(Math.atan2(-north.x, -north.z) - rig.rock.near().needleYaw), `facing ${yaw}, looking down ${-pitch}`).toBeLessThan(0.05);
  }
  const ends = needle.children.map((end) => ({ z: new THREE.Box3().setFromObject(end.clone()).getCenter(new THREE.Vector3()).z, colour: ((end as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex() }));
  expect(new Set(ends.map(({ colour }) => colour)).size, 'two ends, two colours').toBe(2);
});

describe('the digits', () => {
  it('change the tool in the hands for one on the belt, and a long one is laid down and found again', () => {
    open();
    const hammer = give({ kind: 'thing', thing: 'hammer', where: { at: 'belt', slot: 1 } });
    rig.use(`item:${pick().id}`);
    rig.press('Digit2');
    expect(items().inHands()?.id).toBe(hammer);
    expect(pick().where.at).toBe('floor');
    rig.press('Digit1');
    expect(items().inHands()?.id).toBe(pick().id);
    expect(items().get(hammer)!.where.at).toBe('belt');
  });

  it('say what is missing and what is at hand', () => {
    open();
    rig.use(`item:${pick().id}`);
    rig.press('Digit3');
    expect(rig.said.at(-1)).toBe('You have no drill with you. At hand: 1 pick, 2 hammer.');
    expect(items().inHands()?.id, 'and leave the hands as they are').toBe(pick().id);
  });

  it('say that a pick without its handle is no pick, whoever carries its head', () => {
    open();
    items().change(pick().id, { handle: undefined }, 'lost');
    rig.use(`item:${pick().id}`);
    // In the yard, with no sledge at hand that would do for a pick.
    Object.assign(rig.player, { x: 1.4, z: 6 });
    rig.frame(2);
    rig.press('Digit1');
    expect(rig.said.at(-1)).toMatch(/^The pick is no use without its handle\./);
  });

  it('do not reach through rock', () => {
    open();
    rig.use(`item:${pick().id}`);
    toFace();
    const sledge = thing('sledge');
    items().move(sledge.id, { at: 'floor', place: 'mine', pose: { x: 21.4, y: 0, z: 5.2, yaw: 0 } });
    rig.press('Digit1');
    expect(items().get(sledge.id)!.where.at, 'behind the bare face').toBe('floor');
    rig.press('Digit3');
    expect(rig.said.at(-1)).toBe('You have no drill with you. At hand: 1 pick.');
    items().move(sledge.id, { at: 'floor', place: 'mine', pose: { x: 18.6, y: 0, z: 5.2, yaw: 0 } });
    rig.press('Digit1');
    expect(items().inHands()?.id, 'on the open floor behind the player').toBe(sledge.id);
  });

  it('do not drop a load of ore for a tool', () => {
    open();
    give({ kind: 'heap', stuff: 'hematite', massKg: 20, where: { at: 'hands' } });
    rig.press('Digit1');
    expect(items().inHands()?.kind).toBe('heap');
    expect(rig.said.at(-1)).toContain('Set down');
  });
});

describe('the barrow and the mine', () => {
  it('take no key from each other: not on the way in, and not when the hands are free again', () => {
    rig = workshop.open();
    rig.use(`item:${thing('lamp').id}`);
    workshop.toYard();
    workshop.raise('barrow');
    const hammer = give({ kind: 'thing', thing: 'hammer', where: { at: 'belt', slot: 0 } });
    give({ kind: 'thing', thing: 'basket', where: { at: 'back' } });
    give({ kind: 'heap', stuff: 'charcoal', massKg: 5, where: { at: 'basket' } });
    items().move(pick().id, { at: 'barrow' });
    rig.use('barrow');
    workshop.toMine();
    expect(rig.state()).toMatchObject({ place: 'mine', work: 'barrow' });
    const where = () => items().all().map((item) => ({ id: item.id, where: { ...item.where } }));
    const before = where(), { atH } = rig.state(), said = rig.said.length;
    for (const key of ['Digit1', 'Digit2', 'KeyL', 'Space', 'KeyB', 'KeyV']) {
      rig.press(key);
      rig.frame(2);
      expect(where(), key).toEqual(before);
      expect(rig.state(), key).toMatchObject({ work: 'barrow', lamp: { carried: true, lit: true } });
    }
    expect(rig.said.length).toBe(said);
    expect(rig.state().atH as number - (atH as number), 'no night has passed').toBeLessThan(0.5);

    rig.press('KeyE');
    expect(rig.state().work).toBeNull();
    rig.press('Digit2');
    expect(items().inHands()?.id).toBe(hammer);
    rig.press('KeyB');
    expect(items().get(hammer)!.where).toEqual({ at: 'belt', slot: 0 });
    rig.press('KeyV');
    expect(items().inHands()).toMatchObject({ kind: 'heap', stuff: 'charcoal' });
    rig.press('KeyV');
    expect(items().inHands()).toBeNull();
    // The lamp hangs on the rock ahead, and the barrow stays where it is.
    const { barrow } = workshop.workshop();
    const stood = { ...barrow! };
    Object.assign(rig.player, { x: 19.4, z: 5.2 });
    rig.lookAt(21, 1.3, 5.2);
    rig.press('KeyL');
    rig.frame(2);
    expect(lamp()).toEqual({ carried: false, lit: true });
    expect(workshop.workshop().barrow).toEqual(stood);
  });
});

describe('drilling and wedging', () => {
  /** A drill, a hammer and wedges, as the forge would have made them. */
  const equip = (hammer = true) => {
    const steel = make({ name: 'Drill', lengthM: 0.3, outline: [[0, 0.024, 0.024], [0.8, 0.022, 0.022], [1, 0.022, 0.002]], iron: STEEL, hv: 600 });
    const drill = give({ ...steel, where: { at: 'belt', slot: 0 } });
    if (hammer) give({ kind: 'thing', thing: 'hammer', where: { at: 'belt', slot: 1 } });
    const quality = { hardnessHV: 200, toughness01: 0.8, fit01: 1, c: 0.1, s: 0.02, p: 0.1, slag: 2 };
    const wedges = give({ kind: 'part', part: 'wedge', count: 2, quality, where: { at: 'belt', slot: 2 } });
    return { drill, wedges };
  };
  /** The wheel, for one frame. */
  const turn = (notches: number) => {
    const { input } = rig.host;
    vi.spyOn(input, 'wheelDelta').mockReturnValueOnce(notches);
    rig.frame();
  };
  interface Hole { id: number; at: number[]; depthM: number; wedge: { load01: number } | null }
  const holes = () => rig.state().holes as Hole[];

  it('bores two holes, wedges them until the bed parts, and levers the block out with the bar', () => {
    open();
    const { drill, wedges } = equip();
    rig.use(`item:${thing('lamp').id}`);
    toFace();
    rig.press('Digit3');
    expect(items().inHands()?.id).toBe(drill);
    const at = [[20.2, 1.65, 4.98], [20.2, 1.65, 5.16]] as const;
    let blows = 0, written = 0;
    const deaf = items().subscribe(({ item }) => void (written += Number(item.id === drill)));
    for (const [x, y, z] of at) {
      const before = holes().length;
      rig.lookAt(x, y, z);
      rig.frame(2);
      for (let i = 0; i < 90 && !(holes()[before]?.depthM! > 0.1); i++) {
        if (i !== 4) turn(2);
        rig.swing(0.6);
        blows++;
      }
      expect(holes(), 'one hole, not one for each blow').toHaveLength(before + 1);
      expect(holes()[before]!.depthM).toBeGreaterThan(0.1);
    }
    const boredM = () => (items().get(drill) as PieceItem).record.uses.drilledM;
    deaf();
    expect(written, 'written up now and then, not at every blow').toBeLessThan(blows / 4);
    rig.press('Digit4');
    rig.frame();
    expect(boredM()).toBeCloseTo(holes().reduce((sum, { depthM }) => sum + depthM, 0), 6);
    expect(items().inHands()?.id).toBe(wedges);
    const mass = kg();
    const lookIn = ({ at: [x, y, z] }: Hole) => rig.lookAt(x!, y!, z!);
    for (const hole of holes()) {
      lookIn(hole);
      rig.swing(0.1);
      rig.frame(3);
    }
    expect(holes().every(({ wedge }) => wedge !== null)).toBe(true);
    expect(kg(), 'a wedge in the rock is still iron').toBeCloseTo(mass, 9);
    expect(items().inHands(), 'the last one has left the hand, and the hammer is in it').toMatchObject({ thing: 'hammer' });
    for (let i = 0; i < 30 && holes().some(({ wedge }) => wedge); i++) {
      const left = holes().filter(({ wedge }) => wedge);
      lookIn(left[i % left.length]!);
      rig.swing(0.6);
      rig.frame(3);
    }
    const parted = told.find((what) => what.type === 'split')!;
    expect(parted.type === 'split' && parted.tools.filter((id) => id === drill), 'the drill that bored both holes, once').toEqual([drill]);
    expect(parted.type === 'split' && parted.tools).toContain(wedges);
    const [set, ...others] = items().all().filter((item) => item.kind === 'part');
    expect(others, 'both wedges lie at its foot, as one set').toEqual([]);
    expect(set).toMatchObject({ count: 2, where: { at: 'floor', place: 'mine' } });

    items().move(items().inHands()!.id, { at: 'belt', slot: 1 });
    items().move(thing('pryBar').id, { at: 'hands' });
    rig.frame();
    const loose = () => rig.journey.fixtures('mine').find((one) => one.id.startsWith('rock:'));
    // Feels along the cracks round the split, as anyone would, until one takes the bar.
    for (const [dy, dz] of [[0, 0], [0, 0.1], [0, 0.2], [0, 0.3], [0.1, 0], [0.1, 0.1], [0.1, 0.2], [0.1, 0.3], [0.1, 0.4], [-0.1, 0], [-0.1, 0.1], [-0.1, 0.2]] as const) {
      if (loose()) break;
      rig.lookAt(20.2, 1.65 + dy, 4.98 + dz);
      rig.right(true);
      rig.seconds(2.5);
      rig.right(false);
    }
    rig.seconds(1);
    expect(loose()).toBeDefined();
    expect(kg()).toBeCloseTo(owed(), 6);
  });

  describe('with a wedge in the rock and no hammer', () => {
    const wedged = () => {
      open();
      const { wedges } = equip(false);
      toFace();
      const edge = { hardnessHV: 650, toughness01: 0.8, radiusM: 0.0005, angleRad: 1.2, widthM: 0.03, massKg: 2 };
      for (let i = 0; i < 200 && !(holes()[0]?.depthM! > 0.13); i++) {
        rig.rock.send({ type: 'drill', hole: holes()[0]?.id ?? null, at: [20.2, 1.5, 5.1], dir: [1, 0, 0], energyJ: 45, turnRad: 0.4, edge, wet: true });
        rig.frame();
      }
      rig.lookAt(20.2, 1.5, 5.1);
      items().move(wedges, { at: 'hands' });
      rig.frame();
      rig.swing(0.1);
      rig.frame(3);
      expect(holes()[0]!.wedge).toEqual(expect.objectContaining({ load01: 0 }));
      const left = items().inHands();
      if (left) items().move(left.id, { at: 'belt', slot: 2 });
    };
    /** How near the tool's working end came to the back of the wedge in one short swing. */
    const comesNear = (tool: THREE.Object3D, tip: THREE.Vector3) => {
      let least = Infinity;
      rig.left(true);
      rig.seconds(0.3);
      rig.left(false);
      for (let i = 0; i < 12; i++) {
        rig.frame();
        const [{ at: [x, y, z], wedge }] = holes() as [Hole];
        least = Math.min(least, tool.localToWorld(tip.clone()).distanceTo(new THREE.Vector3(x! - wedgeOutM(wedge!.load01), y, z)));
      }
      return least;
    };
    const asked = () => rig.said.filter((line) => line.includes('need a hammer'));

    it('the sledge drives it by itself, and is seen to come down on its back', () => {
      wedged();
      const sledge = thing('sledge');
      items().move(sledge.id, { at: 'hands' });
      rig.frame(2);
      const sent = watch();
      expect(comesNear(lent.host.look(sledge).getObjectByName(IN_HAND)!, endOf(sledge).tip)).toBeLessThan(0.03);
      expect(sent().filter((command) => command.type === 'tapWedge')).toHaveLength(1);
      expect(holes()[0]!.wedge!.load01).toBeGreaterThan(0);
      expect(asked()).toEqual([]);
    });

    it('the bar draws it out of its hole, into the belt', () => {
      wedged();
      const inRock = items().all().find((item) => item.kind === 'part' && item.where.at === 'away')!;
      items().move(thing('pryBar').id, { at: 'hands' });
      rig.frame(2);
      expect(rig.hud.setPrompt).toContain('Click — draw the wedge');
      rig.swing(0.1);
      rig.frame(3);
      expect(holes()[0]!.wedge).toBeNull();
      expect(items().get(inRock.id)!.where.at).toBe('belt');
    });

    it('the pick strikes the rock there, and a wedge in the hand asks for the hammer', () => {
      wedged();
      const sent = watch();
      const wedge = items().all().find((item) => item.kind === 'part' && item.where.at === 'belt')!;
      items().move(pick().id, { at: 'hands' });
      rig.frame(2);
      rig.swing();
      expect(asked()).toEqual([]);
      expect(sent().map((command) => command.type)).toContain('blow');
      items().move(pick().id, { at: 'floor', place: 'mine', pose: { x: 18, y: 0, z: 5.2, yaw: 0 } });
      items().move(wedge.id, { at: 'hands' });
      rig.frame(2);
      rig.swing();
      if (holes()[0]?.wedge) expect(asked()).toHaveLength(1);
    });
  });

  it('is told where a hole would run along a crack, and nowhere else', () => {
    open();
    equip();
    toFace();
    rig.press('Digit3');
    const says = new Map<string, number>();
    for (let y = 1.2; y < 1.7; y += 0.04) for (const z of [4.8, 4.93, 5.06, 5.2]) {
      rig.lookAt(20.2, y, z);
      const words = String(rig.hud.setPrompt).replace(/.*start a hole, ([^·]*?)   ·.*/, '$1');
      says.set(words, (says.get(words) ?? 0) + 1);
    }
    expect(says.get('along the crack')).toBeGreaterThan(3);
    expect(says.get('along the bed')).toBeGreaterThan(3);
  });

  /** Something loose before the face, and what is in the hands on it. Gives what the reticle found and what a blow went for. */
  const strikeOver = (stuff: string, massKg: number, key: string) => {
    toFace();
    rig.rock.send({ type: 'put', stuff, massKg, at: [19.9, 0, 5.2] });
    rig.seconds(0.5);
    const [body] = rig.rock.near().bodies;
    if (key) rig.press(key);
    rig.lookAt(body!.position[0], body!.position[1] + 0.06, body!.position[2]);
    rig.frame(2);
    const sent = watch();
    const { aimed } = rig.state(), { setPrompt: prompt } = rig.hud;
    rig.swing();
    rig.frame(3);
    const blow = sent().find((command) => command.type === 'blow' || command.type === 'drill');
    return { body: body!, aimed, prompt: String(prompt), blow };
  };
  it.each([['pick', ''], ['drill', 'Digit3']])('a heap is not in the way of the %s: it goes for the rock behind', (name, key) => {
    open();
    equip();
    if (name === 'pick') rig.use(`item:${pick().id}`);
    const { body, prompt, blow } = strikeOver('rubble', 25, key);
    expect(body.kind).toBe('heap');
    expect(prompt).toMatch(/swing|start a hole/);
    expect(blow, 'the floor under it, or the wall').toBeDefined();
    expect(rig.said.join()).not.toContain('no rock there');
    const [x, y] = (blow as { at: Vec3 }).at;
    expect(y! < 0.02 || x! > 20, `struck at ${x}, ${y}`).toBe(true);
  });
  it('a heap is found first with the basket on the back, whatever is in the hands', () => {
    open();
    equip();
    give({ kind: 'thing', thing: 'basket', where: { at: 'back' } });
    const { body, aimed } = strikeOver('rubble', 25, 'Digit3');
    expect(aimed).toBe(`rock:${body.id}`);
  });
  it('a block that lies loose is not looked through: the sledge breaks it', () => {
    open();
    rig.use(`item:${thing('sledge').id}`);
    toFace();
    rig.rock.send({ type: 'blow', at: [20.21, 1.3, 5.2], dir: [1, 0, 0], energyJ: 2500, edge: { hardnessHV: 250, toughness01: 0.8, radiusM: 0.001, angleRad: 0.7, widthM: 0.02, massKg: 2 } });
    rig.seconds(1.5);
    const [body] = rig.rock.near().bodies;
    expect(body!.kind).toBe('block');
    rig.lookAt(...body!.position);
    rig.frame(2);
    expect(rig.hud.setPrompt).toContain('break it');
    const sent = watch();
    rig.swing(1.2);
    expect(Math.hypot(...(sent().find((command) => command.type === 'blow') as { at: Vec3 }).at.map((v, i) => v - body!.position[i]!))).toBeLessThan(0.3);
  });

  it('gives a wedge back that the hole would not take', () => {
    open();
    const { wedges } = equip();
    toFace();
    rig.press('Digit3');
    rig.swing(0.8);
    rig.frame(3);
    rig.press('Digit4');
    rig.swing(0.1);
    rig.frame(3);
    expect(rig.said.at(-1)).toContain('not deep enough');
    const sets = items().all().filter((item) => item.kind === 'part');
    expect(sets.reduce((n, item) => n + (item.kind === 'part' ? item.count : 0), 0)).toBe(2);
    expect(sets.every((item) => item.where.at !== 'away')).toBe(true);
    expect(sets.some((item) => item.id === wedges)).toBe(true);
  });

  it('strikes no drill without a hammer, and says so', () => {
    open();
    equip(false);
    toFace();
    const sent = watch();
    rig.press('Digit3');
    rig.swing(0.8);
    expect(sent().filter((command) => command.type === 'drill')).toEqual([]);
    expect(rig.said.at(-1)).toContain('need a hammer');
  });
});

it('the right button leans in close to the face, and lets go again', () => {
  open();
  rig.use(`item:${pick().id}`);
  toFace();
  const eyeX = () => rig.host.cameraRig.camera.position.x;
  const stood = eyeX();
  rig.right(true);
  rig.seconds(1);
  const leant = eyeX();
  expect(leant - stood).toBeGreaterThan(0.2);
  expect(20.2 - leant, 'not into the rock').toBeGreaterThan(0.35);
  expect(rig.player.x, 'the feet stay').toBeLessThan(leant - 0.2);
  rig.right(false);
  rig.seconds(1);
  expect(eyeX()).toBeCloseTo(stood, 2);
});

describe('loads', () => {
  const loose = (place: 'mine' | 'smithy' = 'mine') => rig.journey.fixtures(place).find((one) => one.id.startsWith('rock:'));
  /** One stone out of the face at one blow, harder than anyone hits: by hand it takes a drill and wedges. */
  const digFace = () => {
    rig.rock.send({ type: 'blow', at: [20.21, 1.3, 5.2], dir: [1, 0, 0], energyJ: 2500, edge: { hardnessHV: 250, toughness01: 0.8, radiusM: 0.001, angleRad: 0.7, widthM: 0.02, massKg: 2 } });
    rig.seconds(1.5);
    rig.lookAt(21, 1.3, 5.2);
    return loose()!;
  };
  it('go into the basket on the back while the pick stays in the hands, and like joins like', () => {
    open();
    give({ kind: 'thing', thing: 'basket', where: { at: 'back' } });
    give({ kind: 'heap', stuff: 'limestone', massKg: 3, where: { at: 'basket' } });
    rig.use(`item:${pick().id}`);
    toFace();
    const block = digFace();
    expect(block.prompt()).toContain('basket');
    rig.use(block.id);
    rig.frame(3);
    expect(items().inHands()?.id).toBe(pick().id);
    const load = items().all().filter((item): item is HeapItem => item.where.at === 'basket');
    expect(load, 'one heap of each stuff').toHaveLength(new Set(load.map((item) => item.stuff)).size);
    expect(load.find((item) => item.stuff === 'limestone')!.massKg).toBeGreaterThan(3);
    expect(kg()).toBeCloseTo(owed(), 6);
  });

  it('that do not fit in the basket go into free hands whole, and only what is over 25 kg is too heavy', () => {
    open();
    rig.use(`item:${pick().id}`);
    toFace();
    const block = digFace(), body = () => rig.rock.near().bodies.find((one) => `rock:${one.id}` === block.id)!;
    const { massKg } = body();
    expect(massKg, 'a stone that a person lifts').toBeLessThan(25);
    give({ kind: 'thing', thing: 'basket', where: { at: 'back' } });
    give({ kind: 'heap', stuff: 'hematite', massKg: 25 - massKg / 2, where: { at: 'basket' } });
    expect(block.prompt(), 'with the pick in the hands').toContain('no room for it');
    block.use();
    rig.frame(3);
    expect(rig.said.at(-1)).toContain('no room for it');
    expect(body(), 'it still lies there').toBeDefined();

    items().move(pick().id, { at: 'floor', place: 'mine', pose: { x: 18, y: 0, z: 5.2, yaw: 0 } });
    const before = new Set(items().all().map((item) => item.id));
    expect(block.prompt()).toContain('E — lift');
    block.use();
    block.use();
    rig.frame(3);
    expect(body()).toBeUndefined();
    const held = items().inHands() as HeapItem;
    expect(held, 'the stone whole, not cut in two').toMatchObject({ kind: 'heap', stuff: 'limestone' });
    const came = items().all().filter((item) => !before.has(item.id));
    expect(came.reduce((sum, item) => sum + items().massKg(item), 0)).toBeCloseTo(massKg, 6);
    expect(kg()).toBeCloseTo(owed(), 6);
  });

  it('what is laid down beside them can be told from them, and is taken up again itself', () => {
    open();
    rig.use(`item:${pick().id}`);
    for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [5.5, 9.4], [5.5, 10.4]] as const) expect(rig.walkTo(x, z)).toBe(true);
    for (let i = 0; i < 10; i++) {
      rig.lookAt(5.26 + 0.12 * (i % 5), 0, 11.38 + 0.12 * Math.floor(i / 5));
      rig.swing();
      rig.frame(2);
    }
    const heaps = rig.rock.near().bodies;
    expect(heaps.length).toBeGreaterThan(0);
    // The heap is where the pick would go: a step ahead.
    const [hx, , hz] = heaps[0]!.position, yaw = Math.atan2(rig.player.x - hx, rig.player.z - hz);
    Object.assign(rig.player, { x: hx + 0.7 * Math.sin(yaw), z: hz + 0.7 * Math.cos(yaw), yaw, pitch: 0.9 });
    rig.frame(3);
    rig.press('KeyE');
    rig.frame(2);
    const { where } = pick();
    if (where.at !== 'floor') throw new Error(`The pick is at ${where.at}: ${rig.said.at(-1)}`);
    for (const { position: [x, , z] } of heaps) expect(Math.hypot(where.pose.x - x, where.pose.z - z)).toBeGreaterThan(0.12);
    rig.standAt(`item:${pick().id}`);
    expect(rig.hud.setPrompt).toContain('E — pick up the pick');
  });

  it('of bog ground are peat and bog iron: named so, shown so, and each a heap of its own in the basket', () => {
    open();
    give({ kind: 'thing', thing: 'basket', where: { at: 'back' } });
    rig.use(`item:${pick().id}`);
    for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [5.5, 9.4], [5.5, 10.4]] as const) expect(rig.walkTo(x, z)).toBe(true);
    for (let i = 0; i < 10; i++) {
      rig.lookAt(5.26 + 0.12 * (i % 5), 0, 11.38 + 0.12 * Math.floor(i / 5));
      rig.swing();
      rig.frame(2);
    }
    const [x, y, z] = rig.rock.near().bodies[0]!.position;
    rig.lookAt(x, y + 0.05, z);
    rig.frame();
    expect(rig.hud.setPrompt).toContain('E — load peat and bog iron');
    // Without the basket the pick keeps `E`, and the heap says what it wants.
    const basket = items().all().find((item) => item.where.at === 'back')!.id;
    items().move(basket, { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 0, yaw: 0 } });
    rig.frame(2);
    expect(rig.hud.setPrompt).toMatch(/^Peat and bog iron   ·   free hands or a basket would take it   ·   E — set down the pick/);
    items().move(basket, { at: 'back' });
    rig.frame(2);
    rig.press('KeyE');
    rig.frame(3);
    const load = items().all().filter((item): item is HeapItem => item.where.at === 'basket');
    expect(load.map(({ stuff }) => stuff).sort()).toEqual(['bogIron', 'peat']);
    const mine = createMine(lent.host);
    for (const item of load) {
      const drawn = mine.look!(item)!.children[0] as THREE.Mesh;
      expect(GROUND_IDS[drawn.geometry.getAttribute('ground').getX(0)], item.stuff).toBe(item.stuff);
    }
  });

  it('of rubble are tipped out again where the player looks, and the hill has them back', () => {
    open();
    give({ kind: 'heap', stuff: 'rubble', massKg: 18, where: { at: 'hands' } });
    toFace();
    rig.lookAt(20.1, 0, 5.2);
    const sent = watch();
    rig.swing(0.1);
    rig.frame(3);
    expect(sent()).toContainEqual(expect.objectContaining({ type: 'put', stuff: 'rubble', massKg: 18 }));
    expect(items().inHands()).toBeNull();
    expect(items().ledger().out.hill).toBeCloseTo(18, 9);
    expect(rig.journey.fixtures('mine').some((one) => one.id.startsWith('rock:'))).toBe(true);
  });

  it.each([['the bare face', 21, 1.3, 5.2], ['the bare face, higher up', 21, 1.6, 5.2], ['the side wall', 19.4, 1.4, 7], ['the other side wall', 19.4, 1.4, 3], ['the roof', 19.9, 3, 5.2]])('of rubble tipped out at %s lie on the floor', (_what, x, y, z) => {
    open();
    toFace();
    give({ kind: 'heap', stuff: 'rubble', massKg: 18, where: { at: 'hands' } });
    rig.lookAt(x, y, z);
    rig.frame(2);
    expect(rig.hud.setPrompt).toContain('tip it out');
    rig.swing(0.1);
    rig.seconds(1);
    const [heap, ...more] = rig.rock.near().bodies;
    expect(more).toEqual([]);
    expect(heap!.massKg).toBeCloseTo(18, 6);
    expect(heap!.position[1]).toBeCloseTo(0, 1);
  });

  it('of cordwood are stacked at the face and lit from the lamp, which must be there', () => {
    open();
    const wood = give({ kind: 'heap', stuff: 'cordwood', massKg: 25, where: { at: 'hands' } });
    toFace();
    rig.swing(0.1);
    rig.frame(2);
    expect(items().get(wood)!.where).toMatchObject({ at: 'floor', place: 'mine' });
    const sent = watch();
    rig.press('KeyL');
    rig.frame(2);
    expect(rig.said.at(-1)).toContain('no flame');
    items().move(thing('lamp').id, { at: 'hands' });
    rig.frame(2);
    rig.press('KeyL');
    rig.frame(5);
    expect(items().get(wood)).toBeUndefined();
    const fire = sent().find((command) => command.type === 'fire')!;
    expect(fire).toMatchObject({ woodKg: 25 });
    expect(fire.type === 'fire' && fire.at[0], 'on the face itself').toBeGreaterThan(SITE.adit.line[3][0] - 0.3);
    expect(items().ledger().out.fire).toBeCloseTo(25, 9);
    expect(rig.state().happened).toContain('fireSet');
    expect(lamp().carried, 'the lamp is still in the hand').toBe(true);
  });

  it('of cordwood are not lit by a lamp that hangs far off, and are by one that hangs near', () => {
    open();
    const wood = give({ kind: 'heap', stuff: 'cordwood', massKg: 25, where: { at: 'hands' } });
    toFace();
    rig.swing(0.1);
    rig.frame(2);
    const sent = watch();
    const fires = () => sent().filter((command) => command.type === 'fire').length;
    for (const [place, x, y, z] of [['mine', 15.6, 1.2, 5.9], ['smithy', 9, 1.3, 7.7]] as const) {
      items().move(thing('lamp').id, { at: 'floor', place, pose: { x, y, z, yaw: 0 } });
      rig.frame(2);
      expect(lamp().lit).toBe(true);
      rig.press('KeyL');
      rig.frame(3);
      expect(rig.said.at(-1)).toBe('The lamp is too far off to light it with.');
      expect(fires()).toBe(0);
    }
    expect(items().get(wood)).toBeDefined();
    items().move(thing('lamp').id, { at: 'floor', place: 'mine', pose: { x: 19, y: 1.2, z: 5.9, yaw: 0 } });
    rig.frame(2);
    rig.press('KeyL');
    rig.frame(5);
    expect(fires()).toBe(1);
  });
});

it('ore is drawn as it was dug until it is broken small: then it is the smelter\'s to draw', () => {
  open();
  const mine = createMine(lent.host);
  const ore = { ...STUFF.hematite!.ore! };
  const heap = (stuff: string, size01: number): HeapItem => ({ id: 9001, kind: 'heap', stuff, massKg: 3, where: { at: 'away', why: 'test' }, ore: { ...ore, size01 } }) as HeapItem;
  expect(mine.look!(heap('hematite', 1)), 'as dug').not.toBeNull();
  expect(mine.look!(heap('hematite', 0.97)), 'a crumb of broken ore poured in with it').not.toBeNull();
  expect(mine.look!(heap('hematite', 0.3))).toBeNull();
  expect(mine.look!({ id: 9002, kind: 'heap', stuff: 'limestone', massKg: 3, where: { at: 'away', why: 'test' } } as HeapItem)).not.toBeNull();
});
