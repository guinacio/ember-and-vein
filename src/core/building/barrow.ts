/** The barrow (docs/05 §7): 80 kg, both hands, pushed ahead of the player, through the adit too. */
import * as THREE from 'three';
import { CARRY, type Item } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import { itemName } from '../../game/items/store';
import type { Furniture } from '../../world/workshop/furniture';
import type { Activity, AreaHost, Fixture } from '../areas/area';
import { TRAY_Y, unseenBox } from './carry';
import type { At, Supply } from './supply';

export interface BarrowAt extends At {
  y: number;
  yaw: number;
}
/** Its middle goes this far before the player, and its wheel this far before its middle (m). */
const AHEAD_M = 1, WHEEL_M = 0.75;
/** Tipped into a bin whose middle is this near the wheel (m). */
const TIP_M = 1.1;
/** Let go of where it would stand in a wall, it is set down turned aside by one of these. */
const ASIDE = Array.from({ length: 16 }, (_, n) => (n % 2 ? -1 : 1) * Math.ceil((n + 1) / 2) * (Math.PI / 8));

export interface BarrowPorts {
  supply: Supply;
  /** Its load went out. */
  tipped(): void;
  /** Its green wood has shrunk: drives the pegs home again. Null: its joints are tight. */
  tighten(): (() => void) | null;
}

export function createBarrow(host: AreaHost, furniture: Furniture, at: BarrowAt, { supply, tipped, tighten }: BarrowPorts) {
  const { items, input, player } = host;
  const { group } = furniture;
  const tray = new THREE.Group();
  /** The handles are for pushing it, the tray for what goes in. */
  const handles = unseenBox(new THREE.Box3(new THREE.Vector3(-0.38, 0.3, 0.3), new THREE.Vector3(0.38, 0.72, 0.85)));
  // No higher than what lies on it, or that could not be got at.
  const bed = unseenBox(new THREE.Box3(new THREE.Vector3(-0.38, 0.05, -0.95), new THREE.Vector3(0.38, TRAY_Y, 0.3)));
  group.add(tray, handles, bed);
  furniture.show(2);
  /** The player has it, also while the scene changes round the bend. */
  let pushed = false;
  /** The hands are at it. Leaving a scene takes them off. */
  let working = false;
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
  const before = (m: number, yaw = player.yaw) => ({ x: player.x - Math.sin(yaw) * m, z: player.z - Math.cos(yaw) * m });
  /** The wheel would run into something there, or off the ground. */
  const barred = (m: number, yaw = player.yaw): boolean => {
    const { x, z } = before(m, yaw);
    return supply.floor.open(x, z, player.y) === null;
  };
  const stand = (yaw: number) => {
    const { x, z } = before(AHEAD_M, yaw);
    Object.assign(at, { place: host.place(), x, z, y: host.walk().floorAt(x, z, player.y) ?? player.y, yaw });
  };

  const tip = () => {
    const wheel = before(AHEAD_M + WHEEL_M), open = !barred(AHEAD_M + WHEEL_M);
    const bin = host.provides().holders.find((one) => one.place === at.place && one.takes.includes('heap') && Math.hypot(one.slots[0]!.x - wheel.x, one.slots[0]!.z - wheel.z) < TIP_M);
    const all = load();
    if (all.length === 0) return host.say('The barrow is empty.');
    const intoBin = (item: Readonly<Item>) => bin !== undefined && item.kind === 'heap';
    const rest = all.filter((item) => !intoBin(item));
    for (const item of all.filter(intoBin)) {
      const done = supply.store(item, bin!);
      if (!done.ok) host.say(done.why);
    }
    if (rest.length > 0 && !open) host.say('There is no open floor before the barrow to tip it on.');
    if (open) supply.spread(rest, { ...wheel, yaw: at.yaw }).forEach((pose, i) => items.move(rest[i]!.id, { at: 'floor', place: at.place, pose }));
    if (open || rest.length < all.length) tipped();
  };

  const push: Activity = {
    id: 'barrow', view: null, posesHands: true,
    // The wheel is against something: turn away or draw back.
    rooted: () => input.held('KeyW') && barred(AHEAD_M + WHEEL_M - 0.35),
    begin: () => void (pushed = working = true),
    end: () => void (working = false),
    release() {},
    step() {
      if (input.leftPressed()) tip();
      if (!input.pressed('KeyE')) return;
      pushed = false;
      if (barred(AHEAD_M)) stand(player.yaw + (ASIDE.find((by) => !barred(AHEAD_M, player.yaw + by) && !barred(AHEAD_M + WHEEL_M, player.yaw + by)) ?? 0));
      show();
      host.end();
    },
    pose(frame) {
      const { x, z } = at;
      stand(player.yaw);
      const went = Math.hypot(x - at.x, z - at.z);
      moving01 = frame.active && frame.dtS > 0 ? Math.min(1, went / frame.dtS / 1.9) : 0;
      show();
    },
    hud: () => ({ prompt: `E — let go of the barrow${load().length ? '   ·   Left mouse — tip it out' : ''}`, reticle: 'idle', charge01: null }),
  };
  const name = (item: Readonly<Item>) => itemName(item).toLowerCase();
  /** Its joints are seen to at the tray; the handles always push. */
  const pegs = (object: THREE.Object3D) => (object === bed ? tighten() : null);
  const fixture = (id: string, place: PlaceId, object: THREE.Object3D): Fixture => ({
    id, place, object,
    prompt() {
      const held = items.inHands();
      if (held) return `E — put the ${name(held)} in the barrow`;
      if (host.forge.live()?.location === 'held') return null;
      if (pegs(object)) return 'E — drive the barrow\'s pegs home again';
      return `E — push the barrow${load().length ? ` (${Math.round(loadKg())} kg)` : ''}`;
    },
    use() {
      const held = items.inHands();
      if (!held) return void (pegs(object) ?? (() => host.begin(push)))();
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
    update() {
      if (!pushed || working) return;
      const { x, z } = before(AHEAD_M);
      if (Math.hypot(x - at.x, z - at.z) > 0.6 || !host.begin(push)) pushed = false;
      show();
    },
  };
}
export type Barrow = ReturnType<typeof createBarrow>;
