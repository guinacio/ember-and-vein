/**
 * The lamp (docs/03 §6 and §10, docs/02 §6.2): carried in the other hand, held out to read the rock, hung on the wall or
 * stood on the ground, and a sign of the air. It is an item like any other, so where it hangs is where the item is.
 */
import * as THREE from 'three';
import type { Item } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import { SITE } from '../../contracts/site';
import { asideOf, LAMP_CARRIED } from '../../game/items/aside';
import { createLampModel, type LampModel, type MineLights } from '../../world/mine';
import { FLAME_Y, HOOK_Y } from '../../world/mine/lamp';
import type { AreaFrame, AreaHost } from '../areas/area';
import type { Aim } from './aim';
import { AIR, flameIn } from './breath';
import type { Kit } from './kit';
import { keepOffLining } from './lining';
import type { MineState } from './state';

/** Before the camera: at the player's side, and held out toward the rock. */
const SIDE = new THREE.Vector3(-0.36, -0.4, -0.52), OUT = new THREE.Vector3(-0.62, -0.3, -1.02);
/** Held longer than this, `L` holds the lamp out; let go sooner, it hangs it (s). */
const HOLD_S = 0.25;
const TAKE_BACK_M = 2.6;
/** The rock tells of the air where the player is: a lamp that hangs this near burns in it too (m). */
const SAME_AIR_M = 1.5;
/** Wood is lit from a lamp that hangs no farther from it (m). */
const LIGHTS_M = 2;
/** Out of doors it stands on the ground of the bog or the hill, or hangs a little before their rock (m). */
const BEFORE_ROCK_M = 0.3;
const FRESH = 20.9;
const LAMP_CD = 4.1;
/** The flame and the hand that holds it stay this far off the rock (m). */
const OFF_ROCK_M = 0.16;
/** How fast the arm gives way to rock, and goes out again once there is room: quicker than anyone walks into a wall. */
const GIVES_PER_S = 20;
/** What rock in reach still shows with no lamp: enough to feel one's way. */
const EYES_CD = 0.34;

/** How dark it is where the player stands, 0..1: in the adit always, out of doors only at night. */
export function darkness(place: PlaceId, x: number, hour: number): number {
  if (place === 'mine') return 1;
  const night = Math.min(1, Math.max(0, hour < 12 ? (6.2 - hour) / 0.8 : (hour - 18.8) / 0.8));
  return Math.max(night, Math.min(1, Math.max(0, (x - SITE.adit.line[0][0]) / 1.2)));
}

export function createLamp(host: AreaHost, state: MineState, lights: MineLights, aim: Aim, kit: Kit) {
  const { items, rock, camera, input } = host;
  const models = new Map<number, LampModel>();

  /** Since `L` went down with the lamp in the hand (s). Null: it is up, or its press has done something already. */
  let heldS: number | null = null;
  let out01 = 0;
  let sank = false;
  const [at, target, swung, flameAt] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Vector3()];
  /** From the eye to the lamp, and how far rock keeps it from where the arm would hold it. */
  const way = new THREE.Vector3(), gives = new THREE.Vector3();
  /** Rock on the way from the eye to a point, or a hand's breadth behind it. */
  const before = (point: THREE.Vector3) => {
    const farM = way.subVectors(point, camera.position).length();
    return aim.along(camera.position, way.divideScalar(farM), farM + OFF_ROCK_M);
  };
  let lastYaw = 0, swingX = 0, swingV = 0;
  let light01 = 0;
  /** As it burns, or last burned while the player stood by. */
  let flame = flameIn(FRESH);

  const carried = () => {
    const { lamp } = kit.now();
    return lamp?.where.at === 'away' || lamp?.where.at === 'belt';
  };
  /** Where it stands or hangs in the mine, or about it. The one on the smithy's floor nobody has taken along yet. */
  const hung = () => {
    const where = kit.now().lamp?.where;
    if (where?.at !== 'floor') return null;
    const { x, z } = where.pose, by = BEFORE_ROCK_M;
    return where.place === 'mine' || [SITE.bog, SITE.hill].some((ground) =>
      x > ground.minX - by && x < ground.maxX + by && z > ground.minZ - by && z < ground.maxZ + by) ? where : null;
  };
  const awayM = ({ place, pose }: NonNullable<ReturnType<typeof hung>>) =>
    (place === host.place() && Math.abs(pose.y - host.player.y) < 2.4 ? Math.hypot(pose.x - host.player.x, pose.z - host.player.z) : Infinity);
  /** In the hand or beside the player, who then breathes the same air. */
  const isHere = () => {
    const stands = hung();
    return stands ? awayM(stands) < SAME_AIR_M : carried();
  };
  const lit = () => !state.lampOut && (carried() || hung() !== null);
  /** There is no air for a flame where the lamp is. */
  const putOut = () => {
    if (state.lampOut) return;
    state.lampOut = true;
    host.say('The lamp goes out. Get back to where there is air.');
  };

  const hang = () => {
    const { lamp } = kit.now();
    if (!lamp) return;
    const direction = camera.getWorldDirection(target);
    const hit = aim.along(camera.position, direction, 2.4);
    const prop = aim.look();
    const onProp = prop?.on.is === 'prop' ? prop : null;
    if (!hit && !onProp) return host.say('There is nothing here to hang it on.', 'hang', 4);
    if (onProp) {
      at.fromArray(onProp.at).addScaledVector(direction.setY(0).normalize(), -0.14);
      at.y = Math.max(host.player.y + 0.9, at.y) - HOOK_Y;
    } else {
      const { normal } = hit!.face!;
      at.copy(hit!.point);
      if (normal.y < 0.6) {
        at.addScaledVector(normal, 0.07);
        at.y -= HOOK_Y;
        // Never into the floor, for one hung low.
        at.y = Math.max(at.y, host.walk().floorAt(at.x + normal.x * 0.2, at.z + normal.z * 0.2, host.player.y) ?? at.y);
      }
    }
    items.move(lamp.id, { at: 'floor', place: host.place(), pose: { x: at.x, y: at.y, z: at.z, yaw: host.player.yaw } });
  };

  /** `L` let go quickly, with the lamp in the hand: a dead one is lit, a burning one hung. */
  const tapped = () => {
    if (!state.lampOut) return hang();
    if (rock.near().air.oxygen < AIR.relight) return host.say('It will not light. There is no air for it here.', 'relight', 3);
    state.lampOut = false;
    host.say('The lamp burns again.');
  };
  /** `L` with the lamp not in the hand. */
  const takeBack = () => {
    const { lamp } = kit.now();
    if (!lamp) return;
    if (lamp.where.at === 'floor' && awayM(lamp.where) < TAKE_BACK_M) items.move(lamp.id, LAMP_CARRIED);
    else host.say(hung() ? 'The lamp hangs where you left it. Go nearer to take it back.' : 'You have no lamp with you. It is not in the mine.', 'noLamp', 4);
  };

  return {
    lit, carried,
    /** A flame to set to wood that lies there: in the hand or hanging by it, or too far off, or none. */
    flameFor({ x, z }: Readonly<{ x: number; z: number }>): 'near' | 'far' | null {
      if (!lit()) return null;
      const stands = hung();
      return !stands || (stands.place === host.place() && Math.hypot(stands.pose.x - x, stands.pose.z - z) < LIGHTS_M) ? 'near' : 'far';
    },
    look(item: Readonly<Item>): THREE.Object3D | null {
      if (item.kind !== 'thing' || item.thing !== 'lamp') return null;
      const model = createLampModel();
      models.set(item.id, model);
      model.setFlame(0, 0, 0);
      return model.object;
    },
    /** The rock says there is no air for a flame where the player is. */
    goOut() {
      if (isHere()) putOut();
      else if (lit()) host.say('No flame would burn here. Get back to where there is air.');
    },
    /** While the player walks. `lightsWood`: the key did something else. */
    keys(dtS: number, lightsWood: () => boolean) {
      if (input.pressed('KeyL')) {
        if (carried()) heldS = 0;
        // Taken at once, and letting go of the key is then no tap of its own.
        else if (!lightsWood()) takeBack();
      }
      if (heldS === null) return;
      if (input.held('KeyL')) heldS += dtS;
      else {
        if (heldS < HOLD_S && !lightsWood()) tapped();
        heldS = null;
      }
    },
    release: () => void (heldS = null),
    /** After the eye has settled: where it is, how it burns, and the light it gives. */
    update({ dtS, timeS }: AreaFrame): { at: THREE.Vector3; light01: number; gutter01: number } {
      const { lamp, hands } = kit.now();
      // Out of the basket or off the belt, it goes to the other hand and leaves this one free.
      if (lamp && hands?.id === lamp.id) {
        items.move(lamp.id, LAMP_CARRIED);
        host.say(asideOf(lamp)!.said);
      }
      const place = host.place();
      const { oxygen } = rock.near().air;
      const here = isHere();
      if (here) flame = flameIn(oxygen);
      // The rock says so once, which may have been before the player came to where it hangs.
      if (here && flame.height01 === 0 && rock.settled()) putOut();
      if (oxygen < AIR.fresh && !sank && place === 'mine' && carried()) {
        sank = true;
        host.happen({ type: 'lampSank', oxygen });
      } else if (oxygen > AIR.fresh + 0.3) sank = false;

      const stands = hung();
      const dark = darkness(place, host.player.x, host.clock.hour);
      const inHand = carried() && dark > 0.02;
      const burns = !state.lampOut && (inHand || (stands !== null && stands.place === place));
      const height = burns ? flame.height01 : 0;

      const model = lamp && models.get(lamp.id);
      if (lamp && inHand) {
        const object = host.look(lamp), scene = host.scenes[place];
        if (object.parent !== scene) scene.add(object);
        out01 += ((heldS !== null && heldS > HOLD_S ? 1 : 0) - out01) * (1 - Math.exp(-dtS * 9));
        // It hangs from the hand: it lags behind a turn and swings out.
        const turned = Math.max(-0.2, Math.min(0.2, host.player.yaw - lastYaw));
        swingV += (-60 * swingX - 5 * swingV) * Math.min(dtS, 0.05) + turned * 2.2;
        swingX += swingV * Math.min(dtS, 0.05);
        // At arm's length. Before rock the arm gives way: the lamp comes back off the face and stays low at the side, out of the eyes.
        object.position.lerpVectors(SIDE, OUT, out01).applyMatrix4(camera.matrixWorld);
        let wall = before(target.copy(object.position));
        for (let i = 0; i < 2 && wall; i++) {
          const { normal } = wall.face!;
          target.addScaledVector(normal, OFF_ROCK_M - at.subVectors(target, wall.point).dot(normal));
          wall = before(target);
        }
        // In a crawl there is rock on every side: as far along the arm as it lets it.
        if (wall) target.copy(camera.position).addScaledVector(way, Math.max(0.12, wall.distance - OFF_ROCK_M));
        if (host.player.x > SITE.hill.minX) keepOffLining(target, OFF_ROCK_M);
        // Eased, for the rims of the cracks it passes lean this way and that.
        object.position.add(gives.lerp(target.sub(object.position), 1 - Math.exp(-dtS * GIVES_PER_S)));
        swung.set(0, host.player.yaw, Math.max(-0.6, Math.min(0.6, swingX)) + 0.02 * Math.sin(timeS * 2.1));
        object.rotation.copy(swung);
        // The hand holds the ring, not the foot.
        object.position.add(at.set(0, -HOOK_Y, 0).applyQuaternion(object.quaternion)).y += HOOK_Y;
        flameAt.set(0, FLAME_Y, 0).applyQuaternion(object.quaternion).add(object.position);
      } else if (carried()) {
        host.look(lamp!).removeFromParent();
      } else if (stands) flameAt.set(stands.pose.x, stands.pose.y + FLAME_Y, stands.pose.z);
      lastYaw = host.player.yaw;
      model?.setFlame(stands || inHand ? height : 0, flame.sooty01, timeS);

      const wavers = 1 + (0.02 + 0.13 * flame.sooty01) * (Math.sin(timeS * 9.7) * 0.6 + Math.sin(timeS * 21.3) * 0.4);
      const want = burns ? flame.light01 * (stands ? 1 : dark) : 0;
      light01 += (want - light01) * (1 - Math.exp(-dtS * 14));
      for (const id of ['smithy', 'mine'] as const) lights.lamp[id].intensity = id === place ? LAMP_CD * light01 * wavers : 0;
      lights.lamp[place].position.copy(flameAt);
      lights.eyes.intensity = place === 'mine' ? EYES_CD : 0;
      lights.eyes.position.copy(camera.position);
      return { at: flameAt, light01, gutter01: burns && here ? Math.max(0, flame.sooty01 - 0.2) : 0 };
    },
  };
}
export type Lamp = ReturnType<typeof createLamp>;
