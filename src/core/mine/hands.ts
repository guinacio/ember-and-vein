/**
 * The hands that dig (docs/03 §4 and §10): they give the digging rules what the player does and what the reticle rests on,
 * send what comes of it to the rock, and show the tool where the rules say it is.
 */
import * as THREE from 'three';
import type { Item, ItemId } from '../../contracts/item';
import type { MiningIntent, MiningStep, MiningTool, RockHit } from '../../contracts/mining';
import type { RockCommand, RockEvent } from '../../contracts/rock';
import type { ToolEdge } from '../../contracts/tool';
import { mining } from '../../game/mining';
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

  const strikesWithHammer = () => !!held && (held.is === 'drill' || (held.is !== 'bar' && hit?.on.is === 'hole' && hit.on.wedged));

  /** A wedge has left the hands for a hole; the last of a set leaves the hammer hand free to drive it. */
  const wedgeIn = (seq: number, hole: number, item: Readonly<Item>) => {
    const put = item.kind === 'part' ? items.split(item.id, { count: 1 }, inHole(hole)) : items.move(item.id, inHole(hole));
    if (put.ok) setting.set(seq, put.id);
    if (!items.inHands()) kit.take(['hammer']);
  };
  const setting = new Map<number, ItemId>();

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
      hit = aim.look(held.is === 'bar');
      let tool: MiningIntent['tool'] = held;
      // The hammer on a standing wedge drives it, whatever else hangs in the hands.
      if (held.is === 'hammer' && hit?.on.is === 'hole' && hit.on.wedged) tool = { is: 'wedge', edge: held.edge };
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
      else drawSwung(tool, tip, hold, target ? toRock.fromArray(target.at) : null, target ? into.fromArray(target.dir) : null);
      if (next && second && !(held.is === 'drill' && !hit && !target)) {
        // The struck end: the drill's head, or the back of the wedge that stands in the rock.
        const at = target ?? hit!;
        into.fromArray(at.dir);
        toRock.fromArray(at.at);
        if (at.on.is === 'hole') {
          const { hole: id } = at.on;
          const hole = rock.near().holes.find((one) => one.id === id);
          if (hole) into.fromArray(hole.dir);
          if (held.is === 'drill') belowSight(into, camera);
          toRock.addScaledVector(into, held.is === 'drill' ? (hole?.depthM ?? 0) - held.end.lengthM : -wedgeOutM(hole?.wedge?.load01 ?? 0));
        } else if (held.is === 'drill') toRock.addScaledVector(belowSight(into, camera), -held.end.lengthM);
        inHands(rest, second.end.tip, HOLDS.hammer.rest, camera);
        drawSwung(next, second.end.tip, HOLDS.hammer, toRock, into);
      }
    },
    hud: () => ({ prompt: last?.prompt ?? null, reticle: hit && last?.prompt ? 'active' : 'idle', charge01: last?.charge01 ?? null }),
  };

  let missed = 0;
  const [rest, back, contact, now] = [newPose(), newPose(), newPose(), newPose()];
  const [toRock, into, eyeHands] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const roll = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
  const show = (tool: THREE.Object3D, { position, quaternion }: typeof now) => {
    tool.visible = true;
    tool.position.copy(position);
    tool.quaternion.copy(quaternion);
  };
  /** From rest to drawn back, and from there onto the rock. `rest` is set. */
  const drawSwung = (tool: THREE.Object3D, tip: THREE.Vector3, hold: (typeof HOLDS)[MiningTool], at: THREE.Vector3 | null, dir: THREE.Vector3 | null) => {
    blend(now, rest, inHands(back, tip, hold.back, camera), swing.lift);
    if (at && dir && swing.reach > 0) blend(now, now, onRock(contact, tip, at, dir, eyeHands), swing.reach);
    show(tool, now);
  };
  const drawDrill = (tool: THREE.Object3D, hold: (typeof HOLDS)[MiningTool]) => {
    const { tip } = held!.end;
    const standing = target && swing.phase !== 'rest' ? target : hit;
    if (!standing || standing.on.is === 'body' || standing.on.is === 'prop') return show(tool, inHands(rest, tip, hold.rest, camera));
    into.fromArray(standing.dir);
    toRock.fromArray(standing.at);
    if (standing.on.is === 'hole') {
      const { hole: id } = standing.on;
      const hole = rock.near().holes.find((one) => one.id === id);
      if (hole) toRock.addScaledVector(belowSight(into.fromArray(hole.dir), camera), hole.depthM);
    } else belowSight(into, camera);
    onRock(contact, tip, toRock, into, eyeHands);
    // Turned with the wheel: seen on the bit's flat sides.
    contact.quaternion.multiply(roll.setFromAxisAngle(X, last?.pose?.rollRad ?? 0));
    contact.position.copy(tip).applyQuaternion(contact.quaternion).negate().add(toRock);
    show(tool, contact);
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
      if (event.type === 'refused' && event.seq !== undefined && setting.has(event.seq)) kit.receive(setting.get(event.seq)!);
      if (event.seq !== undefined) setting.delete(event.seq);
      if (stroke && 'wear' in event) {
        const worn = event.type === 'wedged' ? kit.now().wedges.get(event.hole) ?? stroke.item : stroke.item;
        const { dullM, chipM, bendRad, mushroomM, broke } = event.wear;
        if (dullM || chipM || bendRad || mushroomM || broke) host.tools.wear(worn, event.wear);
      }
      return stroke;
    },
    caption: (event: RockEvent) => mining.caption(event),
    /** The strength of a swing that met nothing, once. */
    missed(): number {
      const was = missed;
      missed = 0;
      return was;
    },
    power01: (energyJ: number) => Math.min(1, energyJ / FULL_J),
    digging: () => last?.prompt ?? null,
  };
}
export type Hands = ReturnType<typeof createHands>;
