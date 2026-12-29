/**
 * The mine (track M, docs/03): the rock's picture, the ground under the player's feet, the lamp, the hands that dig, and
 * what is heard, seen and suffered in there. The hill reaches into the yard at the bog cut, so all of it works in both
 * places. What the rock does comes in through `hear` and is shown, sounded and felt at once.
 */
import * as THREE from 'three';
import type { Item } from '../../contracts/item';
import type { SavedPart } from '../../contracts/journey';
import type { RockEvent, Vec3 } from '../../contracts/rock';
import { BODY, type PlaceId, type WalkSpace } from '../../contracts/place';
import { SITE } from '../../contracts/site';
import { STUFF } from '../../contracts/stuff';
import { whereabouts } from '../../game/items/whereabouts';
import { PLAYER } from '../../game/movement';
import { createRockView } from '../../render/rock';
import { addMineLights, createFittings, createMineAir, createVeil, feetOf, foundTool, setDay, setSmoke } from '../../world/mine';
import { CASTS_R_M } from '../../world/smelting/parts';
import type { Activity, Area, AreaFrame, AreaHost, Ground } from '../areas/area';
import { rockWalk } from '../rockWalk';
import { createAhead } from './ahead';
import { createAim } from './aim';
import { createDrillLog } from './drillLog';
import { createEye } from './eye';
import { createFireSetting } from './fire';
import { createHands } from './hands';
import { createKit } from './kit';
import { createLamp, darkness } from './lamp';
import { behindLining } from './lining';
import { createLoads } from './loads';
import { createMishaps } from './mishaps';
import { createNoise } from './noise';
import { freshState, readState, saveState } from './state';
import { createStrewn } from './strewn';

/** The rock hears of the player again after they moved this far (m). */
const PLAYER_STEP_M = 0.05;
/** Stuff that lies in a heap of stones, drawn as the rock it came from. Fuel and iron are other tracks'. */
const STONY = new Set(['ore', 'rock', 'earth']);
/** Ore in smaller pieces than this has been broken by somebody, and is the smelter's to draw. Pouring heaps together averages it. */
const AS_DUG_01 = 0.95;

export function createMine(host: AreaHost, saved?: SavedPart): Area {
  const state = saved ? readState(saved) : freshState();
  const { rock, scenes, player } = host;
  const view = createRockView();
  const fittings = createFittings(), air = createMineAir();
  const lights = addMineLights(scenes);
  const veil = { smithy: createVeil(), mine: createVeil() };
  // Each scene's shaders are made from what is in it now (`shaders.ts`). These follow the player from then on.
  const shown = [view.group, fittings.group, air.group];
  for (const place of ['smithy', 'mine'] as const) scenes[place].add(veil[place].mesh, createAhead(view));
  scenes.mine.add(...shown);

  const aim = createAim(host, view), kit = createKit(host, aim), eye = createEye(host);
  const hands = createHands(host, aim, kit), loads = createLoads(host, view, aim, kit), fire = createFireSetting(host, aim, kit);
  const lamp = createLamp(host, state, lights, aim, kit), mishaps = createMishaps(host, state, kit, eye, veil, (at) => tellRock(at, BODY.standingM));
  const noise = createNoise(host), drillLog = createDrillLog(host.items);

  // ---- the ground
  const inRock = rockWalk(() => rock.near().chunks);
  let posts: { x: number; z: number; y0: number; y1: number; r: number }[] = [];
  const atPost: WalkSpace['blocked'] = (x, z, y, heightM) => {
    for (const post of posts) {
      if (y + heightM > post.y0 && y < post.y1 && (x - post.x) ** 2 + (z - post.z) ** 2 < (post.r + PLAYER.radius) ** 2) return true;
    }
    return false;
  };
  const walk: WalkSpace = {
    floorAt: inRock.floorAt,
    blocked: (x, z, y, heightM) => atPost(x, z, y, heightM) || inRock.blocked(x, z, y, heightM),
  };
  /**
   * In the lined part its boards alone are in the way. The rock's walls behind them are up to 5 cm nearer on the slanting leg,
   * and whoever came round the bend along the boards stood in them where the scenes change places.
   */
  const lined: WalkSpace['blocked'] = (x, z, y, heightM) => behindLining(x, z) || atPost(x, z, y, heightM);
  const { bog } = SITE;
  const grounds: Record<PlaceId, Ground> = {
    smithy: { covers: (x, z) => x > bog.minX && x < bog.maxX && z > bog.minZ && z < bog.maxZ, walk },
    mine: { covers: () => true, walk: { floorAt: walk.floorAt, blocked: (x, z, y, heightM) => (x < SITE.adit.linedToX ? lined : walk.blocked)(x, z, y, heightM) } },
  };
  const strewn = createStrewn(host, aim, kit, { floorAt: walk.floorAt, covers: ({ place, pose }) => grounds[place].covers(pose.x, pose.z) });

  // ---- what the rock says: seen, heard and felt in the same frame
  const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];
  const near01 = (at: Vec3) => 1 / (1 + 0.35 * Math.max(0, Math.hypot(at[0] - player.x, at[2] - player.z) - 1));
  const hear = (event: RockEvent) => {
    const stroke = hands.hear(event);
    loads.hear(event);
    fire.hear(event);
    const words = hands.caption(event);
    if (words) host.caption(words);
    noise.hear(event, stroke, stroke ? hands.power01(stroke.energyJ) : 0);
    const out = stroke?.hit.normal ?? UP;
    /** Dust and chips fly from where the tool is seen to land. */
    const bit = stroke?.hit.seen;
    switch (event.type) {
      case 'refused':
        host.say(event.why, 'rock', 8);
        break;
      case 'chipped': {
        const power = stroke ? hands.power01(stroke.energyJ) : 0.5;
        eye.jolt((event.bounced ? 0.5 : 0.28) * power);
        const kg = Object.values(event.kg).reduce((a, b) => a + b, 0);
        air.puff(bit ?? event.at, out, event.bounced ? 0.02 : Math.min(0.5, 0.08 + 0.1 * power + kg * 0.05));
        air.chips(bit ?? event.at, out, event.bounced ? 2 : Math.round(4 + 8 * power));
        air.sparks(bit ?? event.at, out, Math.round(event.sparks01 * 12));
        break;
      }
      case 'drilled':
        eye.jolt(event.jammed ? 0.3 : 0.12);
        air.puff(bit ?? event.at, out, 0.02 + 0.06 * event.dust01);
        if (!event.jammed) air.chips(bit ?? event.at, out, 2);
        if (stroke) drillLog.bored(event.hole, stroke.item, event.stepM);
        break;
      case 'wedged':
        eye.jolt(0.1 + 0.12 * event.load01);
        break;
      case 'split':
        eye.jolt(0.7);
        air.puff(event.at, event.normal, 0.45);
        air.chips(event.at, event.normal, 10);
        host.happen({ type: 'split', plane: event.plane === 'broken' ? 'across' : event.beside ? 'beside' : 'along', clean: event.clean, tools: [...drillLog.parted(event.holes), ...wedgesOut(event.holes, event.at, 1)] });
        break;
      case 'holesLost':
        holesLost(event.holes, event.at);
        break;
      case 'freed':
        air.puff(event.at, DOWN, 0.15);
        break;
      case 'landed':
        eye.jolt(near01(event.at) * Math.min(1.2, Math.sqrt(event.massKg) * event.speedMps * 0.035));
        air.puff(event.at, UP, Math.min(1, event.massKg / 150 + 0.1));
        break;
      case 'heard':
        host.happen({ type: 'tapped', sound: event.kind, x: event.at[0], y: event.at[1], z: event.at[2] });
        break;
      case 'roof':
        // Grit comes down where it works; near the end the ground itself shakes.
        air.puff(event.at, DOWN, 0.08 * event.level);
        if (event.level > 1) eye.jolt(near01(event.at) * (event.level === 3 ? 1.3 : 0.35));
        host.happen({ type: 'roofWarned', level: event.level });
        break;
      case 'fell':
        eye.jolt(2 * near01(event.at));
        for (let i = 0; i < 5; i++) air.puff([event.at[0] + (i - 2) * 0.4, event.at[1], event.at[2] + ((i * 3) % 5 - 2) * 0.4], DOWN, 1);
        if (event.hitPlayer) mishaps.fell(event.at);
        host.happen({ type: 'roofFell', hitPlayer: event.hitPlayer });
        break;
      case 'propBroke':
        eye.jolt(0.5);
        break;
      case 'air':
        if (event.what === 'lampOut') lamp.goOut();
        else mishaps.fainted();
        break;
    }
  };
  /** The rock has let go of its wedges: they fall this far before it, on the player's side, clear of what came down. */
  const wedgesOut = (holes: readonly number[], [x, y, z]: Vec3, outM: number) => {
    const out = kit.wedgesIn(holes), [dx, dz] = [player.x - x, player.z - z];
    const part = Math.min(0.5, outM / Math.hypot(dx, dz));
    kit.drop(out, [x + dx * part, y, z + dz * part]);
    return out;
  };
  /** Half a hole holds no wedge (docs/20, 111). */
  const holesLost = (holes: readonly number[], at: Vec3) => {
    const out = wedgesOut(holes, at, 0.35);
    const gone = holes.length > 1 ? 'Your drill holes went with the rock they were in' : 'Your drill hole went with the rock it was in';
    host.say(out.length > 1 ? `${gone}. The wedges lie at its foot.` : out.length ? `${gone}. The wedge lies at its foot.` : `${gone}.`);
  };

  let listening = false;
  let feet: { dust: ReturnType<typeof rock.near>['dust']; fires: ReturnType<typeof rock.near>['fires'] } = { dust: [], fires: [] };
  const listen = () => {
    listening = true;
    rock.subscribe({
      event: hear,
      changed(snapshot) {
        view.apply(snapshot, rock.hello()?.layers ?? []);
        loads.changed();
        hands.changed(snapshot);
        fittings.setProps(snapshot.props);
        posts = snapshot.props.flatMap((prop) => feetOf(prop).map((foot) => ({ ...foot, y0: prop.at[1], y1: prop.at[1] + prop.heightM, r: prop.thicknessM / 2 })));
        strewn.changed(snapshot);
        view.group.updateMatrixWorld(true);
        fittings.setHoles(aim.seat(snapshot.holes));
        // A fire is told by the face it works on; its wood stands on the floor before it.
        const fires = snapshot.fires.map(({ at, heat01 }) => ({ at: standsBefore(at), heat01 }));
        fittings.setFires(fires);
        feet = { dust: snapshot.dust, fires };
      },
    });
  };
  const standsBefore = ([x, y, z]: Vec3): Vec3 => {
    for (let far = 0.3; far <= 0.6; far += 0.15) for (let i = 0; i < 8; i++) {
      const [fx, fz] = [x + far * Math.cos(i * 0.785), z + far * Math.sin(i * 0.785)];
      const floor = walk.floorAt(fx, fz, y);
      if (floor !== null && !walk.blocked(fx, fz, floor, 0.6)) return [fx, floor, fz];
    }
    return [x, y, z];
  };

  // ---- the player, as the rock knows them
  let told: { at: Vec3; tall: number; lit: boolean } | null = null;
  const tellRock = ({ x, y, z }: Readonly<{ x: number; y: number; z: number }>, tall: number) => {
    const lit = lamp.lit();
    if (told && lit === told.lit && tall === told.tall && Math.hypot(x - told.at[0], y - told.at[1], z - told.at[2]) < PLAYER_STEP_M) return;
    told = { at: [x, y, z], tall, lit };
    rock.send({ type: 'player', at: told.at, heightM: tall, lampLit: lit });
  };

  /** Set while nothing else has the player's hands and keys. */
  let free = false;
  const ahead = new THREE.Vector3();
  const compass = () => {
    const held = kit.now().hands;
    if (held?.kind !== 'thing' || held.thing !== 'compass') return;
    const look = host.look(held), needle = look.getObjectByName('needle');
    if (!needle) return;
    // As the case is held, which is not straight ahead.
    ahead.set(0, 0, -1).applyQuaternion(look.quaternion);
    needle.rotation.y = rock.near().needleYaw - Math.atan2(-ahead.x, -ahead.z);
  };
  let warned = false;
  /** Into the dark without a lamp: said once, at the mouth. */
  const missLamp = () => {
    const inside = player.x > SITE.adit.line[0][0] + 0.6 && player.z < SITE.bog.minZ;
    if (inside && !warned && !lamp.lit()) {
      const one = host.items.all().find((item) => item.kind === 'thing' && item.thing === 'lamp');
      const there = one && whereabouts(one, host.holder);
      host.say(`It is black in there. The lamp is not with you${there ? `: it ${there}` : ''}.`);
    }
    warned = inside;
  };

  const activityFor = (item: Readonly<Item> | null): Activity | null => hands.using(item) ?? fire.stacking(item) ?? loads.tipping(item);

  return {
    id: 'mine',
    fixtures: loads.fixtures,
    ground: (place) => grounds[place],
    solid: () => view.solid,
    inHand(item) {
      free = true;
      return activityFor(item);
    },
    look(item) {
      if (item.kind === 'thing') return lamp.look(item) ?? foundTool(item.thing);
      if (item.kind !== 'heap' || (item.stuff !== 'rubble' && !STONY.has(STUFF[item.stuff]?.is ?? ''))) return null;
      if (item.ore && item.ore.size01 < AS_DUG_01) return null;
      const heap = view.heap(item.stuff, item.massKg, item.id);
      heap.geometry.computeBoundingBox();
      heap.castShadow = heap.geometry.boundingBox!.max.x > CASTS_R_M;
      return new THREE.Group().add(heap);
    },
    update(frame: AreaFrame) {
      if (!listening) listen();
      if (rock.awake()) tellRock(player, host.walk().blocked(player.x, player.z, player.y, BODY.standingM) ? BODY.crouchedM : BODY.standingM);
      fire.update();
      drillLog.update(kit.now().hands?.id);
      eye.lean(frame.active && free && host.input.rightHeld() ? hands.leansTo() : null);
      eye.settle(frame);
      if (frame.active && free) {
        kit.keys();
        lamp.keys(frame.dtS, () => fire.light(lamp.flameFor));
        mishaps.keys(frame);
        missLamp();
      } else lamp.release();
      free = false;
      const place = host.place(), scene = scenes[place];
      for (const part of shown) if (part.parent !== scene) scene.add(part);
      const now = rock.near();
      mishaps.update(frame, now.air);
      const flame = lamp.update(frame);
      const near = place === 'mine' ? flame.at : host.camera.position;
      view.seenFrom(place, near);
      fittings.seenFrom(place, near);
      if (frame.active) air.update(frame.dtS, frame.timeS, { dust: feet.dust, drips: now.drips, fires: feet.fires, air: now.air, eye: host.camera.position, floorY: player.y, lampAt: flame.at, lamp01: flame.light01 });
      const fireLight = lights.fire, burning = feet.fires[0];
      fireLight.intensity = burning ? burning.heat01 * (10 + 2 * Math.sin(frame.timeS * 11) + Math.sin(frame.timeS * 27)) : 0;
      if (burning) fireLight.position.set(burning.at[0], burning.at[1] + 0.5, burning.at[2]);
      setSmoke(scenes.mine, now.air.smoke01);
      setDay(scenes.mine, 1 - darkness('smithy', SITE.adit.line[0][0], host.clock.hour));
      compass();
      noise.update(frame, { missed01: hands.missed(), fires: feet.fires, gutter01: flame.gutter01 });
    },
    save() {
      drillLog.write();
      return saveState(state);
    },
    debugState: () => ({
      rockNear: { chunks: rock.near().chunks.size, bodies: rock.near().bodies.length }, digging: hands.digging(),
      lamp: { carried: lamp.carried(), lit: lamp.lit() }, air: rock.near().air, holes: rock.near().holes, black: mishaps.black(),
    }),
  };
}
