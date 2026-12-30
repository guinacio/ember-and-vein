/** The rock core opened up on a bench: its world without the commands round it, and edges to work it with. */
import type { RockCore, RockEvent, Vec3 } from '../../src/contracts/rock';
import type { ToolEdge, ToolWear } from '../../src/contracts/tool';
import { createBodies, kgOfBody } from '../../src/rock/bodies';
import { THE_HILL, type Hill } from '../../src/rock/hill';
import { createMass, massOf, type Block } from '../../src/rock/mass';
import { rayInto } from '../../src/rock/solid';
import { add, dot, unit } from '../../src/rock/vec';
import { lotOf, type World } from '../../src/rock/world';

const edge = (hardnessHV: number, toughness01: number, radiusM: number, widthM: number, massKg: number): ToolEdge => ({ hardnessHV, toughness01, radiusM, angleRad: 1.1, widthM, massKg });
/** Edges as `game/tools` would read them off the pieces. */
export const EDGES = {
  /** The worn pick as it lies in the ruin (tests/journey-area.test.ts reads the same off the real piece). */
  salvagedPick: edge(250, 0.8, 0.0057, 0.02, 2),
  sledge: edge(300, 0.8, 0.02, 0.05, 4.5),
  /** Bog iron with 0.25 % phosphorus: harder than plain iron, and short in the cold. */
  bogDrill: edge(180, 0.45, 0.0006, 0.028, 1.2),
  bogWedge: edge(180, 0.45, 0.001, 0.025, 0.35),
  steelDrill: edge(600, 0.6, 0.0004, 0.028, 1.2),
  steelWedge: edge(420, 0.7, 0.001, 0.025, 0.35),
  steelPick: edge(560, 0.6, 0.0004, 0.02, 2),
  softDrill: edge(110, 0.95, 0.0004, 0.028, 1.2),
  brittleDrill: edge(820, 0.08, 0.0004, 0.028, 1.2),
  bar: edge(260, 0.85, 0.002, 0.03, 5),
} as const;
/** What wear makes of an edge: rounder, and a flake leaves it rounder still. */
export const worn = (tool: ToolEdge, wear: ToolWear): ToolEdge => ({ ...tool, radiusM: tool.radiusM + wear.dullM + wear.chipM * 0.6 + wear.bendRad * 0.004 });

/** The hill with a chamber in the hard ground, and one before the ironstone, so that both can be stood in front of. */
export const OPENED: Hill = { ...THE_HILL, openings: [...THE_HILL.openings, { min: [28.6, -0.6, 4], max: [30.2, 1.4, 6] }, { min: [21.4, 0, 3.8], max: [22.8, 2, 5.4] }] };

export interface Bench extends World {
  heard: RockEvent[];
}
export function openBench(hill: Hill = THE_HILL, drillGain = 8): Bench {
  const mass = createMass(hill);
  const heard: RockEvent[] = [];
  const bench: Bench = {
    mass, bodies: createBodies(mass), holes: new Map(), drillGain, heard, player: { at: [19, 0, 5.2], heightM: 1.75, lampLit: true }, unsure: new Set(), opened: [], lots: 0,
    tell: (event) => void heard.push({ ...event, tick: 0 } as RockEvent),
    lot: () => lotOf(bench.lots++),
  };
  return bench;
}

export interface Seen { block: Block; at: Vec3; normal: Vec3; face: number }
/** The standing block that a straight look meets, as the reticle would. */
export function lookAt({ mass }: World, from: Vec3, dir: Vec3, farM = 3): Seen | null {
  const along = unit(dir), to = add(from, along, farM);
  const lo = [0, 1, 2].map((i) => Math.min(from[i]!, to[i]!)) as unknown as Vec3, hi = [0, 1, 2].map((i) => Math.max(from[i]!, to[i]!)) as unknown as Vec3;
  let best: { block: Block; t: number } | null = null;
  for (const block of mass.near(lo, hi)) {
    const t = rayInto(block.solid, from, along);
    if (t !== null && t > 1e-6 && t <= farM && (!best || t < best.t)) best = { block, t };
  }
  if (!best) return null;
  const at = add(from, along, best.t);
  const { faces } = best.block.solid;
  let face = 0;
  faces.forEach(({ n, loop }, i) => {
    if (Math.abs(dot(n, loop[0]!) - dot(n, at)) < Math.abs(dot(faces[face]!.n, faces[face]!.loop[0]!) - dot(faces[face]!.n, at))) face = i;
  });
  return { block: best.block, at, normal: faces[face]!.n, face };
}

/** Kilograms gone from the standing rock, and kilograms lying loose, from a save. */
export function balanceOf(core: RockCore): { gone: number; loose: number } {
  const data = core.save().data as Parameters<typeof createMass>[1] & { bodies: { kg: Record<string, number> }[] };
  const mass = createMass(THE_HILL, structuredClone(data));
  const fresh = createMass(THE_HILL);
  let gone = 0;
  for (const [key, blocks] of mass.touched()) gone += fresh.blocks(fresh.cells.at(key)!).reduce((sum, one) => sum + massOf(one), 0) - blocks.reduce((sum, one) => sum + massOf(one), 0);
  return { gone, loose: data.bodies.reduce((sum, body) => sum + kgOfBody(body as never), 0) };
}
