/** Fire-setting (docs/03 §4.5): cordwood carried to the face, stacked against it, lit from the lamp, and left. */
import * as THREE from 'three';
import type { HeapItem, Item, ItemId, Where } from '../../contracts/item';
import type { RockEvent, Vec3 } from '../../contracts/rock';
import type { Activity, AreaHost } from '../areas/area';
import type { Aim } from './aim';
import type { Kit } from './kit';

const WOOD = 'cordwood';
/** From the face to the middle of the stack (m), and how near two armfuls are one stack. */
const OFF_FACE_M = 0.42;
const ONE_STACK_M = 0.9;
/** The rock must be this near behind a stack for the fire to work on it (m). */
const FACE_BEHIND_M = 1;
const NEAR_M = 1.9;

export function createFireSetting(host: AreaHost, aim: Aim, kit: Kit) {
  const { items, camera, player } = host;
  let armful: HeapItem | null = null;
  /** Lit, and the rock has not answered yet. */
  let lighting: { seq: number; wood: ItemId; where: Where; massKg: number } | null = null;
  const [from, dir] = [new THREE.Vector3(), new THREE.Vector3()];

  const stacks = () => kit.now().floor.filter((item): item is Readonly<HeapItem> & { where: { at: 'floor' } } =>
    item.kind === 'heap' && item.stuff === WOOD && item.where.at === 'floor' && item.where.place === 'mine');
  /** Where an armful would go: on the floor before the face the reticle rests on. */
  const spot = (): { x: number; y: number; z: number } | null => {
    if (host.place() !== 'mine') return null;
    const hit = aim.along(camera.position, camera.getWorldDirection(dir), 2.2);
    if (!hit || Math.abs(hit.face!.normal.y) > 0.6) return null;
    dir.setY(0).normalize();
    const x = hit.point.x - dir.x * OFF_FACE_M, z = hit.point.z - dir.z * OFF_FACE_M;
    const y = host.walk().floorAt(x, z, player.y);
    return y === null ? null : { x, y, z };
  };
  const stacking: Activity = {
    id: 'stack', view: null, rooted: () => false, begin() {}, end() {}, release() {}, pose() {},
    step() {
      if (!host.input.leftPressed() || !armful) return;
      const at = spot();
      if (!at) return;
      const old = stacks().find(({ where: { pose } }) => Math.hypot(pose.x - at.x, pose.z - at.z) < ONE_STACK_M);
      const done = old ? items.merge(armful.id, old.id) : items.move(armful.id, { at: 'floor', place: 'mine', pose: { ...at, yaw: player.yaw } });
      if (!done.ok) return host.say(done.why);
      host.say('L — set the lamp to the wood. Then get out: it eats the air.');
    },
    hud: () => ({ prompt: spot() ? 'Click — stack it against the face' : null, reticle: 'idle', charge01: null }),
  };

  return {
    /** The rock will not have a fire there: the wood is where it was. It says why itself. */
    hear(event: RockEvent) {
      if (!lighting || event.type !== 'refused' || event.seq !== lighting.seq) return;
      items.move(lighting.wood, lighting.where);
      lighting = null;
    },
    /** Once a frame: what was lit is gone as soon as the rock has it. */
    update() {
      if (!lighting || !host.rock.settled()) return;
      const { wood, massKg } = lighting;
      lighting = null;
      items.remove(wood, 'fire');
      host.happen({ type: 'fireSet', massKg });
      host.say('It has caught. Come back when it has burnt out.');
    },
    stacking(item: Readonly<Item> | null): Activity | null {
      armful = item?.kind === 'heap' && item.stuff === WOOD && host.place() === 'mine' ? item : null;
      return armful ? stacking : null;
    },
    /** `L` near a stack that the player looks at lights it. False: there is none. `flameFor`: what there is to light it with. */
    light(flameFor: (stack: { x: number; z: number }) => 'near' | 'far' | null): boolean {
      if (host.place() !== 'mine') return false;
      camera.getWorldDirection(dir).setY(0).normalize();
      const stack = stacks().find(({ where: { pose } }) => {
        const [dx, dz] = [pose.x - player.x, pose.z - player.z], away = Math.hypot(dx, dz);
        return away < NEAR_M && dx * dir.x + dz * dir.z > away * 0.75;
      });
      if (!stack) return false;
      const { pose } = stack.where;
      const flame = flameFor(pose);
      if (flame !== 'near') {
        host.say(flame ? 'The lamp is too far off to light it with.' : 'There is no flame to light it with.');
        return true;
      }
      // The face behind it, as the player sees it, or on any side.
      let face: THREE.Intersection | null = null;
      for (let turn = 0; turn < 8 && !face; turn++) {
        face = aim.along(from.set(pose.x, pose.y + 0.3, pose.z), dir, FACE_BEHIND_M);
        dir.applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.PI / 4);
      }
      if (!face) {
        host.say('It would only burn here. Stack it against the rock.');
        return true;
      }
      // The foot of the stack, close before the face.
      const point = aim.truly(face);
      from.subVectors(point, from).setY(0);
      const back = from.length() > 0.01 ? from.normalize().multiplyScalar(0.15) : from.set(0, 0, 0);
      const at: Vec3 = [point.x - back.x, pose.y, point.z - back.z];
      const { massKg, where } = stack;
      if (!items.move(stack.id, { at: 'away', why: 'burning' }).ok) return true;
      lighting = { seq: host.rock.send({ type: 'fire', at, woodKg: massKg }), wood: stack.id, where, massKg };
      return true;
    },
  };
}
export type FireSetting = ReturnType<typeof createFireSetting>;
