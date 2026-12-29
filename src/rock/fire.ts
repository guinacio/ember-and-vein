/** Fire-setting (docs/03 §4.5): the face heats, swells and splits off in slabs that a pick can take. */
import type { RockCommand, Vec3 } from '../contracts/rock';
import type { Air } from './air';
import { massOf } from './mass';
import { middleOf, reach, type Plane } from './solid';
import { add, clamp01, distance, dot, scale } from './vec';
import { bySeq, split, tidyHoles, unsettle, type World } from './world';

/** An hour of the day: six minutes of play. */
export const BURNS_S = 360;
/** Less wood only warms the face (kg). */
const LEAST_KG = 15;
/** How deep the heat goes (m), and how open the crack behind the slab and those round it are afterwards. */
const DEEP_M = 0.26, SWOLLEN = 0.95, CRACKED = 0.7;
/** What heat cracks have left of the strength of the rock along that crack. */
const SHATTERED = 0.3;

export interface Fire { at: Vec3; woodKg: number; burntS: number }

export const heatOf = ({ burntS }: Fire) => clamp01(Math.min(burntS / 20 + 0.15, (BURNS_S - burntS) / 60 + 0.1));
/** How far from its middle a fire heats the rock (m). */
const widthOf = ({ woodKg }: Fire) => Math.min(1.3, 0.55 + woodKg / 110);

export function lightFire(world: World, air: Air, fires: Fire[], { at, woodKg }: Extract<RockCommand, { type: 'fire' }>, seq?: number): void {
  const by = bySeq(seq);
  if (woodKg < LEAST_KG) return world.tell({ type: 'refused', why: 'That is too little wood to heat a rock face.', ...by });
  if (!world.mass.near(add(at, [1, 1, 1], -0.7), add(at, [1, 1, 1], 0.7)).length) return world.tell({ type: 'refused', why: 'There is no rock face here to heat.', ...by });
  if (air.at(add(at, [0, 0.5, 0])).oxygen < 16.5) return world.tell({ type: 'refused', why: 'It will not catch in this air.', ...by });
  fires.push({ at, woodKg, burntS: 0 });
}

/** Burns every fire on by some seconds, and splits the rock where one goes out. */
export function burn(world: World, fires: Fire[], seconds: number, seq?: number): Fire[] {
  const left: Fire[] = [];
  for (const fire of fires) {
    fire.burntS += seconds;
    if (fire.burntS < BURNS_S) {
      left.push(fire);
      continue;
    }
    heatFace(world, fire);
    world.tell({ type: 'fireOut', at: fire.at, ...bySeq(seq) });
  }
  return left;
}

function heatFace(world: World, fire: Fire): void {
  const { mass } = world, r = widthOf(fire);
  const middle = add(fire.at, [0, 0.45, 0]);
  const faces: { id: number; key: number; n: Vec3; at: Vec3 }[] = [];
  for (const block of mass.near(add(middle, [1, 1, 1], -r), add(middle, [1, 1, 1], r))) {
    const { bare } = mass.touch(block);
    block.solid.faces.forEach((face, i) => {
      const at = middleOf(face.loop);
      // Flames climb: the floor under them stays cool.
      if (bare[i]! > 5e-3 && face.n[1] < 0.6 && distance(at, middle) < r + 0.2) faces.push({ id: block.id, key: block.cell.key, n: face.n, at });
    });
  }
  for (const { id, key, n, at } of faces) {
    const block = mass.blocks(mass.cells.at(key)!).find((one) => one.id === id);
    if (!block) continue;
    // Quartz swells most, and water in the rock takes some of the heat away.
    const heat01 = Math.min(1, 0.55 + 0.9 * block.cell.layer.quartz01) * (1 - 0.2 * block.cell.wet01);
    const [from, to] = reach(block.solid, n);
    if (to - from < DEEP_M * 1.5) {
      block.heat01 = Math.max(block.heat01, heat01);
      block.open = block.open.map((open) => Math.max(open, CRACKED * heat01));
      mass.replace(block, [block]);
      continue;
    }
    const behind: Plane = { n, d: dot(n, at) - DEEP_M, kind: 'broken', bond: SHATTERED * block.cell.layer.tensile };
    const [cold, slab] = split(world, block, behind);
    if (!cold || !slab || massOf(slab) < 4) continue;
    const swells = (planes: readonly Plane[], open: number[]) => open.map((v, i) => (Math.abs(dot(planes[i]!.n, n)) > 0.999 && Math.abs(planes[i]!.d * Math.sign(dot(planes[i]!.n, n)) - behind.d) < 1e-6 ? SWOLLEN * heat01 : v));
    cold.open = swells(cold.planes, cold.open);
    slab.open = swells(slab.planes, slab.open).map((v) => Math.max(v, CRACKED * heat01));
    slab.heat01 = Math.max(block.heat01, heat01);
    mass.replace(block, [cold, slab]);
    tidyHoles(world, null, block, [cold, slab]);
    unsettle(world, block.solid.min, block.solid.max);
  }
  world.opened.push(scale(add(fire.at, middle), 0.5));
}
