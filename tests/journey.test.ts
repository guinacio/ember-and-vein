/** A Journey from the title card on, in the real world with the real rules: walking, digging, carrying, forging, saving. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HeapItem, PieceItem } from '../src/contracts/item';
import { DAY, type JourneySave } from '../src/contracts/journey';
import { SITE } from '../src/contracts/site';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 60_000 });

let rig: JourneyRig;
const open = (options?: Parameters<typeof openJourney>[0]) => (rig = openJourney(options));
afterEach(() => rig.close());

const items = () => rig.journey.items;
const named = (name: string) => items().all().find((item) => (item.kind === 'piece' && item.name === name) || (item.kind === 'thing' && item.thing === name))!;
/** Kilograms in the store, and what the ledger says must be there. */
const balance = () => {
  const { in: came, out } = items().ledger();
  const sum = (by: object) => Object.values(by).reduce((a: number, b: number) => a + b, 0);
  return { held: items().all().reduce((kg, item) => kg + items().massKg(item), 0), owed: sum(came) - sum(out) };
};

/** From the smithy's middle through the door to the adit's mouth. */
const toMouth = () => {
  for (const [x, z] of [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [9.6, 7]] as const) expect(rig.walkTo(x, z), `to ${x}, ${z}`).toBe(true);
};

/** Digs the bog before the feet until something lies loose, and gives its fixture. */
const digBog = () => {
  toMouth();
  rig.walkTo(5.5, 9.4);
  rig.walkTo(5.5, 11);
  rig.lookAt(5.5, 0, 12);
  for (let i = 0; i < 8 && !rig.journey.fixtures('smithy').some((one) => one.id.startsWith('rock:')); i++) rig.swing();
  return rig.journey.fixtures('smithy').find((one) => one.id.startsWith('rock:'))!;
};
/** Hours the rock has been told of from now on, and the clock when it last was. */
const rockHours = () => {
  const { rock, journey } = rig;
  const send = rock.send.bind(rock);
  const sum = { hours: 0, atH: 0 };
  vi.spyOn(rock, 'send').mockImplementation((command) => {
    if (command.type === 'advance') Object.assign(sum, { hours: sum.hours + command.hours, atH: journey.hoursNow() });
    return send(command);
  });
  return () => sum;
};
/** Bars drawn in the scene the player is in. */
const drawn = () => {
  let count = 0;
  rig.place().scene.traverseVisible((part) => void (count += Number(part.name === 'billet')));
  return count;
};

describe('beginning a Journey', () => {
  it('starts in the ruin with what lies there, an empty forge and nothing in the hands', () => {
    open();
    expect(rig.state()).toMatchObject({ place: 'smithy', live: null, hands: null, rockReady: true, saves: true });
    expect(items().all().length).toBeGreaterThan(5);
    expect(Object.keys(items().ledger().in).sort()).toEqual(['salvage', 'yard']);
    expect(balance().held).toBeCloseTo(balance().owed, 6);
    expect(rig.journey.hoursNow()).toBeCloseTo(DAY.startH, 1);
  });

  it('draws each bar once, and no station takes the reticle that the ruin does not have', () => {
    open();
    const pieces = items().all().filter((item) => item.kind === 'piece').length;
    rig.frame();
    expect(drawn()).toBe(pieces);
    rig.use(`item:${named('Bar').id}`);
    expect(drawn(), 'in the hands').toBe(pieces);
    rig.takeInTongs();
    expect(rig.state().location).toBe('held');
    expect(drawn(), 'in the tongs').toBe(pieces);
    rig.use('holder:rack');
    // The pick is held by the digging, which draws it itself.
    rig.use(`item:${named('Pick').id}`);
    rig.use('hearth');
    expect(rig.state().live).toBe(named('Pick').id);
    rig.walkTo(1.4, 1.9);
    expect(drawn(), 'the pick, in the tongs').toBe(pieces);
    expect(() => rig.use('grindstone')).toThrow('Nowhere to use grindstone');
    expect(() => rig.use('rack')).toThrow('Nowhere to use rack');
  });

  it('stands still while the player is on the title card', () => {
    open();
    const at = rig.journey.hoursNow();
    rig.frame(40, false);
    expect(rig.journey.hoursNow()).toBe(at);
    rig.seconds(6);
    expect(rig.journey.hoursNow() - at).toBeCloseTo(6 * DAY.hoursPerRealS, 6);
  });
});

describe('walking', () => {
  it.each([-0.4, 0, 0.4])('whoever walks straight into the adit, %s m off its middle, is led round its bend by the lining, up to the face', (aside) => {
    open();
    const [[x, z]] = SITE.adit.line, end = SITE.adit.line.at(-1)!;
    Object.assign(rig.player, { x: x + 0.5, y: 0, z: z + aside, yaw: -Math.PI / 2, pitch: 0 });
    rig.hold('KeyW');
    rig.seconds(12);
    rig.hold();
    expect(rig.place().id).toBe('mine');
    expect(rig.player.x).toBeGreaterThan(end[0] - 1.5);
  });

  it('where the scenes change places, whoever has room on one side of the bend has it on the other', () => {
    open();
    rig.walkTo(12.6, 7);
    rig.seconds(1);
    const yard = rig.journey.walk('smithy'), mine = rig.journey.walk('mine'), { bendX } = SITE;
    let both = 0;
    for (let x = bendX - 0.5; x <= bendX + 0.5; x += 0.05) {
      for (let z = 5; z < 7.5; z += 0.02) {
        if (yard.blocked(x, z, 0, 1.7)) continue;
        both++;
        expect(mine.blocked(x, z, 0, 1.7), `${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(false);
      }
    }
    expect(both).toBeGreaterThan(500);
  });

  it('goes from the anvil through the door, across the yard and round the bend into the mine, and back', () => {
    open();
    toMouth();
    expect(rig.place().id).toBe('smithy');
    expect(rig.walkTo(12.6, 7)).toBe(true);
    let eye = rig.host.cameraRig.camera.position.clone();
    rig.hold('KeyW');
    rig.player.yaw = Math.atan2(-(15 - 12.6), -(5.2 - 7));
    for (let i = 0; i < 60 && rig.place().id === 'smithy'; i++) {
      eye = rig.host.cameraRig.camera.position.clone();
      rig.frame();
    }
    rig.frame();
    expect(rig.place().id).toBe('mine');
    expect(rig.player.x).toBeGreaterThan(SITE.bendX);
    expect(rig.host.cameraRig.camera.position.distanceTo(eye), 'the eye does not jump').toBeLessThan(0.4);
    rig.hold();
    expect(rig.walkTo(15.2, 5.2), 'to the last leg').toBe(true);
    expect(rig.walkTo(19.8, 5.2), 'to the face').toBe(true);
    expect(rig.walkTo(21.5, 5.2), 'not through it').toBe(false);
    for (const [x, z] of [[15, 5.2], [12.6, 7], [9.2, 7], [8, 7]] as const) expect(rig.walkTo(x, z), `back to ${x}`).toBe(true);
    expect(rig.place().id).toBe('smithy');
  });

  it('stops at the walls, the hill and the yard\'s edge', () => {
    open();
    expect(rig.walkTo(-1.5, 5), 'through the front wall').toBe(false);
    toMouth();
    expect(rig.walkTo(8, 7)).toBe(true);
    expect(rig.walkTo(8, 3.6)).toBe(true);
    expect(rig.walkTo(11, 3.6), 'into the hillside').toBe(false);
    expect(rig.walkTo(8, 1), 'off the yard').toBe(false);
  });

  it('steps from the yard onto the bog and off again', () => {
    open();
    toMouth();
    expect(rig.walkTo(5.5, 9.4)).toBe(true);
    expect(rig.walkTo(5.5, 11.5), 'onto it').toBe(true);
    expect(rig.player.y).toBeCloseTo(0, 6);
    expect(rig.walkTo(5.5, 9), 'off it').toBe(true);
  });
});

describe('the hands', () => {
  it('pick up what lies about, hold one thing, and set it down where there is room', () => {
    open();
    const pick = named('Pick');
    rig.use(`item:${pick.id}`);
    expect(items().inHands()?.id).toBe(pick.id);
    // With full hands nothing else can be picked up.
    expect(() => rig.use(`item:${named('sledge').id}`)).toThrow();
    rig.player.pitch = -0.2;
    rig.player.yaw = Math.PI;
    Object.assign(rig.player, { x: 1.4, z: 1.2 });
    rig.frame();
    expect(rig.hud.setPrompt).toContain('set down');
    rig.press('KeyE');
    expect(items().inHands()).toBeNull();
    expect(items().get(pick.id)!.where).toMatchObject({ at: 'floor', place: 'smithy' });
  });

  it('set nothing down inside a heap or through another thing, but beside it, where it can be picked up again', () => {
    open();
    const pick = named('Pick');
    rig.use(`item:${pick.id}`);
    toMouth();
    rig.walkTo(-2.2, 6.75);
    // The edge of the pile is a step ahead, and the eye passes over it.
    Object.assign(rig.player, { x: -2.2, z: 6.75, yaw: 0, pitch: 0.4 });
    rig.frame();
    rig.press('KeyE');
    const lies = (id: number) => {
      const { where } = items().get(id)!;
      if (where.at !== 'floor') throw new Error(`${id} is ${where.at}`);
      return where.pose;
    };
    const cordwood = items().all().find((item) => item.kind === 'heap' && item.stuff === 'cordwood')!;
    expect(Math.hypot(lies(pick.id).x - lies(cordwood.id).x, lies(pick.id).z - lies(cordwood.id).z)).toBeGreaterThan(0.6);
    // Three bars at one spot, without a step between them.
    Object.assign(rig.player, { x: 1.4, z: 1.2, yaw: 0, pitch: 0.4 });
    const bars = [named('Bar').id, ...[1, 2].map(() => {
      const { id: _, ...bar } = named('Bar') as PieceItem;
      const added = items().add({ ...bar, where: { at: 'away', why: 'elsewhere' } }, 'gift');
      if (!added.ok) throw new Error(added.why);
      return added.id;
    })];
    for (const id of bars) {
      expect(items().move(id, { at: 'hands' }).ok).toBe(true);
      rig.frame();
      // The pick was the first thing, this is the second: whoever has done it twice knows.
      expect(String(rig.hud.setPrompt).includes('E — set down the bar')).toBe(id === bars[0]);
      rig.press('KeyE');
      rig.frame();
    }
    // As long as they are, side by side or end to end.
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as const) {
      const [p, q] = [lies(bars[a]!), lies(bars[b]!)];
      expect(Math.abs(p.x - q.x) > 0.27 || Math.abs(p.z - q.z) > 0.03, `${a} and ${b}`).toBe(true);
    }
  });

  it('say that there is no room when E is pressed, and nobody is told of it before', () => {
    open();
    const { id } = named('Bar');
    Object.assign(rig.player, { x: 1.4, z: 1.2, yaw: 0, pitch: 0.4 });
    for (const [dx, dz] of [[0, 0], [0, -0.9], [0.9, 0], [-0.9, 0], [0.9, -0.9], [-0.9, -0.9]] as const) {
      items().add({ kind: 'heap', stuff: 'sand', massKg: 700, where: { at: 'floor', place: 'smithy', pose: { x: 1.4 + dx, y: 0, z: 1.2 + dz, yaw: 0 } } }, 'gift');
    }
    items().move(id, { at: 'hands' });
    rig.frame(2);
    expect(rig.hud.setPrompt).not.toMatch(/set down|no room/);
    rig.press('KeyE');
    expect(rig.said.at(-1)).toBe('There is no room to lay it down here.');
    expect(items().inHands()?.id).toBe(id);
  });

  it('take a small thing off the floor from as far as a stoop goes, and not from across the room', () => {
    open();
    const { id } = items().all().find((item) => item.kind === 'thing' && item.thing === 'lamp')!, at = { x: 1.85, y: 0, z: 1.45, yaw: 0 };
    items().move(id, { at: 'floor', place: 'smithy', pose: at });
    const from = (backM: number, besideM = 0) => {
      Object.assign(rig.player, { x: at.x - backM, z: at.z });
      // The eye follows the feet in a few frames.
      rig.frame(3);
      rig.lookAt(at.x, 0.1, at.z + besideM);
      rig.frame(2);
      return String(rig.hud.setPrompt);
    };
    // From the eye that is 2.4 m: the reach was measured along the line of sight, and ended a step before the feet.
    expect(from(1.8)).toContain('E — pick up the lamp');
    // A little off it is still on it.
    expect(from(1.4, 0.1)).toContain('E — pick up the lamp');
    expect(from(2.6)).not.toContain('pick up the lamp');
  });

  it('reach a bar that is racked beside the long handle of a pick', () => {
    open();
    const [first, second] = items().all().filter((item) => item.kind === 'piece' && item.name === 'Bar');
    items().move(first!.id, { at: 'holder', holder: 'rack', slot: 3 });
    items().move(named('Pick').id, { at: 'holder', holder: 'rack', slot: 0 });
    rig.use(`item:${second!.id}`);
    expect(items().inHands()?.id).toBe(second!.id);
  });

  it('reach nothing through the front wall', () => {
    open();
    const charcoal = items().all().find((item) => item.kind === 'heap' && item.stuff === 'charcoal')!;
    items().move(charcoal.id, { at: 'floor', place: 'smithy', pose: { x: 0.2, y: 0, z: 3.6, yaw: 0 } });
    Object.assign(rig.player, { x: 0.2, z: 2.1 });
    rig.frame();
    rig.lookAt(0.2, 0.2, 3.3);
    expect(rig.state().aimed).toBeNull();
    toMouth();
    rig.standAt(`item:${charcoal.id}`);
    expect(rig.state().aimed, 'from the yard').toBe(`item:${charcoal.id}`);
  });

  it('lift an armful from a big heap, and pour it back', () => {
    open();
    toMouth();
    const wood = items().all().find((item) => item.kind === 'heap' && item.stuff === 'cordwood') as HeapItem;
    rig.use(`item:${wood.id}`);
    expect(items().inHands()).toMatchObject({ kind: 'heap', stuff: 'cordwood', massKg: 25 });
    rig.use(`item:${wood.id}`);
    expect(items().inHands()).toBeNull();
    expect(items().get(wood.id)).toMatchObject({ massKg: 300 });
  });
});

describe('digging', () => {
  it('gives ore for work with the pick, and every kilogram of it came out of the hill', () => {
    open();
    const pick = named('Pick');
    rig.use(`item:${pick.id}`);
    const loose = digBog();
    expect(loose).toBeDefined();
    rig.player.pitch = -0.3;
    rig.player.yaw = 0;
    rig.frame();
    rig.press('KeyE');
    expect(items().inHands(), 'the pick is down').toBeNull();
    rig.use(loose.id);
    rig.frame(3);
    const held = items().inHands() as HeapItem;
    expect(held.kind).toBe('heap');
    expect(['bogIron', 'peat', 'clay']).toContain(held.stuff);
    // How much a few blows loosen is the rock's affair; that all of it is booked is not.
    expect(items().ledger().in.hill).toBeGreaterThan(0);
    expect(balance().held).toBeCloseTo(balance().owed, 6);
    expect(rig.state().happened).toContain('dug');
  });

  it('forgets a swing that Esc cut off', () => {
    open();
    rig.use(`item:${named('Pick').id}`);
    toMouth();
    rig.walkTo(5.5, 9.4);
    rig.walkTo(5.5, 11);
    rig.lookAt(5.5, 0, 12);
    const send = vi.spyOn(rig.rock, 'send');
    const blows = () => send.mock.calls.filter(([command]) => command.type === 'blow').length;
    rig.left(true);
    rig.seconds(0.5);
    rig.frame(1, false);
    rig.left(false);
    rig.frame(3);
    expect(blows()).toBe(0);
    rig.swing();
    expect(blows()).toBe(1);
  });
});

describe('a bar in a Journey', () => {
  const hottest = () => rig.journey.live()!.hottestK;
  /** Out on the open yard, looking at the ground ahead. */
  const toOpenGround = () => {
    rig.walkTo(1.4, 1.9);
    rig.walkTo(1.4, 6);
    Object.assign(rig.player, { yaw: Math.PI, pitch: -0.4 });
    rig.frame();
  };
  /** The first bar from the rack, by way of the tongs, into a lit fire until it is this hot, and out again. */
  const heatBar = (untilK: number) => {
    const bar = named('Bar');
    rig.use(`item:${bar.id}`);
    rig.lightHearth();
    rig.use('hearth');
    if (rig.state().location === 'held') rig.use('hearth');
    expect(rig.state()).toMatchObject({ location: 'hearth', live: bar.id });
    rig.standAt('bellows');
    for (let stroke = 0; stroke < 200 && hottest() < untilK; stroke++) {
      rig.swing(0.3);
      rig.seconds(1.2);
    }
    expect(hottest()).toBeGreaterThan(untilK);
    rig.use('hearth');
    expect(rig.state().location).toBe('held');
    return bar.id;
  };

  it('goes by hand to the tongs, and back to the rack', () => {
    open();
    const bar = named('Bar');
    rig.use(`item:${bar.id}`);
    expect(items().inHands()?.id).toBe(bar.id);
    rig.takeInTongs();
    expect(items().get(bar.id)!.where).toEqual({ at: 'live' });
    expect(rig.state()).toMatchObject({ live: bar.id, location: 'held' });
    // Full tongs pick nothing up.
    expect(rig.journey.fixtures('smithy').find((one) => one.id === `item:${named('Pick').id}`)!.prompt()).toBeNull();
    rig.use('holder:rack');
    expect(rig.state().live).toBeNull();
    expect(items().get(bar.id)!.where).toMatchObject({ at: 'holder', holder: 'rack' });
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });

  it('is too hot for the rack, keeps its heat on the ground by the clock, and comes back into the tongs with it', () => {
    open();
    const id = heatBar(900);
    rig.use('holder:rack');
    expect(rig.said.at(-1)).toContain('too hot to put away');
    expect(rig.state().live).toBe(id);
    toOpenGround();
    const laidK = hottest();
    rig.press('KeyE');
    const { rest, where } = items().get(id) as PieceItem;
    expect(where).toMatchObject({ at: 'floor' });
    expect(Math.max(...rest.bar.surfaceK)).toBeGreaterThan(laidK - 60);
    expect(rest.phases, 'its structure stays with it').toBeDefined();
    rig.use(`item:${id}`);
    expect(rig.state(), 'still for the tongs').toMatchObject({ live: id, location: 'held' });
    expect(hottest()).toBeLessThan(laidK);
    expect(hottest()).toBeGreaterThan(500);
  });

  it('stays on this side of the bend, where it is laid down in sight', () => {
    open();
    const { id } = named('Bar');
    rig.use(`item:${id}`);
    rig.takeInTongs();
    toMouth();
    rig.walkTo(12.6, 7);
    expect(rig.walkTo(15, 5.2)).toBe(false);
    expect(rig.place().id).toBe('smithy');
    expect(rig.said.at(-1)).toContain('Lay the bar down first');
    // Pushing on does not slide the player along the bend into the rock.
    const { z } = rig.player;
    rig.hold('KeyW');
    rig.seconds(5);
    rig.hold();
    expect(rig.player.z).toBeCloseTo(z, 1);
    rig.press('KeyE');
    const { where } = items().get(id)!;
    expect(where).toMatchObject({ at: 'floor', place: 'smithy' });
    expect(where.at === 'floor' && where.pose.x).toBeLessThanOrEqual(rig.player.x);
  });

  it('and what is set down in the mine stays in the mine', () => {
    open();
    const { id } = named('Pick');
    rig.use(`item:${id}`);
    toMouth();
    for (const [x, z] of [[12.6, 7], [15, 5.2], [14.1, 5.9]] as const) expect(rig.walkTo(x, z)).toBe(true);
    Object.assign(rig.player, { yaw: Math.PI / 2, pitch: 0.4 });
    rig.frame();
    rig.press('KeyE');
    const { where } = items().get(id)!;
    expect(where).toMatchObject({ at: 'floor', place: 'mine' });
    expect(where.at === 'floor' && where.pose.x).toBeGreaterThan(SITE.bendX);
  });

  it('stays in the fire when another is brought to it: the hands and the tongs are never both full', () => {
    open();
    const { id } = named('Bar');
    rig.use(`item:${id}`);
    rig.lightHearth();
    rig.use('hearth');
    if (rig.state().location === 'held') rig.use('hearth');
    expect(rig.state()).toMatchObject({ location: 'hearth', live: id });
    const second = items().all().find((item) => item.kind === 'piece' && item.name === 'Bar' && item.id !== id)!;
    for (const other of [second.id, named('Pick').id]) {
      rig.use(`item:${other}`);
      expect(items().inHands()?.id).toBe(other);
      rig.standAt('hearth');
      expect(rig.hud.setPrompt).not.toContain('coals');
      rig.press('KeyE');
      expect(rig.state()).toMatchObject({ location: 'hearth', live: id });
      const held = items().inHands();
      if (held) items().move(held.id, { at: 'floor', place: 'smithy', pose: { x: 1.4, y: 0, z: 1.2, yaw: 0 } });
      rig.frame();
    }
  });

  it('is taken from the tub before what lies at the tub\'s foot, by one press', () => {
    open();
    const { id } = named('Bar');
    rig.use(`item:${id}`);
    rig.use('tub');
    expect(rig.state().location).toBe('tub');
    items().move(named('Pick').id, { at: 'floor', place: 'smithy', pose: { x: 0.38, y: 0, z: -1.5, yaw: Math.PI } });
    const pick = `item:${named('Pick').id}`;
    rig.standAt('tub');
    const at = { ...rig.player };
    let both = false;
    for (let dYaw = -0.4; dYaw <= 0.4 && !both; dYaw += 0.04) for (let pitch = -1.3; pitch <= -0.4 && !both; pitch += 0.04) {
      Object.assign(rig.player, { ...at, yaw: at.yaw + dYaw, pitch });
      rig.frame();
      const { target, aimed } = rig.state();
      both = target === 'tub' && aimed === pick;
    }
    expect(both, 'a look at the tub with the pick behind it').toBe(true);
    expect(rig.hud.setPrompt).not.toContain('pick up');
    rig.press('KeyE');
    expect(rig.state()).toMatchObject({ location: 'held', hands: null });
  });

  it('keeps the shape it was given on the anvil', () => {
    open();
    const id = heatBar(1100);
    const before = structuredClone(items().get(id) as PieceItem);
    rig.use('anvil');
    expect(rig.state().location).toBe('anvil');
    for (let i = 0; i < 40; i++) rig.swing(0.6);
    rig.press('KeyE');
    expect(rig.state().location).toBe('held');
    const error = vi.spyOn(console, 'error');
    toOpenGround();
    rig.press('KeyE');
    expect(error).not.toHaveBeenCalled();
    const after = items().get(id) as PieceItem;
    expect(after.piece.shape).not.toEqual(before.piece.shape);
    expect(after.piece.status.worked).toBe(true);
    expect(items().massKg(after)).toBeCloseTo(items().massKg(before), 3);
    expect(balance().held).toBeCloseTo(balance().owed, 6);
  });
});

describe('saving', () => {
  it('brings everything back as it was: the hill, the items, the clock, the player and the bar in the tongs', async () => {
    open();
    const pick = named('Pick'), bar = named('Bar');
    rig.use(`item:${pick.id}`);
    const loose = digBog();
    items().move(pick.id, { at: 'floor', place: 'smithy', pose: { x: 1.4, y: 0, z: 1.2, yaw: 0 } });
    for (const [x, z] of [[1.4, 3.6], [1.4, 1.9]] as const) rig.walkTo(x, z);
    rig.use(`item:${bar.id}`);
    rig.takeInTongs();
    expect(rig.state().live).toBe(bar.id);
    const saved = await rig.leaveAndSave();
    // Each track adds a part of its own.
    expect(Object.keys(saved.parts)).toEqual(expect.arrayContaining(['building', 'items', 'journey', 'rock', 'smelting', 'smithy']));
    const was = { items: structuredClone(items().all()), atH: rig.journey.hoursNow(), player: { ...rig.player } };
    rig.close();
    open({ saved });
    expect(items().all()).toEqual(was.items);
    expect(rig.state()).toMatchObject({ live: bar.id, location: 'held', saves: true });
    // The rig has let a few frames pass.
    expect(rig.journey.hoursNow() - was.atH).toBeCloseTo(0, 2);
    expect(rig.player.x).toBeCloseTo(was.player.x, 6);
    expect(rig.player.z).toBeCloseTo(was.player.z, 6);
    expect(rig.player.yaw).toBeCloseTo(was.player.yaw, 6);
    expect(rig.journey.fixtures('smithy').map((one) => one.id), 'the lump still lies in the bog').toContain(loose.id);
    expect((await rig.leaveAndSave()).parts.rock, 'and the hole is in the hill').toEqual(saved.parts.rock);
  });

  it('is one moment: hours the rock slept through are not lost by it', async () => {
    open();
    rig.seconds(60);
    const saved = await rig.leaveAndSave();
    expect(saved.atH - saved.rockAtH).toBeCloseTo(60 * DAY.hoursPerRealS, 2);
    rig.close();
    open({ saved });
    const told = rockHours();
    toMouth();
    expect(told().hours).toBeCloseTo(told().atH - DAY.startH, 2);
  });

  it('keeps a save it cannot read, says so, and plays on without writing', async () => {
    open();
    const saved = await rig.leaveAndSave();
    for (const part of ['items', 'smithy', 'rock'] as const) {
      rig.close();
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const spoilt: JourneySave = { ...saved, parts: { ...saved.parts, [part]: { version: 99, data: null } } };
      open({ saved: spoilt });
      expect(rig.state().saves, part).toBe(false);
      rig.seconds(12);
      rig.frame(10, false);
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(rig.saves.count, part).toBe(0);
      expect(rig.said.join(' '), part).toContain('nothing you do now is saved');
      expect(error).toHaveBeenCalled();
      error.mockRestore();
    }
  });

  it('writes nothing where the store may hold a save nobody has read, and says so', async () => {
    for (const canSave of [false, true]) {
      open({ canSave });
      rig.seconds(2);
      rig.frame(10, false);
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(rig.saves.count > 0).toBe(canSave);
      expect(rig.state().saves).toBe(canSave);
      expect(rig.said.join(' ').includes('could not be opened')).toBe(!canSave);
      rig.close();
    }
  });

  it('stops when the hill breaks, and the player is told, once', async () => {
    open();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    rig.rock.send({ type: 'blow' } as never);
    rig.seconds(30);
    expect(rig.state().saves).toBe(false);
    expect(rig.said.filter((text) => text.includes('Something broke in the hill'))).toHaveLength(1);
    await expect(rig.leaveAndSave()).rejects.toThrow('not saved');
    error.mockRestore();
  });

  it('leaves a forge and items that agree when only one of them could be read', async () => {
    open();
    const { id } = named('Bar');
    rig.use(`item:${id}`);
    rig.takeInTongs();
    const saved = await rig.leaveAndSave();
    const spoil = (part: 'items' | 'smithy'): JourneySave => ({ ...saved, parts: { ...saved.parts, [part]: { version: 99, data: null } } });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    rig.close();
    open({ saved: spoil('items') });
    expect(items().all().length, 'what lies in the ruin').toBeGreaterThan(5);
    expect(rig.state().live).toBeNull();
    rig.use(`item:${named('Bar').id}`);
    expect(items().inHands(), 'the hands are free').not.toBeNull();
    rig.close();
    open({ saved: spoil('smithy') });
    expect(rig.state().live).toBeNull();
    expect(items().get(id)!.where).toMatchObject({ at: 'floor', place: 'smithy' });
    rig.use(`item:${id}`);
    rig.takeInTongs();
    expect(rig.state().live, 'and the forge takes it again').toBe(id);
    error.mockRestore();
  });
});

describe('resting', () => {
  it('passes the hours until morning', () => {
    open();
    rig.use('cot');
    expect(rig.journey.hoursNow() % 24).toBeCloseTo(DAY.wakeH, 1);
    expect(Math.floor(rig.journey.hoursNow() / 24)).toBe(1);
    expect(rig.said.at(-1)).toBe('Morning, day 2.');
  });

  it('passes them once for the rock, which sleeps meanwhile', () => {
    open();
    const told = rockHours();
    rig.seconds(30);
    rig.use('cot');
    toMouth();
    expect(told().hours).toBeGreaterThan(20);
    expect(told().hours).toBeCloseTo(told().atH - DAY.startH, 1);
  });
});
