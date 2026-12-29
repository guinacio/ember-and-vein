/**
 * The roof (docs/03 §5): the lowest bed over an opening is a beam from wall to wall or from wall to prop. It is worked
 * out when something changed, it warns for as long as the game promises, and it stops falling at a natural arch.
 */
import type { PropSpec, Vec3 } from '../contracts/rock';
import { ROCK } from '../contracts/rock';
import { WOODS } from '../contracts/stuff';
import { heated } from './hold';
import { chunkKey, kgOf, massOf, type Block, type RockMass } from './mass';
import { areaOf, middleOf } from './solid';
import { add, clamp01, distance, dot, scale, sub, unit } from './vec';
import { bySeq, free, unsettle, type World } from './world';

/** Weight of rock (N/m³). */
const WEIGHT = 26_000;
/** What soaked rock keeps of its strength in bending. */
const SOAKED = 2 / 3;
/** Safety at which a roof begins to trickle, and to crack. */
export const TRICKLES = 1.5, CRACKS = 1.2;
/** Seconds of warning promised before a fall, and between the last crack and the fall. */
export const WARNS_S = 20, LAST_CRACK_S = 1.5;
/** Warnings come this often (s), and count only while the player is near enough to notice (m). */
const EVERY_S = 3, HEARS_M = 10;
/** A bed looks this far for its walls, each way (m). */
const FAR_M = 5;
/** A block belongs to the roof when this much of its underside hangs free. The rest lies on the wall, so walls corbel inward. */
const HANGS = 0.6;
/** A prop holds this much roof round it (m). */
const HOLDS_M = 0.35;
/** A prop driven in more loosely than this carries nothing. */
const TIGHT = 0.25;
/** Crushing strength of a larch post, knots and all (Pa). */
const POST_PA = 5e6;

export interface Prop extends PropSpec {
  load01: number;
  /** Seconds it has stood overloaded. */
  strainedS: number;
}
export interface Hanging {
  block: Block;
  /** The middle of its underside. */
  at: Vec3;
  safety: number;
  /** Seconds the player has been warned of it. */
  warnedS: number;
  /** Seconds until it falls, once the last crack has gone. */
  fallsInS: number | null;
}

/** The part of a prop that holds a point of the roof: distance in plan from the prop or the cap of the set. */
function reaches(prop: PropSpec, p: Vec3): number {
  const dx = p[0] - prop.at[0], dz = p[2] - prop.at[2];
  if (prop.kind === 'prop') return Math.sqrt(dx * dx + dz * dz);
  // A set stands across the way it faces. Yaw 0 faces -z, as everywhere (`Stance`), so its cap then lies along x.
  const s = Math.sin(prop.yaw), c = Math.cos(prop.yaw);
  const across = Math.max(0, Math.abs(dx * c - dz * s) - prop.widthM / 2), along = dx * s + dz * c;
  return Math.sqrt(across * across + along * along);
}

/** Underside of a block that hangs over open space, or null if it is no roof. */
export function underside(mass: RockMass, block: Block): Vec3 | null {
  const { bare } = mass.touch(block);
  let hangs = 0, all = 0;
  let at: Vec3 = [0, 0, 0];
  block.solid.faces.forEach((face, i) => {
    if (face.n[1] > -0.6) return;
    const area = areaOf(face.loop, face.n);
    all += area;
    hangs += bare[i]!;
    at = add(at, middleOf(face.loop), area);
  });
  if (all === 0 || hangs < HANGS * all) return null;
  at = scale(at, 1 / all);
  return mass.isOpen(add(at, [0, -0.15, 0])) ? at : null;
}

/** The narrowest way across the opening under a point of the roof, from support to support. */
export function spanAt(mass: RockMass, props: Iterable<PropSpec>, at: Vec3, w: Vec3): number {
  const holding = [...props].filter((prop) => prop.tight01 >= TIGHT && distance([prop.at[0], 0, prop.at[2]], [at[0], 0, at[2]]) < FAR_M + 2 && at[1] > prop.at[1] && at[1] < prop.at[1] + prop.heightM + 0.6);
  if (holding.some((prop) => reaches(prop, at) < HOLDS_M)) return HOLDS_M;
  let least = 2 * FAR_M;
  for (let k = 0; k < 8; k++) {
    const flat: Vec3 = [Math.cos((k * Math.PI) / 8), 0, Math.sin((k * Math.PI) / 8)];
    // Along the bed, so that a sloping roof is not taken for a wall.
    const along = unit(sub(flat, scale(w, dot(flat, w))));
    let span = 0;
    for (const side of [1, -1]) {
      let s = 0.1;
      for (; s < FAR_M; s += 0.1) {
        const p = add(at, along, s * side);
        if (!mass.isOpen(add(p, w, -0.15)) || holding.some((prop) => reaches(prop, p) < HOLDS_M)) break;
      }
      // The wall stands somewhere in the last step.
      span += s - 0.05;
      if (span >= least) break;
    }
    least = Math.min(least, span);
  }
  return least;
}

/** How safely a bed lies over a gap (docs/03 §5.1). */
export const safetyOf = (thickM: number, strength: number, spanM: number) => (2 * thickM * strength) / (WEIGHT * spanM * spanM);
export function safetyAt(mass: RockMass, props: Iterable<PropSpec>, block: Block, at: Vec3): number {
  const { layer, wet01, bedM, frame } = block.cell;
  return safetyOf(bedM, layer.roof * (wet01 > 0.3 ? SOAKED : 1) * heated(block.heat01), spanAt(mass, props, at, frame.w));
}

export interface Roof {
  props: Map<number, Prop>;
  hanging: ReadonlyMap<number, Hanging>;
  setProp(spec: PropSpec, seq?: number): void;
  knock(id: number, seq?: number): void;
  step(): void;
  /** Nobody is there for hours: what is due falls. */
  advance(hours: number): void;
  save(): SavedRoof;
}
export interface SavedRoof { props: Prop[]; hanging: [id: number, cell: number, warnedS: number, fallsInS: number | null][]; clockS: number }

export function createRoof(world: World, saved?: SavedRoof): Roof {
  const { mass } = world;
  const props = new Map<number, Prop>((saved?.props ?? mass.hill.props.map((prop) => ({ ...prop, load01: 0, strainedS: 0 }))).map((prop) => [prop.id, { ...prop }]));
  const hanging = new Map<number, Hanging>();
  let clockS = saved?.clockS ?? 0;

  /** Looks at one block again. */
  const look = (block: Block) => {
    const at = underside(mass, block), was = hanging.get(block.id);
    const safety = at ? safetyAt(mass, props.values(), block, at) : Infinity;
    if (!at || safety >= TRICKLES) hanging.delete(block.id);
    else hanging.set(block.id, { block, at, safety, warnedS: was?.warnedS ?? 0, fallsInS: safety < 1 ? was?.fallsInS ?? null : null });
  };
  const standing = (block: Block) => mass.blocks(block.cell).find((one) => one.id === block.id);
  /** Looks at every roof within reach of these places. */
  const lookRound = (places: readonly Vec3[], farM: number) => {
    const seen = new Set<number>();
    for (const [id, { block }] of hanging) if (!standing(block)) hanging.delete(id);
    for (const p of places) {
      const at = (v: number) => Math.floor(v / ROCK.chunkM);
      for (let x = at(p[0] - farM); x <= at(p[0] + farM); x++) for (let y = at(p[1] - 1); y <= at(p[1] + 3); y++) for (let z = at(p[2] - farM); z <= at(p[2] + farM); z++) {
        for (const cell of mass.shown(chunkKey(x, y, z))) for (const block of mass.blocks(cell)) {
          const { centre } = block.solid;
          if (seen.has(block.id) || Math.abs(centre[0] - p[0]) > farM || Math.abs(centre[2] - p[2]) > farM || centre[1] < p[1] - 1 || centre[1] > p[1] + 3.5) continue;
          seen.add(block.id);
          look(block);
        }
      }
    }
    for (const prop of props.values()) if (places.some((p) => distance(p, prop.at) < farM + 3)) prop.load01 = loadOn(prop);
  };
  /** What a prop carries of what it can: the loosened rock over the ground it holds. */
  const loadOn = (prop: Prop): number => {
    const top = add(prop.at, [0, prop.heightM, 0]);
    const block = [0.06, 0.15, 0.3].map((up) => mass.blockAt(add(top, [0, up, 0]))).find((one) => one);
    if (!block || prop.tight01 < TIGHT) return 0;
    const others = [...props.values()].filter((one) => one !== prop);
    const gap = Math.min(4, spanAt(mass, others, add(top, [0, 0.02, 0]), block.cell.frame.w));
    const without = safetyAt(mass, others, block, add(top, [0, 0.02, 0]));
    const loose = clamp01((TRICKLES + 0.3 - without) / 0.8);
    const weighs = WEIGHT * gap * Math.max(gap, prop.widthM) * 0.5 * Math.min(1.5, gap / 2) * loose;
    const wood = WOODS[prop.wood] ?? WOODS.larch!;
    const bears = POST_PA * wood.strength * prop.thicknessM ** 2 * Math.min(1, 2 / prop.heightM) * (1 - 0.15 * clamp01(prop.moisture01)) * (prop.kind === 'set' ? 2 : 1);
    return 0.08 * prop.tight01 + weighs / bears;
  };

  /** All that goes with one block: its neighbours in the bed that cannot stand either. */
  const slab = (from: Hanging): Hanging[] => {
    const out = [from];
    const had = new Set([from.block.id]);
    for (const one of out) for (const { other } of mass.touch(one.block).contacts) {
      const next = other && hanging.get(other.id);
      if (!next || had.has(next.block.id) || next.safety >= 1 || next.block.cell.bed !== from.block.cell.bed) continue;
      had.add(next.block.id);
      out.push(next);
    }
    return out;
  };
  const crack = (group: readonly Hanging[]) => {
    for (const one of group) one.fallsInS = LAST_CRACK_S;
    world.tell({ type: 'roof', at: group[0]!.at, level: 3, safety: group[0]!.safety });
  };
  const fall = (group: readonly Hanging[]) => {
    const { at: feet } = world.player;
    const under = (one: Hanging) => {
      const { min, max } = one.block.solid;
      return feet[0] > min[0] - 0.25 && feet[0] < max[0] + 0.25 && feet[2] > min[2] - 0.25 && feet[2] < max[2] + 0.25 && feet[1] < one.at[1] && one.at[1] - feet[1] < 4;
    };
    const hitPlayer = group.some(under);
    const massKg = group.reduce((sum, one) => sum + massOf(one.block), 0);
    for (const { block, at } of group) {
      hanging.delete(block.id);
      const now = standing(block);
      if (!now) continue;
      if (hitPlayer) {
        // What buries somebody lands broken, so that it can be cleared by hand (§5.3).
        mass.replace(now, []);
        for (const [id, hole] of world.holes) if (hole.body === null && !mass.blockAt(add(hole.at, hole.dir, 0.012))) world.holes.delete(id);
        world.bodies.pour(kgOf(now.solid.volume, now.cell), at);
        world.opened.push(at);
        unsettle(world, now.solid.min, now.solid.max);
      } else free(world, now, { dir: [0, -1, 0] }, undefined, 0.5);
    }
    world.tell({ type: 'fell', at: group[0]!.at, massKg, hitPlayer });
  };

  const weakest = (which: Iterable<Hanging>) => [...which].reduce<Hanging | null>((a, b) => (!a || b.safety < a.safety ? b : a), null);
  const roof: Roof = {
    props, hanging,
    setProp(spec, seq) {
      let gap = 0.05;
      while (gap < 5 && mass.isOpen(add(spec.at, [0, gap, 0]))) gap += 0.05;
      if (gap > 4.9 || gap - spec.heightM > 0.25) return world.tell({ type: 'refused', why: 'It does not reach the roof.', ...bySeq(seq) });
      if (spec.heightM - gap > 0.25) return world.tell({ type: 'refused', why: 'It is too long to stand here.', ...bySeq(seq) });
      props.set(spec.id, { ...spec, load01: 0, strainedS: 0 });
      lookRound([spec.at], 4);
    },
    knock(id, seq) {
      const prop = props.get(id);
      if (!prop) return world.tell({ type: 'refused', why: 'There is no prop there.', ...bySeq(seq) });
      const stood = new Set([...hanging].filter(([, one]) => one.safety < 1).map(([block]) => block));
      props.delete(id);
      lookRound([prop.at], 4);
      // The one exception to the warning: the player took away what held it.
      const due = weakest([...hanging.values()].filter((one) => one.safety < 1 && !stood.has(one.block.id)));
      if (due) crack(slab(due));
    },
    step() {
      clockS += ROCK.dt;
      if (world.opened.length) lookRound(world.opened.splice(0), 3);
      if (hanging.size) {
        const near = [...hanging.values()].filter((one) => distance(one.at, world.player.at) < HEARS_M);
        for (const one of near) one.warnedS += ROCK.dt;
        const falling = near.concat([...hanging.values()].filter((one) => one.fallsInS !== null && !near.includes(one))).filter((one) => one.fallsInS !== null);
        for (const one of falling) one.fallsInS! -= ROCK.dt;
        const due = falling.filter((one) => one.fallsInS! <= 0);
        if (due.length) fall(due);
        const ripe = weakest(near.filter((one) => hanging.has(one.block.id) && one.safety < 1 && one.fallsInS === null && one.warnedS >= WARNS_S));
        if (ripe) crack(slab(ripe));
        const worst = weakest(near.filter((one) => hanging.has(one.block.id) && one.fallsInS === null));
        if (worst && Math.floor(clockS / EVERY_S) !== Math.floor((clockS - ROCK.dt) / EVERY_S)) {
          const level = worst.safety < 1 && worst.warnedS < WARNS_S / 2 ? 1 : worst.safety < CRACKS ? 2 : 1;
          world.tell({ type: 'roof', at: worst.at, level, safety: worst.safety });
        }
      }
      for (const prop of props.values()) {
        if (prop.load01 < 0.75) {
          prop.strainedS = 0;
          continue;
        }
        const { warnS } = WOODS[prop.wood] ?? WOODS.larch!;
        const before = prop.strainedS;
        prop.strainedS += ROCK.dt;
        // Oak keeps quiet; larch talks.
        if (warnS > 0 && Math.floor(prop.strainedS / 4) !== Math.floor(before / 4)) world.tell({ type: 'propCreaks', id: prop.id, load01: Math.min(1, prop.load01) });
        if (prop.load01 < 1 || prop.strainedS < warnS) continue;
        props.delete(prop.id);
        world.tell({ type: 'propBroke', id: prop.id });
        lookRound([prop.at], 4);
      }
    },
    advance(hours) {
      if (hours < 0.5) return;
      for (let i = 0; i < 40; i++) {
        if (world.opened.length) lookRound(world.opened.splice(0), 3);
        const due = weakest([...hanging.values()].filter((one) => one.safety < 1));
        if (!due) break;
        fall(slab(due));
      }
    },
    save: () => ({
      props: [...props.values()].map((prop) => ({ ...prop })), clockS,
      hanging: [...hanging.values()].map(({ block, warnedS, fallsInS }) => [block.id, block.cell.key, warnedS, fallsInS]),
    }),
  };
  for (const [id, cell, warnedS, fallsInS] of saved?.hanging ?? []) {
    const block = mass.blocks(mass.cells.at(cell)!).find((one) => one.id === id), at = block && underside(mass, block);
    if (block && at) hanging.set(id, { block, at, safety: safetyAt(mass, props.values(), block, at), warnedS, fallsInS });
  }
  if (!saved) for (const prop of props.values()) prop.load01 = loadOn(prop);
  return roof;
}
