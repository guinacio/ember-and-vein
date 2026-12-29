/**
 * The hands of somebody who plays the Journey in the rig: they go to a thing, look, press and strike, and nothing else. What
 * it takes is counted: seconds of play, blows, nights. Between the smithy, the yard and the mine they walk. To a thing
 * nearby they do not: they stand before it at once and wait as long as the way takes, so nothing here proves that the way
 * is clear. They find things by what lies in the save, and read the bar's true shape and heat where a person would look.
 */
import { Box3, Vector3 } from 'three';
import type { AnvilReadout, HeatReadout, Prompt } from '../../src/contracts/presentation';
import type { HeapItem, Item, PieceItem } from '../../src/contracts/item';
import { reading } from '../../src/core/journey/pieces';
import { AIM_M_PER_PX } from '../../src/game/stations/anvil';
import { PLAYER } from '../../src/game/movement';
import { turnOf } from '../../src/game/spine';
import { edged01 } from '../../src/game/tools/edge';
import { ANVIL_GEOMETRY } from '../../src/world/layout';
import { FRAME_S, type JourneyRig } from './journeyRig';
import { offered } from './prompts';

/** Turning to a thing and seeing what it is takes a moment (s). */
const LOOK_S = 0.5;
/** Nobody walks in a straight line through a workshop. */
const DETOUR = 1.2;

export interface Tally {
  /** Seconds of play, and hammer blows of every kind. */
  playS: number;
  blows: number;
}

export type Player = ReturnType<typeof createPlayer>;

export function createPlayer(rig: JourneyRig, tally: Tally = { playS: 0, blows: 0 }, log: (line: string) => void = () => {}) {
  const items = () => rig.journey.items;
  let countedS = rig.host.timeS();
  const count = () => {
    tally.playS += rig.host.timeS() - countedS;
    countedS = rig.host.timeS();
  };
  const hour = () => {
    const atH = rig.journey.hoursNow(), h = atH % 24;
    return `day ${Math.floor(atH / 24) + 1} ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  };
  const note = (line: string) => {
    count();
    log(`${hour()}  ${(tally.playS / 60).toFixed(1)} min  ${line}`);
  };
  const push = rig.said.push.bind(rig.said);
  rig.said.push = (...lines) => {
    for (const line of lines) note(`    "${line}"`);
    return push(...lines);
  };
  /** All that is offered here. A key that the game names no more is still known to whoever has used it. */
  let here: Prompt = null;
  const { prompt: tell } = rig.host;
  rig.host.prompt = (words) => {
    here = words;
    tell(words);
  };
  const prompt = () => offered(here);
  /** What stands on the screen of it. */
  const shown = () => String(rig.hud.setPrompt ?? '');

  /** What a thing is called: "Drill", "sledge", "charcoal", "oak post". */
  const called = (item: Readonly<Item>): string => (item.kind === 'thing' ? item.thing : item.kind === 'piece' ? item.name ?? 'Bar' : item.kind === 'part' ? item.part
    : item.kind === 'heap' ? item.stuff : item.kind === 'timber' ? `${item.wood} ${item.form}` : item.kind);
  /** The fixture of the nearest thing of that name which `may` be it: of a stack, the one on top. */
  const the = (name: string, may: (item: Readonly<Item>) => boolean = () => true): string => {
    const farM = ({ where }: Readonly<Item>) => (where.at === 'floor' && where.place === rig.place().id ? Math.hypot(where.pose.x - rig.player.x, where.pose.z - rig.player.z) - 9 * where.pose.y : 1e3);
    const found = items().all().filter((item) => called(item) === name && may(item)).sort((a, b) => farM(a) - farM(b))[0];
    if (!found) throw new Error(`There is no ${name}`);
    return `item:${found.id}`;
  };

  /** Before a thing, with the reticle on it. Among other heaps it takes more looking than the rig does. */
  const before = (id: string) => {
    try {
      return rig.standAt(id);
    } catch (none) {
      const thing = rig.journey.fixtures(rig.place().id).find((one) => one.id === id)?.object;
      if (!thing) throw none;
      const { x, y, z } = new Box3().setFromObject(thing).getCenter(new Vector3()), walk = rig.journey.walk(rig.place().id);
      for (const farM of [0.6, 0.9, 1.2, 1.5]) for (let n = 0; n < 16; n++) {
        const px = x + farM * Math.cos((n * Math.PI) / 8), pz = z + farM * Math.sin((n * Math.PI) / 8);
        const floor = walk.floorAt(px, pz, rig.player.y);
        if (floor === null || walk.blocked(px, pz, floor, 1.7)) continue;
        Object.assign(rig.player, { x: px, z: pz });
        rig.frame();
        for (const upM of [0, 0.1, 0.25]) for (const aside of [0, 0.1, -0.1, 0.25, -0.25]) {
          rig.lookAt(x + aside * Math.sin((n * Math.PI) / 8), y + upM, z - aside * Math.cos((n * Math.PI) / 8));
          rig.frame();
          if (rig.state().aimed === id) return;
        }
      }
      throw none;
    }
  };
  /** Walks to a thing, in the time that takes, and looks at it. */
  const go = (id: string) => {
    const { x, z } = rig.player;
    before(id);
    rig.seconds(LOOK_S + (DETOUR * Math.hypot(rig.player.x - x, rig.player.z - z)) / PLAYER.speed);
    if (rig.state().aimed !== id) before(id);
  };
  const use = (id: string) => {
    go(id);
    note(`E at ${id}: ${shown()}`);
    rig.press('KeyE');
    rig.frame(2);
  };
  /** Goes to a place in the open, in the time that takes. */
  const stand = (x: number, z: number) => {
    const walk = rig.journey.walk(rig.place().id);
    if (walk.blocked(x, z, rig.player.y, 1.7)) throw new Error(`Something stands at ${x}, ${z}`);
    rig.seconds((DETOUR * Math.hypot(x - rig.player.x, z - rig.player.z)) / PLAYER.speed);
    Object.assign(rig.player, { x, z });
    rig.frame();
  };
  /** Sets down what the hands or the tongs hold, on clear ground at about this place. */
  const setDown = (x: number, z: number) => {
    const walk = rig.journey.walk(rig.place().id);
    const from = { ...rig.player };
    const near = [0, 0.25, 0.5, 0.75, 1].flatMap((farM) => (farM === 0 ? [[0, 0]] : Array.from({ length: 8 }, (_, k) => [farM * Math.cos((k * Math.PI) / 4), farM * Math.sin((k * Math.PI) / 4)])));
    for (const [dx, dz] of near) for (let n = 0; n < 12; n++) {
      const angle = Math.atan2(from.x - x, from.z - z) + (n * Math.PI) / 6;
      const px = x + dx!, pz = z + dz!;
      // Where something stands, nobody tries.
      if (walk.blocked(px, pz, from.y, 0.5)) break;
      const sx = px + 0.7 * Math.sin(angle), sz = pz + 0.7 * Math.cos(angle);
      if (walk.floorAt(sx, sz, from.y) === null || walk.blocked(sx, sz, from.y, 1.7)) continue;
      Object.assign(rig.player, { x: sx, z: sz });
      rig.frame();
      rig.lookAt(px, 0, pz);
      rig.frame();
      if (!/E — (set down|lay) the/.test(prompt())) continue;
      rig.seconds(LOOK_S + (DETOUR * Math.hypot(sx - from.x, sz - from.z)) / PLAYER.speed);
      note(`E on the ground: ${shown()}`);
      rig.press('KeyE');
      rig.frame(2);
      return;
    }
    throw new Error(`Nowhere to set it down at ${x}, ${z}: ${prompt()}`);
  };
  const swing = (heldS = 0.75, restS = 0.3) => {
    tally.blows++;
    rig.swing(heldS);
    rig.seconds(restS);
  };

  /** Strokes until the work lets go of the hands, or `until`. */
  const workOn = (until: () => boolean = () => false, most = 80, heldS = 0.4) => {
    let n = 0;
    for (; n < most && rig.state().work && !until(); n++) swing(heldS, 0.1);
    return n;
  };
  /** Steps back from the work. */
  const leave = () => {
    if (rig.state().work) rig.press('KeyE');
    rig.frame(2);
  };
  /** Before the ground of a build, beside it and not on it, with the reticle on its near side. */
  const beside = (id: string) => {
    go(id);
    const object = rig.journey.fixtures(rig.place().id).find((one) => one.id === id)!.object;
    const { x, z } = new Box3().setFromObject(object).getCenter(new Vector3());
    // Indoors there is a wall behind it and no ground to stand on.
    if (z < 2.9) return;
    const walk = rig.journey.walk(rig.place().id);
    for (const [dx, dz] of [[1.35, 0], [0, 1.35], [0, -1.35], [-1.35, 0]] as const) {
      if (walk.blocked(x + dx, z + dz, 0, 1.7)) continue;
      Object.assign(rig.player, { x: x + dx, z: z + dz });
      rig.frame();
      rig.lookAt(x + dx * 0.25, 0.1, z + dz * 0.25);
      rig.frame();
      if (rig.state().aimed === id) return;
    }
    throw new Error(`No side of ${id} to work from`);
  };
  /** Goes to some work, begins it with `E` and stays at it until it is done. */
  const work = (id: string) => {
    if (id.startsWith('site:')) beside(id);
    else go(id);
    note(`E at ${id}: ${shown()}`);
    rig.press('KeyE');
    rig.frame(2);
    if (!rig.state().work) throw new Error(`Nothing began at ${id}: ${prompt()} / ${rig.said.at(-1)}`);
    const n = workOn();
    note(`${id}: ${n} strokes`);
    if (rig.state().work) throw new Error(`Still at ${id}: ${prompt()}`);
  };
  /** The heaps of a stuff within a build's reach of a place (kg). */
  const kgNear = (stuff: string, x: number, z: number, withinM = 3) => items().all().reduce((sum, item) =>
    sum + (item.kind === 'heap' && item.stuff === stuff && item.where.at === 'floor' && Math.hypot(item.where.pose.x - x, item.where.pose.z - z) < withinM ? item.massKg : 0), 0);
  /** Armfuls of a stuff from the ground or a heap (`from`) to a place, until so much lies there. */
  const bring = (stuff: string, kg: number, x: number, z: number, from: string, withinM = 3) => {
    let trips = 0;
    while (kgNear(stuff, x, z, withinM) < kg - 0.01) {
      if (++trips > 30) throw new Error(`${stuff}: ${kgNear(stuff, x, z, withinM)} of ${kg} kg after ${trips} armfuls`);
      const farM = ({ where }: Readonly<Item>) => (where.at === 'floor' && where.place === rig.place().id ? Math.hypot(where.pose.x - x, where.pose.z - z) : 1e3);
      const heap = from.startsWith('dig:') ? null : items().all().filter((item) => item.kind === 'heap' && item.stuff === stuff && farM(item) >= withinM && farM(item) < 1e3)
        .sort((a, b) => farM(a) - farM(b))[0];
      if (heap) use(`item:${heap.id}`);
      else work(from.startsWith('dig:') ? from : `dig:${stuff}`);
      const there = items().all().find((item) => item.kind === 'heap' && item.stuff === stuff && item.where.at === 'floor'
        && Math.hypot(item.where.pose.x - x, item.where.pose.z - z) < 1);
      if (there) use(`item:${there.id}`);
      else setDown(x, z);
      if (items().inHands()) throw new Error(`Still holding: ${prompt()} / ${rig.said.at(-1)}`);
    }
    note(`${stuff}: ${kgNear(stuff, x, z, withinM).toFixed(0)} kg at ${x}, ${z} after ${trips} trips`);
  };

  /** Waits beside a piece on the ground until it can be taken up in the hand. */
  const whenCool = (id: string) => {
    go(id);
    for (let n = 0; n < 60 && prompt().startsWith('Too warm'); n++) rig.seconds(2);
  };
  /** Stops every crack that smokes in the clamps. */
  const tendClamps = () => {
    for (const one of rig.journey.fixtures('smithy')) if (/^smelt:clamp\d:crack/.test(one.id) && one.prompt()) {
      const { x, y, z } = new Box3().setFromObject(one.object).getCenter(new Vector3());
      note(`${one.id} smokes at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
      use(one.id);
    }
    for (const id of ['smelt:clamp1', 'smelt:clamp2']) {
      const words = rig.journey.fixtures('smithy').find((one) => one.id === id)?.prompt();
      if (words) note(`${id}: ${words}`);
    }
  };
  /** Takes a thing and hangs it on the belt. */
  const toBelt = (id: string) => {
    whenCool(id);
    use(id);
    rig.press('KeyB');
    rig.frame(2);
    if (items().inHands()) throw new Error(`Not on the belt: ${rig.said.at(-1)}`);
  };
  /** Takes one thing off the belt into the hands. What hangs before it is laid down at this place. */
  const fromBelt = (name: string, x: number, z: number) => {
    for (let n = 0; n < 4; n++) {
      if (items().inHands()) setDown(x, z);
      rig.press('KeyB');
      rig.frame(3);
      const held = items().inHands();
      if (held && called(held) === name) return;
    }
    throw new Error(`No ${name} on the belt: ${rig.said.at(-1)}`);
  };
  /** Saws the logs by the trestles, so many of them, turning the wheel to the cut that is wanted. */
  const saw = (cut: RegExp, logs: number) => {
    use('trestles');
    for (let n = 0; n < 6 && !cut.test(prompt()); n++) {
      rig.mouse(0, 0, 1);
      rig.frame(2);
    }
    if (!cut.test(prompt())) throw new Error(`No such cut: ${prompt()}`);
    note(`${prompt()}`);
    for (let n = 0; n < logs && rig.state().work; n++) for (let k = 0; k < 4 && rig.state().work; k++) swing(0.4, 0.1);
    if (rig.state().work) rig.press('KeyE');
    rig.frame(2);
  };

  // ---- ore
  const basketKg = () => items().all().reduce((sum, item) => sum + (item.where.at === 'basket' ? items().massKg(item) : 0), 0);
  /** The pick goes over the bog until the basket on the back is full. */
  const digBog = () => {
    stand(5.5, 10.4);
    let n = 0;
    const walk = rig.journey.walk('smithy');
    for (; n < 400 && basketKg() < 24.5; n++) {
      const x = 5.2 + 0.12 * (n % 6), z = 11.2 + 0.12 * (Math.floor(n / 6) % 4);
      rig.lookAt(x, walk.floorAt(x, z, 0) ?? -0.2, z);
      if (/E — load/.test(prompt())) {
        rig.press('KeyE');
        rig.seconds(0.3);
      }
      swing(0.6, 0.2);
    }
    note(`bog: ${n} swings for ${basketKg().toFixed(1)} kg in the basket`);
  };
  /** Everything loose in the basket is laid down, each stuff on its own heap. The hands are empty. */
  const unload = (where: Readonly<Record<string, readonly [number, number]>>, other: readonly [number, number]) => {
    for (let n = 0; n < 8 && basketKg() > 0.01; n++) {
      rig.press('KeyV');
      rig.frame(2);
      const held = items().inHands();
      if (held?.kind !== 'heap') throw new Error(`Out of the basket came ${prompt()} / ${rig.said.at(-1)}`);
      const [x, z] = where[held.stuff] ?? other;
      const there = items().all().find((item) => item.kind === 'heap' && item.stuff === held.stuff && item.where.at === 'floor' && Math.hypot(item.where.pose.x - x, item.where.pose.z - z) < 1);
      if (there) use(`item:${there.id}`);
      else setDown(x, z);
    }
  };
  /** The pieces on the dressing stone, with what the prompt calls each when it is looked at. */
  const pieces = () => {
    const ids = new Set(((rig.state().smelting as { stone?: { id: number }[] }).stone ?? []).map((one) => one.id));
    const at: Vector3[] = [];
    rig.place().scene.traverse((part) => {
      if (ids.has(part.userData.piece as number)) at.push(new Vector3().setFromMatrixPosition(part.matrixWorld));
    });
    return at;
  };
  const lookedAt = (words: RegExp) => pieces().find(({ x, y, z }) => {
    rig.lookAt(x, y, z);
    rig.frame();
    return words.test(prompt());
  });
  /** Breaks and sorts the raw ore beside the dressing stone, all of it. */
  const dressOre = () => {
    use('smelt:dressingStone');
    let spreads = 0;
    for (; spreads < 20 && rig.state().work === 'dress'; spreads++) {
      for (let n = 0; n < 12 && lookedAt(/^A lump of ore/); n++) swing(0.4);
      for (let n = 0; n < 20 && lookedAt(/^(Pale|Brassy)/); n++) {
        rig.right(true);
        rig.right(false);
        rig.seconds(0.3);
      }
      rig.press('KeyF');
      rig.frame(2);
    }
    note(`dressed in ${spreads} spreads`);
  };
  /** Washes the ore in the hands, with the basket on, until the water runs clear. */
  const washOre = () => {
    stand(2.4, 13.2);
    rig.lookAt(2.4, 0, 14.3);
    note(`at the stream: ${shown()}`);
    rig.press('KeyE');
    count();
    const from = tally.playS;
    for (let n = 0; n < 1200 && !prompt().includes('runs clear'); n++) {
      rig.left(Number(rig.hud.setCharge ?? 0) < 0.7);
      rig.frame();
    }
    rig.left(false);
    rig.press('KeyE');
    rig.frame(2);
    count();
    note(`washed in ${(tally.playS - from).toFixed(0)} s`);
  };

  // ---- the mine
  /** On foot, by the way it really is. */
  const walk = (...way: readonly (readonly [number, number])[]) => {
    for (const [x, z] of way) if (!rig.walkTo(x, z)) throw new Error(`Stuck at ${rig.player.x.toFixed(2)}, ${rig.player.z.toFixed(2)} on the way to ${x}, ${z}`);
  };
  const TO_ADIT = [[1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2]] as const;
  const toMine = () => walk(...(rig.player.z < 2.4 ? TO_ADIT : TO_ADIT.slice(2)));
  const toYard = () => walk(...[...TO_ADIT].reverse().slice(0, 3));

  // ---- the fire and the anvil
  const state = () => rig.state() as { location: string; live: number | null; lit: boolean; aimM: number; lengthM: number; tool: string; swing: string; bar: { grip: string; x: number; rollRad: number }; surfaceK: number[] };
  const anvil = () => rig.hud.setAnvil as AnvilReadout | null;
  const advice = () => anvil()?.advice ?? '';
  const heatSeen = () => rig.hud.setHeat as HeatReadout | null;
  /** Lets time pass at the hearth with slow, steady strokes of the bellows, `until` it is as wanted. */
  const blow = (until: () => boolean, maxS = 240) => {
    let s = 0;
    for (; s < maxS && !until(); s += 1.1) {
      rig.left(true);
      rig.seconds(0.35);
      rig.left(false);
      rig.seconds(0.75);
    }
    return s < maxS;
  };
  /** The colour of the bar in the coals, from the tongs to its free end: the coldest of the last `share` of it (K). */
  const coldest = (share: number) => {
    const strip = heatSeen()?.strip;
    if (!strip) return 0;
    return Math.min(...Array.from(strip).slice(Math.round(strip.length * (1 - share))));
  };
  let fedAt = 0;
  const wantsFuel = () => rig.said.slice(fedAt).some((line) => /burning low|nothing is left on the hearth/i.test(line));
  /** An armful of the largest heap of charcoal for the hearth, with what does not go on laid back. The bar may lie in the coals. */
  const feed = () => {
    const [heap] = items().all().filter((item): item is HeapItem => item.kind === 'heap' && item.stuff === 'charcoal' && item.where.at === 'floor').sort((a, b) => b.massKg - a.massKg);
    if (!heap) throw new Error('No charcoal is left for the hearth');
    use(`item:${heap.id}`);
    use('fuel');
    const rest = items().inHands();
    if (rest && items().get(heap.id)?.where.at === 'floor') use(`item:${heap.id}`);
    else if (rest) setDown(-0.35, 3.6);
    fedAt = rig.said.length;
    if (state().lit) go('hearth');
    else use('hearth');
  };
  /**
   * The bar goes from the tongs into the coals and is blown until its last `share` is at `toK`, or gets no hotter,
   * and comes out again. False when it stayed too cold to forge.
   */
  const heat = (toK: number, share = 0.4) => {
    if (state().location === 'anvil') lift();
    use('hearth');
    // At a cold hearth that only lit the fire.
    if (state().location !== 'hearth') use('hearth');
    if (wantsFuel()) feed();
    count();
    const from = tally.playS;
    let was = 0, still = 0;
    blow(() => {
      const now = coldest(share);
      still = now > 1100 && now - was < 1 ? still + 1 : 0;
      was = now;
      return now >= toK || still > 8;
    });
    const strip = Array.from(heatSeen()?.strip ?? [0]);
    count();
    note(`heat: ${(tally.playS - from).toFixed(0)} s, ${coldest(share).toFixed(0)} K at the coldest, ${Math.max(...strip).toFixed(0)} K at the hottest`);
    const hot = coldest(share) > 1100;
    rig.press('KeyE');
    rig.frame(2);
    return hot;
  };
  /** What is said of a thing when it is looked at. */
  const lookAt = (id: string): string => {
    go(id);
    note(prompt());
    return prompt();
  };
  /** Takes a thing from the ground to another place. */
  const lay = (id: string, x: number, z: number) => {
    use(id);
    setDown(x, z);
  };
  /** Washes all the ore that was dressed, one armful after another. */
  const washAll = () => {
    for (let n = 0; n < 6; n++) {
      const ores = items().all().filter((item) => item.kind === 'heap' && item.ore && item.where.at === 'floor') as Extract<Item, { kind: 'heap' }>[];
      const raw = ores.find((heap) => !heap.ore!.washed);
      if (!raw) return;
      use(`item:${raw.id}`);
      washOre();
      const clean = items().all().find((item) => item.kind === 'heap' && item.ore?.washed && item.where.at === 'floor' && item.stuff === raw.stuff);
      if (clean) use(`item:${clean.id}`);
      else setDown(-0.9, 9.3);
    }
  };
  /** One way out of the mine with the basket and both arms full of a stuff, and lays it in the yard. */
  const haul = (stuff: string, to: readonly [number, number]) => {
    if (rig.place().id !== 'mine') {
      toMine();
      walk([16.4, 5.2]);
    }
    const inMine = () => items().all().find((item) => item.kind === 'heap' && item.stuff === stuff && item.where.at === 'floor' && item.where.place === 'mine');
    for (let n = 0; n < 2; n++) {
      const heap = inMine();
      if (!heap) break;
      use(`item:${heap.id}`);
      if (n === 0) {
        rig.press('KeyV');
        rig.frame(3);
      }
    }
    walk([16, 5.2]);
    toYard();
    if (to[1] < 2.4) walk([1.4, 1.9]);
    const there = items().all().find((item) => item.kind === 'heap' && item.stuff === stuff && item.where.at === 'floor' && item.where.place === 'smithy'
      && Math.hypot(item.where.pose.x - to[0], item.where.pose.z - to[1]) < 1);
    if (items().inHands()) {
      if (there) use(`item:${there.id}`);
      else setDown(...to);
    }
    unload({ [stuff]: to }, to);
    note(`${stuff}: ${kgNear(stuff, ...to).toFixed(0)} kg at home`);
  };
  /** Lays a stuff in the roast pit and so much wood on it, 5 kg at a time, and lights it. */
  const chargePit = (stuff: string, woodKg: number) => {
    const lying = (what: string) => items().all().find((item) => item.kind === 'heap' && item.stuff === what && item.where.at === 'floor' && item.where.place === 'smithy');
    for (let n = 0; n < 3 && lying(stuff); n++) {
      use(`item:${lying(stuff)!.id}`);
      use('smelt:roastPit');
      if (items().inHands()) setDown(1.2, 6.4);
      if (!prompt().includes('spread') && n > 0) break;
    }
    let laidKg = 0;
    while (laidKg < woodKg && lying('cordwood')) {
      use(`item:${lying('cordwood')!.id}`);
      for (; laidKg < woodKg && items().inHands() && lookAt('smelt:roastPit').includes('lay wood'); laidKg += 5) use('smelt:roastPit');
      if (!items().inHands()) continue;
      setDown(1.6, 5.2);
      break;
    }
    use('smelt:roastPit');
    note(`pit: ${lookAt('smelt:roastPit')}`);
  };
  /** Roasts an ore until the shimmer over it is clear. */
  const roast = (ore: string, woodKg: number) => {
    chargePit(ore, woodKg);
    for (let n = 0; n < 24 && !/Clear/.test(lookAt('smelt:roastPit')); n++) rig.seconds(20);
    use('smelt:roastPit');
  };
  /** So many baskets out of the bog, broken, sorted and washed. */
  const bog = (loads: number) => {
    for (let load = 0; load < loads; load++) {
      use(the('Pick'));
      digBog();
      setDown(6.5, 9.5);
      unload({ bogIron: [3.6, 8.6] }, [6.5, 8.5]);
    }
    dressOre();
    washAll();
  };
  /**
   * Works the bloomery by what it shows: a small fire while the clay is damp, then the bellows, charcoal and ore by turns
   * while there is room at the top, the tap when the slag gurgles. Breaks it open when the last ore has sunk.
   */
  const smelt = (oreKg: number, limeKg = 0) => {
    if (/wall up/.test(lookAt('smelt:bloomery'))) use('smelt:bloomery');
    use('smelt:bloomery');
    if (rig.state().work !== 'furnace') throw new Error(`Not at the furnace: ${prompt()} / ${rig.said.at(-1)}`);
    const oreLies = () => items().all().reduce((sum, item) => sum + (item.kind === 'heap' && item.ore ? item.massKg : 0), 0);
    const before = { ore: oreLies(), coal: kgOf('charcoal'), playS: tally.playS };
    let beat = 0, turn = 0, shown = '';
    const see = () => {
      const now = prompt().split('   ·   ')[0]!;
      if (now !== shown) note(`smelt: ${now}`);
      shown = now;
      return now;
    };
    const blowFor = (s: number, one = 1.1) => {
      for (let n = 0; n < s / FRAME_S; n++) {
        beat += FRAME_S;
        rig.left(beat % one < 0.35);
        rig.frame();
      }
    };
    const coal = () => {
      rig.right(true);
      rig.right(false);
    };
    coal();
    coal();
    rig.press('KeyF');
    if (rig.said.at(-1)?.startsWith('There is')) throw new Error(rig.said.at(-1));
    for (let n = 0; n < 150 && (n < 3 || /damp/.test(see())); n++) {
      blowFor(2, 4.4);
      if (/sunk low/.test(see()) && n % 3 === 0) coal();
    }
    for (let n = 0; n < 900; n++) {
      blowFor(1);
      const now = see(), chargedKg = before.ore - oreLies();
      if (/gurgles|boils/.test(now)) rig.press('KeyF');
      if (chargedKg >= oreKg - 0.01) {
        if (/sunk low/.test(now)) break;
        continue;
      }
      if (!/room at|sunk low/.test(now)) continue;
      if (/yellow|blue|white/.test(now) && turn++ % 2 === 1) {
        rig.press('KeyR');
        if (limeKg > 0 && turn % 4 === 0) rig.press('KeyT');
      } else coal();
    }
    rig.left(false);
    count();
    note(`${(before.ore - oreLies()).toFixed(1)} kg of ore, ${(before.coal - kgOf('charcoal')).toFixed(1)} kg of charcoal, ${((tally.playS - before.playS) / 60).toFixed(1)} min`);
    rig.hold('KeyG');
    rig.seconds(1.6);
    rig.hold();
    rig.frame(3);
  };
  const lump = () => items().all().find((item) => item.kind === 'bloom')!;
  /** How hot the lump looks (K). */
  const lumpK = () => (rig.state().smelting as { lumps: { nowK: number }[] }).lumps[0]?.nowK ?? 0;
  /** The lump goes from the hands into the coals of the hearth, is blown until it looks this hot, and is taken up again. */
  const heatTheLump = (toK: number, maxS = 240) => {
    use('smelt:coals');
    go('bellows');
    let was = 0, still = 0, s = 0;
    // The slow stroke that the bellows ask for brings no welding heat under a chimney of 3.0 m.
    const restS = toK > 1450 ? 0.45 : 0.75;
    for (; s < maxS && lumpK() < toK && still < 12; s += 0.35 + restS) {
      rig.left(true);
      rig.seconds(0.35);
      rig.left(false);
      rig.seconds(restS);
      if (wantsFuel()) {
        feed();
        go('bellows');
      }
      still = lumpK() - was < 0.5 ? still + 1 : 0;
      was = lumpK();
    }
    note(`the lump: ${lumpK().toFixed(0)} K after ${s.toFixed(0)} s`);
    use(`item:${lump().id}`);
  };
  /** The lump from the hands onto the stump, and beaten: lightly while it is a sponge, harder as it closes, until it is a long flat. */
  const consolidate = (toK = 1440) => {
    for (let heats = 0; heats < 12; heats++) {
      for (let n = 0; n < 2 && !rig.state().work; n++) use('smelt:stump');
      const had = rig.said.length;
      for (let n = 1; n < 60 && !/long flat/.test(prompt()); n++) {
        if (/^(Cherry|Dull|Black)/.test(prompt()) || rig.said.slice(had).some((line) => /too cold|gone stiff/i.test(line))) break;
        tally.blows++;
        rig.swing(/loose/.test(prompt()) ? 0.2 : /closing/.test(prompt()) ? 0.35 : 0.6);
        rig.seconds(0.3);
        if (n % 3 === 0) {
          rig.right(true);
          rig.right(false);
        }
      }
      note(`stump: ${prompt().split('   ·   ')[0]} ${lumpK().toFixed(0)} K`);
      if (/long flat/.test(prompt())) return;
      rig.press('KeyE');
      rig.frame(2);
      heatTheLump(toK);
    }
    throw new Error('The lump does not close');
  };
  /** The long flat on the stump is folded on itself so many times: sand in the seam, a white heat, and blows from the middle outward. */
  const fold = (times: number) => {
    for (let n = 0; n < times; n++) {
      rig.press('KeyF');
      rig.press('KeyR');
      note(`folded: ${prompt()}`);
      const had = rig.said.length, sprang = () => rig.said.slice(had).find((line) => /springs open/.test(line));
      for (let heats = 0; heats < 3 && !rig.said.slice(had).some((line) => /one piece|It holds/.test(line)); heats++) {
        rig.press('KeyE');
        rig.frame(2);
        heatTheLump(1535);
        use('smelt:stump');
        if (!rig.state().work) use('smelt:stump');
        note(`to weld: ${prompt().split('   ·   ')[0]}`);
        for (const moves of ['', 'D', 'D', 'AAA', 'A']) {
          for (const move of moves) rig.press(`Key${move}`);
          swing(0.5, 0.2);
        }
        if (sprang()) throw new Error(sprang());
      }
      consolidate();
    }
  };
  /** The long flat on the stump is cut into bars. */
  const cutBars = () => {
    rig.press('KeyG');
    rig.frame(3);
    note(`cut: ${rig.said.at(-1)}`);
  };
  const kgOf = (stuff: string) => items().all().reduce((sum, item) => sum + (item.kind === 'heap' && item.stuff === stuff ? item.massKg : 0), 0);
  const sleep = () => {
    use('cot');
    rig.seconds(1);
    note(`up: ${rig.said.at(-1)}`);
  };
  /** `E` at the anvil takes the bar in the tongs again. */
  const lift = () => {
    if (state().location !== 'anvil') return;
    rig.press('KeyE');
    rig.frame(2);
  };
  /** Moves the hammer along the bar with the mouse until it is over `atM` from the tang. */
  const aim = (atM: number) => {
    for (let n = 0; n < 8; n++) {
      const off = atM - state().aimM;
      if (Math.abs(off) < 0.002) break;
      rig.mouse(((state().bar.grip === 'tip' ? -1 : 1) * off) / AIM_M_PER_PX);
    }
    rig.frame(2);
  };

  /** From the tongs into the tub, until the prompt says it is cold enough for a hand, and out onto the ground. */
  const cool = (x: number, z: number, flat = true) => {
    go('tub');
    note(`into the tub: ${prompt()}`);
    if (flat) rig.hold('ShiftLeft');
    rig.press('KeyE');
    rig.hold();
    rig.frame(2);
    for (let n = 0; n < 40 && Number(/hottest (\d+)/.exec(prompt())?.[1] ?? 0) > 50; n++) rig.seconds(2);
    note(`from the tub: ${prompt()}`);
    rig.press('KeyE');
    rig.frame(2);
    setDown(x, z);
  };
  /** The guide on the anvil, turned to with `P`. */
  const guide = (name: string) => {
    const shown = () => new RegExp(`outline: ${name},`).test(anvil()?.name ?? '');
    for (let n = 0; n < 24 && !shown(); n++) rig.press('KeyP');
    if (!shown()) throw new Error(`No guide ${name}: ${anvil()?.name}`);
    rig.frame(2);
  };
  const fitSeen = () => Number(/([\d.]+)% fit/.exec(anvil()?.name ?? '')?.[1] ?? 0);
  /** Goes to a piece that is cool by now, and takes it to the block, where the first of a set is put away or matched. */
  const toBlock = (id: string) => {
    whenCool(id);
    use(id);
    note(`at the block: ${lookAt('block')}`);
    rig.press('KeyE');
    rig.frame(2);
  };
  const toFree = () => (state().bar.grip === 'tip' ? -1 : 1);
  const slideWhile = (key: 'KeyA' | 'KeyD', words: RegExp) => {
    rig.hold(key);
    for (let n = 0; n < 80 && words.test(advice()); n++) rig.frame();
    rig.hold();
    rig.frame(2);
  };
  /** What the line says to do about a bar that does not lie on the anvil. */
  const wayOut = (line: string) => {
    if (/dress it/.test(line)) {
      // "A high spot 27 cm from the end", or the end itself.
      const inM = Number(/^A high spot (\d+) cm/.exec(line)?.[1] ?? 0.4) / 100;
      for (let n = 0; n < 2; n++) {
        aim(toFree() > 0 ? state().lengthM - inM : inM);
        rig.seconds(0.5);
        swing();
        rig.press('KeyQ');
        if (/level it/.test(line)) rig.press('KeyX');
        rig.press('KeyQ');
        rig.seconds(0.3);
      }
      return;
    }
    if (/X levels|\(X\)|X to level/.test(line)) rig.press('KeyX');
    if (/\(D\)|[Hh]old D/.test(line)) return slideWhile('KeyD', /[Hh]old D|\(D\)/);
    if (/[Hh]old A/.test(line)) return slideWhile('KeyA', /[Hh]old A|\(A\)/);
    if (/\(tap G\)/.test(line)) return rig.press('KeyG');
    if (/\(Q/.test(line)) rig.press('KeyQ');
    if (/\(Q twice/.test(line)) rig.press('KeyQ');
    rig.seconds(0.4);
  };
  /**
   * Forges the bar in the tongs by the line over the anvil: moves, turns, takes the die it names and strikes, and goes
   * back to the fire when it says so. Ends at `untilFit` percent, when the line says the hammer is done, or when a heat
   * no longer brings anything and the shape is near `enough`.
   */
  const forge = (name: string, { untilFit = 78, enough = 70, toK = 1240, share = 0.45, heats = 20, until = () => false as boolean } = {}) => {
    const lines: string[] = [];
    let done = false, worked = 0, was = 0;
    for (let n = 0; n < heats && !done; n++) {
      if (!heat(toK, share)) throw new Error('The bar does not get hot');
      use('anvil');
      guide(name);
      let moves = 0;
      const before = tally.blows;
      rig.press('Digit3');
      for (let guard = 0; guard < 200; guard++) {
        rig.seconds(0.4);
        for (let t = 0; t < 40 && / here$/.test(advice()); t++) rig.frame();
        const line = advice();
        if (lines.at(-1) !== line) lines.push(line);
        if (fitSeen() >= untilFit || line.startsWith('As near the guide') || /^(Now |Harden |This iron will not harden)/.test(line) || until()) {
          done = true;
          break;
        }
        const move = /^Aim (\d+) cm toward the (tongs|free end)/.exec(line);
        if (move) {
          aim(state().aimM + ((move[2] === 'tongs' ? -1 : 1) * toFree() * Number(move[1])) / 100);
          if (/Hold ([AD])/.test(line)) slideWhile(`Key${/Hold ([AD])/.exec(line)![1]}` as 'KeyA', /[Hh]old [AD]/);
          if (++moves > 12) break;
          continue;
        }
        if (!line) {
          aim(0.8 * state().lengthM);
          if (++moves > 12) break;
          continue;
        }
        moves = 0;
        if (/[Rr]eheat|Too cold/.test(line) || /Too hot/.test(anvil()?.stats ?? '')) break;
        if (/holds? the bar (up )?off|holds the bar up|in (the tongs'|their) jaws|hangs over|Nothing under|hold A/.test(line)) {
          wayOut(line);
          continue;
        }
        const turns = /: Q( twice| three times)?, then/.exec(line);
        if (turns) for (let q = 0; q < ({ ' twice': 2, ' three times': 3 }[turns[1] ?? ''] ?? 1); q++) rig.press('KeyQ');
        if (/R(, | twice,| for| twice for)/.test(line)) {
          rig.press('KeyR');
          if (/R twice/.test(line)) rig.press('KeyR');
        }
        const power = /press (\d)/.exec(line);
        if (power) rig.press(`Digit${power[1]}`);
        if (turns) rig.seconds(0.3);
        const had = rig.said.length;
        swing();
        worked++;
        if (rig.said.slice(had).some((line) => line.startsWith('A dead clink'))) break;
      }
      note(`${name}: heat ${n + 1}, ${tally.blows - before} blows, ${fitSeen()} % fit. "${advice()}"`);
      if (fitSeen() >= enough && fitSeen() - was < 3) done = true;
      was = fitSeen();
      if (tally.blows === before && n > 2 && !done) throw new Error(`Three heats and no blow: ${advice()}`);
    }
    return { fit: fitSeen(), blows: worked, lines };
  };

  /**
   * Bends the bar on the anvil down over the heel: what lies past `atM` from the tang hangs over the edge and is struck near
   * its end until it has turned so far (rad), going back to the fire as often as it must.
   */
  const bend = (pastM: number, rad: number, { toK = 1240, heats = 5 } = {}) => {
    const turned = () => turnOf(rig.journey.live()!.piece.shape);
    for (let n = 0; n < heats && turned() < rad; n++) {
      if (state().location !== 'anvil') {
        heat(toK, 0.4);
        use('anvil');
      }
      tool('hammer');
      if (state().bar.grip === 'tip') rig.press('KeyG');
      const overM = () => state().bar.x + state().lengthM - ANVIL_GEOMETRY.face.x1;
      rig.hold('KeyD');
      for (let k = 0; k < 200 && overM() < pastM; k++) rig.frame();
      rig.hold();
      aim(state().lengthM - 0.01);
      note(`bend: ${(100 * overM()).toFixed(1)} cm past the heel, ${turned().toFixed(2)} rad: ${advice()}`);
      for (let k = 0; k < 14 && turned() < rad && state().surfaceK.at(-1)! > 1050; k++) swing(0.6);
      note(`bent to ${turned().toFixed(2)} rad: ${advice()}`);
      if (turned() < rad) lift();
    }
  };
  /**
   * Strikes a bar that has bent under the hammer straight again: first through its thickness, then on its edge. A blow on a
   * hump that stands off the face brings it down. Where nothing gives, the bar goes on its other side.
   */
  const straighten = (toRad = 0.15, { toK = 1200, heats = 4 } = {}) => {
    const shape = () => rig.journey.live()!.piece.shape;
    const turned = () => turnOf(shape());
    /** Through the thickness (0), and to the side (1). */
    const bends = (side: 0 | 1) => Array.from(shape().ds, (_, i) => shape().bend?.[2 * i + side] ?? 0);
    const most = (side: 0 | 1) => Math.max(...bends(side).map((_, i, all) => Math.abs(all.slice(0, i + 1).reduce((sum, one) => sum + one, 0))));
    for (let n = 0; n < heats; n++) {
      if (state().location !== 'anvil') {
        heat(toK, 0.6);
        use('anvil');
      }
      if (turned() <= toRad) return;
      tool('hammer');
      const from = turned();
      for (let k = 0, idle = 0; k < 40 && turned() > toRad && idle < 8; k++) {
        const side = most(0) > toRad ? 0 : 1, all = bends(side);
        const quarter = () => Math.round(state().bar.rollRad / (Math.PI / 2)) & 1;
        if (quarter() !== side) rig.press('KeyQ');
        const i = [...all.keys()].sort((a, b) => Math.abs(all[b]!) - Math.abs(all[a]!))[Math.floor(idle / 2)]!;
        aim(shape().ds.slice(0, i).reduce((sum, one) => sum + one, 0) + shape().ds[i]! / 2);
        rig.seconds(0.3);
        for (let way = 0; way < 3 && /[Hh]old [AD]|\([AD]\)/.test(advice()); way++) wayOut(advice());
        if (/Too cold/.test(advice())) {
          idle += 2;
          continue;
        }
        const was = turned(), had = rig.said.length;
        swing(0.4);
        const slide = /slide the .* \(([AD])\)/.exec(rig.said.slice(had).join())?.[1];
        if (slide) {
          rig.hold(`Key${slide}`);
          rig.seconds(0.5);
          rig.hold();
        }
        if (turned() < was - 0.01) idle = 0;
        else {
          rig.press('KeyQ');
          rig.press('KeyQ');
          rig.seconds(0.3);
          idle++;
        }
      }
      note(`bent by ${from.toFixed(2)} rad, straightened to ${turned().toFixed(2)}: ${advice()}`);
      if (turned() > toRad) lift();
    }
  };
  /**
   * Grinds the free end of what the hands hold, both faces by turns, treading in rhythm and bearing down, until the wheel can make
   * it no finer. `edges`: the two narrow sides, not the faces. `tilt` in notches of the wheel.
   */
  const grindEnd = ({ maxS = 240, tilt = 0, edges = false, done = () => false as boolean } = {}) => {
    use('grindstone');
    if (state().location !== 'grindstone') throw new Error(`Not at the grindstone: ${prompt()}`);
    rig.press('KeyT');
    count();
    const from = tally.playS, had = rig.said.length;
    if (edges) rig.press('KeyQ');
    if (tilt) rig.mouse(0, 0, tilt);
    let beat = 0;
    const tread = (s: number, press: boolean) => {
      for (let n = 0; n < s / FRAME_S; n++) {
        beat += FRAME_S;
        rig.hold(...[...(beat % 0.85 < 0.4 ? ['Space'] : []), ...(press ? ['ShiftLeft'] : [])]);
        rig.left(press);
        rig.frame();
      }
      rig.left(false);
      rig.hold();
    };
    for (let n = 0; n < 6; n++) rig.mouse(-400);
    tread(6, false);
    const fine = () => rig.said.slice(had).some((line) => line.startsWith('The edge is as fine'));
    for (let s = 0; s < maxS && !fine() && !done(); s += 3) {
      tread(3, true);
      rig.press('KeyX');
      tread(0.4, false);
    }
    count();
    note(`ground for ${(tally.playS - from).toFixed(0)} s: ${anvil()?.stats}`);
    // As it lay before.
    if (edges) rig.press('KeyQ');
    rig.press('KeyE');
    rig.frame(2);
  };
  /**
   * Sweeps both faces of what the hands hold along the wheel, from the free end up so far, `passes` times there and back: flat,
   * to make them bright, or leaned on one edge by so many notches of the wheel, until `done` by its looks.
   */
  /** At the wheel, water in the trough and the wheel turning, the free end of the piece on it. `way` is the mouse's toward that end. */
  const atWheel = () => {
    use('grindstone');
    if (state().location !== 'grindstone') throw new Error(`Not at the grindstone: ${prompt()}`);
    rig.press('KeyT');
    count();
    const from = tally.playS;
    let beat = 0;
    const tread = (s: number, press: boolean, { alongPx = 0, hard = false } = {}) => {
      for (let n = 0; n < s / FRAME_S; n++) {
        beat += FRAME_S;
        rig.hold(...(beat % 0.85 < 0.4 ? ['Space'] : []), ...(press && hard ? ['ShiftLeft'] : []));
        rig.left(press);
        rig.mouse(alongPx);
      }
      rig.left(false);
      rig.hold();
    };
    // The end of the bar is as far as it goes, and there its readout says 0 mm to the tip.
    const toEnd = () => / 0 mm to (tip|tang)/.test(anvil()?.stats ?? '');
    const way = (rig.mouse(400), rig.mouse(400), toEnd()) ? 1 : -1;
    for (let n = 0; n < 6 && !toEnd(); n++) rig.mouse(400 * way);
    tread(6, false);
    const leave = (what: string) => {
      count();
      note(`ground ${what} for ${(tally.playS - from).toFixed(0)} s: ${anvil()?.stats}`);
      rig.press('KeyE');
      rig.frame(2);
    };
    return { tread, way, leave };
  };
  /** Sweeps both faces along the wheel, flat, until they are bright. */
  const grindBright = (reachM = 0.15, passes = 3) => {
    const { tread, way, leave } = atWheel();
    const sweepS = 4, alongPx = (reachM / 0.0004 / (sweepS / FRAME_S)) * way;
    for (let face = 0; face < 2; face++) {
      for (let n = 0; n < passes; n++) {
        tread(sweepS, true, { alongPx: -alongPx });
        tread(sweepS, true, { alongPx });
      }
      rig.press('KeyX');
      tread(0.5, false);
    }
    leave('bright');
  };
  /**
   * Grinds an edge from the free end in, spot by spot as wide as the wheel: one face leaned on it until half the edge's thickness is
   * gone, then the other, leaned the other way, until the bevels meet.
   */
  const grindEdge = () => {
    const edged = () => {
      const { id, piece } = rig.journey.live()!, { rest } = items().get(id) as PieceItem;
      return edged01(reading({ piece, rest }, rig.journey.hoursNow()));
    };
    const { tread, way, leave } = atWheel();
    const leftMm = () => Number(/([\d.]+) mm left at the edge/.exec(anvil()?.stats ?? '')?.[1] ?? NaN);
    const downTo = (mm: number) => {
      const had = rig.said.length, fine = () => rig.said.slice(had).some((line) => /bevels meet|as fine as the wheel/.test(line));
      let s = 0;
      for (; s < 40 && !(leftMm() <= mm) && !fine(); s += 0.5) tread(0.5, true, { hard: true });
      return s;
    };
    let lean = 4;
    rig.mouse(0, 0, lean);
    rig.mouse(-way * 0.012 / 0.0004);
    for (let spot = 0; spot < 8 && edged() < 0.15; spot++) {
      const wholeMm = leftMm(), first = downTo(wholeMm / 2);
      // Turned over, the same edge is on the other side, and it leans the other way.
      rig.press('KeyX');
      rig.mouse(0, 0, -2 * lean);
      lean = -lean;
      tread(0.5, false);
      const second = downTo(0.1);
      note(`spot ${spot + 1}: ${wholeMm} mm, ${first} s and ${second} s, ${leftMm()} mm left; ${edged().toFixed(2)} of it is an edge`);
      if (spot % 3 === 2) rig.press('KeyT');
      rig.mouse(-way * 0.022 / 0.0004);
      tread(0.5, false);
    }
    leave('an edge');
    if (edged() < 0.15) throw new Error(`No edge comes of it: ${edged()}`);
  };
  /**
   * Hard at its tip and tempered in one heat: only the tip goes into the water, out again while the rest glows, and back in when
   * this colour shows.
   */
  const temperTip = (colour: RegExp) => {
    const had = rig.said.length, heard = (words: RegExp) => rig.said.slice(had).some((line) => words.test(line));
    const until = (done: () => boolean, maxS: number, what: string) => {
      for (let s = 0; s < maxS && !done(); s += 0.5) rig.seconds(0.5);
      if (!done()) throw new Error(`${what}: ${prompt()} / ${rig.said.at(-1)}`);
    };
    go('tub');
    rig.press('KeyQ');
    rig.press('KeyE');
    until(() => heard(/^Hard: a file skates off it/), 15, 'It does not turn hard');
    rig.press('KeyE');
    rig.frame(2);
    until(() => colour.test(prompt()), 60, 'The colour does not come');
    rig.press('KeyE');
    until(() => heard(/all of it goes in to cool/), 150, 'It glows on');
    rig.seconds(10);
    rig.press('KeyE');
    rig.frame(2);
    note(`tempered at the tip: ${rig.said.at(-1)}`);
  };
  /** What the tongs hold goes on the warm plate until its bright strip shows this colour, and into the tub so that it goes no further. */
  const temper = (colour: RegExp, maxS = 400) => {
    use('plate');
    let shown = '';
    for (let s = 0; s < maxS && !colour.test(prompt()); s += 0.5) {
      rig.seconds(0.5);
      const now = prompt().replace(/\d+ °C/, '');
      if (now !== shown) note(`on the plate: ${prompt()}`);
      shown = now;
    }
    note(`off the plate: ${prompt()}`);
    if (!colour.test(prompt())) throw new Error(`No such colour: ${prompt()}`);
    rig.press('KeyE');
    rig.frame(2);
    cool(0.4, 1.6);
  };
  /** Turns the bar on the anvil end for end in the tongs, if they hold the wrong one. */
  const holdBy = (end: 'tang' | 'tip') => {
    if (state().bar.grip !== end) rig.press('KeyG');
    rig.frame(3);
    if (state().bar.grip !== end) throw new Error(`Held by the ${state().bar.grip}: ${rig.said.at(-1)}`);
  };
  /** `T` until this is in the hammer hand. */
  const tool = (name: string) => {
    for (let n = 0; n < 4 && state().tool !== name; n++) rig.press('KeyT');
    if (state().tool !== name) throw new Error(`No ${name}: ${rig.said.at(-1)}`);
    rig.frame(3);
  };
  /**
   * Parts the bar in the tongs on the hardy where the guide's outline begins (`atM` from the tang when it is given),
   * going back to the fire as often as the line asks.
   */
  const part = (name: string | null, { atM, toK = 1240 }: { atM?: number; toK?: number } = {}) => {
    const bars = () => items().all().filter((item) => item.kind === 'piece').length;
    const before = bars(), from = tally.blows;
    for (let n = 0; n < 6 && bars() === before; n++) {
      if (state().location !== 'anvil') use('anvil');
      if (name) guide(name);
      tool('hammer');
      // The shape is to fall and the bar to stay in the tongs.
      if (state().bar.grip === 'tip') rig.press('KeyG');
      rig.frame(3);
      const { edges, guideTop } = anvil()!;
      const outline = guideTop.findIndex((one) => Math.abs(one - guideTop[0]!) > 1e-4);
      aim(atM ?? edges[outline]! * state().lengthM);
      tool('hardy');
      note(`hardy at ${(100 * state().aimM).toFixed(1)} of ${(100 * state().lengthM).toFixed(1)} cm: ${advice()}`);
      for (let k = 0; k < 40 && bars() === before && !/Too cold/.test(advice()); k++) swing();
      if (bars() === before) heat(toK, 0.7);
    }
    if (bars() === before) throw new Error(`It does not part: ${advice()}`);
    note(`parted after ${tally.blows - from} blows`);
  };

  return {
    rig, tally, note, count, prompt, called, the, go, stand, use, setDown, swing, workOn, leave, beside, work, bring, kgNear, basketKg, digBog, unload, dressOre, washOre, walk, tendClamps, whenCool, toBelt, fromBelt, saw, toMine, toYard, hour, state, anvil, advice, heatSeen, blow, coldest, heat, lift, feed, aim, guide, fitSeen, forge, tool, bend, straighten, grindEnd, grindBright, grindEdge, temperTip, temper, holdBy, part, cool, toBlock, lookAt, lay, washAll, haul, chargePit, roast, bog, smelt, lumpK, heatTheLump, consolidate, fold, cutBars, sleep,
    items: () => items().all() as Item[],
    held: () => items().inHands(),
    pieces: (name: string) => items().all().filter((item): item is PieceItem => item.kind === 'piece' && item.name === name),
    heaps: (stuff: string) => items().all().filter((item) => item.kind === 'heap' && item.stuff === stuff),
    kg: kgOf,
  };
}
