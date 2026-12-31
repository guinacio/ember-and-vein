/**
 * The ruin, and everything that is built in one fixed place, as parts of one merged mesh for each material. A part is named
 * after its site and step (`chimney30:4`), and shows once that step's piece is in place.
 */
import { CircleGeometry, Color, CylinderGeometry, Vector3 } from 'three';
import { timber, ROOF, type RoofPanel } from '../architecture';
import { GRINDSTONE } from '../bench';
import { alongSegment, bevelBox, fieldstone, jitterGeometry, trs } from '../kit';
import { earthCover, shaftLift } from '../kiln';
import { HEARTH, OIL_POT, ROOM, WINDOW } from '../layout';
import { addBlob } from '../props';
import { mulberry32, range, type Rng } from '../rng';
import type { PartBatch } from './parts';

export interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** The room's textures are smoked and old. What is new is brighter than they are: paler stone, yellower wood (docs/02 §1). Clay takes the red out of the leather it is drawn with. */
export const NEW_OAK = new Color(1.75, 1.42, 1.02), NEW_LARCH = new Color(2.15, 1.7, 1.15), YARD_WOOD = new Color(1.5, 1.45, 1.36);
export const FRESH_STONE = new Color(1.6, 1.46, 1.24);
const OLD_WOOD = 0x8b8078, CLAY = new Color(1.9, 3.5, 5.4), BRICK = new Color(2.6, 3.9, 4.6), BARK = new Color(1.25, 1.12, 0.98);

/** A stone of a wall that was laid today: cleaner than the old ones, and cheap to draw. */
const stone = (batch: PartBatch, rng: Rng, w: number, h: number, d: number, at: [number, number, number], yaw = 0, tint: Color | number = FRESH_STONE) =>
  batch.add('hearthStone', fieldstone(w - 0.009, h - 0.009, d, rng, undefined, 0.078), trs(at[0], at[1], at[2], range(rng, -0.012, 0.012), yaw + range(rng, -0.02, 0.02), range(rng, -0.012, 0.012)), { tint, vary: 0.23, keepUV: true });
/** A row of them from (x0, z0) to (x1, z1). */
const row = (batch: PartBatch, rng: Rng, from: [number, number], to: [number, number], y: number, h: number, depth: number, tint?: Color | number) => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const count = Math.max(1, Math.round(length / range(rng, 0.245, 0.37)));
  const yaw = -Math.atan2(to[1] - from[1], to[0] - from[0]);
  // A recessed continuous bed of mortar behind staggered chipped stones.
  batch.add('hearthStone', bevelBox(length - 0.036, h, depth - 0.03, 0.006, 1),
    trs((from[0] + to[0]) / 2, y + h / 2, (from[1] + to[1]) / 2, 0, yaw),
    { tint: tint ?? new Color(1.82, 1.78, 1.64), tile: [0.32, 0.32] });
  let start = 0;
  for (let i = 0; i < count; i++) {
    const end = i + 1 === count ? 1 : (i + range(rng, 0.72, 1.28)) / count;
    const t = (start + end) / 2;
    stone(batch, rng, length * (end - start), h, depth + range(rng, -0.006, 0.009),
      [from[0] + (to[0] - from[0]) * t, y + h / 2, from[1] + (to[1] - from[1]) * t], yaw, tint);
    start = end;
  }
};
const lump = (batch: PartBatch, rng: Rng, size: number, at: [number, number, number], tint: Color | number = 0xc8c0b4) =>
  batch.add('hearthStone', bevelBox(size * 1.4, size * 0.75, size, size * 0.18, 1), trs(at[0], at[1], at[2], range(rng, -0.35, 0.35), rng() * 3, range(rng, -0.35, 0.35)), { tint, vary: 0.2 });

// ---------------------------------------------------------------- hearth

const STACK = { x0: -1.35, x1: -0.65, z0: ROOM.minZ - 0.5, z1: ROOM.minZ + 0.52, topY: 4.8 } as const;
const HOOD_COURSES = 3;

const FALLEN_STONE = new Color(1.12, 1.05, 0.96);
interface Heap {
  x: readonly [number, number];
  z: readonly [number, number];
  y: number;
  count: number;
  size: readonly [number, number];
}
/**
 * What lies on the hearth when a Journey begins, in the order it is lifted off: the top of the heap with a piece of the
 * hood still in its mortar, the west side and the floor, and last what lies on the coals. No coal shows before that.
 */
const FALLEN: readonly { hood?: true; over: readonly Heap[] }[] = [
  { hood: true, over: [
    { x: [-1.3, -0.55], z: [-2.1, -1.85], y: 1.06, count: 5, size: [0.15, 0.2] },
    { x: [-1.15, -0.75], z: [-2.1, -1.95], y: 1.17, count: 2, size: [0.13, 0.17] },
    { x: [-0.95, -0.4], z: [-1.36, -1.22], y: 0, count: 4, size: [0.09, 0.17] },
  ] },
  { over: [
    { x: [-1.62, -1.3], z: [-2.2, -1.9], y: 0.78, count: 3, size: [0.15, 0.21] },
    { x: [-1.62, -1.3], z: [-1.85, -1.6], y: 0.78, count: 3, size: [0.14, 0.2] },
    { x: [-1.5, -1.05], z: [-2.05, -1.65], y: 0.92, count: 4, size: [0.14, 0.2] },
    { x: [-1.6, -1], z: [-1.36, -1.22], y: 0, count: 5, size: [0.09, 0.18] },
  ] },
  { over: [
    { x: [-1.3, -0.65], z: [-2.15, -2.02], y: 0.82, count: 4, size: [0.17, 0.21] },
    { x: [-1.32, -0.68], z: [-1.9, -1.8], y: 0.83, count: 4, size: [0.17, 0.21] },
    { x: [-1.3, -0.65], z: [-1.68, -1.58], y: 0.82, count: 4, size: [0.16, 0.2] },
    { x: [-0.62, -0.38], z: [-2.2, -1.95], y: 0.78, count: 2, size: [0.15, 0.2] },
    { x: [-0.62, -0.38], z: [-1.8, -1.65], y: 0.78, count: 2, size: [0.14, 0.19] },
  ] },
];
/** Two courses of it that came down whole, leaning back on the heap with their iron strap. */
function fallenHood(batch: PartBatch, rng: Rng): void {
  const lies = trs(-1.02, 1.02, -1.66, -0.62, 0.12, -0.1);
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, tint: Color | number, key = 'hearthStone') =>
    batch.add(key, bevelBox(w - 0.008, h - 0.008, d, key === 'iron' ? 0.002 : 0.014, 1), lies.clone().multiply(trs(x, y, z)), { tint, vary: 0.16 });
  for (const [y, from, widths] of [[-0.11, -0.38, [0.27, 0.22, 0.28]], [0.11, -0.3, [0.24, 0.3]]] as const) {
    let x = from;
    for (const w of widths) {
      add(w, 0.22, 0.2 + range(rng, 0, 0.03), x + w / 2, y, 0, FALLEN_STONE);
      x += w;
    }
  }
  add(0.82, 0.045, 0.01, 0.02, -0.02, 0.122, 0x5a5450, 'iron');
}

function hearth(batch: PartBatch, rng: Rng): void {
  const { minX, maxX, minZ, maxZ, topY, hoodBottomY, hoodTopY, pot } = HEARTH;
  // The old flue's stump against the wall behind the coals.
  for (let i = 0; i < 4; i++) {
    const w = 0.7 - 0.05 * i, y = topY + i * 0.225;
    row(batch, rng, [-1 - w / 2, minZ + 0.07], [-1 + w / 2, minZ + 0.07], y, 0.225, 0.14, 0xb8b0a6);
  }
  // Two pegs in the beam over the fire, with nothing on them.
  for (const x of [-1.13, -0.87]) batch.add('timber', new CylinderGeometry(0.009, 0.011, 0.075, 8).rotateX(Math.PI / 2 - 0.15), trs(x, 1.69, -1.35), { tint: YARD_WOOD });
  FALLEN.forEach(({ hood, over }, part) => batch.part(`clearHearth:${part}`, () => {
    if (hood) fallenHood(batch, rng);
    for (const { x: [x0, x1], z: [z0, z1], y, count, size: [small, large] } of over) for (let i = 0; i < count; i++) {
      const size = range(rng, small, large);
      lump(batch, rng, size, [x0 + (x1 - x0) * ((i + range(rng, 0.2, 0.8)) / count), y + size * 0.36, range(rng, z0, z1)], FALLEN_STONE);
    }
  }));
  // Hood and stack, one course at a time. The hood draws in as it rises; the stack goes through the roof.
  const box = (k: number) => {
    if (k >= HOOD_COURSES) return { ...STACK, y: hoodTopY + (k - HOOD_COURSES) * ((STACK.topY - hoodTopY) / 9), h: (STACK.topY - hoodTopY) / 9 };
    const h = (hoodTopY - hoodBottomY) / HOOD_COURSES, t = (k + 0.5) / HOOD_COURSES;
    return { x0: minX + (STACK.x0 - minX) * t, x1: maxX + (STACK.x1 - maxX) * t, z0: minZ, z1: maxZ + (STACK.z1 - maxZ) * t, y: hoodBottomY + k * h, h };
  };
  for (let k = 0; k < 12; k++) batch.part(k < 7 ? `chimney30:${k}` : `chimney45:${k - 7}`, () => {
    const { x0, x1, z0, z1, y, h } = box(k);
    const deep = k < HOOD_COURSES ? 0.24 : 0.14;
    row(batch, rng, [x0, z1 - deep / 2], [x1, z1 - deep / 2], y, h, deep);
    row(batch, rng, [x0 + deep / 2, z0], [x0 + deep / 2, z1 - deep], y, h, deep);
    row(batch, rng, [x1 - deep / 2, z0], [x1 - deep / 2, z1 - deep], y, h, deep);
    if (k >= HOOD_COURSES) row(batch, rng, [x0, z0 + deep / 2], [x1, z0 + deep / 2], y, h, deep);
    // The two iron straps.
    if (k === 2 || k === 5) {
      const band = (from: Vector3, to: Vector3) => batch.add('iron', bevelBox(from.distanceTo(to), 0.045, 0.008, 0.002, 1), alongSegment(from, to), { tint: 0x5a5450 });
      const mid = y + h / 2, out = 0.012;
      for (const x of [x0 + 0.072, x1 - 0.072]) {
        batch.add('iron', new CylinderGeometry(0.011, 0.016, 0.014, 7).rotateX(Math.PI / 2), trs(x, mid, z1 + out + 0.008), { tint: 0x938b7e });
      }
      band(v3(x0, mid, z1 + out), v3(x1, mid, z1 + out));
      for (const x of [x0 - out, x1 + out]) band(v3(x, mid, ROOM.minZ), v3(x, mid, z1));
    }
  });
  // Firebricks on edge round the pot, a side at a time, and a second row for the deeper one.
  const brick = (from: [number, number], to: [number, number], y: number) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]), count = Math.round(length / 0.15);
    const yaw = -Math.atan2(to[1] - from[1], to[0] - from[0]);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      batch.add('clay', bevelBox(length / count - 0.004, 0.055, 0.04, 0.005, 1), trs(from[0] + (to[0] - from[0]) * t, y, from[1] + (to[1] - from[1]) * t, 0, yaw + range(rng, -0.02, 0.02)), { tint: BRICK, vary: 0.16 });
    }
  };
  const e = 0.012, { minX: px0, maxX: px1, minZ: pz0, maxZ: pz1 } = pot;
  const sides: [[number, number], [number, number]][] = [[[px0, pz0 + e], [px1, pz0 + e]], [[px0 + e, pz0], [px0 + e, pz1]], [[px1 - e, pz0], [px1 - e, pz1]], [[px0, pz1 - e], [px1, pz1 - e]]];
  sides.forEach(([a, b], i) => batch.part(`firepot14:${i}`, () => brick(a, b, topY + (i === 3 ? -0.005 : 0.01))));
  batch.part('firepot18:0', () => brick(...sides[0]!, topY + 0.065));
  batch.part('firepot18:1', () => [1, 2].forEach((i) => brick(...sides[i]!, topY + 0.065)));

  const boxAt = (y: number, h: number, w: number, d: number) => batch.add('clay', bevelBox(w, h, d, 0.02, 1), trs(-0.5, topY + y + h / 2, -1.86), { tint: CLAY });
  batch.part('steelBox:0', () => boxAt(0, 0.05, 0.3, 0.42));
  batch.part('steelBox:1', () => {
    boxAt(0.05, 0.13, 0.28, 0.4);
    boxAt(0.18, 0.03, 0.31, 0.43);
  });
}

// ---------------------------------------------------------------- room

function room(batch: PartBatch, gap: readonly RoofPanel[]): void {
  // The bench as found: two legs, and a split top that lies on them at one end.
  batch.part('ruin:bench', () => {
    for (const x of [2.57, 2.93]) timber(batch, 'oak', v3(x, 0, 0.47), v3(x, 0.76, 0.47), 0.07, 0.07, { tint: OLD_WOOD });
    for (const [x, drop] of [[2.62, 0], [2.87, 0.09]] as const) timber(batch, 'oak', v3(x, 0.8, 0.55), v3(x + 0.03, 0.05 + drop, -0.9), 0.22, 0.06, { tint: 0x9a8b7c });
    // The vise's screw is good.
    batch.add('iron', new CylinderGeometry(0.014, 0.014, 0.42, 8).rotateZ(Math.PI / 2), trs(2.55, 0.03, -0.75, 0, 0.5), { tint: 0x7a7470 });
  });
  batch.part('workbench:0', () => {
    for (const z of [-0.97, 0.47]) for (const x of [2.57, 2.93]) timber(batch, 'oak', v3(x, 0, z), v3(x, 0.77, z), 0.07, 0.07, { tint: NEW_OAK });
  });
  batch.part('workbench:1', () => {
    for (const x of [2.56, 2.68, 2.81, 2.93]) timber(batch, 'oak', v3(x, 0.805, -1.05), v3(x, 0.805, 0.55), 0.12, 0.06, { tint: NEW_OAK });
  });
  // The grindstone: a sound wheel against the wall, and a frame that is not.
  const wheel = () => new CylinderGeometry(GRINDSTONE.radius, GRINDSTONE.radius, GRINDSTONE.width, 28);
  batch.part('ruin:wheel', () => {
    batch.add('hearthStone', wheel(), trs(-2.84, 0.3, 0.75, 0, 0, Math.PI / 2 - 0.22), { tint: 0xb9a688 });
    for (let i = 0; i < 3; i++) timber(batch, 'oak', v3(-2.5 + 0.12 * i, 0.03, 0.45), v3(-2.42 + 0.05 * i, 0.03 + 0.02 * i, 1.12), 0.055, 0.055, { tint: 0x6f665e });
  });
  batch.part('grindstone:0', () => {
    for (const z of [0.52, 1.04]) for (const s of [-1, 1]) timber(batch, 'oak', v3(-2.6 + s * 0.27, 0, z), v3(-2.6 + s * 0.02, 0.82, z), 0.055, 0.06, { tint: NEW_OAK });
  });
  batch.part('oilPot:0', () => {
    for (const s of [-1, 1]) timber(batch, 'oak', v3(OIL_POT.x - 0.24, 0.02, OIL_POT.z + s * 0.17), v3(OIL_POT.x + 0.24, 0.02, OIL_POT.z + s * 0.17), 0.07, 0.04, { tint: NEW_OAK });
  });
  // Roof: two purlins across the hole, the slates in two courses, and boards over the broken gable.
  [0.85, 1.75].forEach((z, i) => batch.part(`roof:${i}`, () => {
    const y = 4.02 - 0.5 * z - 0.2;
    timber(batch, 'timber', v3(0.9, y, z), v3(3.45, y, z), 0.1, 0.12, { tint: NEW_LARCH });
  }));
  const half = [...gap].sort((a, b) => b.z - a.z || a.x - b.x);
  half.forEach((panel, i) => batch.part(`roof:${i < half.length / 2 ? 2 : 3}`, () => {
    const { x, y, z, widthM } = panel, s = Math.sign(z);
    batch.add('timber', bevelBox(ROOF.panelM, 0.025, widthM - 0.01, 0), trs(x, y + 0.0125, z, s * ROOF.slope), { tint: NEW_LARCH, vary: 0.12 });
    batch.add('slate', bevelBox(ROOF.panelM, 0.03, widthM + 0.04, 0), trs(x, y + 0.045, z + s * 0.01, s * (ROOF.slope - 0.03)), { vary: 0.12 });
  }));
  batch.part('roof:4', () => {
    for (let z = 0.2; z < 2.75; z += 0.18) {
      const top = 4.02 - 0.5 * z - 0.02;
      batch.add('timber', bevelBox(top - 2.45, 0.03, 0.172, 0.004, 1), trs(3.02 + 0.012 * (Math.round(z / 0.18) % 2), (top + 2.45) / 2, z, 0, 0, Math.PI / 2), { tint: NEW_LARCH, vary: 0.14 });
    }
  });
  // The shutter, folded back beside the window.
  batch.part('door:1', () => {
    const { minZ, minY, maxY } = WINDOW, x = ROOM.minX + 0.035;
    for (let i = 0; i < 4; i++) batch.add('timber', bevelBox(maxY - minY + 0.06, 0.025, 0.18, 0.004, 1), trs(x, (minY + maxY) / 2, minZ - 0.16 - 0.185 * i, 0, 0, Math.PI / 2), { tint: NEW_LARCH, vary: 0.14 });
    for (const y of [minY + 0.12, maxY - 0.12]) batch.add('iron', bevelBox(0.008, 0.035, 0.7, 0.002, 1), trs(x + 0.018, y, minZ - 0.42), { tint: 0x5a5450 });
  });
}

// ---------------------------------------------------------------- yard

/** A clamp's logs lean on each other round a post; earth goes over them. */
function clamp(batch: PartBatch, rng: Rng, id: string, { x, z }: Spot): void {
  for (let part = 0; part < 6; part++) batch.part(`${id}:${part}`, () => {
    if (!part) timber(batch, 'oak', v3(x, 0, z), v3(x, 1.02, z), 0.11, 0.11, { tint: YARD_WOOD });
    for (const [ring, r, lean, count] of [[0, 0.79, 0.31, 6], [1, 0.54, 0.19, 4], [2, 0.29, 0.12, 2]] as const) for (let i = 0; i < count; i++) {
      const a = ((part + (i + range(rng, 0.32, 0.68)) / count) / 6) * Math.PI * 2;
      const foot = v3(x + Math.cos(a) * r, 0, z + Math.sin(a) * r);
      const top = v3(x + Math.cos(a) * lean, range(rng, 0.67, 0.78) + 0.065 * ring, z + Math.sin(a) * lean);
      const thick = range(rng, 0.056, 0.078), length = foot.distanceTo(top);
      const billet = jitterGeometry(new CylinderGeometry(thick, thick * 1.12, length, 7, 2), 0.006, rng);
      batch.add('timber', billet.rotateZ(-Math.PI / 2), alongSegment(foot, top), { tint: BARK, vary: 0.3 });
      const cut = new CircleGeometry(thick * 0.83, 7).rotateY(Math.PI / 2).translate(length / 2 + 0.005, 0, 0);
      batch.add('oak', cut, alongSegment(foot, top), { tint: new Color(3.15, 2.57, 1.59), vary: 0.25 });
    }
  });
  batch.part(`${id}:6`, () => batch.add('ground', earthCover(), trs(x, 0, z), { tint: new Color(1.48, 0.8, 0.83), tile: [0.65, 0.65] }));
}

function yardUnits(batch: PartBatch, rng: Rng, spots: { clamps: readonly Spot[]; roastPit: Spot; bloomery: Spot }): void {
  spots.clamps.forEach((spot, i) => clamp(batch, rng, `clamp${i + 1}`, spot));
  const ring = (at: Spot, r: number, from: number, to: number, size: number, y = 0) => {
    for (let a = from; a < to - 1e-6; a += size / r) lump(batch, rng, size * 0.72, [at.x + Math.cos(a) * r, y + size * 0.24, at.z + Math.sin(a) * r], new Color(1.25, 1.22, 1.15));
  };
  const { roastPit, bloomery } = spots;
  for (let part = 0; part < 3; part++) batch.part(`roastPit:${part}`, () => {
    const from = (part / 3) * Math.PI * 2;
    ring(roastPit, 0.6, from, from + (Math.PI * 2) / 3, 0.24);
    ring(roastPit, 0.57, from + 0.2, from + (Math.PI * 2) / 3, 0.22, 0.15);
    if (part === 0) batch.add('ash', new CircleGeometry(0.55, 20).rotateX(-Math.PI / 2), trs(roastPit.x, 0.012, roastPit.z), { tint: 0x6a625a });
  });
  batch.part('bloomery:0', () => {
    ring(bloomery, 0.42, 0, Math.PI * 2, 0.25);
    // The tuyere points at the shaft's middle from the bellows' side.
    batch.add('clay', new CylinderGeometry(0.035, 0.055, 0.42, 10).rotateZ(-Math.PI / 2), trs(bloomery.x - 0.4, 0.3, bloomery.z, 0, 0, -0.12), { tint: CLAY });
  });
  for (let part = 0; part < 4; part++) batch.part(`bloomery:${part + 1}`, () => {
    batch.add('clay', shaftLift(part), trs(bloomery.x, 0, bloomery.z, 0, bloomery.yaw), { tint: CLAY, vary: 0.08 });
  });
}

/** What stands in the yard from the first day: the trestles, the trough, and the small bellows until the furnace works. */
function yardThings(batch: PartBatch, spots: { stump: Spot; dressingStone: Spot; trestles: Spot; trough: Spot; bloomery: Spot }): void {
  const { stump, dressingStone, trestles, trough, bloomery } = spots;
  for (const s of [-1, 1]) {
    const x = trestles.x + s * 0.62;
    timber(batch, 'timber', v3(x, 0.6, trestles.z - 0.36), v3(x, 0.6, trestles.z + 0.36), 0.1, 0.1, { tint: YARD_WOOD });
    for (const zz of [-0.26, 0.26]) for (const t of [-0.17, 0.17]) timber(batch, 'timber', v3(x + t, 0, trestles.z + zz), v3(x + t * 0.2, 0.58, trestles.z + zz), 0.06, 0.05, { tint: YARD_WOOD });
  }
  for (const [w, d, dx, dz] of [[0.9, 0.03, 0, -0.23], [0.9, 0.03, 0, 0.23], [0.03, 0.46, -0.44, 0], [0.03, 0.46, 0.44, 0], [0.88, 0.44, 0, 0]] as const) {
    const flat = w > 0.5 && d > 0.4;
    batch.add('timber', bevelBox(w, flat ? 0.03 : 0.24, d, 0.005, 1), trs(trough.x + dx, flat ? 0.05 : 0.14, trough.z + dz), { tint: YARD_WOOD });
  }
  // The lean-to with the small bellows, on the tuyere's side of the bloomery.
  const lx = bloomery.x - 1.02, lz = bloomery.z;
  for (const s of [-1, 1]) {
    timber(batch, 'timber', v3(lx - 0.45, 0, lz + s * 0.42), v3(lx - 0.45, 1.05, lz + s * 0.42), 0.07, 0.07, { tint: YARD_WOOD });
    timber(batch, 'timber', v3(lx + 0.3, 0, lz + s * 0.42), v3(lx + 0.3, 1.4, lz + s * 0.42), 0.07, 0.07, { tint: YARD_WOOD });
  }
  for (const s of [-1, 1]) {
    const z = lz + s * 0.42;
    timber(batch, 'timber', v3(lx - 0.49, 1.035, z), v3(lx + 0.33, 1.421, z), 0.074, 0.074, { tint: YARD_WOOD });
    timber(batch, 'timber', v3(lx - 0.45, 0.78, z), v3(lx - 0.14, 1.16, z), 0.05, 0.054, { tint: YARD_WOOD });
  }
  for (let i = 0; i < 7; i++) {
    const offset = (i - 3) * 0.136, x = lx - 0.08 + offset, y = 1.27 + offset * 0.469;
    timber(batch, 'timber', v3(x, y, lz - 0.55), v3(x, y, lz + 0.55 + 0.014 * Math.sin(i * 31)), 0.148, 0.035, { roll: 0.44, r: 0.005, tint: YARD_WOOD });
  }
  batch.part('bellows', () => {
    for (const [y, tilt] of [[0.26, 0], [0.4, 0.16]] as const) batch.add('timber', bevelBox(0.62, 0.025, 0.36, 0.01, 1), trs(lx, y, lz, 0, 0, tilt), { tint: YARD_WOOD });
    batch.add('leather', bevelBox(0.5, 0.12, 0.32, 0.05, 2), trs(lx + 0.02, 0.33, lz, 0, 0, 0.08), {});
    batch.add('iron', new CylinderGeometry(0.018, 0.03, 0.3, 8).rotateZ(-Math.PI / 2), trs(lx + 0.44, 0.28, lz), { tint: 0x6a5648 });
  });
  for (const { x, z } of [stump, dressingStone, trestles, trough, bloomery]) addBlob(batch, x, z, 1.05, 1.05);
}

/** Into the smithy's own batch, and into the yard's. */
export function buildFixedParts(indoors: PartBatch, outdoors: PartBatch, gap: readonly RoofPanel[], spots: Parameters<typeof yardUnits>[2] & Parameters<typeof yardThings>[1]): void {
  const rng = mulberry32(5150);
  hearth(indoors, rng);
  room(indoors, gap);
  yardUnits(outdoors, rng, spots);
  yardThings(outdoors, spots);
}
