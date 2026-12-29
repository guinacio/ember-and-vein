/** Fire-setting (docs/03 §4.5): the face heats, swells and splits off in slabs that a pick can take. It eats wood. */
import type { RockCommand, Vec3 } from '../contracts/rock';
import type { Air } from './air';
import { massOf } from './mass';
import { middleOf, reach, type Plane } from './solid';
import { add, clamp01, distance, dot, scale } from './vec';
import { bySeq, holesIn, keepHoles, split, unsettle, type World } from './world';

/** An hour of the day: six minutes of play. */
export const BURNS_S = 360;
/** Less wood only warms the face (kg). */
const LEAST_KG = 15;
/** Rock a kilogram of wood heats through (kg): 15 MJ, of which about a tenth goes into the rock. */
const HEATS_KG = 10;
/** Less than this is not worth a slab (kg). */
const SLAB_KG = 4;
/** How deep the heat goes (m), and how open the crack behind the slab and those round it are afterwards. */
const DEEP_M = 0.26, SWOLLEN = 0.95, CRACKED = 0.7;
/** What heat cracks have left of the strength of the rock along that crack. */
const SHATTERED = 0.3;

export interface Fire { at: Vec3; woodKg: number; burntS: number }

export const heatOf = ({ burntS }: Fire) => clamp01(Math.min(burntS / 20 + 0.15, (BURNS_S - burntS) / 60 + 0.1));
/** What still burns some seconds from now, and how hot. */
export const burning = (fires: readonly Fire[], laterS = 0) => fires.map((fire) => ({ ...fire, burntS: fire.burntS + laterS })).filter(({ burntS }) => burntS < BURNS_S).map((fire) => ({ at: fire.at, heat01: heatOf(fire) }));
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
  const faces: { id: number; key: number; n: Vec3; at: Vec3; far: number }[] = [];
  for (const block of mass.near(add(middle, [1, 1, 1], -r), add(middle, [1, 1, 1], r))) {
    const { bare } = mass.touch(block);
    block.solid.faces.forEach((face, i) => {
      const at = middleOf(face.loop), far = distance(at, middle);
      // Flames climb: the floor under them stays cool.
      if (bare[i]! > 5e-3 && face.n[1] < 0.6 && far < r + 0.2) faces.push({ id: block.id, key: block.cell.key, n: face.n, at, far });
    });
  }
  // The nearest take their heat first, for as long as the wood has any to give.
  let left = fire.woodKg * HEATS_KG;
  for (const { id, key, n, at } of faces.sort((a, b) => a.far - b.far)) {
    const block = mass.blocks(mass.cells.at(key)!).find((one) => one.id === id);
    if (!block) continue;
    // Quartz swells most, and water in the rock takes some of the heat away.
    const heat01 = Math.min(1, 0.55 + 0.9 * block.cell.layer.quartz01) * (1 - 0.2 * block.cell.wet01);
    const [from, to] = reach(block.solid, n);
    if (to - from < DEEP_M * 1.5) {
      if (massOf(block) > left) continue;
      left -= massOf(block);
      block.heat01 = Math.max(block.heat01, heat01);
      block.open = block.open.map((open) => Math.max(open, CRACKED * heat01));
      mass.replace(block, [block]);
      continue;
    }
    const slice = (deepM: number) => {
      const behind: Plane = { n, d: dot(n, at) - deepM, kind: 'broken', bond: SHATTERED * block.cell.layer.tensile };
      return { behind, parts: split(world, block, behind) };
    };
    const whole = slice(DEEP_M), kg = whole.parts[1] ? massOf(whole.parts[1]) : 0;
    // The last of the heat goes less deep.
    const { behind, parts: [cold, slab] } = kg > left ? slice((DEEP_M * left) / kg) : whole;
    if (!cold || !slab || massOf(slab) < SLAB_KG) continue;
    left -= massOf(slab);
    const swells = (planes: readonly Plane[], open: number[]) => open.map((v, i) => (Math.abs(dot(planes[i]!.n, n)) > 0.999 && Math.abs(planes[i]!.d * Math.sign(dot(planes[i]!.n, n)) - behind.d) < 1e-6 ? SWOLLEN * heat01 : v));
    cold.open = swells(cold.planes, cold.open);
    slab.open = swells(slab.planes, slab.open).map((v) => Math.max(v, CRACKED * heat01));
    slab.heat01 = Math.max(block.heat01, heat01);
    const holes = holesIn(world, block, null);
    mass.replace(block, [cold, slab]);
    keepHoles(world, holes, [cold, slab], add(at, n, 0.1));
    unsettle(world, block.solid.min, block.solid.max);
  }
  world.opened.push(scale(add(fire.at, middle), 0.5));
}
