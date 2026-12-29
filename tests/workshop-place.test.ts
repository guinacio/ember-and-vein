/** The workshop in a Journey, played without a browser: building, hauling, storing, fuel, wet joints, light and the save. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DirectionalLight, Light } from 'three';
import type { HeapItem, NewItem, TimberItem } from '../src/contracts/item';
import { FINISHED_HEARTH, RUINED_HEARTH } from '../src/contracts/building';
import { buildOf, type Need } from '../src/game/building/builds';
import { CUTS, GREEN, SEASONED } from '../src/game/building/timber';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 60_000 });

let rig: JourneyRig;
const open = (options?: Parameters<typeof openJourney>[0]) => (rig = openJourney(options));
afterEach(() => rig.close());

const items = () => rig.journey.items;
const provides = () => rig.journey.provides();
const workshop = () => rig.state().workshop as { sites: { id: string; build: string; steps: number }[]; fuel: { charcoal: number; cordwood: number }; barrow: { place: string; x: number; z: number } | null; chimneyM: number };
const balance = () => {
  const { in: came, out } = items().ledger();
  const sum = (by: object) => Object.values(by).reduce((a: number, b: number) => a + b, 0);
  return { held: items().all().reduce((kg, item) => kg + items().massKg(item), 0), owed: sum(came) - sum(out) };
};
const floor = (x: number, z: number) => ({ at: 'floor', place: 'smithy', pose: { x, y: 0, z, yaw: 0 } }) as const;
const quality = { hardnessHV: 120, toughness01: 0.8, fit01: 0.9, c: 0.1, s: 0, p: 0, slag: 2 };
/** Puts what a need asks for on the ground, as another track's work would have. */
const bring = (need: Need, x: number, z: number, moisture01 = SEASONED): number[] => {
  const where = floor(x, z);
  const things: NewItem[] = 'stuff' in need ? [{ kind: 'heap', stuff: need.stuff, massKg: need.kg, where }]
    : 'part' in need ? [{ kind: 'part', part: need.part, count: need.count, quality, where }]
      : 'thing' in need ? [{ kind: 'thing', thing: need.thing, where }]
        : Array.from({ length: need.count }, () => {
          const { count: _, ...size } = CUTS[need.timber as keyof typeof CUTS];
          return { kind: 'timber' as const, form: need.timber, wood: need.wood ?? 'larch', ...size, moisture01, where };
        });
  return things.map((thing) => {
    const added = items().add(thing, 'gift');
    if (!added.ok) throw new Error(added.why);
    return added.id;
  });
};
const heap = (stuff: string) => items().all().filter((item): item is HeapItem => item.kind === 'heap' && item.stuff === stuff);
const kgOf = (stuff: string) => heap(stuff).reduce((kg, item) => kg + item.massKg, 0);
/** Strokes until the work lets go of the hands. */
const workOn = (most = 60) => {
  for (let i = 0; i < most && rig.state().work; i++) {
    rig.left(true);
    rig.frame(8);
    rig.left(false);
    rig.frame(2);
  }
  return rig.state().work;
};
/** Builds something in a fixed place with everything it needs lying by. */
const raise = (build: string, id = build) => {
  const { stand, steps } = buildOf(build);
  const at = stand.at === 'fixed' ? stand.spots[0]! : { x: 0, z: 0 };
  const [x, z] = at.z < 2.4 ? [at.x < 0 ? -0.2 : 1.4, at.z < 0 ? -0.4 : 1.5] : [at.x + 1.6, at.z + 0.2];
  for (const need of steps.flatMap((step) => step.takes)) bring(need, x, z);
  rig.use(`site:${id}`);
  expect(workOn(), build).toBeNull();
};
const nights = (count: number) => {
  for (let i = 0; i < count; i++) rig.use('cot');
};
const named = (name: string) => items().all().find((item) => (item.kind === 'piece' && item.name === name) || (item.kind === 'thing' && item.thing === name))!;
const drop = () => {
  for (const item of items().all()) if (item.where.at === 'hands') items().move(item.id, floor(1.4, 1));
};

describe('the ruin', () => {
  it('gives an orange fire, a draughty room, the stations that work and a place to break up a bloom', () => {
    open();
    expect(provides()).toMatchObject({ hearth: RUINED_HEARTH, draught: 1.2, barrow: false, chimneyM: 0.9 });
    expect([...provides().stations].sort()).toEqual(['anvil', 'bellows', 'hearth', 'magnet', 'tub']);
    expect(provides().units.map((unit) => unit.kind).sort()).toEqual(['dressingStone', 'stump']);
  });

  it('becomes the finished smithy: every build in its place, stations, units and Free forge\'s own hearth', () => {
    open();
    const inOrder = ['clearHearth', 'firepot14', 'firepot18', 'chimney30', 'chimney45', 'temperPlate', 'steelBox', 'roof', 'door', 'workbench', 'grindstone', 'oilPot'];
    for (const build of inOrder) raise(build);
    rig.walkTo(1.4, 1.9);
    rig.walkTo(1.4, 6.8);
    raise('clamp', 'clamp1');
    for (const build of ['roastPit', 'bloomery', 'barrow']) raise(build);
    expect(rig.state().happened).toEqual(expect.arrayContaining(['built']));
    // Clay and mortar want their night.
    expect(provides().units.map((unit) => unit.kind)).not.toContain('bloomery');
    Object.assign(rig.player, { x: 1.4, z: 1.9 });
    nights(1);
    expect(provides()).toMatchObject({ hearth: FINISHED_HEARTH, draught: 1, barrow: true, chimneyM: 4.5 });
    expect(provides().stations).toEqual(new Set(['hearth', 'bellows', 'anvil', 'tub', 'magnet', 'plate', 'oil', 'vise', 'grindstone']));
    expect(provides().units.map((unit) => unit.kind).sort()).toEqual(['bloomery', 'clamp', 'dressingStone', 'roastPit', 'steelBox', 'stump']);
    expect(balance().held).toBeCloseTo(balance().owed, 5);
    // The bench's own station answers now.
    rig.standAt('vise');
    expect(rig.state().target).toBe('vise');
  });

  it('hides nothing of Free forge\'s room for good, and keeps the number of lights', () => {
    open();
    const lights = () => {
      let count = 0;
      rig.place().scene.traverseVisible((one) => void (count += Number((one as Light).isLight)));
      return count;
    };
    const before = lights();
    raise('workbench');
    nights(1);
    expect(lights()).toBe(before);
  });
});

describe('a unit that smelting has used up', () => {
  it('a burnt clamp leaves free ground, and a bloomery wants its broken ring laid again', () => {
    open();
    rig.walkTo(1.4, 1.9);
    rig.walkTo(1.4, 6.8);
    raise('clamp', 'clamp1');
    raise('bloomery');
    Object.assign(rig.player, { x: 1.4, z: 1.9 });
    nights(1);
    const unit = (kind: string) => provides().units.find((one) => one.kind === kind);
    unit('clamp')!.spent();
    unit('bloomery')!.spent();
    rig.frame(2);
    expect(unit('clamp')).toBeUndefined();
    expect(unit('bloomery')).toBeUndefined();
    expect(workshop().sites.map((site) => [site.build, site.steps])).toEqual([['bloomery', 4]]);
    rig.walkTo(1.4, 6.8);
    for (const need of buildOf('bloomery').steps.at(-1)!.takes) bring(need, 1.7, 10.7);
    rig.use('site:bloomery');
    expect(workOn()).toBeNull();
    Object.assign(rig.player, { x: 1.4, z: 1.9 });
    nights(1);
    expect(unit('bloomery')).toBeDefined();
    raise('clamp', 'clamp1');
    expect(unit('clamp')).toBeDefined();
  });
});

describe('building by hand', () => {
  it('goes act by act, waits half done, and takes the materials of one step only when it begins', () => {
    open();
    raise('clearHearth');
    expect(kgOf('fieldstone'), 'good stones go to the pile').toBe(60);
    expect(['temperPlate', 'oilPot', 'compass'].map((thing) => named(thing)?.where.at)).toEqual(['floor', 'floor', 'floor']);
    for (const need of buildOf('chimney30').steps[0]!.takes) bring(need, -0.2, -0.4);
    rig.use('site:chimney30');
    rig.swing(0.5);
    expect(kgOf('buildingStone')).toBe(0);
    expect(workshop().chimneyM, 'not yet').toBe(0.9);
    rig.press('KeyE');
    expect(rig.state().work).toBeNull();
    rig.use('site:chimney30');
    expect(rig.hud.setPrompt).toContain('corner stones');
    workOn();
    expect(workshop().chimneyM).toBe(1.2);
    expect(provides().hearth.peakK).toBeGreaterThan(RUINED_HEARTH.peakK);
    rig.standAt('site:chimney30');
    expect(rig.hud.setPrompt).toContain('bring 51 kg of building stone');
  });

  it('forgets a stroke that Esc cut off', () => {
    open();
    rig.use('site:clearHearth');
    rig.left(true);
    rig.seconds(0.5);
    rig.frame(1, false);
    rig.left(false);
    rig.frame(3);
    expect(workshop().sites[0]!.steps).toBe(0);
  });

  it('a full fire on wet mortar blows the joints, and the chimney is lower until they are pointed', () => {
    open();
    raise('clearHearth');
    for (const need of buildOf('chimney30').steps[0]!.takes) bring(need, -0.2, -0.4);
    rig.use('site:chimney30');
    workOn();
    rig.lookAt(1.4, 0, 1);
    rig.use('hearth');
    expect(rig.state().lit).toBe(true);
    rig.standAt('bellows');
    for (let i = 0; i < 80 && workshop().chimneyM > 1; i++) {
      rig.swing(0.3);
      rig.seconds(0.6);
    }
    expect(workshop().chimneyM).toBe(0.9);
    expect(rig.said).toContain('Steam hisses out of the wet joints.');
    expect(rig.said.join(' ')).toContain('blew out of the joints');
    expect(rig.state().happened).toContain('mortarFailed');
    bring({ stuff: 'mortar', kg: 4 }, -0.2, -0.4);
    rig.use('site:chimney30');
    workOn(3);
    expect(workshop().chimneyM).toBe(1.2);
  });
});

describe('the hearth\'s fuel', () => {
  it('is burnt by the hour, dies to ash, and is fed from the hands, with every kilogram in the ledger', () => {
    open();
    rig.use('hearth');
    rig.seconds(4);
    nights(2);
    expect(workshop().fuel.charcoal).toBe(0);
    expect(provides().hearth.peakK).toBeLessThan(750);
    expect(rig.said.join(' ')).toContain('ash');
    items().split(heap('charcoal')[0]!.id, { massKg: 10 }, { at: 'hands' });
    rig.use('fuel');
    expect(workshop().fuel.charcoal).toBeCloseTo(10, 1);
    expect(provides().hearth).toEqual(RUINED_HEARTH);
    expect(items().ledger().out.fire).toBeCloseTo(10, 6);
  });
});

describe('storing', () => {
  const place = (plan: string, x: number, z: number, yaw: number) => {
    for (const need of buildOf(plan).steps.flatMap((step) => step.takes)) bring(need, x, z);
    Object.assign(rig.player, { x, z, yaw, pitch: -0.3 });
    rig.frame();
    choose(plan);
    expect(rig.state().work).toBe('place');
    rig.press('KeyE');
    workOn();
    expect(rig.state().work).toBeNull();
    return workshop().sites.at(-1)!;
  };
  /** Through the drawings by the door, as a player without a ledger does. */
  const choose = (plan: string) => {
    const at = { ...rig.player };
    rig.use('drawings');
    const wheel = vi.spyOn(rig.host.input, 'wheelDelta').mockReturnValue(1);
    for (let i = 0; i < 40 && !String(rig.hud.setPrompt).startsWith(buildOf(plan).name); i++) rig.frame();
    wheel.mockRestore();
    Object.assign(rig.player, at);
    rig.press('KeyE');
    rig.frame();
  };

  it('a bar rack goes against a wall, takes bars, and comes down again with all its oak and iron', () => {
    open();
    const { id } = place('barRack', -0.4, 1.2, Math.PI);
    const [post] = items().all().filter((item) => item.kind === 'timber');
    expect(post).toBeUndefined();
    const holder = provides().holders.find((one) => one.id === id)!;
    expect(holder.slots.every((slot) => slot.z > 1.9 && slot.z < 2.4), 'by the south wall').toBe(true);
    const bar = named('Bar');
    rig.use(`item:${bar.id}`);
    rig.use(`holder:${id}`);
    expect(items().get(bar.id)!.where).toMatchObject({ at: 'holder', holder: id });
    rig.hold('ShiftLeft');
    expect(() => rig.use(`holder:${id}`), 'not with a bar on it').toThrow();
    items().move(bar.id, floor(1.4, 1));
    rig.hold('ShiftLeft');
    rig.use(`holder:${id}`);
    rig.hold();
    expect(provides().holders.map((one) => one.id)).toEqual(['rack', 'pegs']);
    expect(items().all().filter((item) => item.kind === 'timber')).toHaveLength(2);
    expect(items().all().find((item) => item.kind === 'part')).toMatchObject({ part: 'bracket', count: 2 });
    expect(balance().held).toBeCloseTo(balance().owed, 5);
  });

  it('a place only marked out can be walked through, waits for its wood, and can be given up', () => {
    open();
    const at = { x: -0.4, z: 0.7, yaw: Math.PI, pitch: -0.3 };
    Object.assign(rig.player, at);
    choose('barRack');
    rig.press('KeyE');
    expect(rig.said.at(-1)).toContain('Marked out');
    const [site] = workshop().sites;
    expect(site).toMatchObject({ build: 'barRack', steps: 0 });
    expect(rig.walkTo(-0.4, 2.1), 'nothing stands there').toBe(true);
    rig.walkTo(-0.4, 0.7);
    rig.hold('ShiftLeft');
    rig.use(`site:${site!.id}`);
    rig.hold();
    expect(workshop().sites).toHaveLength(0);
  });

  it('nobody walls themselves in, two marked places cannot close the way between them, and nothing is set on the only pick', () => {
    open();
    Object.assign(rig.player, { x: -0.4, z: 0.7, yaw: Math.PI });
    choose('barRack');
    rig.press('KeyE');
    const [site] = workshop().sites;
    for (const need of buildOf('barRack').steps[0]!.takes) bring(need, -0.4, 0.9);
    // Into the marked place itself, and to work from there.
    Object.assign(rig.player, { x: -0.4, z: 2.1, yaw: 0, pitch: -1.2 });
    rig.journey.fixtures('smithy').find((one) => one.id === `site:${site!.id}`)!.use();
    workOn(2);
    expect(rig.said.at(-1)).toBe('You are standing in its place.');
    expect(workshop().sites[0]!.steps).toBe(0);

    const pick = named('Pick');
    items().move(pick.id, floor(-0.2, -0.75 + 1.35));
    Object.assign(rig.player, { x: -0.2, z: 1.9, yaw: 0 });
    choose('oreBin');
    expect(rig.hud.setPrompt).toContain('Something stands there already');
    rig.right(true);
    rig.right(false);

    // One bin leaves a way past to the west of it and one to the east; the second may take only what is left over.
    items().move(pick.id, { at: 'holder', holder: 'rack', slot: 3 });
    const marked = () => workshop().sites.length;
    let refused = 0;
    for (let x = -1.2; x <= 0.7; x += 0.2) {
      Object.assign(rig.player, { x, z: -0.05 + 1.35 + 0.6, yaw: 0, pitch: -0.4 });
      const before = marked();
      choose('oreBin');
      const why = String(rig.hud.setPrompt);
      rig.press('KeyE');
      if (marked() === before) refused += Number(why.includes('It would block the'));
      if (rig.state().work) rig.right(true);
      rig.right(false);
    }
    expect(marked()).toBeGreaterThan(1);
    expect(refused, 'the last gap stays').toBeGreaterThan(0);
  });

  it('nothing goes where it would block the door', () => {
    open();
    Object.assign(rig.player, { x: 1.4, z: 0.6, yaw: Math.PI });
    choose('oreBin');
    expect(rig.hud.setPrompt).toContain('It would block the door');
    rig.press('KeyE');
    expect(workshop().sites).toHaveLength(0);
    rig.right(true);
    expect(rig.state().work).toBeNull();
  });

  it('a bin takes more of what is in it, and nothing else', () => {
    open();
    const { id } = place('bunker', -0.6, 0.4, Math.PI);
    items().split(heap('charcoal')[0]!.id, { massKg: 8 }, { at: 'hands' });
    rig.use(`holder:${id}`);
    items().split(heap('charcoal').find((one) => one.where.at === 'floor')!.id, { massKg: 7 }, { at: 'hands' });
    rig.use(`holder:${id}`);
    expect(items().inHolder(id)).toMatchObject([{ stuff: 'charcoal', massKg: 15 }]);
    bring({ stuff: 'sand', kg: 5 }, 1.4, 1);
    items().move(heap('sand')[0]!.id, { at: 'hands' });
    rig.frame();
    expect(rig.journey.fixtures('smithy').find((one) => one.id === `holder:${id}`)!.prompt()).toBeNull();
  });

  it('the belt takes three small things and the basket 25 kg, by B and V', () => {
    open();
    const { id } = named('lamp');
    rig.use(`item:${id}`);
    rig.press('KeyB');
    expect(items().get(id)!.where).toEqual({ at: 'belt', slot: 0 });
    rig.press('KeyB');
    expect(items().inHands()?.id).toBe(id);
    rig.press('KeyB');
    bring({ thing: 'basket' }, 1.4, 1);
    rig.use(`item:${named('basket').id}`);
    expect(named('basket').where).toEqual({ at: 'back' });
    for (const kg of [15, 15]) {
      items().split(heap('cordwood')[0]!.id, { massKg: kg }, { at: 'hands' });
      rig.press('KeyV');
    }
    const inBasket = heap('cordwood').filter((one) => one.where.at === 'basket');
    expect(inBasket).toHaveLength(1);
    expect(inBasket[0]!.massKg).toBeCloseTo(25, 6);
    expect((items().inHands() as HeapItem).massKg, 'the rest stays in the hands').toBeCloseTo(5, 6);
    drop();
    rig.press('KeyV');
    expect((items().inHands() as HeapItem).massKg).toBeCloseTo(25, 6);
  });

  it('does not reach for belt or basket while other work has the hands', () => {
    open();
    const { id } = named('lamp');
    items().move(id, { at: 'belt', slot: 0 });
    rig.use('site:clearHearth');
    rig.press('KeyB');
    expect(items().get(id)!.where.at).toBe('belt');
  });
});

describe('the barrow', () => {
  const ready = () => {
    open();
    rig.walkTo(1.4, 1.9);
    rig.walkTo(1.4, 6.8);
    raise('barrow');
  };

  it('carries 80 kg from the yard, is tipped out, and stands where it was left after a reload', async () => {
    ready();
    bring({ stuff: 'bogIron', kg: 100 }, 1.8, 11.6);
    for (let i = 0; i < 4; i++) {
      items().split(heap('bogIron').find((one) => one.where.at === 'floor')!.id, { massKg: 25 }, { at: 'hands' });
      rig.use('barrow');
    }
    expect(heap('bogIron').find((one) => one.where.at === 'barrow')!.massKg).toBeCloseTo(80, 6);
    expect(items().inHands(), 'what does not fit stays in the hands').toMatchObject({ massKg: 20 });
    items().move(items().inHands()!.id, floor(2.6, 12));
    rig.use('barrow');
    expect(rig.state().work).toBe('barrow');
    expect(rig.walkTo(1.3, 9.5)).toBe(true);
    expect(rig.walkTo(1.6, 7)).toBe(true);
    const at = workshop().barrow!;
    expect(Math.hypot(at.x - rig.player.x, at.z - rig.player.z)).toBeCloseTo(1, 1);
    rig.left(true);
    rig.frame();
    rig.left(false);
    rig.press('KeyE');
    expect(rig.state().work).toBeNull();
    expect(items().all().filter((item) => item.where.at === 'barrow')).toHaveLength(0);
    const kept = workshop().barrow!;
    const saved = await rig.leaveAndSave();
    const was = structuredClone(items().all()), sites = workshop().sites;
    rig.close();
    open({ saved });
    expect(items().all()).toEqual(was);
    expect(workshop().barrow).toEqual(kept);
    expect(workshop().sites).toEqual(sites);
    expect(provides().barrow).toBe(true);
    expect(rig.state().saves).toBe(true);
  });

  it('goes round the bend into the mine in the player\'s hands, and back', () => {
    ready();
    rig.use('barrow');
    for (const [x, z] of [[1.3, 9.5], [1.6, 7], [8.4, 7], [12, 7.1], [13.6, 6.3], [14.3, 5.75]] as const) expect(rig.walkTo(x, z), `to ${x}`).toBe(true);
    rig.frame(3);
    expect(rig.state()).toMatchObject({ place: 'mine', work: 'barrow' });
    expect(workshop().barrow!.place).toBe('mine');
    // It cannot be pushed into the face.
    rig.walkTo(16.5, 5.2);
    expect(rig.walkTo(20, 5.2)).toBe(false);
    expect(rig.player.x).toBeLessThan(19.6);
    for (const [x, z] of [[15.6, 5.2], [13.4, 6.4]] as const) expect(rig.walkTo(x, z), `back to ${x}`).toBe(true);
    rig.frame(3);
    expect(rig.state()).toMatchObject({ place: 'smithy', work: 'barrow' });
  });
});

describe('timber and stone', () => {
  const toBank = () => {
    rig.walkTo(1.4, 1.9);
    rig.walkTo(1.4, 6.8);
    rig.walkTo(0.9, 11.6);
  };

  it('a larch is felled with axe and saw, sawn on the trestles, and dries under cover', () => {
    open();
    toBank();
    expect(() => rig.use('tree:larch')).not.toThrow();
    expect(rig.said.at(-1)).toContain('wants an axe');
    for (const thing of ['axe', 'woodSaw']) bring({ thing }, -1.6, 13.2);
    rig.use('tree:larch');
    workOn();
    const logs = () => items().all().filter((item): item is TimberItem => item.kind === 'timber' && item.form === 'log');
    expect(logs()).toHaveLength(6);
    expect(items().ledger().in.wood).toBeCloseTo(288, 0);
    rig.use('trestles');
    workOn(4);
    if (rig.state().work) rig.press('KeyE');
    const posts = items().all().filter((item): item is TimberItem => item.kind === 'timber' && item.form === 'post');
    expect(posts).toHaveLength(1);
    expect(logs()).toHaveLength(5);
    expect(balance().held).toBeCloseTo(balance().owed, 5);
    const [post] = posts, left = logs()[0]!;
    items().move(post!.id, floor(1.4, 1));
    Object.assign(rig.player, { x: 1.4, z: 1.9 });
    nights(2);
    const now = (id: number) => (items().get(id) as TimberItem).moisture01;
    expect(now(post!.id)).toBeLessThan(GREEN - 0.25);
    expect(now(left.id), 'slower in the open').toBeGreaterThan(now(post!.id) + 0.15);
    expect(items().ledger().out.air).toBeGreaterThan(1);
  });

  it('clay, sand and stone come from the stream, and lime and sand make mortar', () => {
    open();
    toBank();
    for (const stuff of ['clay', 'sand', 'fieldstone']) {
      rig.use(`dig:${stuff}`);
      workOn();
      expect(items().inHands()).toMatchObject({ stuff, massKg: 25 });
      items().move(items().inHands()!.id, floor(1.6, 11.6));
    }
    bring({ stuff: 'quicklime', kg: 5 }, 1.6, 11.6);
    rig.use('trough');
    workOn();
    expect(kgOf('mortar')).toBe(22);
    expect(kgOf('sand')).toBe(10);
    expect(kgOf('quicklime')).toBe(0);
  });

  it('a post is stood and wedged under the roof of the drift', () => {
    open();
    rig.walkTo(1.4, 1.9);
    for (const [x, z] of [[1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [18.5, 5.2]] as const) expect(rig.walkTo(x, z)).toBe(true);
    const [id] = bring({ timber: 'post', count: 1 }, 18, 5.2);
    items().move(id!, { at: 'hands' });
    const send = vi.spyOn(rig.rock, 'send');
    rig.frame(3);
    expect(rig.hud.setPrompt).toContain('stand the post');
    for (let i = 0; i < 4; i++) rig.swing(0.4);
    const set = send.mock.calls.map(([command]) => command).find((command) => command.type === 'setProp');
    expect(set).toMatchObject({ prop: { kind: 'prop', wood: 'larch', tight01: 1 } });
    expect(items().get(id!)).toBeUndefined();
  });
});

describe('the day', () => {
  it('changes the light with the clock, and never the number of lights', async () => {
    open();
    const saved = await rig.leaveAndSave();
    const seen = [6, 12, 19, 23].map((hour) => {
      rig.close();
      open({ saved: { ...saved, atH: hour, rockAtH: hour } });
      rig.frame();
      let lights = 0;
      rig.place().scene.traverse((one) => void (lights += Number((one as Light).isLight)));
      const sun = rig.place().scene.getObjectByName('sky:sun') as DirectionalLight;
      return { lights, power: sun.intensity, colour: sun.color.getHex(), side: Math.sign(sun.position.x - sun.target.position.x), shine: rig.place().scene.environmentIntensity };
    });
    const [morning, noon, dusk, night] = seen;
    expect(new Set(seen.map((one) => one.lights)).size).toBe(1);
    expect(new Set(seen.map((one) => one.colour)).size).toBe(4);
    expect(noon!.power).toBeGreaterThan(morning!.power);
    expect(morning!.power).toBeGreaterThan(dusk!.power);
    expect(dusk!.power).toBeGreaterThan(night!.power);
    expect(noon!.shine).toBeGreaterThan(night!.shine);
    expect([morning!.side, dusk!.side], 'from the east, then the west').toEqual([1, -1]);
  });
});
