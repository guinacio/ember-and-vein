/**
 * Picking things up and setting them down, anywhere (docs/05 §7). Every item on a floor, in a holder or in the barrow can
 * be seen and taken, and what the hands or the tongs hold goes into a free place in a holder or down on the floor. Small
 * things hang on the belt (B), and the basket on the back takes the rest (V).
 */
import * as THREE from 'three';
import type { Holder, Provides } from '../../contracts/building';
import { CARRY, type Done, type HeapItem, type Item, type ItemId, type Where } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import { ROCK } from '../../contracts/rock';
import type { Hint } from '../../contracts/presentation';
import { SITE } from '../../contracts/site';
import { asideOf } from '../../game/items/aside';
import { cooled, HANDS_BEAR_K, hottestK } from '../../game/items/cooling';
import { fitsBasket, isSmall, itemName } from '../../game/items/store';
import type { BinSize } from '../../game/building/builds';
import { woodWord } from '../../game/building/timber';
import { teach } from '../../game/lessons';
import { timberBox, type Resting, type TimberPiles } from '../../world/workshop/piles';
import type { AreaFrame, AreaHost, Fixture } from '../areas/area';
import { covers, overlap, type Covers, type Pose } from './floor';
import { volumeOf, type Supply } from './supply';

/**
 * Where a thing goes down, ahead of the feet and to the right of them (m): a step ahead where that is free, else beside
 * what lies there, the nearest first.
 */
const SET_DOWN: readonly (readonly [aheadM: number, rightM: number])[] = [
  [0.7, 0], [0.7, 0.3], [0.7, -0.3], [1, 0], [0.45, 0], [1, 0.4], [1, -0.4], [0.7, 0.6], [0.7, -0.6], [1.3, 0], [0.45, 0.6], [0.45, -0.6], [1, 0.8], [1, -0.8],
];
/** What the tongs hold covers about this much floor. */
const IN_TONGS = new THREE.Box3(new THREE.Vector3(-0.15, 0, -0.03), new THREE.Vector3(0.15, 0.03, 0.03));
const NO_ROOM = 'There is no room to lay it down here.';
/** How far a found tool's upper end stands over the pegs it hangs by (m): the head of a sledge or an axe rests on them. */
const OVER_PEGS_M = 0.075;
/** Farther from the feet than this (m), loose rock is in nobody's way. */
const LOOSE_M = 3;
const BLOCK_KG_M3 = 2600;
/** The reticle finds a thing this far outside it (m): a bar on the ground is two fingers thick. */
const EASY_M = 0.04;
/**
 * A thing on the ground that is no longer than this (m) is found as one whole, from this far outside it: a compass or a lamp
 * is a hand wide. On a rack the next bar is nearer than that.
 */
const SMALL_M = 0.35, EASY_SMALL_M = 0.07;
/** What is higher than this in the smithy (m) hangs, and leaves the floor under it free. In the mine the floor itself climbs. */
const ON_WALL_Y = 0.8;
/** The floor of the barrow's tray. */
export const TRAY_Y = 0.44;
/** A cone at the slope that loose stuff rests at. */
const heapHeightM = (heap: Readonly<HeapItem>): number => 0.7 * Math.cbrt((3 * volumeOf(heap)) / (Math.PI * 0.7));

const CUBE = new THREE.BoxGeometry(1, 1, 1);
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });
export function fitBox(mesh: THREE.Mesh, box: THREE.Box3): THREE.Mesh {
  box.getSize(mesh.scale);
  box.getCenter(mesh.position);
  return mesh;
}
/** A box that nobody sees and the reticle rests on. They all share one shape and one material, so none is ever freed. */
export const unseenBox = (box: THREE.Box3): THREE.Mesh => fitBox(new THREE.Mesh(CUBE, UNSEEN), box);
/** The box of each part of a look, as large as it is and wherever it is now. */
function partBoxes(look: THREE.Object3D): THREE.Box3[] {
  const boxes: THREE.Box3[] = [];
  look.updateWorldMatrix(true, true);
  // A heap in a bin is drawn as a level, by its scale.
  const back = look.matrixWorld.clone().invert().premultiply(new THREE.Matrix4().makeScale(...look.scale.toArray())), at = new THREE.Matrix4();
  look.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    part.geometry.computeBoundingBox();
    boxes.push(part.geometry.boundingBox!.clone().applyMatrix4(at.multiplyMatrices(back, part.matrixWorld)));
  });
  return boxes;
}
const boxOf = (look: THREE.Object3D): THREE.Box3 => partBoxes(look).reduce((all, box) => all.union(box), new THREE.Box3());
/** What the reticle rests on, a little larger than the look. Round each part of a long thing: one box would hide what lies beside a handle. */
function easyTarget(look: THREE.Object3D, lies: boolean): THREE.Object3D {
  const parts = partBoxes(look), whole = parts.reduce((all, box) => all.union(box), new THREE.Box3());
  const size = whole.getSize(new THREE.Vector3()), small = lies && Math.max(size.x, size.y, size.z) < SMALL_M;
  const target = new THREE.Group();
  for (const box of small ? [whole] : parts) target.add(unseenBox(box.clone().expandByScalar(small ? EASY_SMALL_M : EASY_M)));
  return target;
}

/** What a person sees at a glance: "green oak post", "7 nails". Of Mara's hook only "hook", after an article. */
const the = (item: Readonly<Item>): string => {
  const name = itemName(item).replace(/^.*'s /, '').toLowerCase();
  return item.kind === 'timber' ? `${woodWord(item.moisture01)} ${name}` : item.kind === 'part' && item.count > 1 ? `${item.count} ${name}` : name;
};

export interface CarryPorts {
  provides(): Provides;
  supply: Supply;
  /** Draws the timber that lies about. */
  timber: TimberPiles;
  /** The barrow's tray, for what lies in it. Null: there is none. */
  tray(): { place: PlaceId; object: THREE.Object3D } | null;
  /** Inside of a bin (m): its heap is seen as a level. Null: not a bin. */
  binOf(holder: string): BinSize | null;
  /** Takes a piece of furniture down, or gives null when it is not one that comes down. */
  takeDown(holder: string): (() => void) | null;
}

interface Seen {
  place: PlaceId;
  into: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  /** A found tool on pegs, whose upper end is this far along its x (m). Lying down it is along x as a bar is, and here it hangs by that end. */
  hangsByM?: number;
}
const set = (object: THREE.Object3D, { into, x, y, z, yaw, roll, hangsByM }: Seen) => {
  object.position.set(x, y, z);
  object.rotation.set(roll, yaw, 0, 'YXZ');
  if (hangsByM !== undefined) object.rotateY(Math.PI / 2).translateX(OVER_PEGS_M - hangsByM);
  into.add(object);
};

export function createCarry(host: AreaHost, { provides, supply, timber, tray, binOf, takeDown }: CarryPorts) {
  const { items, input } = host;
  const layers = { smithy: new THREE.Group(), mine: new THREE.Group() };
  for (const place of ['smithy', 'mine'] as const) host.scenes[place].add(layers[place]);
  let fixtures: Fixture[] = [];
  /** The floor that is taken: what is set down there would lie in a heap, or through another thing. */
  let lying: { place: PlaceId; covers: Covers }[] = [];
  let stale = true;
  let shown: Provides | null = null;
  /** The side of the bend the barrow was on when its load was last laid out. */
  let trayIn: PlaceId | null = null;
  items.subscribe(() => void (stale = true));

  const tell = (done: Done) => {
    if (!done.ok) host.say(done.why);
    return done.ok;
  };
  /** Something is in the way of taking more. */
  const full = () => items.inHands() !== null || host.forge.live()?.location === 'held';
  const shift = () => input.held('ShiftLeft') || input.held('ShiftRight');
  const inside = (at: 'belt' | 'basket' | 'barrow') => items.all().filter((item) => item.where.at === at);
  const weigh = (list: readonly Readonly<Item>[]) => list.reduce((kg, item) => kg + items.massKg(item), 0);
  const basketOn = () => items.all().some((item) => item.where.at === 'back');

  /** It needs no hand, and there is room for it where it goes. */
  const besides = (item: Readonly<Item>) => {
    const aside = asideOf(item);
    return aside && !(aside.to.at === 'back' && basketOn()) ? aside : null;
  };
  /** It goes into the tongs: the hand does not bear it yet. */
  const warm = (item: Readonly<Item>) => item.kind === 'piece' && !item.handle && hottestK(cooled(item.rest, host.clock.atH)) > HANDS_BEAR_K;
  const take = (id: ItemId) => {
    const item = items.get(id);
    if (!item) return;
    if (warm(item)) return tell(host.forge.take(id));
    const aside = besides(item);
    if (aside && items.move(id, aside.to).ok) return host.say(aside.said, `aside:${item.id}`, aside.everyS);
    if (item.kind === 'heap' && items.massKg(item) > CARRY.basketKg) return tell(items.split(id, { massKg: CARRY.basketKg }, { at: 'hands' }));
    // In a bin its look was a level.
    host.look(item).scale.setScalar(1);
    tell(items.move(id, { at: 'hands' }));
  };
  const freeSlot = (holder: Holder): number => {
    const taken = new Set(items.inHolder(holder.id).map((item) => (item.where.at === 'holder' ? item.where.slot : -1)));
    return holder.slots.findIndex((_, slot) => !taken.has(slot));
  };
  /** What the hands or the tongs hold goes to `where`. */
  const put = (where: Where): Done => {
    const inHands = items.inHands();
    return inHands ? items.move(inHands.id, where) : host.forge.putAway(where);
  };
  const putIn = (holder: Holder): Done => {
    const held = items.inHands();
    return held ? supply.store(held, holder) : put({ at: 'holder', holder: holder.id, slot: Math.max(0, freeSlot(holder)) });
  };
  const takes = (holder: Holder, item: Readonly<Item>): boolean => freeSlot(holder) >= 0
    || (item.kind === 'heap' && items.inHolder(holder.id).some((one) => one.kind === 'heap' && one.stuff === item.stuff));

  const itemFixture = (item: Readonly<Item>, place: PlaceId, object: THREE.Object3D): Fixture => ({
    id: `item:${item.id}`, place, object,
    prompt() {
      const held = items.inHands();
      // With full hands the whole barrow takes what they hold.
      if (held && item.where.at === 'barrow') return null;
      if (held?.kind === 'heap' && item.kind === 'heap' && held.stuff === item.stuff) return `E — add to the ${the(item)}`;
      const aside = full() ? besides(item) : null;
      if (aside) return `E — take the ${the(item)} ${aside.how}`;
      if (full()) return null;
      if (warm(item)) return `Too warm for the hand   ·   ${host.forge.live() ? 'there is a bar in the forge already' : `E — take the ${the(item)} in the tongs`}`;
      return item.kind === 'heap' && item.massKg > CARRY.basketKg ? `E — take an armful of ${the(item)}` : `E — pick up the ${the(item)}`;
    },
    use() {
      const held = items.inHands();
      if (!held || besides(item)) return void take(item.id);
      // What is seen in a bin is its level, and the bin has only so much room.
      const holder = item.where.at === 'holder' ? host.holder(item.where.holder) : undefined;
      tell(holder ? supply.store(held, holder) : items.merge(held.id, item.id));
    },
  });
  const holderFixture = (holder: Holder): Fixture => {
    const box = new THREE.Box3(), bin = binOf(holder.id);
    for (const { x, y, z, yaw } of holder.slots) {
      const turned = Math.abs(Math.sin(yaw)) > 0.5;
      // A bin is found by its boards, which stand outside what is in it.
      const [w, d] = bin ? [bin.w / 2 + 2 * EASY_M, bin.d / 2 + 2 * EASY_M] : [0.3, 0.15];
      const half = new THREE.Vector3(turned ? d : w, 0.12, turned ? w : d);
      box.union(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), half.multiplyScalar(2)));
    }
    if (bin) box.max.y = holder.slots[0]!.y + bin.h;
    const object = unseenBox(box);
    layers[holder.place].add(object);
    const name = holder.name.toLowerCase(), into = bin ? 'in' : 'on';
    const mayFall = () => !full() && shift() && items.inHolder(holder.id).length === 0 ? takeDown(holder.id) : null;
    return {
      id: `holder:${holder.id}`, place: holder.place, object,
      prompt() {
        const held = items.inHands();
        if (held ? takes(holder, held) : full() && freeSlot(holder) >= 0) return `E — put it ${into} the ${name}`;
        if (bin && !full() && basketOn() && inside('basket').some((item) => item.kind === 'heap')) return `E — empty the basket in the ${name}`;
        return mayFall() ? `E — take the ${name} down` : null;
      },
      use() {
        const live = host.forge.live();
        if (live?.location === 'held' && live.hottestK > HANDS_BEAR_K) return host.say('It is still too hot to put away. Lay it on the ground.');
        const down = mayFall();
        if (full()) tell(putIn(holder));
        else if (down) down();
        else for (const item of inside('basket').filter((one) => one.kind === 'heap')) {
          if (!tell(supply.store(item, holder))) break;
        }
      },
    };
  };

  /** Where an item is seen: the pose of its slot, or on the ground. Null: nowhere, as in the basket. */
  const seenAt = (item: Readonly<Item>, load: Readonly<Item>[]): Seen | null => {
    const { where } = item;
    if (where.at === 'floor') return { place: where.place, into: layers[where.place], roll: 0, ...where.pose };
    if (where.at === 'holder') {
      const holder = provides().holders.find((one) => one.id === where.holder), slot = holder?.slots[where.slot];
      return holder && slot ? { place: holder.place, into: layers[holder.place], ...slot } : null;
    }
    const cart = where.at === 'barrow' ? tray() : null;
    if (!cart) return null;
    // Heaps lie one after another down the tray. Long things lie along it, on top, where they can be got at.
    const long = item.kind === 'timber' || (item.kind === 'thing' && item.thing !== 'basket') || item.kind === 'piece';
    const like = load.filter((one) => (one.kind === 'heap') === (item.kind === 'heap')), n = like.indexOf(item);
    const on = { place: cart.place, into: cart.object, roll: 0 };
    if (!long) return { ...on, x: 0, y: TRAY_Y + 0.05 * n, z: like.length > 1 ? 0.12 - 0.22 * (n % 3) : -0.12, yaw: 0 };
    const top = Math.max(0, ...load.map((one) => (one.kind === 'heap' ? heapHeightM(one) : 0)));
    return { ...on, x: ((n % 3) - 1) * 0.13, y: TRAY_Y + top + 0.12 * Math.floor(n / 3), z: 0, yaw: Math.PI / 2 };
  };

  const rebuild = () => {
    for (const layer of [layers.smithy, layers.mine]) layer.clear();
    tray()?.object.clear();
    const { holders } = provides();
    // Things before holders: of two under the reticle the nearer is used, and these lie inside the holder's box.
    fixtures = [];
    lying = [];
    const load = inside('barrow'), resting: Resting[] = [];
    const found = (item: Readonly<Item>, at: Seen, easy: THREE.Object3D) => {
      set(easy, at);
      fixtures.push(itemFixture(item, at.place, easy));
    };
    for (const item of items.all()) {
      const at = seenAt(item, load);
      if (!at) continue;
      if (item.kind === 'timber' && item.where.at !== 'barrow') {
        resting.push({ item, ...at });
        if (item.where.at === 'floor') lying.push({ place: at.place, covers: covers(timberBox(item), at) });
        found(item, at, new THREE.Group().add(unseenBox(timberBox(item).expandByScalar(EASY_M))));
        continue;
      }
      const look = host.look(item);
      look.removeFromParent();
      look.position.set(0, 0, 0);
      look.rotation.set(0, 0, 0);
      look.scale.setScalar(1);
      look.visible = true;
      const bin = item.where.at === 'holder' ? binOf(item.where.holder) : null;
      if (bin && item.kind === 'heap') {
        const size = new THREE.Box3().setFromObject(look).getSize(new THREE.Vector3());
        const level = volumeOf(item) / (bin.w * bin.d);
        // Heaped a little in the middle, from board to board.
        look.scale.set(bin.w / size.x, (1.4 * level + 0.03) / size.y, bin.d / size.z);
      }
      // What hangs on a nail leaves the floor under it free.
      const lies = item.where.at === 'floor' && at.roll === 0, easy = easyTarget(look, lies);
      // Keep the pickup target and the height under long tools. Only the visible heap is confined by the tray boards.
      if (item.kind === 'heap' && item.where.at === 'barrow') {
        const { min, max } = new THREE.Box3().setFromObject(look);
        look.scale.x = 1 / Math.max(1, -min.x / 0.25, max.x / 0.25);
        look.scale.z = 1 / Math.max(1, -min.z / (at.z + 0.47), max.z / (0.23 - at.z));
      }
      if (lies && !(at.place === 'smithy' && at.y > ON_WALL_Y)) lying.push({ place: at.place, covers: covers(boxOf(look), at) });
      // A forged head has its handle square to it, and hangs head up as it is.
      if (item.kind === 'thing' && at.roll !== 0) at.hangsByM = new THREE.Box3().setFromObject(look).max.x;
      set(look, at);
      found(item, at, easy);
    }
    timber.show(resting);
    fixtures.push(...holders.map(holderFixture));
  };

  /** B: a small thing on the belt, or the last one hung there back into the hand. */
  const belt = () => {
    const held = items.inHands(), hung = inside('belt');
    if (held) {
      const used = new Set(hung.map((item) => (item.where.at === 'belt' ? item.where.slot : -1)));
      const slot = [0, 1, 2].find((n) => !used.has(n));
      return slot === undefined ? host.say('The belt is full.') : tell(items.move(held.id, { at: 'belt', slot }));
    }
    const last = hung.sort((a, b) => (a.where.at === 'belt' && b.where.at === 'belt' ? a.where.slot - b.where.slot : 0)).at(-1);
    return last ? tell(items.move(last.id, { at: 'hands' })) : host.say('Nothing hangs on the belt.');
  };
  /** V: into the basket or out of it. Shift + V: the basket down, with all that is in it. */
  const basket = () => {
    const worn = items.all().find((item) => item.where.at === 'back');
    if (!worn) return host.say('You have no basket on.');
    if (shift()) {
      const at = ahead(worn);
      return at ? tell(items.move(worn.id, { at: 'floor', place: host.place(), pose: at })) : host.say(NO_ROOM);
    }
    const held = items.inHands(), load = inside('basket');
    if (held) return tell(supply.stow(held, { at: 'basket' }, load, CARRY.basketKg - weigh(load)));
    const last = load.at(-1);
    return last ? tell(items.move(last.id, { at: 'hands' })) : host.say('The basket is empty.');
  };

  /** Loose rock and ore about the feet. What is laid on it could not be told from it, and is taken up again instead of it. */
  const loose = (): Covers[] => {
    const { x, z } = host.player;
    return host.rock.near().bodies.flatMap(({ kind, massKg, kg, position }) => {
      if (Math.hypot(position[0] - x, position[2] - z) > LOOSE_M) return [];
      const m3 = Object.entries(kg).reduce((sum, [stuff, mass]) => sum + volumeOf({ stuff, massKg: mass }), 0);
      const roundM = kind === 'heap' ? Math.cbrt((3 * m3) / (Math.PI * ROCK.heapSlope)) : 0.6 * Math.cbrt(massKg / BLOCK_KG_M3);
      return [{ x: position[0], z: position[2], yaw: 0, halfM: 0, roundM }];
    });
  };
  /** A clear spot on the ground a step ahead, or beside it, for what the hands or the tongs (null) hold. Null: there is none. */
  const ahead = (item: Readonly<Item> | null): Pose | null => {
    const { x, y, z, yaw } = host.player;
    const place = host.place(), taken = [...lying.filter((one) => one.place === place).map((one) => one.covers), ...loose()];
    const box = !item ? IN_TONGS : item.kind === 'timber' ? timberBox(item) : boxOf(host.look(item));
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const spots = SET_DOWN.map(([ahead, right]) => ({ x: x - s * ahead + c * right, z: z - c * ahead - s * right }));
    // Past the bend is the other scene, where it would be out of sight: then it goes down at the feet.
    const past = (spot: { x: number }) => (place === 'smithy' ? spot.x > SITE.bendX : spot.x < SITE.bendX);
    if (past(spots[0]!)) spots.unshift({ x, z });
    for (const spot of spots) {
      if (past(spot) && (spot.x !== x || spot.z !== z)) continue;
      if (!supply.floor.clear({ x, y, z }, spot)) continue;
      const pose = supply.floor.lie(item?.kind === 'timber' ? item.lengthM : 0, { ...spot, yaw }, y);
      if (pose && !taken.some((one) => overlap(one, covers(box, pose)))) return pose;
    }
    return null;
  };
  /** The same, asked every frame: as it was while the player stands still and nothing about them moved. */
  let asked = { for: '', of: lying, pose: null as Pose | null };
  const room = (): Pose | null => {
    const held = items.inHands(), { x, z, yaw } = host.player;
    const now = [host.place(), held?.id, ...[x, z, yaw, ...loose().flatMap((one) => [one.x, one.z, one.roundM])].map((n) => n.toFixed(2))].join();
    if (asked.for !== now || asked.of !== lying) asked = { for: now, of: lying, pose: ahead(held) };
    return asked.pose;
  };
  const waysToPut = (held: Readonly<Item>): readonly Hint[] => {
    const kg = items.massKg(held);
    return [
      teach('setDown', ['KeyE'], `E — set down the ${the(held)}`, 2),
      ...(isSmall(held, kg) && inside('belt').length < CARRY.beltSlots ? [teach('belt', ['KeyB'], 'B — on the belt')] : []),
      ...(basketOn() && fitsBasket(held, kg) ? [teach('basket', ['KeyV'], 'V — in the basket')] : []),
    ];
  };

  return {
    fixtures: () => fixtures,
    /** `E` on nothing: down on the ground, a step ahead. */
    elsewhere: {
      prompt() {
        const held = items.inHands(), live = host.forge.live();
        if (!held && live?.location !== 'held') return null;
        // Nobody asked: whoever presses `E` hears it.
        if (!room()) return [];
        if (held) return waysToPut(held);
        const inTongs = items.get(live!.id);
        return [teach('setDown', ['KeyE'], `E — lay the ${inTongs ? the(inTongs) : 'bar'} down`, 2)];
      },
      use() {
        const at = room();
        if (!at) return host.say(NO_ROOM);
        tell(put({ at: 'floor', place: host.place(), pose: at }));
      },
    },
    /** `free`: no other work has the hands, so the belt and the basket can be reached. */
    update(frame: AreaFrame, free: boolean) {
      if (frame.active && free && host.forge.live()?.location !== 'held') {
        if (input.pressed('KeyB')) belt();
        if (input.pressed('KeyV')) basket();
      }
      const cart = tray()?.place ?? null;
      if (shown !== provides() || trayIn !== cart) stale = true;
      if (!stale) return;
      stale = false;
      shown = provides();
      trayIn = cart;
      rebuild();
    },
  };
}
