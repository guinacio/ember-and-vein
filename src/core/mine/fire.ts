/** Fire-setting (docs/03 §4.5): cordwood carried to the face, stacked against it, lit from the lamp, and left. */
import * as THREE from 'three';
import type { HeapItem, Item } from '../../contracts/item';
import type { Vec3 } from '../../contracts/rock';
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
    stacking(item: Readonly<Item> | null): Activity | null {
      armful = item?.kind === 'heap' && item.stuff === WOOD && host.place() === 'mine' ? item : null;
      return armful ? stacking : null;
    },
    /** `L` near a stack that the player looks at lights it. False: there is none. */
    light(lampLit: boolean): boolean {
      if (host.place() !== 'mine') return false;
      camera.getWorldDirection(dir).setY(0).normalize();
      const stack = stacks().find(({ where: { pose } }) => {
        const [dx, dz] = [pose.x - player.x, pose.z - player.z], away = Math.hypot(dx, dz);
        return away < NEAR_M && dx * dir.x + dz * dir.z > away * 0.75;
      });
      if (!stack) return false;
      const { pose } = stack.where;
      if (!lampLit) {
        host.say('There is no flame to light it with.');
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
      const at: Vec3 = [face.point.x, face.point.y, face.point.z];
      const { massKg } = stack;
      if (!items.remove(stack.id, 'fire').ok) return true;
      host.rock.send({ type: 'fire', at, woodKg: massKg });
      host.happen({ type: 'fireSet', massKg });
      host.say('It has caught. Come back when it has burnt out.');
      return true;
    },
  };
}
export type FireSetting = ReturnType<typeof createFireSetting>;
