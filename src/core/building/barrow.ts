/** The barrow (docs/05 §7): 80 kg, both hands, pushed ahead of the player, through the adit too. */
import * as THREE from 'three';
import { CARRY, type Item } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import { itemName } from '../../game/items/store';
import type { Furniture } from '../../world/workshop/furniture';
import type { Activity, AreaHost, Fixture } from '../areas/area';
import { unseenBox } from './carry';
import type { At, Supply } from './supply';

export interface BarrowAt extends At {
  y: number;
  yaw: number;
}
/** Its middle goes this far before the player, and its wheel this far before its middle (m). */
const AHEAD_M = 1, WHEEL_M = 0.75;
/** Tipped into a bin whose middle is this near the wheel (m). */
const TIP_M = 1.1;

export function createBarrow(host: AreaHost, furniture: Furniture, at: BarrowAt, supply: Supply, tipped: () => void) {
  const { items, input, player } = host;
  const { group } = furniture;
  const tray = new THREE.Group();
  /** The handles are for pushing it, the tray for what goes in. */
  const handles = unseenBox(new THREE.Box3(new THREE.Vector3(-0.38, 0.3, 0.3), new THREE.Vector3(0.38, 0.72, 0.85)));
  const bed = unseenBox(new THREE.Box3(new THREE.Vector3(-0.38, 0.05, -0.95), new THREE.Vector3(0.38, 0.72, 0.3)));
  group.add(tray, handles, bed);
  furniture.show(2);
  let pushed = false;
  let moving01 = 0;
  const load = () => items.all().filter((item) => item.where.at === 'barrow');
  const loadKg = () => load().reduce((kg, item) => kg + items.massKg(item), 0);

  const show = () => {
    const scene = host.scenes[at.place];
    if (group.parent !== scene) scene.add(group);
    group.position.set(at.x, at.y, at.z);
    // On its wheel and the hands, or on its feet.
    group.rotation.set(pushed ? -0.06 : 0, at.yaw, 0, 'YXZ');
  };
  const before = (m: number) => ({ x: player.x - Math.sin(player.yaw) * m, z: player.z - Math.cos(player.yaw) * m });
  /** The wheel would run into something there, or off the ground. */
  const barred = (m: number): boolean => {
    const { x, z } = before(m), walk = host.walk(), y = walk.floorAt(x, z, player.y);
    // As wide as the wheel's frame, not as a person: the body's own margin is behind the wheel.
    return y === null || Math.abs(y - player.y) > 0.35 || walk.blocked(x, z, y, 0.5);
  };

  const tip = () => {
    const wheel = before(AHEAD_M + WHEEL_M);
    const bin = host.provides().holders.filter((one) => one.place === at.place && one.takes.includes('heap') && Math.hypot(one.slots[0]!.x - wheel.x, one.slots[0]!.z - wheel.z) < TIP_M)[0];
    const all = load();
    if (all.length === 0) return host.say('The barrow is empty.');
    for (const item of all) {
      if (bin && item.kind === 'heap') {
        const there = items.inHolder(bin.id), roomKg = bin.maxKg - there.reduce((kg, one) => kg + items.massKg(one), 0);
        const done = supply.stow(item, { at: 'holder', holder: bin.id, slot: 0 }, there, roomKg);
        if (!done.ok) host.say(done.why);
        continue;
      }
      const spot = barred(AHEAD_M + WHEEL_M) ? before(AHEAD_M) : wheel;
      const y = host.walk().floorAt(spot.x, spot.z, player.y) ?? player.y;
      const n = all.indexOf(item);
      items.move(item.id, { at: 'floor', place: at.place, pose: { x: spot.x + 0.22 * ((n % 3) - 1), y, z: spot.z + 0.12 * Math.floor(n / 3), yaw: at.yaw } });
    }
    tipped();
  };

  const push: Activity = {
    id: 'barrow', view: null, posesHands: true,
    // The wheel is against something: turn away or draw back.
    rooted: () => input.held('KeyW') && barred(AHEAD_M + WHEEL_M - 0.35),
    begin: () => void (pushed = true),
    end() {},
    release() {},
    step() {
      if (input.leftPressed()) tip();
      if (!input.pressed('KeyE')) return;
      pushed = false;
      host.end();
    },
    pose(frame) {
      const { x, z } = before(AHEAD_M);
      const went = Math.hypot(x - at.x, z - at.z);
      Object.assign(at, { place: host.place(), x, z, y: host.walk().floorAt(x, z, player.y) ?? player.y, yaw: player.yaw });
      moving01 = frame.active && frame.dtS > 0 ? Math.min(1, went / frame.dtS / 1.9) : 0;
      show();
    },
    hud: () => ({ prompt: `E — let go of the barrow${load().length ? '   ·   Left mouse — tip it out' : ''}`, reticle: 'idle', charge01: null }),
  };
  const name = (item: Readonly<Item>) => itemName(item).toLowerCase();
  const fixture = (id: string, place: PlaceId, object: THREE.Object3D): Fixture => ({
    id, place, object,
    prompt() {
      const held = items.inHands();
      if (held) return `E — put the ${name(held)} in the barrow`;
      if (host.forge.live()?.location === 'held') return null;
      return `E — push the barrow${load().length ? ` (${Math.round(loadKg())} kg)` : ''}`;
    },
    use() {
      const held = items.inHands();
      if (!held) return void host.begin(push);
      const done = supply.stow(held, { at: 'barrow' }, load(), CARRY.barrowKg - loadKg());
      if (!done.ok) host.say(done.why);
    },
  });
  const both = (place: PlaceId) => [fixture('barrow', place, handles), fixture('barrow:tray', place, bed)];
  let own = both(at.place);
  const NONE: readonly Fixture[] = [];
  show();

  return {
    at, tray,
    pushed: () => pushed,
    rolling01: () => (pushed ? moving01 : 0),
    fixtures: () => (pushed ? NONE : own[0]!.place === at.place ? own : (own = both(at.place))),
    footprint: () => {
      const across = Math.abs(Math.sin(at.yaw)) > 0.5;
      const [w, d] = across ? [0.7, 0.3] : [0.3, 0.7];
      return { minX: at.x - w, maxX: at.x + w, minZ: at.z - d, maxZ: at.z + d };
    },
    /**
     * Going round the bend ends all work, since the scene changes. Whoever had the barrow in hand still has it on the other
     * side; whoever woke at the mouth left it where it was.
     */
    update(free: boolean) {
      if (!pushed || !free) return;
      const { x, z } = before(AHEAD_M);
      if (Math.hypot(x - at.x, z - at.z) > 0.6 || !host.begin(push)) pushed = false;
      show();
    },
  };
}
export type Barrow = ReturnType<typeof createBarrow>;
