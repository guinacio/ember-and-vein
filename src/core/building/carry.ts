/**
 * Picking things up and setting them down, anywhere (docs/05 §7). Every item on a floor or in a holder can be seen and
 * taken, and what the hands or the tongs hold goes into a free place in a holder or down on the floor.
 */
import * as THREE from 'three';
import type { Holder, Provides } from '../../contracts/building';
import { CARRY, type Done, type Item, type Where } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import { cooled, hottestK } from '../../game/items/cooling';
import { itemName } from '../../game/items/store';
import type { AreaHost, Fixture } from '../areas/area';

/** Hotter than this (K), a bar is for the tongs. */
const HANDS_BEAR_K = 330;
const SET_DOWN_AHEAD_M = 0.7;
/** The reticle finds a thing this far outside it (m): a bar on the ground is two fingers thick. */
const EASY_M = 0.04;

const the = (item: Readonly<Item>) => itemName(item).toLowerCase();

export function createCarry(host: AreaHost, provides: () => Provides) {
  const { items } = host;
  const layers = { smithy: new THREE.Group(), mine: new THREE.Group() };
  for (const place of ['smithy', 'mine'] as const) host.scenes[place].add(layers[place]);
  const unseen = new THREE.MeshBasicMaterial({ visible: false });
  let fixtures: Fixture[] = [];
  let stale = true;
  let shown: Provides | null = null;
  items.subscribe(() => void (stale = true));

  const tell = (done: Done) => {
    if (!done.ok) host.say(done.why);
  };
  /** Something is in the way of taking more. */
  const full = () => items.inHands() !== null || host.forge.live()?.location === 'held';

  const take = (id: number) => {
    const item = items.get(id);
    if (!item) return;
    if (item.kind === 'piece' && !item.handle && hottestK(cooled(item.rest, host.clock.atH)) > HANDS_BEAR_K) return tell(host.forge.take(id));
    if (item.kind === 'thing' && items.move(id, { at: 'back' }).ok) return;
    if (item.kind === 'heap' && items.massKg(item) > CARRY.basketKg) return tell(items.split(id, { massKg: CARRY.basketKg }, { at: 'hands' }));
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

  const itemFixture = (item: Readonly<Item>, place: PlaceId, object: THREE.Object3D): Fixture => ({
    id: `item:${item.id}`, place, object,
    prompt() {
      const held = items.inHands();
      if (held?.kind === 'heap' && item.kind === 'heap' && held.stuff === item.stuff) return `E — add to the ${the(item)}`;
      if (full()) return null;
      return item.kind === 'heap' && item.massKg > CARRY.basketKg ? `E — take an armful of ${the(item)}` : `E — pick up the ${the(item)}`;
    },
    use() {
      const held = items.inHands();
      if (held) tell(items.merge(held.id, item.id));
      else take(item.id);
    },
  });
  /** An unseen box for the reticle to rest on. */
  const target = (box: THREE.Box3): THREE.Mesh => {
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    return new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z).translate(centre.x, centre.y, centre.z), unseen);
  };
  const holderFixture = (holder: Holder): Fixture => {
    const box = new THREE.Box3();
    for (const { x, y, z } of holder.slots) box.expandByPoint(new THREE.Vector3(x, y, z));
    box.expandByVector(new THREE.Vector3(0.3, 0.12, 0.15));
    const object = target(box);
    layers[holder.place].add(object);
    return {
      id: `holder:${holder.id}`, place: holder.place, object,
      prompt: () => (full() && freeSlot(holder) >= 0 ? `E — put it on the ${holder.name.toLowerCase()}` : null),
      use() {
        const live = host.forge.live();
        if (live?.location === 'held' && live.hottestK > HANDS_BEAR_K) return host.say('It is still too hot to put away. Lay it on the ground.');
        tell(put({ at: 'holder', holder: holder.id, slot: freeSlot(holder) }));
      },
    };
  };

  const rebuild = () => {
    for (const layer of Object.values(layers)) for (const child of [...layer.children]) {
      child.removeFromParent();
      if (child instanceof THREE.Mesh && child.material === unseen) child.geometry.dispose();
    }
    const { holders } = provides();
    // Things before holders: of two under the reticle the nearer is used, and these lie inside the holder's box.
    fixtures = [];
    for (const item of items.all()) {
      const { where } = item;
      const slot = where.at === 'holder' ? holders.find((one) => one.id === where.holder)?.slots[where.slot] : undefined;
      const pose = where.at === 'floor' ? { ...where.pose, roll: 0 } : slot;
      if (!pose) continue;
      const place = where.at === 'floor' ? where.place : holders.find((one) => where.at === 'holder' && one.id === where.holder)!.place;
      const look = host.look(item);
      look.removeFromParent();
      look.position.set(0, 0, 0);
      look.rotation.set(0, 0, 0);
      const easy = target(new THREE.Box3().setFromObject(look).expandByScalar(EASY_M));
      for (const object of [look, easy]) {
        object.position.set(pose.x, pose.y, pose.z);
        object.rotation.set(pose.roll, pose.yaw, 0, 'YXZ');
        layers[place].add(object);
      }
      fixtures.push(itemFixture(item, place, easy));
    }
    fixtures.push(...holders.map(holderFixture));
  };

  return {
    fixtures: () => fixtures,
    /** `E` on nothing: down on the ground, a step ahead. */
    elsewhere: {
      prompt() {
        const held = items.inHands();
        if (held) return `E — set down the ${the(held)}`;
        return host.forge.live()?.location === 'held' ? 'E — lay the bar down' : null;
      },
      use() {
        const { x, y, z, yaw } = host.player;
        const at = { x: x - Math.sin(yaw) * SET_DOWN_AHEAD_M, z: z - Math.cos(yaw) * SET_DOWN_AHEAD_M };
        const floorY = host.walk().floorAt(at.x, at.z, y);
        if (floorY === null || host.walk().blocked(at.x, at.z, floorY, 0.5)) return host.say('There is no room for it there.');
        tell(put({ at: 'floor', place: host.place(), pose: { ...at, y: floorY, yaw } }));
      },
    },
    update() {
      if (shown !== provides()) stale = true;
      if (!stale) return;
      stale = false;
      shown = provides();
      rebuild();
    },
  };
}
