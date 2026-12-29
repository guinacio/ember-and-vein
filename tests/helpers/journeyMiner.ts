/** The hands of a player in the mine: they look for cracks, try the bar, open with the pick, and go on where something gives. */
import { Raycaster, Vector3, type Mesh } from 'three';
import type { RockChunk, RockEvent, Vec3 } from '../../src/contracts/rock';
import { truly } from '../../src/render/rock';
import type { Player } from './journeyPlayer';

/** A place beside a crack between two blocks, as it is seen from where the player stands. */
export interface Trace {
  at: Vector3;
  normal: Vector3;
  /** Along the crack. */
  along: Vector3;
  block: number;
  plane: number;
  /** How much ore shows in the stone there. */
  ore01: number;
}
const REACH_M = 2.05;
/** So near to a crack a tool still gets at it, with something to spare (`TRACE_M` in the rock). */
const GETS_M = 0.08;
const CRUMB_KG = 10;

export interface Laid {
  sledge: readonly [number, number];
  heaps: Readonly<Record<string, readonly [number, number]>>;
  other: readonly [number, number];
}

/** `laid`: where the player puts things down behind them. */
export function createMiner(p: Player, laid: Laid) {
  const { rig } = p;
  const heard: RockEvent[] = [];
  rig.rock.subscribe({ event: (event) => void heard.push(event) } as Parameters<typeof rig.rock.subscribe>[0]);
  const eye = () => rig.host.cameraRig.camera.position;

  const chunks = () => {
    const out: { chunk: RockChunk; mesh: Mesh }[] = [];
    rig.place().scene.traverse((part) => {
      if (part.userData.chunk) out.push({ chunk: part.userData.chunk as RockChunk, mesh: part as Mesh });
    });
    return out;
  };
  /**
   * Every crack that the player can get at from here: one place beside each, as near to it and to its middle as can be seen. Where the next
   * block stands out before the rim, that is a little further in.
   */
  const traces = (): Trace[] => {
    const from = eye().clone(), cracks: { trace: Trace; on: Vector3; true: Vector3; lengthM: number; pieces: { mid: Vector3; inward: Vector3 }[] }[] = [];
    const read = (list: Float32Array, t: number) => [0, 1, 2].map((k) => new Vector3().fromArray(list, (t * 3 + k) * 3)) as [Vector3, Vector3, Vector3];
    const facing = ([a, b, c]: [Vector3, Vector3, Vector3]) => b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const solid = chunks();
    for (const { chunk } of solid) {
      for (let t = 0; t < chunk.seen; t++) {
        const corners = read(chunk.positions, t);
        if (corners[0].distanceTo(from) > REACH_M + 0.6) continue;
        const own = read(chunk.rest, t), flat = facing(own);
        for (let k = 0; k < 3; k++) {
          const [i, j] = [(k + 1) % 3, (k + 2) % 3] as [number, number];
          if (chunk.outline[t * 3 + i]! > 1e-6 || chunk.outline[t * 3 + j]! > 1e-6) continue;
          const mid = corners[i]!.clone().add(corners[j]!).divideScalar(2), side = own[j]!.clone().sub(own[i]!), lengthM = side.length();
          if (lengthM < 0.02) continue;
          side.divideScalar(lengthM);
          const inward = corners[k]!.clone().sub(mid), along = corners[j]!.clone().sub(corners[i]!).normalize();
          inward.addScaledVector(along, -inward.dot(along)).normalize();
          const to = from.clone().sub(mid), piece = { mid, inward };
          if (to.length() > REACH_M || to.normalize().dot(flat) < 0.2) continue;
          // The relief breaks a crack into short pieces. For the core all of them lie on one line of one flat face.
          const crack = cracks.find((one) => one.trace.block === chunk.blocks[t] && one.true.dot(flat) > 0.999 && Math.abs(one.trace.along.dot(side)) > 0.999
            && own[i]!.clone().sub(one.on).cross(one.trace.along).length() < 0.004);
          if (crack) {
            crack.pieces.push(piece);
            crack.lengthM += lengthM;
          } else {
            const trace = { at: mid, normal: flat, along: side, block: chunk.blocks[t]!, plane: chunk.planes[t]!, ore01: chunk.ground[t * 12 + 1]! / 255 };
            cracks.push({ trace, on: own[i]!, true: flat, lengthM, pieces: [piece] });
          }
        }
      }
    }
    const caster = new Raycaster(), meshes = solid.map(({ mesh }) => mesh);
    /** What the eye meets on the way to a place, if that is this side of this crack and no other is nearer. */
    const met = (at: Vector3, { trace }: (typeof cracks)[number]): Vector3 | null => {
      caster.set(from, at.clone().sub(from).normalize());
      const hit = caster.intersectObjects(meshes, false)[0], own = hit && truly(hit);
      if (!own || own.normal.dot(trace.normal) < 0.999 || (hit.object.userData.chunk as RockChunk).blocks[hit.faceIndex!] !== trace.block) return null;
      const awayM = (one: (typeof cracks)[number]) => own.at.clone().sub(one.on).cross(one.trace.along).length();
      const nearest = cracks.filter((one) => one.trace.block === trace.block && one.true.dot(own.normal) > 0.999).sort((a, b) => awayM(a) - awayM(b))[0];
      return nearest?.trace === trace && awayM(nearest) < GETS_M ? hit.point : null;
    };
    return cracks.filter(({ lengthM }) => lengthM > 0.08).flatMap((crack) => {
      const { pieces, trace } = crack, middle = pieces.reduce((sum, { mid }) => sum.add(mid), new Vector3()).divideScalar(pieces.length);
      pieces.sort((a, b) => a.mid.distanceTo(middle) - b.mid.distanceTo(middle));
      for (const inM of [0.02, 0.045, 0.07]) for (const { mid, inward } of pieces) {
        const at = met(mid.clone().addScaledVector(inward, inM), crack);
        if (at) return [{ ...trace, at }];
      }
      return [];
    });
  };
  const look = (at: Vector3) => {
    rig.lookAt(at.x, at.y, at.z);
    rig.seconds(0.25);
  };
  const since = (n: number) => heard.slice(n);

  /** The bar at one crack, for as long as anything gives. What came of it. */
  const bar = (trace: Trace, mostS = 14): 'came' | 'gives' | 'tight' | 'keyed' | 'none' => {
    look(trace.at);
    const from = heard.length;
    let answer: ReturnType<typeof bar> = 'none', best = 0, still = 0;
    rig.right(true);
    for (let s = 0; s < mostS && still < 6; s += 0.2) {
      rig.seconds(0.2);
      const events = since(from);
      if (events.some((event) => event.type === 'freed')) {
        answer = 'came';
        break;
      }
      const no = events.find((event) => event.type === 'refused');
      if (no?.type === 'refused') {
        answer = /tight/.test(no.why) ? 'tight' : /keyed/.test(no.why) ? 'keyed' : 'none';
        break;
      }
      const moved = Math.max(0, ...events.map((event) => (event.type === 'pried' ? event.moved01 : 0)));
      if (events.some((event) => event.type === 'pried')) answer = 'gives';
      still = moved > best + 1e-3 ? 0 : still + 1;
      best = Math.max(best, moved);
    }
    rig.right(false);
    rig.seconds(0.15);
    return answer;
  };
  /** Takes a tool by its number. False: it is not at hand. */
  const digit = (n: number): boolean => {
    const had = rig.said.length;
    rig.press(`Digit${n}`);
    rig.seconds(0.6);
    return !rig.said.slice(had).some((line) => /with you|first/.test(line));
  };
  /** A hole beside a crack, as deep as a wedge wants it. Its number, or null when the rock would not have it. */
  const bore = (trace: Trace, depthM = 0.075): number | null => {
    digit(3);
    look(trace.at);
    const from = heard.length;
    let hole: number | null = null;
    for (let n = 0; n < 220; n++) {
      if (/Dust packs/.test(p.prompt())) {
        rig.right(true);
        rig.right(false);
      }
      rig.mouse(0, 0, 2);
      p.swing(0.55, 0.05);
      const last = since(from).at(-1);
      if (last?.type === 'refused' || since(from).some((event) => event.type === 'refused')) return null;
      const drilled = since(from).filter((event) => event.type === 'drilled').at(-1);
      if (drilled?.type === 'drilled') {
        hole = drilled.hole;
        if (drilled.depthM >= depthM) {
          p.note(`a hole of ${(100 * drilled.depthM).toFixed(1)} cm in ${n + 1} blows`);
          return hole;
        }
      }
    }
    return null;
  };
  /** A wedge into the hole under the reticle, and blows on it until the rock parts. */
  const wedge = (trace: Trace): 'came' | 'split' | 'none' => {
    if (!digit(4)) {
      tidy();
      if (!digit(4)) throw new Error(rig.said.at(-1));
    }
    look(trace.at);
    p.swing(0.1, 0.3);
    const from = heard.length;
    for (let n = 0; n < 40; n++) {
      p.swing(0.5, 0.2);
      const events = since(from);
      if (events.some((event) => event.type === 'freed')) return 'came';
      if (events.some((event) => event.type === 'split')) {
        rig.seconds(0.5);
        return since(from).some((event) => event.type === 'freed') ? 'came' : 'split';
      }
      if (events.some((event) => event.type === 'refused')) return 'none';
    }
    return 'none';
  };

  /**
   * Brings one block after another out of the rock before the player that lies in `box`, nearest to the line to `toward` first, until `enough`
   * or until nothing there moves any more. The bar tells which crack is open. A tight one takes a hole and a wedge.
   */
  const dig = (box: readonly [Vec3, Vec3], toward: Vec3, most = 40, enough: () => boolean = () => false): number => {
    const [min, max] = box;
    const inBox = ({ at: { x, y, z } }: Trace) => x > min[0] && x < max[0] && y > min[1] && y < max[1] && z > min[2] && z < max[2];
    /** Blocks that would not come, with where they are. Another try is worth it once one beside them is out. */
    const given = new Map<number, Vector3>();
    let came = 0, stubborn = false;
    while (came < most && !enough()) {
      const seen = traces().filter(inBox);
      const blocks = [...new Set(seen.map(({ block }) => block))].filter((block) => !given.has(block));
      /** How far a block lies off the line the drift is to take, and a little for how deep it lies. */
      const off = (block: number) => {
        const own = seen.filter((one) => one.block === block).map(({ at }) => at), n = own.length;
        const y = own.reduce((sum, at) => sum + at.y, 0) / n, z = own.reduce((sum, at) => sum + at.z, 0) / n;
        return Math.hypot(y - toward[1], z - toward[2]) + 0.3 * Math.min(...own.map(({ x }) => x));
      };
      const block = blocks.sort((a, b) => off(a) - off(b))[0];
      if (block === undefined) {
        if (stubborn) return came;
        stubborn = true;
        given.clear();
        continue;
      }
      const own = seen.filter((one) => one.block === block), middle = own.reduce((sum, { at }) => sum.add(at), new Vector3()).divideScalar(own.length);
      if (winBlock(block, stubborn, () => traces().filter((one) => inBox(one) && one.block === block))) {
        stubborn = false;
        for (const [other, at] of given) if (at.distanceTo(middle) < 0.8) given.delete(other);
        rig.seconds(1);
        const body = near().sort((a, b) => b.id - a.id)[0];
        // What a wedge knocks off the corner of a block is no block.
        if (!body || body.massKg > CRUMB_KG) came++;
        p.note(`block ${came} is out: ${body ? `${body.massKg.toFixed(0)} kg ${JSON.stringify(body.kg)} at ${body.position.map((v) => v.toFixed(1)).join(', ')}` : 'it fell apart'}`);
        if (looseKg() > 200) tidy();
      } else given.set(block, middle);
    }
    return came;
  };
  const winBlock = (block: number, stubborn: boolean, cracks: () => Trace[]): boolean => {
    for (let round = 0; round < 3; round++) {
      const tight: Trace[] = [];
      let gave = 0, keyed = 0;
      digit(5);
      const tried = cracks();
      for (const one of tried) {
        const answer = bar(one);
        if (answer === 'came') return true;
        if (answer === 'tight') tight.push(one);
        gave += Number(answer === 'gives');
        keyed += Number(answer === 'keyed');
      }
      p.note(`block ${block}: ${tried.length} cracks, ${gave} give, ${tight.length} tight, ${keyed} keyed in`);
      if (gave && round === 0) continue;
      // "Something in front of it must come first."
      if (!tight.length || (keyed && !stubborn)) return false;
      const eyeY = eye().y;
      tight.sort((a, b) => Math.abs(a.at.y - eyeY) - Math.abs(b.at.y - eyeY));
      let split = false;
      for (const one of tight.slice(0, 3)) {
        if (bore(one) === null) continue;
        const answer = wedge(one);
        p.note(`wedge: ${answer}`);
        if (answer === 'came') return true;
        split = answer === 'split';
        // It lies at the foot of the rock. It goes back on the belt before anything falls on it.
        if (split) digit(4);
        break;
      }
      if (!split) return false;
    }
    return false;
  };
  /** What lies loose here. */
  const near = () => rig.rock.near().bodies.filter(({ position: [x, , z] }) => Math.hypot(x - rig.player.x, z - rig.player.z) < 4);
  const looseKg = (stuff?: string) => near().reduce((sum, one) => sum + (stuff ? one.kg[stuff] ?? 0 : one.massKg), 0);
  const far = ({ position: [x, , z] }: { position: Vec3 }) => Math.hypot(x - rig.player.x, z - rig.player.z);
  /** One stone may lie on top of another. False: it cannot be got at now. */
  const reached = (id: string): boolean => {
    try {
      p.go(id);
      return true;
    } catch {
      return false;
    }
  };
  /** The sledge on every loose block that is too heavy to lift. It lies at hand. */
  const breakUp = () => {
    digit(1);
    if (!/sledge/.test(p.prompt())) digit(1);
    const stubborn = new Set<number>();
    let blows = 0;
    for (let n = 0; n < 60; n++) {
      const body = near().filter((one) => one.kind === 'block' && one.massKg > 25 && !stubborn.has(one.id)).find(({ id }) => reached(`rock:${id}`));
      if (!body) break;
      stubborn.add(body.id);
      for (let k = 0; k < 12 && near().some((one) => one.id === body.id && one.massKg === body.massKg); k++, blows++) p.swing(1, 0.3);
    }
    p.note(`${blows} blows of the sledge: ${JSON.stringify(near().map((one) => `${one.massKg.toFixed(0)} ${Object.keys(one.kg).join('+')}`))}`);
  };
  /** Everything loose is broken up and laid behind, and the wedges are found again. */
  const tidy = () => {
    const back = { x: rig.player.x, z: rig.player.z };
    breakUp();
    p.setDown(...laid.sledge);
    clear(laid.heaps, laid.other);
    for (const one of p.items()) {
      if (one.kind !== 'part' || one.part !== 'wedge' || one.where.at !== 'floor' || one.where.place !== rig.place().id || p.held()) continue;
      if (reached(`item:${one.id}`)) p.use(`item:${one.id}`);
    }
    p.stand(back.x, back.z);
    // The belt had no room for the last one.
    if (p.held()) p.setDown(back.x, back.z);
    p.note(`tidied: ${JSON.stringify(Object.fromEntries(p.items().filter((one) => one.kind === 'heap' && one.where.at === 'floor' && one.where.place === 'mine').map((one) => [(one as { stuff: string }).stuff, Math.round((one as { massKg: number }).massKg)])))}`);
  };
  /** Carries what lies loose to heaps behind the player, each stuff to its own. The hands are empty. */
  const clear = (heapsAt: Readonly<Record<string, readonly [number, number]>>, other: readonly [number, number]) => {
    for (let n = 0; n < 80; n++) {
      const body = near().filter((one) => one.massKg <= 25 || one.kind === 'heap').sort((a, b) => far(a) - far(b)).find(({ id }) => reached(`rock:${id}`));
      if (!body) break;
      const inBasketKg = p.basketKg();
      rig.press('KeyE');
      rig.frame(4);
      const held = p.held();
      // The basket on the back takes it before the hands do.
      if (!held && p.basketKg() > inBasketKg) continue;
      if (held?.kind !== 'heap') throw new Error(`Not lifted: ${p.prompt()} / ${rig.said.at(-1)}`);
      const [x, z] = heapsAt[held.stuff] ?? other;
      const there = p.heaps(held.stuff).find((item) => item.where.at === 'floor' && Math.hypot(item.where.pose.x - x, item.where.pose.z - z) < 1);
      if (there) p.use(`item:${there.id}`);
      else p.setDown(x, z);
      if (p.held()) throw new Error(`Still holding: ${p.prompt()} / ${rig.said.at(-1)}`);
    }
    p.unload(heapsAt, other);
  };
  return { heard, near, looseKg, tidy, breakUp, clear, traces, bar, digit, look, since, dig, bore, wedge, eye };
}
export type Miner = ReturnType<typeof createMiner>;
