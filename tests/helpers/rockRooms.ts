/** Rooms in one kind of rock, to try a roof in: tests/rock-roof.test.ts and tests/rock-falls.test.ts. */
import { ROCK, type PropSpec, type RockEvent, type Vec3 } from '../../src/contracts/rock';
import { THE_HILL, type Box, type Hill } from '../../src/rock/hill';
import { createRoof, type Roof } from '../../src/rock/roof';
import { tryFree } from '../../src/rock/world';
import { openBench, type Bench } from './rockBench';

/** A drift 6 m long under a band of this rock, cut `widthM` wide. Its roof lies along the beds as nearly as a flat one can. */
export const drift = (y: number, widthM: number, x = 30): Box => ({ min: [x - 3, y - 2, 12 - widthM / 2], max: [x + 3, y, 12 + widthM / 2] });
/** One mass of one rock, so that a test asks about that rock and nothing else. */
export const hillOf = (layer: string, room: Box, wet = false): Hill => ({
  ...THE_HILL, openings: [room], props: [], air: () => false, airIn: [], mouths: [],
  masses: [{ ...THE_HILL.masses[1]!, bounds: THE_HILL.masses[1]!.bounds.filter((plane) => plane.outside), lenses: [], column: [{ layer, toM: 14 }] }],
  wet: wet ? [{ at: [30, 0, 12], radii: [9, 9, 9] }] : [],
});
export interface Room { bench: Bench; roof: Roof; run(seconds: number): RockEvent[] }
export function openRoom(hill: Hill, feet: Vec3): Room {
  const bench = openBench(hill);
  bench.player.at = feet;
  const roof = createRoof(bench);
  return {
    bench, roof,
    run(seconds) {
      const from = bench.heard.length;
      for (let t = 0; t < seconds * ROCK.hz; t++) {
        for (const key of [...bench.unsure]) {
          bench.unsure.delete(key);
          for (const block of [...bench.mass.blocks(bench.mass.cells.at(key)!)]) tryFree(bench, block);
        }
        roof.step();
        bench.bodies.step(ROCK.dt);
      }
      return bench.heard.slice(from);
    },
  };
}
export const weakest = (roof: Roof) => Math.min(Infinity, ...[...roof.hanging.values()].map((one) => one.safety));
/** Safety of the middle of a drift this wide. */
export const safetyIn = (layer: string, widthM: number, wet = false, props: PropSpec[] = []) => {
  const room = openRoom(hillOf(layer, drift(1, widthM), wet), [30, -1, 12]);
  room.bench.opened.push([30, 0.5, 12]);
  for (const prop of props) room.roof.setProp(prop);
  room.run(ROCK.dt);
  return weakest(room.roof);
};
export const set = (id: number, x: number, widthM: number, wood = 'larch'): PropSpec =>
  ({ id, at: [x, -1, 12], yaw: -Math.PI / 2, kind: 'set', heightM: 2, widthM, thicknessM: 0.15, wood, moisture01: 0.8, tight01: 0.8 });
