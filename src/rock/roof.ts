/**
 * The roof (docs/03 §5): the lowest bed over an opening is a beam, and what is too wide for it comes down. It is looked at
 * again when something changed, it warns for as long as the game promises, and it stops falling at a natural arch.
 */
import { ROCK, type PropSpec, type Vec3 } from '../contracts/rock';
import { BODY } from '../contracts/place';
import { WOODS } from '../contracts/stuff';
import { chunkKey, massOf, type Block } from './mass';
import { createSpace } from './space';
import { safetyAt, spanAt, TIGHT, underside, WEIGHT } from './span';
import { add, clamp01, distance } from './vec';
import { bury, bySeq, free, tryUnsure, type World } from './world';

/** Safety at which a roof begins to trickle, and to crack. */
export const TRICKLES = 1.5, CRACKS = 1.2;
/** Seconds of warning promised before a fall, and between the last crack and the fall. */
export const WARNS_S = 20, LAST_CRACK_S = 1.5;
/** A roof warns this often (s), and only while the player is near enough to notice (m). Two do not speak at once (s). */
const EVERY_S = 3, HEARS_M = 10, APART_S = 1;
/** A change is felt this far off, and the loss or the setting of a prop this far (m). */
const FELT_M = 3, PROP_FELT_M = 4;
/** Blocks looked at again in one tick, and props weighed. A warning lasts many seconds, so a few ticks do not matter. */
const LOOKS = 20, WEIGHS = 1;
/** What falls from lower than this share of the player's height lands on the boots. */
const HEAD_01 = 0.6;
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
  /** Only earth, or too low for anybody to be under it: it comes down when its span is too wide, but it is no roof and says nothing. */
  clod: boolean;
  /** Seconds the player has been told of it, and since the last time. Null: never. */
  warnedS: number;
  toldS: number | null;
  /** Seconds until it falls, once the last crack has gone. */
  fallsInS: number | null;
}
/** Roof that hangs together, by block id: it is told of as one, and what of it is due comes down as one. */
type Stretch = readonly Hanging[];

export interface Roof {
  props: Map<number, Prop>;
  hanging: ReadonlyMap<number, Hanging>;
  setProp(spec: PropSpec, seq?: number): void;
  knock(id: number, seq?: number): void;
  step(): void;
  /** Nobody is there for hours: what is due falls, and lies still when somebody comes back. */
  advance(hours: number): void;
  /** Where grit trickles within sight: each stretch has its share of the places, and those nearest to the player come first. */
  dust(atMost: number, farM: number): Hanging[];
  save(): SavedRoof;
}
export interface SavedRoof {
  props: Prop[];
  hanging: (Omit<Hanging, 'block'> & { id: number; cell: number })[];
  /** Blocks and props still to be looked at, in order. */
  looks: [id: number, cell: number][];
  weighs: number[];
  silentS: number;
}

const weaker = (a: Hanging, b: Hanging) => a.safety - b.safety || a.block.id - b.block.id;
const weakest = (which: Iterable<Hanging>) => [...which].sort(weaker)[0] ?? null;

export function createRoof(world: World, saved?: SavedRoof): Roof {
  const { mass } = world, space = createSpace(mass);
  const props = new Map<number, Prop>((saved?.props ?? mass.hill.props.map((prop) => ({ ...prop, load01: 0, strainedS: 0 }))).map((prop) => [prop.id, { ...prop }]));
  const hanging = new Map<number, Hanging>();
  const looks = new Map<number, number>(saved?.looks), weighs = new Set<number>(saved?.weighs);
  /** Since the last warning. */
  let silentS = saved?.silentS ?? EVERY_S;
  /** What hangs together, until something else hangs. */
  let stretches: Stretch[] | null = null;

  const standing = (id: number, cell: number) => mass.blocks(mass.cells.at(cell)!).find((one) => one.id === id);
  const isClod = (block: Block, at: Vec3): boolean => {
    if (block.cell.layer.soft) return true;
    for (let down = 0.15; down < BODY.crouchedM; down += ROCK.openCellM) if (!mass.isOpen(add(at, [0, -down, 0]))) return true;
    return false;
  };

  // ---- looking at it

  /** Looks at one block again. */
  const look = (block: Block) => {
    const at = underside(mass, block), was = hanging.get(block.id);
    const safety = at ? safetyAt(mass, props.values(), block, at) : Infinity;
    if (!was && safety >= TRICKLES) return;
    stretches = null;
    if (!at || safety >= TRICKLES) hanging.delete(block.id);
    else hanging.set(block.id, { block, at, safety, clod: isClod(block, at), warnedS: was?.warnedS ?? 0, toldS: was?.toldS ?? null, fallsInS: safety < 1 ? was?.fallsInS ?? null : null });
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
  /** Every block and prop that a change at these places could matter to, the nearest first. */
  const round = (places: readonly Vec3[], farM: number): { blocks: Block[]; props: Prop[] } => {
    const chunks = new Set<number>(), found = new Map<number, { block: Block; far: number }>();
    const at = (v: number) => Math.floor(v / ROCK.chunkM);
    for (const p of places) for (let x = at(p[0] - farM); x <= at(p[0] + farM); x++) for (let y = at(p[1] - 1); y <= at(p[1] + 3); y++) for (let z = at(p[2] - farM); z <= at(p[2] + farM); z++) chunks.add(chunkKey(x, y, z));
    for (const key of chunks) for (const cell of mass.shown(key)) for (const block of mass.blocks(cell)) {
      if (found.has(block.id)) continue;
      const { centre } = block.solid;
      let far = Infinity;
      for (const p of places) if (Math.abs(centre[0] - p[0]) <= farM && Math.abs(centre[2] - p[2]) <= farM && centre[1] >= p[1] - 1 && centre[1] <= p[1] + 3.5) far = Math.min(far, distance(centre, p));
      if (far < Infinity) found.set(block.id, { block, far });
    }
    return {
      blocks: [...found.values()].sort((a, b) => a.far - b.far || a.block.id - b.block.id).map(({ block }) => block),
      props: [...props.values()].filter((prop) => places.some((p) => distance(p, prop.at) < farM + 3)),
    };
  };
  /** What hangs is what stands: blocks that have gone hang no more, and a cut one is another. */
  const tidy = () => {
    for (const one of hanging.values()) {
      const now = standing(one.block.id, one.block.cell.key);
      if (now === one.block) continue;
      stretches = null;
      if (now) one.block = now;
      else hanging.delete(one.block.id);
    }
  };
  const lookRound = (places: readonly Vec3[], farM: number) => {
    tidy();
    const near = round(places, farM);
    near.blocks.forEach(look);
    for (const prop of near.props) prop.load01 = loadOn(prop);
  };
  /** Takes in where the space has opened, and looks at as much of what waits as this allows. */
  const catchUp = (atMost: number, props_: number) => {
    if (world.opened.length) {
      tidy();
      const near = round(world.opened.splice(0), FELT_M);
      for (const { id, cell } of near.blocks) if (!looks.has(id)) looks.set(id, cell.key);
      for (const { id } of near.props) weighs.add(id);
    }
    for (const [id, cell] of looks) {
      if (atMost-- <= 0) break;
      looks.delete(id);
      const block = standing(id, cell);
      if (block) look(block);
    }
    for (const id of weighs) {
      if (props_-- <= 0) break;
      weighs.delete(id);
      const prop = props.get(id);
      if (prop) prop.load01 = loadOn(prop);
    }
  };

  // ---- what hangs together

  const alike = (a: Hanging, b: Hanging) => a.clod === b.clod && (a.safety < 1) === (b.safety < 1) && (a.fallsInS === null) === (b.fallsInS === null);
  const stretchOf = (from: Hanging): Stretch => {
    const out = [from], had = new Set(out);
    for (const one of out) for (const { other } of mass.touch(one.block).contacts) {
      const next = other && hanging.get(other.id);
      if (!next || had.has(next) || !alike(next, from)) continue;
      had.add(next);
      out.push(next);
    }
    return out.sort((a, b) => a.block.id - b.block.id);
  };
  const allStretches = (): Stretch[] => {
    if (stretches) return stretches;
    stretches = [];
    const had = new Set<Hanging>();
    for (const one of [...hanging.values()].sort((a, b) => a.block.id - b.block.id)) if (!had.has(one)) {
      const stretch = stretchOf(one);
      stretch.forEach((each) => had.add(each));
      stretches.push(stretch);
    }
    return stretches;
  };
  /** Whether a roof hangs in the space the player is in, or in one that is open to the day while they are outside. */
  const reached = (): ((one: Hanging) => boolean) => {
    const { at, heightM } = world.player;
    const joined = space.joined([0.2, 0.7, heightM - 0.2].map((up) => add(at, [0, up, 0]))) ?? space.joined(mass.hill.mouths.map(({ min, max }) => [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]));
    return (one) => joined !== null && joined(add(one.at, [0, -0.15, 0]));
  };
  const farOff = (one: Hanging) => distance(one.at, world.player.at);
  const nearestOf = (stretch: Stretch) => stretch.reduce((a, b) => (farOff(b) < farOff(a) ? b : a));

  // ---- what it says, and what it does

  const say = (stretch: Stretch, level: 1 | 2 | 3) => {
    // Where it hangs nearest to the player: that is what matters to them.
    world.tell({ type: 'roof', at: nearestOf(stretch).at, level, safety: weakest(stretch)!.safety });
    silentS = 0;
    for (const one of stretch) one.toldS = 0;
  };
  const crack = (stretch: Stretch) => {
    say(stretch, 3);
    for (const one of stretch) one.fallsInS = LAST_CRACK_S;
    stretches = null;
  };
  /** It comes down. `there`: somebody could be under it. */
  const fall = (what: Iterable<Hanging>, there: boolean) => {
    const { at: feet, heightM } = world.player;
    const overHead = ({ block, at, clod }: Hanging) => {
      const { min, max } = block.solid, above = at[1] - feet[1];
      return !clod && feet[0] > min[0] - 0.25 && feet[0] < max[0] + 0.25 && feet[2] > min[2] - 0.25 && feet[2] < max[2] + 0.25 && above > HEAD_01 * heightM && above < 4;
    };
    // Block after block by their numbers: what comes of it does not depend on what was dug first.
    const falling = [...what].sort((a, b) => a.block.id - b.block.id), roofs = falling.filter((one) => !one.clod);
    const onPlayer = there ? falling.filter(overHead) : [], hitPlayer = onPlayer.length > 0;
    const massKg = roofs.reduce((sum, one) => sum + massOf(one.block), 0);
    stretches = null;
    for (const { block, at, clod } of falling) {
      hanging.delete(block.id);
      const now = standing(block.id, block.cell.key);
      // What buries somebody lands broken, so that it can be cleared by hand (§5.3).
      if (now && hitPlayer && !clod) bury(world, now, at);
      else if (now) free(world, now, { dir: [0, -1, 0] }, undefined, 0.5);
    }
    if (roofs.length) world.tell({ type: 'fell', at: (onPlayer[0] ?? roofs[0]!).at, massKg, hitPlayer });
  };
  const breaks = (prop: Prop) => {
    props.delete(prop.id);
    world.tell({ type: 'propBroke', id: prop.id });
    lookRound([prop.at], PROP_FELT_M);
  };

  /** Each stretch in the player's space is told in turn, and its seconds count only while it is. */
  const warn = () => {
    const here = reached(), heard = allStretches().filter((stretch) => !stretch[0]!.clod && stretch[0]!.fallsInS === null && stretch.some((one) => farOff(one) < HEARS_M && here(one)));
    for (const stretch of heard) for (const one of stretch) if (one.toldS !== null) {
      one.toldS += ROCK.dt;
      if (one.toldS <= EVERY_S + ROCK.dt) one.warnedS += ROCK.dt;
    }
    const waiting = heard.map((stretch) => {
      const told = stretch.flatMap((one) => (one.toldS === null ? [] : [one.toldS]));
      return { stretch, weak: weakest(stretch)!, warnedS: Math.max(...stretch.map((one) => one.warnedS)), toldS: told.length ? Math.min(...told) : Infinity };
    }).sort((a, b) => weaker(a.weak, b.weak));
    const ripe = waiting.find(({ weak, warnedS }) => weak.safety < 1 && warnedS >= WARNS_S);
    if (ripe) return crack(ripe.stretch);
    silentS = Math.min(EVERY_S, silentS + ROCK.dt);
    // A roof that will fall goes before one that only trickles, and then the one that has waited longest.
    const due = waiting.filter(({ weak, toldS }) => toldS >= EVERY_S - 1e-6 && silentS >= (weak.safety < 1 ? APART_S : EVERY_S) - 1e-6);
    const next = due.reduce<(typeof due)[number] | null>((a, b) => (!a || (a.weak.safety < 1 === b.weak.safety < 1 && b.toldS > a.toldS) ? b : a), null);
    if (next) say(next.stretch, next.weak.safety >= CRACKS || (next.weak.safety < 1 && next.warnedS < WARNS_S / 2) ? 1 : 2);
  };

  const roof: Roof = {
    props, hanging,
    setProp(spec, seq) {
      let gap = 0.05;
      while (gap < 5 && mass.isOpen(add(spec.at, [0, gap, 0]))) gap += 0.05;
      if (gap > 4.9 || gap - spec.heightM > 0.25) return world.tell({ type: 'refused', why: 'It does not reach the roof.', ...bySeq(seq) });
      if (spec.heightM - gap > 0.25) return world.tell({ type: 'refused', why: 'It is too long to stand here.', ...bySeq(seq) });
      props.set(spec.id, { ...spec, load01: 0, strainedS: 0 });
      lookRound([spec.at], PROP_FELT_M);
    },
    knock(id, seq) {
      const prop = props.get(id);
      if (!prop) return world.tell({ type: 'refused', why: 'There is no prop there.', ...bySeq(seq) });
      catchUp(Infinity, Infinity);
      const stood = new Set([...hanging].filter(([, one]) => one.safety < 1).map(([block]) => block));
      props.delete(id);
      const { load01: _load, strainedS: _strained, ...spec } = prop;
      world.tell({ type: 'propOut', prop: spec, ...bySeq(seq) });
      lookRound([prop.at], PROP_FELT_M);
      // The one exception to the warning: the player took away what held it.
      const due = weakest([...hanging.values()].filter((one) => !one.clod && one.safety < 1 && !stood.has(one.block.id)));
      if (due) crack(stretchOf(due).filter((one) => !stood.has(one.block.id)));
    },
    step() {
      catchUp(LOOKS, WEIGHS);
      if (hanging.size) {
        const clods = [...hanging.values()].filter((one) => one.clod && one.safety < 1);
        if (clods.length) {
          const here = reached(), due = weakest(clods.filter((one) => farOff(one) < HEARS_M && here(one)));
          if (due) fall(stretchOf(due), true);
        }
        const falling = [...hanging.values()].filter((one) => one.fallsInS !== null);
        for (const one of falling) one.fallsInS! -= ROCK.dt;
        const due = falling.filter((one) => one.fallsInS! <= 0);
        if (due.length) fall(due, true);
        warn();
      }
      for (const prop of [...props.values()]) {
        if (prop.load01 < 0.75) {
          prop.strainedS = 0;
          continue;
        }
        const { warnS } = WOODS[prop.wood] ?? WOODS.larch!;
        const before = prop.strainedS;
        prop.strainedS += ROCK.dt;
        // Oak keeps quiet; larch talks.
        if (warnS > 0 && Math.floor(prop.strainedS / 4) !== Math.floor(before / 4)) world.tell({ type: 'propCreaks', id: prop.id, load01: Math.min(1, prop.load01) });
        if (prop.load01 >= 1 && prop.strainedS >= warnS) breaks(prop);
      }
    },
    advance(hours) {
      if (hours < 0.5) return;
      for (;;) {
        tryUnsure(world);
        catchUp(Infinity, Infinity);
        // No prop talks all night.
        const spent = [...props.values()].find((prop) => prop.load01 >= 1);
        if (spent) {
          breaks(spent);
          continue;
        }
        const here = reached(), due = allStretches().filter((stretch) => stretch.some((one) => one.safety < 1 && here(one)));
        if (!due.length) break;
        fall(due.flat(), false);
      }
      world.bodies.settle();
    },
    dust(atMost, farM) {
      const here = reached(), out: Hanging[] = [];
      const shares = allStretches().map((stretch) => stretch.filter((one) => !one.clod && farOff(one) < farM && here(one)).sort((a, b) => farOff(a) - farOff(b) || weaker(a, b)))
        .filter((one) => one.length).sort((a, b) => farOff(a[0]!) - farOff(b[0]!) || weaker(a[0]!, b[0]!));
      for (let turn = 0; out.length < atMost && shares.some((one) => turn < one.length); turn++) for (const one of shares) if (turn < one.length && out.length < atMost) out.push(one[turn]!);
      return out;
    },
    save: () => ({
      props: [...props.values()].map((prop) => ({ ...prop })), looks: [...looks], weighs: [...weighs], silentS,
      hanging: [...hanging.values()].sort((a, b) => a.block.id - b.block.id).map(({ block, ...one }) => ({ ...one, id: block.id, cell: block.cell.key })),
    }),
  };
  for (const { id, cell, ...one } of saved?.hanging ?? []) {
    const block = standing(id, cell);
    if (block) hanging.set(id, { ...one, block });
  }
  if (!saved) for (const prop of props.values()) prop.load01 = loadOn(prop);
  return roof;
}
