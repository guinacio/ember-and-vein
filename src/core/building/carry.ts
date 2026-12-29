/**
 * Picking things up and setting them down, anywhere (docs/05 §7). Every item on a floor, in a holder or in the barrow can
 * be seen and taken, and what the hands or the tongs hold goes into a free place in a holder or down on the floor. Small
 * things hang on the belt (B), and the basket on the back takes the rest (V).
 */
import * as THREE from 'three';
import type { Holder, Provides } from '../../contracts/building';
import { CARRY, type Done, type HeapItem, type Item, type ItemId, type Where } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import { SITE } from '../../contracts/site';
import { STUFF } from '../../contracts/stuff';
import { cooled, hottestK } from '../../game/items/cooling';
import { itemName } from '../../game/items/store';
import { woodWord } from '../../game/building/timber';
import type { AreaFrame, AreaHost, Fixture } from '../areas/area';
import type { Supply } from './supply';

/** Hotter than this (K), a bar is for the tongs. */
const HANDS_BEAR_K = 330;
const SET_DOWN_AHEAD_M = 0.7;
/** The reticle finds a thing this far outside it (m): a bar on the ground is two fingers thick. */
const EASY_M = 0.04;
/** The floor of the barrow's tray. */
const TRAY_Y = 0.44;
/** A cone at the slope that loose stuff rests at. */
const heapHeightM = ({ stuff, massKg }: Readonly<HeapItem>): number => 0.7 * Math.cbrt((3 * massKg) / (STUFF[stuff]?.heapDensity ?? 1500) / (Math.PI * 0.7));

const CUBE = new THREE.BoxGeometry(1, 1, 1);
const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });
/** A box that nobody sees and the reticle rests on. They all share one shape and one material, so none is ever freed. */
export function unseenBox(box: THREE.Box3): THREE.Mesh {
  const mesh = new THREE.Mesh(CUBE, UNSEEN);
  box.getSize(mesh.scale);
  box.getCenter(mesh.position);
  return mesh;
}
/** A box round each part of a look, a little larger than it: one round all of it would hide what lies beside a long handle. */
function easyTarget(look: THREE.Object3D): THREE.Object3D {
  const target = new THREE.Group();
  look.updateWorldMatrix(true, true);
  look.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    part.geometry.computeBoundingBox();
    target.add(unseenBox(part.geometry.boundingBox!.clone().applyMatrix4(part.matrixWorld).expandByScalar(EASY_M)));
  });
  return target;
}

/** What a person sees at a glance: "green oak post", "7 nails". */
const the = (item: Readonly<Item>): string => {
  const name = itemName(item).toLowerCase();
  return item.kind === 'timber' ? `${woodWord(item.moisture01)} ${name}` : item.kind === 'part' && item.count > 1 ? `${item.count} ${name}` : name;
};

export interface CarryPorts {
  provides(): Provides;
  supply: Supply;
  /** The barrow's tray, for what lies in it. Null: there is none. */
  tray(): { place: PlaceId; object: THREE.Object3D } | null;
  /** Inside of a bin (m): its heap is seen as a level. Null: not a bin. */
  binOf(holder: string): { w: number; d: number; h: number } | null;
  /** Takes a piece of furniture down, or gives null when it is not one that comes down. */
  takeDown(holder: string): (() => void) | null;
}

export function createCarry(host: AreaHost, { provides, supply, tray, binOf, takeDown }: CarryPorts) {
  const { items, input } = host;
  const layers = { smithy: new THREE.Group(), mine: new THREE.Group() };
  for (const place of ['smithy', 'mine'] as const) host.scenes[place].add(layers[place]);
  let fixtures: Fixture[] = [];
  /** The ground under each heap: what is set down there could not be found again. */
  let heaps: { place: PlaceId; ground: THREE.Box3 }[] = [];
  let stale = true;
  let shown: Provides | null = null;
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

  const take = (id: ItemId) => {
    const item = items.get(id);
    if (!item) return;
    if (item.kind === 'piece' && !item.handle && hottestK(cooled(item.rest, host.clock.atH)) > HANDS_BEAR_K) return tell(host.forge.take(id));
    if (item.kind === 'thing' && items.move(id, { at: 'back' }).ok) return host.say('V — put what you hold in the basket, or take it out. Shift + V — set the basket down.', 'basket', 600);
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
  /** Into a holder; a bin of one stuff takes more of it. */
  const putIn = (holder: Holder): Done => {
    const held = items.inHands(), there = items.inHolder(holder.id);
    const slot = Math.max(0, freeSlot(holder));
    const where: Where = { at: 'holder', holder: holder.id, slot };
    return held ? supply.stow(held, where, there, holder.maxKg - weigh(there)) : put(where);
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
      if (full()) return null;
      return item.kind === 'heap' && item.massKg > CARRY.basketKg ? `E — take an armful of ${the(item)}` : `E — pick up the ${the(item)}`;
    },
    use() {
      const held = items.inHands();
      if (!held) take(item.id);
      else tell(items.merge(held.id, item.id));
    },
  });
  const holderFixture = (holder: Holder): Fixture => {
    const box = new THREE.Box3(), bin = binOf(holder.id);
    for (const { x, y, z, yaw } of holder.slots) {
      const turned = Math.abs(Math.sin(yaw)) > 0.5;
      const [w, d] = bin ? [bin.w / 2, bin.d / 2] : [0.3, 0.15];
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
          const there = items.inHolder(holder.id);
          if (!tell(supply.stow(item, { at: 'holder', holder: holder.id, slot: 0 }, there, holder.maxKg - weigh(there)))) break;
        }
      },
    };
  };

  /** Where an item is seen: the pose of its slot, or on the ground. Null: nowhere, as in the basket. */
  const seenAt = (item: Readonly<Item>, load: Readonly<Item>[]): { place: PlaceId; into: THREE.Object3D; x: number; y: number; z: number; yaw: number; roll: number } | null => {
    const { where } = item;
    if (where.at === 'floor') return { place: where.place, into: layers[where.place], ...where.pose, roll: 0 };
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
    heaps = [];
    const load = inside('barrow');
    for (const item of items.all()) {
      const at = seenAt(item, load);
      if (!at) continue;
      const look = host.look(item);
      look.removeFromParent();
      look.position.set(0, 0, 0);
      look.rotation.set(0, 0, 0);
      look.scale.setScalar(1);
      look.visible = true;
      const bin = item.where.at === 'holder' ? binOf(item.where.holder) : null;
      if (bin && item.kind === 'heap') {
        const size = new THREE.Box3().setFromObject(look).getSize(new THREE.Vector3());
        const level = Math.min(bin.h, item.massKg / (STUFF[item.stuff]?.heapDensity ?? 1500) / (bin.w * bin.d));
        // Heaped a little in the middle, from board to board.
        look.scale.set(bin.w / size.x, (1.4 * level + 0.03) / size.y, bin.d / size.z);
      }
      const easy = easyTarget(look);
      for (const object of [look, easy]) {
        object.position.set(at.x, at.y, at.z);
        object.rotation.set(at.roll, at.yaw, 0, 'YXZ');
        at.into.add(object);
      }
      if (item.kind === 'heap' && item.where.at === 'floor') heaps.push({ place: at.place, ground: new THREE.Box3().setFromObject(look) });
      fixtures.push(itemFixture(item, at.place, easy));
    }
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
      const at = ahead();
      return at ? tell(items.move(worn.id, { at: 'floor', place: host.place(), pose: at })) : host.say('There is no room for it there.');
    }
    const held = items.inHands(), load = inside('basket');
    if (held) return tell(supply.stow(held, { at: 'basket' }, load, CARRY.basketKg - weigh(load)));
    const last = load.at(-1);
    return last ? tell(items.move(last.id, { at: 'hands' })) : host.say('The basket is empty.');
  };

  /** A clear spot on the ground a step ahead, or null. */
  const ahead = (): { x: number; y: number; z: number; yaw: number } | null => {
    const { x, y, z, yaw } = host.player;
    const place = host.place();
    let at = { x: x - Math.sin(yaw) * SET_DOWN_AHEAD_M, z: z - Math.cos(yaw) * SET_DOWN_AHEAD_M };
    // Past the bend is the other scene, where it would be out of sight: it goes down at the feet.
    if (place === 'smithy' ? at.x > SITE.bendX : at.x < SITE.bendX) at = { x, z };
    const floorY = host.walk().floorAt(at.x, at.z, y);
    const under = heaps.some(({ place: there, ground }) => there === place && at.x > ground.min.x && at.x < ground.max.x && at.z > ground.min.z && at.z < ground.max.z);
    return floorY === null || under || host.walk().blocked(at.x, at.z, floorY, 0.5) ? null : { ...at, y: floorY, yaw };
  };
  const hint = (held: Readonly<Item>): string => {
    const small = (held.kind === 'part' || held.kind === 'thing' || held.kind === 'piece') && items.massKg(held) <= CARRY.smallKg;
    return `${small && inside('belt').length < CARRY.beltSlots ? '   ·   B — on the belt' : ''}${basketOn() && held.kind !== 'timber' ? '   ·   V — in the basket' : ''}`;
  };

  return {
    fixtures: () => fixtures,
    ahead,
    /** `E` on nothing: down on the ground, a step ahead. */
    elsewhere: {
      prompt() {
        const held = items.inHands();
        if (held) return `E — set down the ${the(held)}${hint(held)}`;
        return host.forge.live()?.location === 'held' ? 'E — lay the bar down' : null;
      },
      use() {
        const at = ahead();
        if (!at) return host.say('There is no room for it there.');
        tell(put({ at: 'floor', place: host.place(), pose: at }));
      },
    },
    /** `free`: no other work has the hands, so the belt and the basket can be reached. */
    update(frame: AreaFrame, free: boolean) {
      if (frame.active && free && host.forge.live()?.location !== 'held') {
        if (input.pressed('KeyB')) belt();
        if (input.pressed('KeyV')) basket();
      }
      if (shown !== provides()) stale = true;
      if (!stale) return;
      stale = false;
      shown = provides();
      rebuild();
    },
  };
}
