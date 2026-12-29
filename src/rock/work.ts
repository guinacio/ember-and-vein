/** Tools on rock (docs/03 §4): the pick and the sledge, the drill, the wedges and the bar. */
import type { PlaneKind, RockCommand, Vec3 } from '../contracts/rock';
import { kgOfBody, type Body } from './bodies';
import { biteOf, breakingJ, givesRad, keen, NO_WEAR, pastJ, wearOf } from './edge';
import { heated, wayOut, comes } from './hold';
import { massOf, type Block } from './mass';
import { MAX_FACES, planeTaking, reach, sectionArea, middleOf, type Plane } from './solid';
import { add, clamp, clamp01, cross, distance, dot, length, scale, sub, turned, unit } from './vec';
import { bySeq, chip, crushed, free, holeInWorld, holesIn, isBuildingStone, keepHoles, loseHoles, rockOf, split, struck, tryFree, unsettle, type Hole, type World } from './world';

type Command<T extends RockCommand['type']> = Extract<RockCommand, { type: T }>;

/** A bond gives over about this distance, so a crack costs its bond, times its area, times this (m). */
const GIVE_M = 0.0015;
/** The pick opens cracks whose trace is this near (m), and this deep. */
const TRACE_M = 0.09, REACH_M = 0.12;
/** Share of a blow that jars all the cracks of the block. A small piece is soon shaken off; a big one hardly feels it. */
const JARS = 0.16;
/**
 * The strongest bond a full blow of a sharp pick can start a crack in (Pa). A dull edge or a light blow starts less. Under the
 * bond of sound beds, so that clay and open cracks give to the pick and the way to the ironstone needs the drill.
 */
const STARTS_PA = 7.5e5, FULL_J = 90;
/** A blow pulls as well as cuts, over about this way (m). Earth tears first, over the width of the pick (m²). */
const PULL_M = 0.012, TORN_M2 = 0.02;
const EDGE_GAIN = 25, NEAR_EDGE_M = 0.05;
const CHIP_M3 = 2.5e-4;
/** A person lifts pieces up to this (kg). */
export const HAND_KG = 25;

const crackJ = (bond: number, area: number, heat01: number) => Math.max(0.01, bond * heated(heat01) * area * GIVE_M);

interface Crack { plane: number; open01: number; bond: number; area: number }
/** The planes of a standing block that touch other blocks. */
function cracksOf(world: World, block: Block): Crack[] {
  const out = new Map<number, Crack>();
  for (const one of world.mass.touch(block).contacts) {
    if (!one.other) continue;
    const { plane } = one.face, sum = out.get(plane) ?? { plane, open01: 0, bond: 0, area: 0 };
    const area = sum.area + one.area;
    out.set(plane, { plane, open01: (sum.open01 * sum.area + world.mass.opened(block, one) * one.area) / area, bond: Math.max(sum.bond, one.bond), area });
  }
  return [...out.values()];
}
/** The crack nearest to a point on one of the block's faces: a plane that meets the face there. */
function crackAt(world: World, block: Block, face: number, at: Vec3): (Crack & { far: number }) | null {
  let best: (Crack & { far: number }) | null = null;
  for (const one of cracksOf(world, block)) {
    if (one.plane === block.solid.faces[face]!.plane) continue;
    const { n, d } = block.planes[one.plane]!, far = Math.abs(d - dot(n, at));
    if (far < TRACE_M && (!best || far < best.far - 1e-9)) best = { ...one, far };
  }
  return best;
}
export function blow(world: World, { at, dir, energyJ, edge }: Command<'blow'>, seq?: number): void {
  const by = bySeq(seq);
  const hit = struck(world, at, dir);
  if (!hit) return world.tell({ type: 'refused', why: 'There is no rock there.', ...by });
  if (hit.body) return beat(world, hit.body, at, energyJ, edge, seq);
  const { block } = hit, { layer } = block.cell, face = block.solid.faces[hit.face]!;
  const sharp = keen(edge);
  const starts = (bond: number) => bond * heated(block.heat01) < STARTS_PA * (energyJ / FULL_J) * sharp;
  const crack = crackAt(world, block, hit.face, at);
  let into = 0;
  if (crack && starts(crack.bond)) {
    const [min, max] = reach(block.solid, face.n);
    const cap = REACH_M / Math.max(REACH_M, max - min), now = crack.open01;
    into = 1 - crack.far / TRACE_M;
    const gain = (energyJ * into * 0.5 * sharp) / crackJ(crack.bond, crack.area, block.heat01);
    world.mass.open(block, crack.plane, Math.max(now, Math.min(cap, now + gain)));
  }
  // Struck off its cracks, only those that have begun to open work on.
  const cracks = cracksOf(world, block).filter((one) => one.open01 < 1 && starts(one.bond) && (into > 0 || one.open01 > 0));
  const allJ = cracks.reduce((sum, one) => sum + crackJ(one.bond, one.area, block.heat01), 0);
  for (const one of cracks) world.mass.open(block, one.plane, one.open01 + (energyJ * JARS * sharp) / allJ);
  // Beside a free edge the rock spalls off; in the middle of a face it only crumbles under the point.
  const { bare } = world.mass.touch(block);
  const edgeM = block.solid.faces.reduce((near, one, i) => (i === hit.face || bare[i]! < 1e-3 || dot(one.n, face.n) > 0.95 ? near : Math.min(near, dot(one.n, one.loop[0]!) - dot(one.n, at))), Infinity);
  const spalls = layer.soft || edgeM < NEAR_EDGE_M;
  const bite = biteOf(edge, energyJ * (1 - 0.5 * into), layer, block.heat01) * (spalls && !layer.soft ? EDGE_GAIN : 1);
  const solidHit = 1 - 0.7 * into;
  const bounced = into === 0 && bite < 4e-6;
  block.owedM3 += bite;
  world.mass.keep(block);
  const wear = wearOf(edge, energyJ, layer, solidHit, world.lot());
  const sparks01 = clamp01(layer.quartz01 * solidHit * (energyJ / FULL_J) * 1.5 + (bounced ? 0.15 : 0));
  let kg: Record<string, number> = {};
  let left: Block | null = block;
  if (block.owedM3 > CHIP_M3) {
    kg = chip(world, block, null, chipPlane(block, hit.face, at), add(at, face.n, 0.15), seq);
    left = world.mass.blocks(block.cell).find((one) => one.id === block.id) ?? null;
  }
  world.tell({ type: 'chipped', at, kg, wear, bounced, sparks01, ...by });
  if (left) {
    const pullN = Math.min(energyJ / PULL_M, layer.tensile * TORN_M2) * (0.5 + 0.5 * into);
    const way = wayOut(world.mass, left, scale(face.n, pullN));
    if (way && comes(way)) free(world, left, way, seq);
    else unsettle(world, left.solid.min, left.solid.max);
  }
}

/** The cut that takes the owed volume off a block where it was hit: a corner if it was hit near one, else a skin of the face. */
function chipPlane(block: Block, face: number, at: Vec3): Plane {
  const { n, loop } = block.solid.faces[face]!;
  const off = sub(at, middleOf(loop));
  const r = Math.max(...loop.map((p) => distance(p, middleOf(loop))));
  const full = block.solid.faces.length >= MAX_FACES - 1;
  const lean = full ? 0 : block.cell.layer.soft ? 0.25 : 1.1;
  const out = unit(add(n, sub(off, scale(n, dot(off, n))), lean / r));
  const volume = Math.min(block.owedM3, block.solid.volume * 0.9);
  return { n: out, d: planeTaking(block.solid, out, volume), kind: 'broken', bond: block.cell.layer.tensile };
}

/** Blows on a loose block: with enough of them it breaks in half across its longest side. */
function beat(world: World, body: Body, at: Vec3, energyJ: number, edge: Command<'blow'>['edge'], seq?: number): void {
  const by = bySeq(seq);
  const block = body.block!, { layer, frame } = block.cell;
  const wear = wearOf(edge, energyJ, layer, 0.6, world.lot());
  // A wide round face shakes the whole block; a point only pricks it.
  body.beatenJ += energyJ * (edge.radiusM > 0.004 ? 0.75 : 0.35);
  const spans = [frame.w, frame.v, frame.u].map((axis) => ({ axis, span: reach(block.solid, axis) }));
  const { axis } = spans.reduce((a, b) => (b.span[1] - b.span[0] > a.span[1] - a.span[0] + 1e-9 ? b : a));
  const d = planeTaking(block.solid, axis, block.solid.volume / 2);
  // Bruised rock parts at half its strength, and hot rock at less.
  const needJ = 0.4 * crackJ(layer.tensile, sectionArea(block.solid, axis, d), block.heat01);
  const chipped = (kg: Record<string, number>) => world.tell({ type: 'chipped', at, kg, wear, bounced: false, sparks01: clamp01(layer.quartz01 * energyJ / FULL_J), ...by });
  if (body.beatenJ < needJ) return chipped({});
  if (massOf(block) <= HAND_KG) {
    // Small enough to carry already: another blow makes rubble of it, and dust of much of its ore.
    const holes = holesIn(world, block, body), kg = crushed(block.solid.volume, block);
    world.bodies.all.delete(body.id);
    const heap = world.bodies.pour(kg, body.at);
    unsettle(world, add(body.at, [1, 1, 1], -0.4), add(body.at, [1, 1, 1], 0.4));
    chipped(kg);
    return loseHoles(world, holes, heap.at, seq);
  }
  chipped({});
  world.tell({ type: 'split', at, normal: turned(body.turn, axis), plane: 'broken', beside: false, holes: [], clean: false, ...by });
  breakBody(world, body, { n: axis, d, kind: 'broken', bond: layer.tensile }, at, seq);
}

/** Breaks a loose block in two where it was struck. Pieces that are square and light enough are building stone. */
function breakBody(world: World, body: Body, plane: Plane, at: Vec3, seq?: number): Body[] {
  const block = body.block!;
  const parts = split(world, block, plane);
  loseHoles(world, holesIn(world, block, body), at, seq);
  const halves = world.bodies.halve(body, parts);
  for (const half of halves) {
    const stone = isBuildingStone(half.block!);
    if (stone) half.kg = { [stone]: kgOfBody(half) };
  }
  unsettle(world, add(body.at, [1, 1, 1], -0.5), add(body.at, [1, 1, 1], 0.5));
  return halves;
}

// ---- drilling

const DEEPEST_M = 0.4;
/** An eighth of a turn is right. Less and the bit falls back into its own slot. */
const TURN_RAD = Math.PI / 4, SLOT_RAD = 0.1;
/** Dry dust packs a hole over about this depth (m). */
const PACKS_M = 0.05;

export function drill(world: World, command: Command<'drill'>, seq?: number): void {
  const by = bySeq(seq);
  const { energyJ, edge, turnRad, wet } = command;
  let hole = command.hole === null ? undefined : world.holes.get(command.hole);
  if (command.hole !== null && !hole) return world.tell({ type: 'refused', why: 'The hole is gone.', ...by });
  if (!hole) {
    const hit = struck(world, command.at, command.dir);
    if (!hit) return world.tell({ type: 'refused', why: 'There is no rock there.', ...by });
    const { block, body } = hit, face = block.solid.faces[hit.face]!;
    if (dot(face.n, hit.dir) > -0.35) return world.tell({ type: 'refused', why: 'The drill glances off: hold it squarer to the face.', ...by });
    if (block.cell.layer.soft) return world.tell({ type: 'refused', why: 'This is only earth. A pick will do.', ...by });
    const bare = body ? null : world.mass.touch(block).bare;
    const breaksOut = block.solid.faces.some((one, i) => i !== hit.face && (!bare || bare[i]! > 1e-3) && dot(one.n, one.loop[0]!) - dot(one.n, hit.at) < 0.025);
    if (breaksOut) return world.tell({ type: 'refused', why: 'Too near the edge: it would only break away.', ...by });
    hole = { id: world.mass.newId(), body: body?.id ?? null, at: hit.at, dir: unit(hit.dir), depthM: 0, radiusM: edge.widthM / 2, dust01: 0, jammed: false, wedge: null };
  }
  const rock = rockOf(world, hole);
  if (!rock) return world.tell({ type: 'refused', why: 'The hole is gone.', ...by });
  if (hole.wedge) return world.tell({ type: 'refused', why: 'There is a wedge in that hole.', ...by });
  world.holes.set(hole.id, hole);
  const { layer } = rock.block.cell;
  const turn = Math.abs(turnRad) % Math.PI;
  const deep = hole.depthM > 0.012;
  hole.jammed = deep && Math.min(turn, Math.PI - turn) < SLOT_RAD * (hole.jammed ? 2.5 : 1);
  const turned01 = deep ? clamp(turn < TURN_RAD ? turn / (TURN_RAD * 0.6) : 1 - 0.35 * ((turn - TURN_RAD) / TURN_RAD), 0.25, 1) : 1;
  const area = Math.PI * Math.max(hole.radiusM, edge.widthM / 2) ** 2;
  const step = hole.jammed ? 0 : (biteOf(edge, energyJ, layer, rock.block.heat01) * world.drillGain * turned01 * (1 - 0.75 * hole.dust01)) / area;
  const stepM = Math.min(step, DEEPEST_M - hole.depthM);
  hole.depthM += stepM;
  hole.dust01 = clamp01(hole.dust01 + stepM / (wet ? PACKS_M * 5 : PACKS_M));
  const lot = world.lot();
  const wear = hole.jammed ? { ...NO_WEAR, bendRad: 0.002 * (energyJ / 45) * clamp01((300 - edge.hardnessHV) / 200) } : wearOf(edge, energyJ, layer, 1, lot, true);
  world.tell({
    type: 'drilled', hole: hole.id, ...holeInWorld(world, hole), depthM: hole.depthM, stepM, dust01: hole.dust01, jammed: hole.jammed,
    // It rises as the hole deepens, and is dull and low when the edge has gone.
    noteHz: hole.jammed ? 260 : (720 + 1700 * hole.depthM) * (0.55 + 0.45 * Math.min(1, keen(edge))), wear, ...by,
  });
}

export function clearHole(world: World, id: number, seq?: number): void {
  const hole = world.holes.get(id);
  if (!hole) return world.tell({ type: 'refused', why: 'The hole is gone.', ...bySeq(seq) });
  Object.assign(hole, { dust01: 0, jammed: false });
}

// ---- feathers and wedges

const HOLDS_M = 0.07;
/** Rock parts at about this share of strength times area, because a row of wedges starts the crack for it. */
const NOTCH = 0.35;
/** Load that a blow of one joule adds to a slack wedge (N). */
const TIGHTENS_N = 2200;
/** Holes this far apart can work on one line (m). */
const LINE_M = 1.1;

export function setWedge(world: World, { hole: id, edge }: Command<'setWedge'>, seq?: number): void {
  const hole = world.holes.get(id), by = bySeq(seq);
  if (!hole) return world.tell({ type: 'refused', why: 'The hole is gone.', ...by });
  if (hole.wedge) return world.tell({ type: 'refused', why: 'There is a wedge in it already.', ...by });
  if (hole.depthM < HOLDS_M) return world.tell({ type: 'refused', why: 'The hole is not deep enough to hold a wedge.', ...by });
  hole.wedge = { forceN: 0, load01: 0, bentRad: 0, edge };
}
export function pullWedge(world: World, id: number, seq?: number): void {
  const hole = world.holes.get(id);
  if (!hole?.wedge) return world.tell({ type: 'refused', why: 'There is no wedge in it.', ...bySeq(seq) });
  hole.wedge = null;
}

interface Line {
  holes: Hole[];
  /** Newtons that part it. */
  needN: number;
  plane: Plane;
  /** Cracks of standing blocks that open with it, or null if the block itself splits. */
  cracks: { block: Block; plane: number }[] | null;
}

/** The planes on which the wedges round this one could part the rock, the weakest of them. */
export function lineOf(world: World, hole: Hole): Line | null {
  const rock = rockOf(world, hole);
  if (!rock) return null;
  const { block, body } = rock;
  const { layer, frame } = block.cell;
  const fellows = [...world.holes.values()].filter((one) => one.wedge && one.body === hole.body && distance(one.at, hole.at) < LINE_M);
  const lines: Line[] = [];
  if (!body) for (const plane of new Set(world.mass.touch(block).contacts.filter((one) => one.other).map((one) => one.face.plane))) {
    const { n, d } = block.planes[plane]!;
    const on = fellows.filter((one) => Math.abs(dot(n, one.at) - d) < 0.05 && Math.abs(dot(n, one.dir)) < 0.35 && Math.abs(dot(n, add(one.at, one.dir, one.depthM)) - d) < 0.09);
    if (!on.includes(hole)) continue;
    // The same crack behind each block that a wedge of the line is in.
    const cracks = new Map<number, { block: Block; plane: number }>();
    let heldN = 0;
    for (const one of on) {
      const its = rockOf(world, one)?.block;
      if (!its || cracks.has(its.id)) continue;
      const same = its.planes.findIndex((p, i) => Math.abs(dot(p.n, n)) > 0.99 && Math.abs(p.d - Math.sign(dot(p.n, n)) * d) < 0.02 && its.solid.faces.some((face) => face.plane === i));
      if (same < 0) continue;
      cracks.set(its.id, { block: its, plane: same });
      for (const touch of world.mass.touch(its).contacts) if (touch.face.plane === same && touch.other) heldN += NOTCH * touch.bond * heated(its.heat01) * (1 - world.mass.opened(its, touch)) * touch.area;
    }
    // A crack that is open all through has nothing left to part.
    if (heldN > 0) lines.push({ holes: on, needN: 1500 + heldN, plane: block.planes[plane]!, cracks: [...cracks.values()] });
  }
  const own = fellows.filter((one) => rockOf(world, one)?.block === block);
  const families = [[frame.w, 'bed'], [frame.u, 'jointA'], [frame.v, 'jointB']] as const;
  const aim = unit(own.reduce<Vec3>((sum, one) => add(sum, one.dir), [0, 0, 0]));
  const middle = scale(own.reduce<Vec3>((sum, one) => add(sum, add(one.at, one.dir, one.depthM / 2)), [0, 0, 0]), 1 / own.length);
  const far = own.reduce((a, one) => (distance(one.at, hole.at) > distance(a.at, hole.at) ? one : a), hole);
  const across = cross(aim, unit(sub(far.at, hole.at)));
  const planes: { n: Vec3; kind: PlaneKind }[] = [];
  if (far !== hole && length(across) > 0.4) {
    const n = unit(across), like = families.find(([axis]) => Math.abs(dot(axis, n)) > 0.95);
    planes.push(like ? { n: like[0], kind: like[1] } : { n, kind: 'broken' });
  } else for (const [axis, kind] of families) if (Math.abs(dot(axis, aim)) < 0.45) planes.push({ n: axis, kind });
  for (const { n, kind } of planes) {
    const d = dot(n, middle);
    const strength = layer.tensile * heated(block.heat01) * (kind === 'broken' ? 1 : 0.5);
    lines.push({ holes: own, needN: NOTCH * strength * sectionArea(block.solid, n, d), plane: { n, d, kind, bond: layer.tensile }, cracks: null });
  }
  return lines.reduce<Line | null>((best, one) => (!best || one.needN < best.needN ? one : best), null);
}

/** What the wedges of a line do together: one far ahead of the rest counts for little more than they do. */
const together = (holes: readonly Hole[]): number => {
  const forces = holes.map((one) => one.wedge!.forceN), least = Math.min(...forces);
  return forces.reduce((sum, force) => sum + Math.min(force, 2.5 * least + 8000), 0);
};

export function tapWedge(world: World, { hole: id, energyJ }: Command<'tapWedge'>, seq?: number): void {
  const by = bySeq(seq);
  const hole = world.holes.get(id);
  if (!hole?.wedge) return world.tell({ type: 'refused', why: 'There is no wedge in it.', ...by });
  const { wedge } = hole, { edge } = wedge;
  const before = lineOf(world, hole);
  if (!before) return world.tell({ type: 'refused', why: 'The hole is gone.', ...by });
  const others = before.holes.filter((one) => one !== hole).map((one) => one.wedge!.forceN);
  const ahead = others.length > 0 && wedge.forceN > 25_000 && wedge.forceN > 2.2 * (others.reduce((a, b) => a + b) / others.length) + 8000;
  const lot = world.lot();
  // One far ahead carries the line alone, and bends or binds. One struck too hard gives, or breaks.
  const bendRad = givesRad(edge, ahead ? energyJ : pastJ(edge, energyJ));
  const wear = { ...wearOf(edge, energyJ * 0.3, rockOf(world, hole)!.block.cell.layer, 0.1, 1, true), bendRad };
  wedge.bentRad += bendRad;
  if (!ahead) {
    const most = 80_000 + 500_000 * hole.depthM;
    wedge.forceN += TIGHTENS_N * Math.sqrt(energyJ) * Math.max(0, 1 - wedge.forceN / most) * (1 - Math.min(0.8, wedge.bentRad * 2));
  }
  if (energyJ > breakingJ(edge) && lot < 0.35) {
    hole.wedge = null;
    return world.tell({ type: 'wedged', hole: id, load01: 0, noteHz: 180, wear: { ...wear, broke: 'body' }, stuck: false, ...by });
  }
  const force = together(before.holes), load01 = Math.min(1, force / before.needN);
  for (const one of before.holes) one.wedge!.load01 = load01;
  world.tell({ type: 'wedged', hole: id, load01, noteHz: ahead ? 340 : 480 + 760 * load01, wear, stuck: ahead, ...by });
  if (load01 >= 1) part(world, hole, before, seq);
}

/** Pushes on a piece freed by a split (N). */
const SPREAD_N = 6000;

function part(world: World, hole: Hole, { holes, plane, cracks }: Line, seq?: number): void {
  const by = bySeq(seq);
  const at = holeInWorld(world, hole).at;
  const ids = holes.map((one) => one.id);
  const rock = rockOf(world, hole)!;
  const normal = rock.body ? turned(rock.body.turn, plane.n) : plane.n;
  const clean = plane.kind !== 'broken';
  world.tell({ type: 'split', at, normal, plane: plane.kind, beside: clean && cracks === null, holes: ids, clean, ...by });
  if (cracks) {
    for (const one of ids) world.holes.delete(one);
    for (const one of cracks) world.mass.open(one.block, one.plane, 1);
    for (const one of cracks) if (world.mass.blocks(one.block.cell).includes(one.block)) {
      tryFree(world, one.block, scale(one.block.planes[one.plane]!.n, -SPREAD_N), seq);
      unsettle(world, one.block.solid.min, one.block.solid.max);
    }
    return;
  }
  // Across the grain the break wanders.
  const wander = clean ? 0 : 0.12;
  const n = unit(add(plane.n, [world.lot() - 0.5, world.lot() - 0.5, world.lot() - 0.5], wander));
  const middle = scale(holes.reduce<Vec3>((sum, one) => add(sum, add(one.at, one.dir, one.depthM / 2)), [0, 0, 0]), 1 / holes.length);
  const cutHere: Plane = { ...plane, n, d: dot(n, middle) };
  for (const one of ids) world.holes.delete(one);
  if (rock.body) return void breakBody(world, rock.body, cutHere, at, seq);
  const parts = split(world, rock.block, cutHere), others = holesIn(world, rock.block, null);
  world.mass.replace(rock.block, parts);
  keepHoles(world, others, parts, at, seq);
  parts.forEach((block, i) => {
    if (world.mass.blocks(block.cell).includes(block)) tryFree(world, block, scale(n, i ? SPREAD_N : -SPREAD_N), seq);
  });
  unsettle(world, rock.block.solid.min, rock.block.solid.max);
}

// ---- the bar

/** The foot of the bar is this far from where it bears (m). */
const FOOT_M = 0.03;
/** Work that a push does in a second, for each newton metre (J). */
const WORK_J = 0.11;
/** A crack must be this open to take the foot of a bar. */
const ENTERS_01 = 0.12;

export function pry(world: World, { at, dir, torqueNm }: Command<'pry'>, dtS: number, seq?: number): void {
  const by = bySeq(seq);
  const hit = struck(world, at, dir);
  if (!hit) return world.tell({ type: 'refused', why: 'The bar finds nothing to push on.', ...by });
  const forceN = torqueNm / FOOT_M;
  if (hit.body) {
    // A loose one is only levered along the floor.
    const { body } = hit;
    const along = unit([dir[0], 0, dir[2]]);
    if (forceN < 0.5 * 9.81 * kgOfBody(body)) return world.tell({ type: 'pried', at, moved01: 0.1, wear: NO_WEAR, ...by });
    Object.assign(body, { resting: false, quietTicks: 0, ageS: 0, speed: add(scale(along, 0.45), [0, 0.15, 0]) });
    return world.tell({ type: 'pried', at, moved01: 1, wear: NO_WEAR, ...by });
  }
  const { block } = hit, face = block.solid.faces[hit.face]!;
  const crack = crackAt(world, block, hit.face, at);
  if (!crack) return world.tell({ type: 'refused', why: 'There is no crack there for the bar.', ...by });
  if (crack.open01 < ENTERS_01) return world.tell({ type: 'refused', why: 'The crack is too tight for the bar. Open it first.', ...by });
  const away = scale(block.planes[crack.plane]!.n, -1);
  const push = scale(unit(add(face.n, away, 0.8)), forceN);
  const way = wayOut(world.mass, block, push);
  if (!way) return world.tell({ type: 'refused', why: 'It is keyed in: something in front of it must come first.', ...by });
  if (comes(way)) {
    world.tell({ type: 'pried', at, moved01: 1, wear: NO_WEAR, ...by });
    return void free(world, block, way, seq);
  }
  // It does not come yet. The bar works the cracks round it, the one it stands in first.
  let work = torqueNm * WORK_J * dtS;
  const cracks = cracksOf(world, block).sort((a, b) => Number(b.plane === crack.plane) - Number(a.plane === crack.plane) || b.open01 - a.open01);
  for (const { plane, open01, bond, area } of cracks) {
    if (work <= 0) break;
    // The bar cannot start a crack that is stronger than its foot can press.
    if (open01 >= 1 || bond * heated(block.heat01) > forceN / 0.008) continue;
    const cost = crackJ(bond, area, block.heat01), gain = Math.min(1 - open01, work / cost);
    world.mass.open(block, plane, open01 + gain);
    work -= gain * cost;
  }
  world.tell({ type: 'pried', at, moved01: clamp01(way.drive / way.held), wear: NO_WEAR, ...by });
}
