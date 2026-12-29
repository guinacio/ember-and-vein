/** A patient miner for tests: works one block after another out of a face, only with what the rock allows, and counts the work. */
import type { Vec3 } from '../../src/contracts/rock';
import type { ToolEdge } from '../../src/contracts/tool';
import { comes, wayOut } from '../../src/rock/hold';
import type { Block } from '../../src/rock/mass';
import { middleOf } from '../../src/rock/solid';
import { add, dot, scale, sub, unit } from '../../src/rock/vec';
import { blow, drill, pry, setWedge, tapWedge } from '../../src/rock/work';
import type { World } from '../../src/rock/world';
import { worn, type Bench } from './rockBench';

/** `keen`: how sharp (m) the drill comes back from the stone. Left out, it is never dressed. */
export interface Kit { pick: ToolEdge; drill?: ToolEdge; wedge?: ToolEdge; keen?: number }
export interface Work { blows: number; drillBlows: number; taps: number; prySeconds: number; dressed: number }
export const noWork = (): Work => ({ blows: 0, drillBlows: 0, taps: 0, prySeconds: 0, dressed: 0 });
const stands = ({ mass }: World, block: Block) => mass.blocks(block.cell).some((one) => one.id === block.id);
const now = ({ mass }: World, block: Block) => mass.blocks(block.cell).find((one) => one.id === block.id) ?? null;

/** Points on the bare faces of a block, close beside each crack that can be reached there. */
export function traces({ mass }: World, block: Block, inM = 0.02): { at: Vec3; normal: Vec3; plane: number }[] {
  const { contacts, bare } = mass.touch(block);
  const cracks = new Set(contacts.filter((one) => one.other).map((one) => one.face.plane));
  const out: { at: Vec3; normal: Vec3; plane: number }[] = [];
  block.solid.faces.forEach((face, i) => {
    if (bare[i]! < 1e-3) return;
    const middle = middleOf(face.loop);
    for (const other of block.solid.faces) {
      if (!cracks.has(other.plane)) continue;
      const rim = face.loop.filter((p) => Math.abs(dot(other.n, p) - dot(other.n, other.loop[0]!)) < 1e-6);
      if (rim.length < 2) continue;
      for (const t of [0.5, 0.25, 0.75]) {
        const p = add(scale(rim[0]!, 1 - t), rim[1]!, t), at = add(p, unit(sub(middle, p)), inM);
        if (mass.isOpen(add(at, face.n, 0.08))) {
          out.push({ at, normal: face.n, plane: other.plane });
          break;
        }
      }
    }
  });
  return out;
}

/** A drill this round (m) is dressed on the stone before the next hole. */
const BLUNT_M = 0.0015;
/** The bar gets in where a crack is this open. */
const ENTERS_01 = 0.12;

/**
 * Works at one block until it comes, as somebody would who looks and listens. A blow at each crack tells whether it takes
 * the pick: one that does not give at all is tight. The bar goes in where one has opened and works the rest of them.
 * Only when every crack is tight is it worth a hole and a wedge. False: nothing this miner has will move it.
 */
export function winBlock(bench: Bench, first: Block, kit: Kit, work: Work): boolean {
  const tight = new Set<number>();
  const block = () => now(bench, first);
  /** The pick at one crack until the bar would go in. False: it does not give. */
  const pick = (plane: number): boolean => {
    for (let i = 0; i < 12; i++) {
      const spot = block() && traces(bench, block()!).find((one) => one.plane === plane);
      if (!spot || block()!.open[plane]! > 0.2) return true;
      const was = block()!.open[plane]!;
      blow(bench, { type: 'blow', at: spot.at, dir: scale(spot.normal, -1), energyJ: 90, edge: kit.pick });
      work.blows++;
      const said = bench.heard.find((event) => event.type === 'chipped');
      bench.heard.length = 0;
      if (said?.type === 'chipped') kit.pick = worn(kit.pick, said.wear);
      if (block() && block()!.open[plane]! <= was) return false;
    }
    return (block()?.open[plane] ?? 1) > ENTERS_01;
  };
  /** The bar at each crack that takes it, for as long as anything gives. */
  const lever = (): boolean => {
    for (const { at, normal, plane } of traces(bench, block()!)) for (let was = -1; block()!.open[plane]! > ENTERS_01;) {
      const open = block()!.open.reduce((sum, one) => sum + one, 0);
      if (open <= was) break;
      was = open;
      for (let t = 0; t < 10; t++) {
        pry(bench, { type: 'pry', at, dir: scale(normal, -1), torqueNm: 260, edge: kit.pick }, 0.05);
        if (bench.heard.at(-1)?.type === 'refused') break;
        work.prySeconds += 0.05;
        if (!block()) return true;
      }
    }
    return false;
  };
  for (;;) {
    for (const plane of new Set(traces(bench, block()!).map((one) => one.plane))) {
      if (tight.has(plane) || block()!.open[plane]! > ENTERS_01) continue;
      if (!pick(plane)) tight.add(plane);
      if (!block()) return true;
      // One way in is enough to try the bar.
      if (block()!.open[plane]! > ENTERS_01) break;
    }
    if (lever()) return true;
    const left = traces(bench, block()!).filter(({ plane }) => !tight.has(plane) && block()!.open[plane]! <= ENTERS_01);
    if (left.length) continue;
    if (!kit.drill || !kit.wedge || !wedgeOff(bench, block()!, kit, work, 1, 40, 0.08)) return false;
    if (!block()) return true;
  }
}

/** Drills a row of holes along a tight crack of the block and drives wedges in turn until it parts. */
export function wedgeOff(bench: Bench, block: Block, kit: Kit, work: Work, count = 2, tapJ = 30, depthM = 0.09): boolean {
  for (const { at, normal, plane } of traces(bench, block, 0.025)) {
    if (block.open[plane]! >= 1 || !stands(bench, block)) continue;
    const { n } = block.planes[plane]!;
    const along = unit([normal[1] * n[2] - normal[2] * n[1], normal[2] * n[0] - normal[0] * n[2], normal[0] * n[1] - normal[1] * n[0]]);
    const into = unit(add(scale(normal, -1), n, dot(normal, n)));
    const holes: number[] = [];
    for (let i = 0; i < count; i++) {
      let hole: number | null = null;
      if (kit.drill!.radiusM > BLUNT_M) {
        kit.drill = { ...kit.drill!, radiusM: kit.keen ?? kit.drill!.radiusM };
        work.dressed += Number(kit.keen !== undefined);
      }
      const from = add(at, along, (i - (count - 1) / 2) * 0.13);
      for (let b = 0; b < 200; b++) {
        drill(bench, { type: 'drill', hole, at: from, dir: into, energyJ: 45, turnRad: 0.7, edge: kit.drill!, wet: true });
        const said = bench.heard.at(-1)!;
        if (said.type !== 'drilled') break;
        work.drillBlows++;
        kit.drill = worn(kit.drill!, said.wear);
        hole = said.hole;
        if (said.depthM >= depthM) break;
      }
      if (hole !== null && bench.holes.get(hole)!.depthM >= 0.07) holes.push(hole);
    }
    if (!holes.length) continue;
    for (const hole of holes) setWedge(bench, { type: 'setWedge', hole, edge: kit.wedge! });
    for (let t = 0; t < 120; t++) {
      const hole = holes[t % holes.length]!;
      if (!bench.holes.get(hole)?.wedge) break;
      tapWedge(bench, { type: 'tapWedge', hole, energyJ: tapJ });
      work.taps++;
      if (bench.heard.some((event) => event.type === 'split' && event.holes.includes(hole))) return true;
    }
  }
  return false;
}

/** Drives a heading: wins every block with its middle in the box, nearest first, and gives those that would not come. */
export function drive(bench: Bench, min: Vec3, max: Vec3, kit: Kit, onBlock?: (block: Block, work: Work, won: boolean) => void): Work {
  const all = noWork();
  const given = new Set<number>();
  for (let round = 0; round < 400; round++) {
    const waiting = bench.mass.near(min, max).filter((block) => block.solid.centre.every((v, i) => v > min[i]! && v < max[i]!) && !given.has(block.id)
      && bench.mass.touch(block).bare.some((area) => area > 2e-3));
    if (!waiting.length) break;
    // What is loosest and can move at all comes first, as anyone would choose.
    const ease = (block: Block) => {
      const way = wayOut(bench.mass, block, [-8000, 0, 0]);
      return way ? (comes(way) ? 0 : way.held / way.drive) : 1e9;
    };
    const block = waiting.map((one) => ({ one, cost: ease(one) + 10 * (one.solid.centre[0] - min[0]) })).sort((a, b) => a.cost - b.cost || a.one.id - b.one.id).find(({ cost }) => cost < 1e8)?.one;
    if (!block) break;
    const work = noWork();
    const won = winBlock(bench, block, kit, work);
    for (const key of Object.keys(all) as (keyof Work)[]) all[key] += work[key];
    if (won) given.clear();
    else given.add(block.id);
    onBlock?.(block, work, won);
  }
  return all;
}
