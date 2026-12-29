/** The workshop's finer work in a Journey, played without a browser: the plans, setting furniture down, cutting timber to fit, and filling bins. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import type { TimberItem } from '../src/contracts/item';
import type { Vec3 } from '../src/contracts/rock';
import type { FloorBox } from '../src/contracts/world';
import { binSize, buildOf, YARD_SPOTS } from '../src/game/building/builds';
import { PLAYER } from '../src/game/movement';
import { GREEN, log } from '../src/game/building/timber';
import { spanAt } from '../src/rock/span';
import { openBench } from './helpers/rockBench';
import { balance, bring, choose, floor, heap, items, kgOf, named, nights, open, page, place, provides, raise, rig, toYard, workOn, workshop } from './helpers/workshop';

vi.setConfig({ testTimeout: 60_000 });
afterEach(() => {
  vi.restoreAllMocks();
  rig.close();
});

/** One notch of the wheel, as a trackpad gives it: a little in each of many frames. */
const notch = () => {
  const wheel = vi.spyOn(rig.host.input, 'wheelDelta').mockReturnValue(0.05);
  rig.frame(20);
  wheel.mockRestore();
};
const prompt = () => String(rig.hud.setPrompt);
/** Stands there with a piece of furniture in hand to be set down, looking north. */
const carrying = (build: string, x: number, z: number) => {
  Object.assign(rig.player, { x, z, yaw: 0, pitch: -0.3 });
  rig.frame();
  choose(build);
  expect(rig.state().work).toBe('place');
};
const timbers = (form: string) => items().all().filter((item): item is TimberItem => item.kind === 'timber' && item.form === form);

describe('the plans, and setting furniture down', () => {
  it('one notch is one turn, however many frames it takes', () => {
    open();
    carrying('oreBin', 0.9, 1.6);
    const bin = rig.place().scene.getObjectByName('workshop:oreBin')!, { y } = bin.rotation;
    notch();
    expect(Math.abs(bin.rotation.y - y)).toBeCloseTo(Math.PI / 2, 6);
  });

  it('what the hands hold stays in them meanwhile', () => {
    open();
    // Not the lamp: that goes to the other hand.
    const [graver] = bring({ thing: 'graver' }, 1.4, 1);
    rig.use(`item:${graver}`);
    const { camera } = rig.host.cameraRig, inHand = () => rig.place().scene.children.filter((one) => camera.worldToLocal(one.position.clone()).distanceTo(new Vector3(0.22, -0.28, -0.55)) < 0.01).length;
    expect(inHand()).toBe(1);
    rig.press('Tab');
    rig.frame(2);
    expect(page(), 'reading').not.toBeNull();
    expect(inHand(), 'reading').toBe(1);
    rig.press('Tab');
    rig.frame();
    carrying('oreBin', 0.9, 1.6);
    rig.player.yaw += 1;
    rig.walkTo(1.4, 0.8);
    expect(rig.state().work).toBe('place');
    expect(inHand(), 'setting down').toBe(1);
  });

  it('the ground before the gate in the north wall stays clear', () => {
    open();
    carrying('oreBin', 6.9, 4.85);
    expect(prompt()).toContain('That ground is kept clear before the gate.');
    rig.right(true);
    rig.right(false);
    carrying('oreBin', 3.7, 4.85);
    expect(prompt()).toContain('E — set it here');
  });

  it('stays off what another part of the game has standing there, in the room and in the yard', () => {
    open();
    const walk = rig.journey.walk('smithy'), { blocked } = walk;
    const tries = [['barRack', 0.6, 1.2, Math.PI], ['oreBin', 0.75, 0.9, 0], ['oreBin', 3.7, 4.85, 0]] as const;
    const says = () => tries.map(([build, x, z, yaw]) => {
      Object.assign(rig.player, { x, z, yaw, pitch: -0.3 });
      rig.frame();
      choose(build);
      const why = prompt().split('   ·   ')[1];
      rig.right(true);
      rig.right(false);
      return why;
    });
    expect(says(), 'by a free wall, and on open ground').toEqual(['E — set it here', 'E — set it here', 'E — set it here']);
    // A chest by the south wall, another by the anvil and one in the yard, as a body feels them.
    const theirs: FloorBox[] = [{ minX: 0.3, maxX: 0.9, minZ: 2, maxZ: 2.36 }, { minX: 0.55, maxX: 0.95, minZ: -0.6, maxZ: -0.3 }, { minX: 3.5, maxX: 3.9, minZ: 3.3, maxZ: 3.6 }], r = PLAYER.radius;
    vi.spyOn(walk, 'blocked').mockImplementation((x, z, y, h) => blocked(x, z, y, h) || theirs.some((box) => x > box.minX - r && x < box.maxX + r && z > box.minZ - r && z < box.maxZ + r));
    expect(says()).toEqual(['Something stands there already.', 'Something stands there already.', 'Something stands there already.']);
  });

  it('the cot and the block are neither built over nor walled in, and the wall\'s nails keep their places', () => {
    open();
    const why = (build: string, x: number, z: number, yaw: number) => {
      carrying(build, x, z);
      Object.assign(rig.player, { yaw });
      rig.frame();
      const said = prompt().split('   ·   ')[1];
      rig.right(true);
      rig.right(false);
      return said;
    };
    expect(why('barRack', -0.6, 0.9, Math.PI)).toBe('Something stands there already.');
    expect(why('bunker', -0.6, -0.2, Math.PI)).toBe('It would block the cot.');
    expect(why('oreBin', -1.2, 0.05, Math.PI / 2)).toBe('Something stands there already.');
    expect(why('oreBin', -0.5, -0.1, Math.PI / 2)).toBe('It would block the way to the block.');
    const nails = 'There is something on that wall already.';
    expect(why('toolRack', -0.6, 0.9, Math.PI), 'over the cot').toBe(nails);
    expect(why('toolRack', 0.6, 0.9, Math.PI), 'beside the door').toBe(nails);
    for (const thing of ['pryBar', 'woodSaw', 'axe', 'woodChisel', 'drawknife', 'waterFlask']) items().move(named(thing).id, { at: 'away', why: 'taken down' });
    expect(why('toolRack', -0.9, 0.9, Math.PI)).toBe('E — set it here');
  });

  it('looks over the room once, and then only at the spot before the player', () => {
    open();
    carrying('oreBin', 0.9, 1.6);
    const asked = vi.spyOn(rig.journey.walk('smithy'), 'blocked');
    for (let i = 0; i < 20; i++) {
      rig.player.yaw += 0.1;
      rig.frame();
    }
    expect(asked.mock.calls.length / 20).toBeLessThan(60);
  });

  it('nobody builds on the ground they stand on, in the yard as in the room', () => {
    open();
    toYard();
    for (const [build, id, at] of [['clamp', 'clamp1', YARD_SPOTS.clamps[0]!], ['roastPit', 'roastPit', YARD_SPOTS.roastPit], ['bloomery', 'bloomery', YARD_SPOTS.bloomery]] as const) {
      for (const need of buildOf(build).steps[0]!.takes) bring(need, at.x + 1.5, at.z);
      Object.assign(rig.player, { x: at.x, z: at.z });
      rig.frame();
      rig.journey.fixtures('smithy').find((one) => one.id === `site:${id}`)!.use();
      workOn(2);
      expect(rig.said.at(-1), build).toBe('You are standing in its place.');
      expect(workshop().sites.at(-1)).toMatchObject({ build, steps: 0 });
      if (rig.state().work) rig.press('KeyE');
      Object.assign(rig.player, { x: at.x + 1.6, z: at.z });
      rig.frame();
      rig.journey.fixtures('smithy').find((one) => one.id === `site:${id}`)!.use();
      workOn(1);
      expect(workshop().sites.at(-1)).toMatchObject({ build, steps: 1 });
      rig.press('KeyE');
    }
  });
});

describe('filling a bin', () => {
  it('stops at the rim, from the hands, the basket and the barrow', () => {
    open();
    toYard();
    raise('barrow');
    // In the yard, a step from where the barrow stands.
    const { id } = place('oreBin', 3.7, 4.6, 0);
    const { w, d, h } = binSize(buildOf('oreBin'))!, wholeKg = w * d * h * 220;
    const bin = () => items().inHolder(id).reduce((kg, item) => kg + items().massKg(item), 0);
    const got = (kg: number) => bring({ stuff: 'charcoal', kg }, 2, 7)[0]!;
    /** At the bin, or at the coals in it once they are what is seen of it. */
    const pour = () => {
      const [lying] = items().inHolder(id);
      if (lying && items().inHands() && bin() > wholeKg / 2) rig.use(`item:${lying.id}`);
      else rig.use(`holder:${id}`);
    };
    for (let i = 0; i < 4; i++) {
      items().move(got(20), { at: 'hands' });
      pour();
      if (items().inHands()) items().move(items().inHands()!.id, floor(2, 7));
    }
    expect(rig.said).toContain('The ore bin is full.');
    expect(bin()).toBeCloseTo(wholeKg, 3);

    for (const lot of items().inHolder(id)) items().remove(lot.id, 'fire');
    bring({ thing: 'basket' }, 1.4, 6.5);
    items().move(named('basket').id, { at: 'back' });
    for (let i = 0; i < 4; i++) {
      for (const lot of heap('charcoal')) if (lot.where.at === 'basket') items().move(lot.id, floor(2, 7));
      items().move(got(20), { at: 'basket' });
      pour();
    }
    expect(bin()).toBeCloseTo(wholeKg, 3);
    for (const lot of heap('charcoal')) items().remove(lot.id, 'fire');

    items().move(got(75), { at: 'barrow' });
    rig.use('barrow');
    const [slot] = provides().holders.find((one) => one.id === id)!.slots;
    Object.assign(rig.player, { x: slot!.x, z: slot!.z + 2.2, yaw: 0 });
    rig.frame(2);
    rig.left(true);
    rig.frame();
    rig.left(false);
    expect(bin()).toBeCloseTo(wholeKg, 3);
    expect(heap('charcoal').find((one) => one.where.at !== 'holder')!.massKg, 'the rest is not lost').toBeCloseTo(75 - wholeKg, 3);
  });
});

describe('a barrow of green wood', () => {
  it('works loose, still rolls, and is mended where it stands', () => {
    open();
    toYard();
    raise('barrow', 'barrow', GREEN);
    nights(5);
    expect(rig.said.join(' ')).toContain('The green wood of the barrow has shrunk.');
    expect(provides().barrow).toBe(true);
    // Away from where it was built.
    toYard();
    rig.walkTo(0.9, 10.2);
    rig.use('barrow');
    expect(rig.state().work).toBe('barrow');
    rig.walkTo(1.6, 7);
    rig.press('KeyE');
    expect(rig.state().work).toBeNull();
    const at = workshop().barrow!;
    expect(at.z).toBeLessThan(9);
    expect(rig.journey.fixtures('smithy').find((one) => one.id === 'site:barrow')!.prompt()).toBeNull();
    rig.use('barrow:tray');
    expect(prompt()).toContain('drive the pegs home again');
    expect(workOn()).toBeNull();
    rig.standAt('barrow:tray');
    expect(prompt()).toContain('push the barrow');
  });
});

describe('cutting timber, and standing it in the mine', () => {
  const atTrestles = () => {
    open();
    toYard();
    bring({ thing: 'woodSaw' }, -0.9, 11.6);
    for (let i = 0; i < 2; i++) items().add({ kind: 'timber', ...log('larch'), where: floor(-0.6, 11.6) }, 'wood');
  };
  it('one notch is one cut, and the fifth is firewood: the whole log for the fire', () => {
    atTrestles();
    const [on] = timbers('log'), wholeKg = items().massKg(on!);
    rig.use('trestles');
    const cuts = [0, 1, 2, 3, 4].map(() => {
      const cut = /saw it into ([a-z ]+)/.exec(prompt())![1]!.trim();
      notch();
      return cut;
    });
    expect(cuts).toEqual(['a post', 'three planks', 'a beam', 'six billets', 'firewood']);
    const back = vi.spyOn(rig.host.input, 'wheelDelta').mockReturnValueOnce(-1);
    rig.frame();
    back.mockRestore();
    const had = kgOf('cordwood');
    workOn(4);
    rig.press('KeyE');
    expect(timbers('log')).toHaveLength(1);
    expect(['post', 'plank', 'beam', 'billet'].flatMap(timbers)).toHaveLength(0);
    expect(kgOf('cordwood') - had).toBeCloseTo(wholeKg, 6);
    expect(balance().held).toBeCloseTo(balance().owed, 5);
  });

  it('an ash billet from the trestles makes the handle at the block, off the floor or off a rack that stands by it', () => {
    open();
    toYard();
    bring({ thing: 'woodSaw' }, -0.9, 11.6);
    items().add({ kind: 'timber', ...log('ash'), moisture01: 0.15, where: floor(-0.6, 11.6) }, 'wood');
    rig.use('trestles');
    for (let i = 0; i < 3; i++) notch();
    workOn(4);
    const billets = timbers('billet');
    expect(billets).toHaveLength(6);
    const pick = named('Pick').id;
    const wants = () => {
      rig.standAt('block');
      return prompt();
    };
    items().change(pick, { handle: undefined }, 'lost');
    items().move(pick, { at: 'hands' });
    Object.assign(rig.player, { x: 1.4, z: 1.2 });
    expect(wants()).toContain('It wants a handle');
    items().move(billets[0]!.id, floor(-1.8, 0.6));
    expect(wants()).toContain('make a handle for the pick');
    items().move(billets[0]!.id, { at: 'away', why: 'elsewhere' });
    expect(wants()).toContain('It wants a handle');
    // The drying rack, across the room before the anvil.
    for (const need of buildOf('dryingRack').steps.flatMap((step) => step.takes)) bring(need, 1, 1);
    items().move(pick, { at: 'away', why: 'laid aside' });
    carrying('dryingRack', -0.8, -0.2);
    rig.player.yaw = -Math.PI / 2;
    notch();
    rig.press('KeyE');
    workOn();
    const rack = provides().holders.find(({ name }) => name === 'Drying rack')!.id;
    expect(items().move(billets[1]!.id, { at: 'holder', holder: rack, slot: 0 }).ok).toBe(true);
    items().move(pick, { at: 'hands' });
    rig.use('block');
    expect(rig.state().work).toBe('handle');
    for (let i = 0; i < 40 && rig.state().work; i++) {
      if (prompt().includes('is right')) rig.press('KeyE');
      rig.swing(0.1);
    }
    expect(named('Pick')).toMatchObject({ handle: { wood: 'ash', kind: 'eye' } });
    expect(items().get(billets[1]!.id)).toBeUndefined();
    expect(balance().held).toBeCloseTo(balance().owed, 5);
  });

  /** In the drift with a post in the hands, under a roof this high. */
  const inDrift = (roofM?: number) => {
    open();
    rig.walkTo(1.4, 1.9);
    for (const [x, z] of [[1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [18.5, 5.2]] as const) expect(rig.walkTo(x, z)).toBe(true);
    if (roofM) vi.spyOn(rig.journey.walk('mine'), 'blocked').mockImplementation((_x, _z, _y, h) => h > roofM);
    const [id] = bring({ timber: 'post', count: 1 }, 18, 5.2);
    items().move(id!, { at: 'hands' });
    return id!;
  };
  /** Three blows and the last. */
  const drive = () => {
    for (let i = 0; i < 4; i++) rig.swing(0.4);
  };

  it('lies at the feet when the rock will not take it, and rings only when it does', () => {
    // Under a low ledge, as the body feels it; the roof over the foot of the post is far higher.
    const id = inDrift(1.2);
    items().change(id, { lengthM: 1.2 } as Partial<TimberItem>, 'build');
    rig.frame(3);
    drive();
    rig.frame(3);
    expect(rig.said).toContain('It does not reach the roof.');
    expect(rig.said).not.toContain('The timber rings tight.');
    expect(items().get(id)).toBeUndefined();
    const [post] = timbers('post');
    expect(post!.where).toMatchObject({ at: 'floor', place: 'mine' });
    if (post!.where.at === 'floor') expect(Math.hypot(post!.where.pose.x - rig.player.x, post!.where.pose.z - rig.player.z)).toBeLessThan(1.2);
    expect(balance().held).toBeCloseTo(balance().owed, 5);

    vi.restoreAllMocks();
    items().move(post!.id, floor(1, 1));
    const [whole] = bring({ timber: 'post', count: 1 }, 18, 5.2);
    items().move(whole!, { at: 'hands' });
    rig.frame(3);
    drive();
    rig.frame(3);
    expect(items().get(whole!)).toBeUndefined();
    expect(rig.said).toContain('The timber rings tight.');
  });

  /** The props the rock tells of, without those of the first miners. */
  const stand = () => rig.rock.near().props.filter(({ id }) => id > 0);
  const setUp = () => {
    inDrift();
    const [other] = bring({ timber: 'post', count: 1 }, 18.4, 5.2), [cap] = bring({ timber: 'beam', count: 1 }, 18.4, 5.2);
    for (const id of [other!, cap!]) items().move(id, { at: 'floor', place: 'mine', pose: { x: 18.4, y: 0, z: 5.2, yaw: 0 } });
    rig.frame(3);
    expect(prompt()).toContain('the timber set');
    drive();
    rig.frame(3);
  };
  it('a set stands across the way the player looks', () => {
    const { mass } = openBench();
    setUp();
    const [set] = stand();
    expect(set).toMatchObject({ kind: 'set', wood: 'larch' });
    // The player looks along the drift, so the cap goes from wall to wall: under its ends the roof is held, before and behind it is not.
    expect(Math.abs(Math.sin(rig.player.yaw))).toBeGreaterThan(0.99);
    const [x, y, z] = set!.at, w: Vec3 = [0, 1, 0], roof = y + set!.heightM - 0.05;
    const held = (dx: number, dz: number) => spanAt(mass, [set!], [x + dx, roof, z + dz], w);
    for (const side of [-0.6, 0.6]) {
      expect(held(0, side), 'over the cap').toBeLessThan(0.4);
      expect(held(side, 0), 'along the drift').toBeGreaterThan(0.5);
    }
  });

  it('what is knocked out is timber again and lies where it stood, also after a reload; what broke does not come back', async () => {
    setUp();
    const { id, at } = stand()[0]!, before = balance().held;
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    rig.frame(3);
    expect(timbers('post')).toHaveLength(0);
    rig.rock.send({ type: 'knockProp', id });
    rig.frame(3);
    expect(stand()).toHaveLength(0);
    expect([timbers('post').length, timbers('beam').length]).toEqual([2, 1]);
    for (const one of [...timbers('post'), ...timbers('beam')]) {
      // As long as it was when it was stood there: not a shaving is lost or made.
      expect(one).toMatchObject({ lengthM: 2, wood: 'larch', where: { at: 'floor', place: 'mine' } });
      if (one.where.at === 'floor') expect(Math.hypot(one.where.pose.x - at[0], one.where.pose.z - at[2])).toBeLessThan(1.2);
    }
    expect(balance().held).toBeGreaterThan(before);
    expect(balance().held).toBeCloseTo(balance().owed, 5);
  });

  it('the first miners’ sets give their wood too, and one that is only left behind gives none', () => {
    inDrift();
    rig.frame(3);
    const old = rig.rock.near().props.filter(({ id }) => id < 0), had = timbers('post').length;
    expect(old.length).toBeGreaterThan(0);
    // From the bog cut the rock no longer tells of the farther one.
    for (const [x, z] of [[15, 5.2], [12.6, 7], [8.4, 7], [5.5, 9.2], [5.5, 11]] as const) expect(rig.walkTo(x, z)).toBe(true);
    expect(rig.rock.near().props.length).toBeLessThan(old.length);
    expect(timbers('post')).toHaveLength(had);
    for (const [x, z] of [[5.5, 9.2], [8.4, 7], [12.6, 7], [15, 5.2], [18, 5.2]] as const) expect(rig.walkTo(x, z)).toBe(true);
    rig.frame(3);
    rig.rock.send({ type: 'knockProp', id: old[0]!.id });
    rig.frame(3);
    expect(timbers('post')).toHaveLength(had + 2);
    expect(timbers('beam')).toHaveLength(1);
    expect(balance().held).toBeCloseTo(balance().owed, 5);
  });

  it('a post longer than the roof is high is sawn to it first, and what is cut off stays as wood', () => {
    const id = inDrift(1.2), post = () => items().get(id) as TimberItem;
    rig.frame(3);
    expect(prompt()).toContain('saw the post to the height of the roof');
    const before = items().massKg(post());
    rig.swing(0.4);
    expect(rig.said.at(-1)).toBe('The post is longer than the roof is high. You need the wood saw to cut it. One hangs in the smithy, on the wall by the door.');
    bring({ thing: 'woodSaw' }, 18, 5.2);
    items().move(named('woodSaw').id, { at: 'floor', place: 'mine', pose: { x: 18, y: 0, z: 5.2, yaw: 0 } });
    const had = kgOf('cordwood');
    rig.swing(0.4);
    expect(post().lengthM).toBeCloseTo(1.2, 1);
    expect(kgOf('cordwood') - had).toBeCloseTo(before - items().massKg(post()), 6);
    expect(heap('cordwood').some((one) => one.where.at === 'floor' && one.where.place === 'mine')).toBe(true);
    const send = vi.spyOn(rig.rock, 'send');
    rig.frame();
    expect(prompt()).toContain('stand the post under the roof');
    drive();
    const prop = send.mock.calls.map(([command]) => command).find((command) => command.type === 'setProp') as { prop: { heightM: number } };
    expect(prop.prop.heightM).toBeCloseTo(1.2, 1);
    expect(balance().held).toBeCloseTo(balance().owed, 5);
  });
});

describe('what the hands hold', () => {
  it('is offered to the belt and the basket only when it goes there', () => {
    open();
    rig.use(`item:${named('basket').id}`);
    for (const [name, belt, basket] of [['Pick', false, false], ['axe', false, false], ['hammer', true, true]] as const) {
      const { id } = named(name);
      rig.use(`item:${id}`);
      Object.assign(rig.player, { x: 0.9, z: 4.6, yaw: 0, pitch: -1 });
      rig.frame();
      expect(prompt(), name).toMatch(/E — set down|B — on|V — in/);
      // One at a time, each in its turn.
      const said: string[] = [];
      for (let i = 0; i < 3; i++) {
        said.push(prompt());
        rig.seconds(26);
      }
      expect([said.some((one) => one.includes('B — on the belt')), said.some((one) => one.includes('V — in the basket'))], name).toEqual([belt, basket]);
      rig.press('KeyB');
      rig.press('KeyV');
      expect(items().get(id)!.where.at, name).toBe(belt ? 'belt' : 'hands');
      if (!belt) items().move(id, floor(1.4, 5.4));
    }
  });

  it('never goes down through a wall, from the room or from the yard', () => {
    open();
    const pick = named('Pick').id, wall = 2.65;
    // It hangs by the door, where E would take it along.
    items().move(named('lamp').id, floor(-2.4, 5));
    for (const [z, yaw] of [[2.15, Math.PI], [3.2, 0]] as const) for (const x of [-0.6, 0.2, 0.3, 0.5, 2.3, 2.5]) {
      if (rig.journey.walk('smithy').blocked(x, z, 0, 1.7)) continue;
      items().move(pick, { at: 'hands' });
      Object.assign(rig.player, { x, z, yaw, pitch: 0.4 });
      rig.frame(2);
      rig.press('KeyE');
      rig.frame(2);
      const { where } = items().get(pick)!;
      if (where.at === 'floor') expect(Math.sign(where.pose.z - wall), `from ${x}, ${z}`).toBe(Math.sign(z - wall));
      else expect(rig.said.at(-1)).toBe('There is no room to lay it down here.');
    }
  });

  it('too warm for the hand, it is offered to the tongs only while the forge has no bar', () => {
    open();
    const { id } = named('Pick');
    const pick = items().get(id)!;
    if (pick.kind !== 'piece') throw new Error('The pick is no piece');
    const warm = new Float32Array(pick.rest.bar.surfaceK.length).fill(800);
    items().change(id, { handle: undefined, rest: { ...pick.rest, atH: rig.journey.hoursNow(), bar: { ...pick.rest.bar, surfaceK: warm, coreK: warm.slice() } } }, 'build');
    rig.standAt(`item:${id}`);
    expect(prompt()).toContain('Too warm for the hand   ·   E — take the pick in the tongs');
    const bar = items().all().find((item) => item.kind === 'piece' && item.where.at === 'holder')!;
    items().move(bar.id, { at: 'hands' });
    rig.use('anvil');
    if (rig.state().location === 'held') rig.use('anvil');
    rig.press('KeyE');
    rig.frame(2);
    rig.use('tub');
    expect(rig.state().location).toBe('tub');
    rig.standAt(`item:${id}`);
    expect(prompt()).toContain('Too warm for the hand   ·   there is a bar in the forge already');
    expect(prompt()).not.toContain('E — take the pick');
  });
});
