/**
 * The hands that dig (docs/03 §4 and §10): they give the digging rules what the player does and what the reticle rests on,
 * send what comes of it to the rock, and show the tool where the rules say it is.
 */
import * as THREE from 'three';
import type { Item, ItemId } from '../../contracts/item';
import type { MiningIntent, MiningStep, MiningTool, RockHit } from '../../contracts/mining';
import type { RockCommand, RockEvent, RockSnapshot, Vec3 } from '../../contracts/rock';
import type { ToolEdge } from '../../contracts/tool';
import { mining } from '../../game/mining';
import { IN_HAND } from '../../world/mine';
import { wedgeOutM } from '../../world/mine/fittings';
import type { Activity, AreaHost } from '../areas/area';
import type { Aim } from './aim';
import { belowSight, blend, endOf, HOLDS, inHands, newPose, onRock } from './grips';
import { inHole, type Kit } from './kit';
import { land, letFall, newSwing, stepSwing } from './swing';

/** What was done with a command, kept until the rock answers it. */
export interface Stroke {
  /** The tool that did it. */
  item: ItemId;
  tool: MiningTool;
  hit: RockHit;
  energyJ: number;
}
/** Strokes are answered within a tick or two; more than this are never open. */
const OPEN_MOST = 64;
const FULL_J = 90;
/** The rock tells of every hole within this distance (m), and some way beyond. */
const KNOWS_M = 10;

export function createHands(host: AreaHost, aim: Aim, kit: Kit) {
  const { rock, items, camera } = host;
  let rules = mining.start();
  let last: MiningStep<unknown> | null = null;
  let held: { item: Readonly<Item>; is: MiningTool; edge: ToolEdge; end: ReturnType<typeof endOf> } | null = null;
  let second: { item: Readonly<Item>; end: ReturnType<typeof endOf> } | null = null;
  let drawnSecond: THREE.Object3D | null = null;
  const strokes = new Map<number, Stroke>();
  /** The stroke whose fall is being drawn: where it goes. */
  let target: RockHit | null = null;
  let struck: number | null = null;
  const swing = newSwing();
  /** The bar gives as the block moves. */
  let pried01 = 0;
  /** Where the drill was last seen to stand, so that it does not jump with the eye between two blows. */
  let hit: RockHit | null = null;

  /** A drill, and the wedge just set, are struck with the hammer from the belt. What is swung itself needs none. */
  const strikesWithHammer = () => held?.is === 'drill' || (held?.is === 'wedge' && hit?.on.is === 'hole' && hit.on.wedged);

  /** A wedge has left the hands for a hole; the last of a set leaves the hammer hand free to drive it. */
  const wedgeIn = (seq: number, hole: number, item: Readonly<Item>) => {
    const put = item.kind === 'part' ? items.split(item.id, { count: 1 }, inHole(hole)) : items.move(item.id, inHole(hole));
    if (put.ok) setting.set(seq, { id: put.id, hole });
    if (!items.inHands()) kit.take(['hammer']);
  };
  /** Wedges on their way in, by the command that sets them, until the rock has handled it. */
  const setting = new Map<number, { id: ItemId; hole: number }>();
  /** Where each wedged hole was last seen, so that a wedge can be found when its hole is gone. */
  const wedgedAt = new Map<number, Vec3>();

  const send = (command: RockCommand, stroke: Stroke | null) => {
    const seq = rock.send(command);
    if (!stroke) return;
    strokes.set(seq, stroke);
    if (strokes.size > OPEN_MOST) strokes.delete(strokes.keys().next().value!);
    if (command.type === 'setWedge') wedgeIn(seq, command.hole, items.get(stroke.item)!);
    if (command.type === 'pullWedge') {
      const wedge = kit.now().wedges.get(command.hole);
      if (wedge !== undefined) kit.receive(wedge);
    }
    if (command.type === 'blow' || command.type === 'drill' || command.type === 'tapWedge' || command.type === 'tap') {
      target = stroke.hit;
      struck = seq;
      letFall(swing);
    }
  };

  const release = () => void (rules = mining.release(rules));
  const activity: Activity = {
    id: 'dig', view: null, posesHands: true,
    rooted: () => last?.rooted ?? false,
    begin() {},
    end() {
      release();
      last = null;
      target = null;
      Object.assign(swing, newSwing());
      drawnSecond?.removeFromParent();
      drawnSecond = null;
    },
    release,
    step({ dtS }) {
      const { input } = host;
      if (!held) return;
      hit = aim.look(held.is === 'drill');
      let tool: MiningIntent['tool'] = held;
      const hammer = kit.hammer();
      if (strikesWithHammer() && !hammer) {
        if (input.leftPressed()) host.say('You need a hammer on your belt to strike it with.', 'noHammer', 4);
        tool = null;
      }
      const was = target;
      last = mining.step(rules, {
        dtS, work: input.leftHeld(), workReleased: input.leftReleased(), lean: input.rightHeld(), wheel: input.wheelDelta(),
        fine: input.held('ShiftLeft') || input.held('ShiftRight'), tool, wet: kit.flask(), hit,
      });
      rules = last.state;
      const { item, is } = held;
      for (const command of last.commands) {
        const energyJ = 'energyJ' in command ? command.energyJ : 0;
        send(command, hit && { item: item.id, tool: is, hit, energyJ });
      }
      if (last.remark) host.say(last.remark.text, last.remark.key);
      if (input.leftReleased() && last.commands.length === 0 && swing.lift > 0.25 && target === was) missed = swing.lift;
      stepSwing(swing, dtS, last.pose?.windup01 ?? 0);
      if (!last.commands.some((command) => command.type === 'pry')) pried01 = Math.max(0, pried01 - dtS * 3);
      const strikes = strikesWithHammer() && hammer && hammer.id !== item.id ? hammer : null;
      if (strikes?.id !== second?.item.id) second = strikes && { item: strikes, end: endOf(strikes) };
    },
    pose() {
      if (!held || !last) return;
      const scene = host.scenes[host.place()];
      const tool = host.look(held.item);
      if (tool.parent !== scene) scene.add(tool);
      const next = second ? host.look(second.item) : null;
      if (drawnSecond && drawnSecond !== next) drawnSecond.removeFromParent();
      drawnSecond = next;
      if (next && next.parent !== scene) scene.add(next);
      eyeHands.set(0.3, -0.35, -0.1).applyMatrix4(camera.matrixWorld);
      const hold = HOLDS[held.is];
      const { tip } = held.end;
      inHands(rest, tip, hold.rest, camera);

      if (held.is === 'drill') drawDrill(tool, hold);
      else if (held.is === 'bar') drawBar(tool, tip);
      else if (held.is === 'wedge') drawWedge(tool, tip);
      else {
        // A pick goes for the rock beside the wedge.
        const lands = target !== null && ((held.is !== 'pick' && wedgeBack(target)) || onFace(target));
        drawSwung(tool, tip, hold, lands);
      }
      if (!next || !second) return;
      inHands(rest, second.end.tip, HOLDS.hammer.rest, camera);
      drawSwung(next, second.end.tip, HOLDS.hammer, held.is === 'drill' ? drillsHead() : wedgeBack(target ?? hit));
    },
    hud: () => ({ prompt: last?.prompt ?? null, reticle: hit && last?.prompt ? 'active' : 'idle', charge01: last?.charge01 ?? null }),
  };

  let missed = 0;
  const [rest, back, contact, now] = [newPose(), newPose(), newPose(), newPose()];
  const [toRock, into, eyeHands] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const partAt = new THREE.Vector3();
  const [drillHead, drillInto] = [new THREE.Vector3(), new THREE.Vector3()];
  let drillStands = false;
  const roll = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
  const show = (tool: THREE.Object3D, { position, quaternion }: typeof now) => {
    tool.visible = true;
    tool.position.copy(position);
    tool.quaternion.copy(quaternion);
    // One that lies otherwise than it is held: its part in the hand is what goes to the pose.
    const part = tool.getObjectByName(IN_HAND);
    if (!part) return;
    tool.quaternion.multiply(roll.copy(part.quaternion).invert());
    tool.position.sub(partAt.copy(part.position).applyQuaternion(tool.quaternion));
  };
  // What a swung tool comes down on. Each sets `toRock` and `into`, or says that it is not there.
  const onFace = ({ at, dir }: RockHit): boolean => {
    toRock.fromArray(at);
    into.fromArray(dir);
    return true;
  };
  const drillsHead = (): boolean => {
    toRock.copy(drillHead);
    into.copy(drillInto);
    return drillStands;
  };
  /** The back of the wedge that stands in the hole. */
  const wedgeBack = (at: RockHit | null): boolean => {
    const id = at?.on.is === 'hole' ? at.on.hole : null;
    const hole = rock.near().holes.find((one) => one.id === id);
    if (!hole?.wedge) return false;
    toRock.fromArray(hole.at).addScaledVector(into.fromArray(hole.dir), -wedgeOutM(hole.wedge.load01));
    return true;
  };
  /** From rest to drawn back, and from there onto `toRock` if it lands. `rest` is set. */
  const drawSwung = (tool: THREE.Object3D, tip: THREE.Vector3, hold: (typeof HOLDS)[MiningTool], lands: boolean) => {
    blend(now, rest, inHands(back, tip, hold.back, camera), swing.lift);
    if (lands && swing.reach > 0) blend(now, now, onRock(contact, tip, toRock, into, eyeHands), swing.reach);
    show(tool, now);
  };
  /** The drill stands where the rules say; `drillHead` is then its struck end. */
  const drawDrill = (tool: THREE.Object3D, hold: (typeof HOLDS)[MiningTool]) => {
    const { tip, lengthM } = held!.end;
    const { at, dir, rollRad } = last!.pose ?? {};
    if (!at || !dir || (hit && (hit.on.is === 'body' || hit.on.is === 'prop'))) {
      drillStands = false;
      return show(tool, inHands(rest, tip, hold.rest, camera));
    }
    drillStands = true;
    toRock.fromArray(at);
    const hole = rock.near().holes.find((one) => toRock.distanceToSquared(contact.position.fromArray(one.at)) < 1e-6);
    belowSight(into.fromArray(hole?.dir ?? dir), camera);
    toRock.addScaledVector(into, hole?.depthM ?? 0);
    onRock(contact, tip, toRock, into, eyeHands);
    // Turned with the wheel: seen on the bit's flat sides.
    contact.quaternion.multiply(roll.setFromAxisAngle(X, rollRad ?? 0));
    contact.position.copy(tip).applyQuaternion(contact.quaternion).negate().add(toRock);
    show(tool, contact);
    drillHead.copy(toRock).addScaledVector(into, -lengthM);
    drillInto.copy(into);
  };
  const drawBar = (tool: THREE.Object3D, tip: THREE.Vector3) => {
    const pushing = last?.rooted === true && hit;
    if (!pushing) return show(tool, blend(now, rest, inHands(back, tip, HOLDS.bar.back, camera), 0));
    toRock.fromArray(hit!.at);
    into.fromArray(hit!.dir);
    // The far end swings over as the block gives.
    into.applyAxisAngle(back.position.set(1, 0, 0).transformDirection(camera.matrixWorld), 0.3 - 0.75 * pried01);
    show(tool, onRock(contact, tip, toRock, into, eyeHands));
  };
  const drawWedge = (tool: THREE.Object3D, tip: THREE.Vector3) => {
    if (hit?.on.is !== 'hole' || hit.on.wedged) return show(tool, rest);
    const { hole: id } = hit.on;
    const hole = rock.near().holes.find((one) => one.id === id);
    if (!hole) return show(tool, rest);
    // Offered to the hole.
    toRock.fromArray(hole.at).addScaledVector(into.fromArray(hole.dir), -0.03);
    show(tool, onRock(contact, tip, toRock, into, eyeHands));
  };

  return {
    activity,
    /** The item in the hands works on rock: the activity, else null. */
    using(item: Readonly<Item> | null): Activity | null {
      if (item !== held?.item) {
        const is = item && host.tools.miningTool(item), edge = is && host.tools.edgeOf(item);
        held = is && edge ? { item, is, edge, end: endOf(item) } : null;
      }
      return held ? activity : null;
    },
    /** What the rock says of a stroke, before anything is shown of it. Gives the stroke. */
    hear(event: RockEvent): Stroke | null {
      rules = mining.heard(rules, event);
      const stroke = event.seq === undefined ? null : strokes.get(event.seq) ?? null;
      if (event.seq !== undefined && event.seq === struck) {
        land(swing, (event.type === 'chipped' && event.bounced) || (event.type === 'drilled' && event.jammed));
        struck = null;
      }
      if (event.type === 'pried') pried01 = event.moved01;
      if (event.type === 'refused' && event.seq !== undefined && setting.has(event.seq)) kit.receive(setting.get(event.seq)!.id);
      if (stroke && 'wear' in event) {
        const worn = event.type === 'wedged' ? kit.now().wedges.get(event.hole) ?? stroke.item : stroke.item;
        const { dullM, chipM, bendRad, mushroomM, broke } = event.wear;
        if (dullM || chipM || bendRad || mushroomM || broke) host.tools.wear(worn, event.wear);
      }
      return stroke;
    },
    /**
     * No wedge is lost: one whose hole has gone with its rock, or that broke out of it, drops where it stood. `split` gives
     * back its own before this is asked.
     */
    changed({ handled, holes }: Pick<RockSnapshot, 'handled' | 'holes'>) {
      for (const seq of setting.keys()) if (seq <= handled) setting.delete(seq);
      for (const [hole, id] of kit.now().wedges) {
        const stands = holes.find((one) => one.id === hole);
        if (stands?.wedge) wedgedAt.set(hole, stands.at);
        if (stands?.wedge || [...setting.values()].some((one) => one.hole === hole)) continue;
        const at = stands?.at ?? wedgedAt.get(hole);
        // Far off, the rock does not tell of it.
        if (!at || Math.hypot(at[0] - host.player.x, at[2] - host.player.z) > KNOWS_M) continue;
        const y = host.walk().floorAt(at[0], at[2], at[1]) ?? host.player.y;
        items.move(id, { at: 'floor', place: host.place(), pose: { x: at[0], y, z: at[2], yaw: hole } });
        wedgedAt.delete(hole);
      }
    },
    caption: (event: RockEvent) => mining.caption(event),
    /** The strength of a swing that met nothing, once. */
    missed(): number {
      const was = missed;
      missed = 0;
      return was;
    },
    power01: (energyJ: number) => Math.min(1, energyJ / FULL_J),
    /** What the tool in the hands would work on is this far off (m). A bar is pushed with the button that leans. */
    leansTo: () => (held && held.is !== 'bar' && hit ? hit.distanceM : null),
    digging: () => last?.prompt ?? null,
  };
}
export type Hands = ReturnType<typeof createHands>;
