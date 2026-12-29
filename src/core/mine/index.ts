/**
 * The mine (track M, docs/03): the rock's picture, the ground under the player's feet, the lamp, and the hands that dig.
 * The hill reaches into the yard at the bog cut, so all of it works in both places.
 */
import * as THREE from 'three';
import { CARRY, type Item, type NewItem } from '../../contracts/item';
import type { MiningIntent, MiningStep, RockHit } from '../../contracts/mining';
import { PLANES, type RockChunk, type RockEvent, type Vec3 } from '../../contracts/rock';
import { SITE } from '../../contracts/site';
import { STUFF } from '../../contracts/stuff';
import { BODY, type PlaceId } from '../../contracts/place';
import { mining } from '../../game/mining';
import { createRockView } from '../../render/rock';
import type { Activity, Area, AreaHost, Fixture, Ground } from '../areas/area';
import { rockWalk } from '../rockWalk';

const REACH_M = 2.2;
/** The rock hears of the player again after they moved this far (m). */
const PLAYER_STEP_M = 0.05;
const LAMP_AT = new THREE.Vector3(-0.3, -0.25, -0.35);
const TOOL_AT = new THREE.Vector3(0.24, -0.22, -0.5);

export function createMine(host: AreaHost): Area {
  const { rock, items, camera } = host;
  const view = createRockView();
  let fixtures: Fixture[] = [];
  /** The command that lifts something, until the rock answers: what it really was goes to the hands. */
  let lifting: number | null = null;

  // One lamp for each scene, always lit: the number of lights in a scene must not change.
  const lamps = { smithy: new THREE.PointLight(0xffb060, 0, 9, 1.6), mine: new THREE.PointLight(0xffb060, 0, 9, 1.6) };
  for (const place of ['smithy', 'mine'] as const) host.scenes[place].add(lamps[place]);

  // ---- digging
  const raycaster = new THREE.Raycaster();
  const centre = new THREE.Vector2();
  const vec = (v: THREE.Vector3): Vec3 => [v.x, v.y, v.z];
  const look = (): RockHit | null => {
    raycaster.setFromCamera(centre, camera);
    raycaster.far = REACH_M;
    const hit = raycaster.intersectObject(view.group, true)[0];
    if (!hit?.face) return null;
    const { body, chunk, massKg } = hit.object.userData as { body?: number; chunk?: RockChunk; massKg?: number };
    const layers = rock.hello()?.layers ?? [];
    return {
      at: vec(hit.point), normal: vec(hit.face.normal), dir: vec(raycaster.ray.direction), distanceM: hit.distance,
      layer: layers[chunk?.ground[hit.face.a * 4] ?? 0] ?? '', plane: PLANES[chunk?.planes[hit.faceIndex ?? 0] ?? 0]!,
      ore01: (chunk?.ground[hit.face.a * 4 + 1] ?? 0) / 255, wet01: (chunk?.ground[hit.face.a * 4 + 2] ?? 0) / 255,
      on: body === undefined ? { is: 'rock' } : { is: 'body', body, massKg: massKg ?? 0 },
    };
  };
  let rules = mining.start();
  let last: MiningStep<unknown> | null = null;
  let toolItem: Readonly<Item> | null = null;
  const dig: Activity = {
    id: 'dig', view: null, posesHands: true,
    rooted: () => last?.rooted ?? false,
    begin() {},
    end() {
      rules = mining.release(rules);
      last = null;
    },
    release() {
      rules = mining.release(rules);
    },
    step({ dtS }) {
      const { input } = host;
      const is = toolItem && host.tools.miningTool(toolItem), edge = toolItem && host.tools.edgeOf(toolItem);
      const intent: MiningIntent = {
        dtS, work: input.leftHeld(), workReleased: input.leftReleased(), lean: input.rightHeld(), wheel: input.wheelDelta(),
        fine: input.held('ShiftLeft') || input.held('ShiftRight'), tool: is && edge ? { is, edge } : null, wet: false, hit: look(),
      };
      last = mining.step(rules, intent);
      rules = last.state;
      for (const command of last.commands) rock.send(command);
      if (last.remark) host.say(last.remark.text, last.remark.key);
    },
    pose() {
      if (!toolItem) return;
      const tool = host.look(toolItem);
      const scene = host.scenes[host.place()];
      if (tool.parent !== scene) scene.add(tool);
      const back = last?.pose?.windup01 ?? 0;
      tool.position.copy(TOOL_AT).setZ(TOOL_AT.z + 0.15 * back).applyMatrix4(camera.matrixWorld);
      tool.quaternion.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4 + 0.9 * back, Math.PI / 2, 0, 'YXZ')));
    },
    hud: () => ({ prompt: last?.prompt ?? null, reticle: last?.prompt ? 'active' : 'idle', charge01: last?.charge01 ?? null }),
  };

  // ---- what the rock says
  const heap = (stuff: string, massKg: number, where: NewItem['where']): NewItem => {
    const ore = STUFF[stuff]?.ore;
    return { kind: 'heap', stuff, massKg, where, ...(ore ? { ore: { ...ore } } : {}) };
  };
  const lifted = (kg: Readonly<Record<string, number>>) => {
    const { x, y, z, yaw } = host.player;
    // Hands hold one thing: the heaviest. The rest stays at the player's feet.
    for (const [stuff, massKg] of Object.entries(kg).sort((a, b) => b[1] - a[1])) {
      const inHands = items.add(heap(stuff, massKg, { at: 'hands' }), 'hill');
      if (!inHands.ok) items.add(heap(stuff, massKg, { at: 'floor', place: host.place(), pose: { x, y, z, yaw } }), 'hill');
      host.happen({ type: 'dug', stuff, massKg });
    }
  };
  const hear = (event: RockEvent) => {
    rules = mining.heard(rules, event);
    const words = mining.caption(event);
    if (words) host.caption(words);
    if (event.type === 'refused') host.say(event.why, 'rock');
    if (event.type === 'taken') lifted(event.kg);
    if (event.type === 'roof') host.happen({ type: 'roofWarned', level: event.level });
    if (event.type === 'fell') host.happen({ type: 'roofFell', hitPlayer: event.hitPlayer });
    if (event.type === 'heard') host.happen({ type: 'tapped', sound: event.kind, x: event.at[0], y: event.at[1], z: event.at[2] });
    if (event.seq !== undefined && event.seq === lifting) lifting = null;
  };
  let listening = false;
  const listen = () => {
    listening = true;
    rock.subscribe({
      event: hear,
      changed(snapshot) {
        view.apply(snapshot, rock.hello()?.layers ?? []);
        fixtures = [...view.bodies].map(([id, object]) => ({
          id: `rock:${id}`, place: host.place(), object,
          prompt: () => (items.inHands() || lifting !== null || host.forge.live()?.location === 'held' ? null : 'E — pick it up'),
          use: () => void (lifting = rock.send({ type: 'take', body: id, maxKg: CARRY.basketKg })),
        }));
      },
    });
  };

  // ---- the ground
  const walk = rockWalk(() => rock.near().chunks);
  const { bog } = SITE;
  const grounds: Record<PlaceId, Ground> = {
    smithy: { covers: (x, z) => x > bog.minX && x < bog.maxX && z > bog.minZ && z < bog.maxZ, walk },
    mine: { covers: () => true, walk },
  };

  /** Where the player is, for falls, air and the lamp's flame. */
  let told: Vec3 | null = null;
  const tellRock = () => {
    const { x, y, z } = host.player;
    if (!rock.awake() || (told && Math.hypot(x - told[0], y - told[1], z - told[2]) < PLAYER_STEP_M)) return;
    told = [x, y, z];
    const crouched = host.walk().blocked(x, z, y, BODY.standingM);
    rock.send({ type: 'player', at: told, heightM: crouched ? BODY.crouchedM : BODY.standingM, lampLit: true });
  };

  return {
    id: 'mine',
    fixtures: () => fixtures,
    ground: (place) => grounds[place],
    solid: () => view.solid,
    inHand(item) {
      toolItem = item;
      return item && host.tools.miningTool(item) ? dig : null;
    },
    update() {
      if (!listening) listen();
      tellRock();
      const place = host.place();
      if (view.group.parent !== host.scenes[place]) host.scenes[place].add(view.group);
      const dark = place === 'mine' || host.player.x > SITE.adit.line[0][0];
      lamps[place].intensity = dark ? 6 : 0;
      lamps[place].position.copy(LAMP_AT).applyMatrix4(camera.matrixWorld);
    },
    debugState: () => ({ rockNear: { chunks: rock.near().chunks.size, bodies: rock.near().bodies.length }, digging: last?.prompt ?? null }),
  };
}
