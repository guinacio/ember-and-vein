/** Rooms in one kind of rock, to try a roof in, and the game's own hill with room dug out of it. */
import { ROCK, type PropSpec, type RockEvent, type RockSave, type Vec3 } from '../../src/contracts/rock';
import { inBox, THE_HILL, type Box, type Hill } from '../../src/rock/hill';
import { saveBlock } from '../../src/rock/mass';
import { createRock } from '../../src/rock/rockCore';
import { createRoof, type Roof } from '../../src/rock/roof';
import { tryUnsure } from '../../src/rock/world';
import { openBench, type Bench } from './rockBench';

/** A drift under a band of this rock, cut `widthM` wide. Its roof lies along the beds as nearly as a flat one can. */
export const drift = (y: number, widthM: number, x = 30, longM = 6): Box => ({ min: [x - longM / 2, y - 2, 12 - widthM / 2], max: [x + longM / 2, y, 12 + widthM / 2] });
/** A shorter one, which ends where the other one does. */
export const shortDrift = (y: number, widthM: number): Box => drift(y, widthM, 29, 4);
/** A niche off the end of that drift, too narrow for its own roof to fail: where the player can stand aside and hear. */
export const NICHE: Box = { min: [25, -1, 11.7], max: [27.01, 1, 12.3] };
/** One mass of one rock, so that a test asks about that rock and nothing else. */
export const hillOf = (layer: string, room: Box | readonly Box[], wet = false): Hill => ({
  ...THE_HILL, openings: [room].flat() as Box[], props: [], air: () => false, airIn: [], mouths: [],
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
        tryUnsure(bench);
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

/** A save of the game's hill with every block taken out whose middle lies in one of these boxes, and the player there. */
export function dugHill(at: Vec3, ...boxes: Box[]): RockSave {
  const { mass } = openBench(), opened: Vec3[] = [];
  for (const box of boxes) for (const block of mass.near(box.min, box.max)) if (inBox(box, ...block.solid.centre)) {
    mass.replace(block, []);
    opened.push(block.solid.centre);
  }
  const save = createRock({ scene: 'hill', drillGain: 8 }).save();
  Object.assign(save.data as object, { blocks: [...mass.touched()].map(([key, blocks]) => [key, blocks.map(saveBlock)]), opened, player: { at, heightM: 1.75, lampLit: true } });
  return save;
}
