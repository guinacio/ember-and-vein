/**
 * Air (docs/03 §6): the open space in lengths of half a metre, joined where they meet. One opening freshens only what is near
 * it. Two at different heights make a draught through everything between them. Smoke goes the same ways.
 */
import { ROCK, type RockAir, type Vec3 } from '../contracts/rock';
import { inBox } from './hill';
import { chunkAt, chunkKey } from './mass';
import { add, clamp01 } from './vec';
import type { World } from './world';

const FRESH = 20.9;
/** The flame dies, and the body fails, below this (%). */
export const FLAME_OUT = 15.5;
/** Seconds without air before the player falls. */
export const FAINTS_S = 25;
/** Smoke this thick chokes as surely as bad air. */
const CHOKES = 0.85;
/** Size of a length (m). Two spaces with less rock than this between them may count as one. */
const SIZE = 0.5;
/** Lengths along a chunk, and cells of the open-space grid along a length. */
const LENGTHS = ROCK.chunkM / SIZE, CELLS = ROCK.openCells / LENGTHS;
/** Exchange between still lengths (m²/s) at an opening, how far it halves and more, and the distance past which air stands dead (m). */
const STIRS = 5.4, STIRS_OVER_M = 8, DEAD_M = 19;
/** Past that distance a body's own warmth stirs the air among itself, but next to none of it trades places with the live air (m²/s). */
const STIRS_DEAD = 0.3, TRADES = 0.0004;
/** What a body and a lamp use, and a fire (% m³/s). Hurried: a shift is minutes here, not hours. */
const BODY_USES = 0.17, LAMP_USES = 0.1, FIRE_USES = 4;
const FIRE_SMOKES = 0.35;
/** Speed of the draught for a metre of height between two openings, over a metre of way (m/s). */
const DRAWS = 1.6;

interface Length {
  key: number;
  /** m³, and the way to the nearest opening (m); Infinity: shut in. */
  volume: number;
  outside: boolean;
  farM: number;
  y: number;
  next: { to: number; area: number; flow: number }[];
}
export interface SavedAir { gas: [number, number, number][]; badS: number; lampTold: boolean; faintTold: boolean }

export interface Air {
  at(p: Vec3): { oxygen: number; smoke01: number };
  report(): RockAir;
  /** One second of it. */
  second(): void;
  /** What the player notices, each tick. */
  breathe(): void;
  advance(hours: number): void;
  save(): SavedAir;
}

export function createAir(world: World, burning: () => readonly { at: Vec3; heat01: number }[], saved?: SavedAir): Air {
  const { mass } = world, { hill } = mass;
  let lengths: Length[] = [];
  let index = new Map<number, number>();
  let madeFor = -1;
  let opening = true;
  /** Oxygen (%) and smoke (0..1) of each length, by key. */
  let gas = new Map<number, [number, number]>(saved?.gas.map(([key, o, s]) => [key, [o, s]]));
  let badS = saved?.badS ?? 0, lampTold = saved?.lampTold ?? false, faintTold = saved?.faintTold ?? false;
  /** Of each chunk's grid as it was last: open cells of each length, and across its +x, +y, +z ends. */
  const counted = new Map<number, { grid: Uint8Array; volume: Float32Array }>();

  // Lengths are numbered as chunks are.
  const keyAt = (p: Vec3) => chunkKey(Math.floor(p[0] / SIZE + 1e-6), Math.floor(p[1] / SIZE + 1e-6), Math.floor(p[2] / SIZE + 1e-6));
  const count = (key: number): Float32Array | null => {
    const grid = mass.grid(key);
    if (!grid) return null;
    const was = counted.get(key);
    if (was?.grid === grid) return was.volume;
    const volume = new Float32Array(LENGTHS ** 3), N = ROCK.openCells;
    for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x += 8) {
      const byte = grid[(x + N * (z + N * y)) >> 3]!;
      if (byte) for (let b = 0; b < 8; b++) if (byte >> b & 1) volume[Math.floor((x + b) / CELLS) + LENGTHS * (Math.floor(z / CELLS) + LENGTHS * Math.floor(y / CELLS))]! += ROCK.openCellM ** 3;
    }
    counted.set(key, { grid, volume });
    return volume;
  };
  /** Open area of the wall between a length and the next one along an axis (m²). */
  const doorway = (at: Vec3, axis: number): number => {
    let open = 0;
    const [a, b] = [(axis + 1) % 3, (axis + 2) % 3], CELL = ROCK.openCellM;
    for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) {
      const p: [number, number, number] = [at[0] * SIZE, at[1] * SIZE, at[2] * SIZE];
      p[a]! += (i + 0.5) * CELL;
      p[b]! += (j + 0.5) * CELL;
      p[axis]! += SIZE - CELL / 2;
      if (!mass.isOpen(p)) continue;
      p[axis]! += CELL;
      open += Number(mass.isOpen(p));
    }
    return open * CELL ** 2;
  };

  /** A doorway is counted again only when the rock of either side has changed. */
  const doors = new Map<number, { here: Uint8Array | null; there: Uint8Array | null; area: number }>();
  const doorwayOf = (at: Vec3, axis: number, key: number, step: Vec3): number => {
    const chunkOf = (p: Vec3) => mass.grid(chunkKey(Math.floor(p[0] / LENGTHS), Math.floor(p[1] / LENGTHS), Math.floor(p[2] / LENGTHS)));
    const here = chunkOf(at), there = chunkOf(add(at, step)), id = key * 3 + axis, was = doors.get(id);
    if (was && was.here === here && was.there === there) return was.area;
    const area = doorway(at, axis);
    doors.set(id, { here, there, area });
    return area;
  };

  const chunksWithAir = (): Set<number> => {
    const out = new Set<number>();
    const take = (min: Vec3, max: Vec3) => {
      const at = (v: number) => Math.floor(v / ROCK.chunkM);
      for (let x = at(min[0]); x <= at(max[0]); x++) for (let y = at(min[1]); y <= at(max[1]); y++) for (let z = at(min[2]); z <= at(max[2]); z++) out.add(chunkKey(x, y, z));
    };
    for (const { min, max } of [...hill.openings, ...hill.airIn]) take(min, max);
    for (const key of mass.touched().keys()) for (const { solid } of mass.cells.at(key)!.pieces) take(solid.min, solid.max);
    return out;
  };

  const rebuild = () => {
    if (madeFor === mass.version()) return;
    madeFor = mass.version();
    lengths = [];
    index = new Map();
    const corners: Vec3[] = [];
    for (const chunk of [...chunksWithAir()].sort((a, b) => a - b)) {
      const volume = count(chunk);
      if (!volume) continue;
      const from = chunkAt(chunk);
      volume.forEach((v, i) => {
        if (v < 0.004) return;
        const at: Vec3 = [from[0] * LENGTHS + i % LENGTHS, from[1] * LENGTHS + Math.floor(i / LENGTHS ** 2), from[2] * LENGTHS + Math.floor(i / LENGTHS) % LENGTHS];
        const key = chunkKey(...at);
        const mouth = hill.mouths.find((box) => inBox(box, (at[0] + 0.5) * SIZE, (at[1] + 0.5) * SIZE, (at[2] + 0.5) * SIZE));
        index.set(key, lengths.push({ key, volume: v, outside: mouth !== undefined, farM: mouth ? 0 : Infinity, y: mouth ? (mouth.min[1] + mouth.max[1]) / 2 : 0, next: [] }) - 1);
        corners.push(at);
      });
    }
    lengths.forEach((one, i) => [0, 1, 2].forEach((axis) => {
      const step = [0, 1, 2].map((k) => Number(k === axis)) as unknown as Vec3;
      const to = index.get(chunkKey(...add(corners[i]!, step)));
      if (to === undefined) return;
      const area = doorwayOf(corners[i]!, axis, one.key, step);
      if (area < 0.005) return;
      one.next.push({ to, area, flow: 0 });
      lengths[to]!.next.push({ to: i, area, flow: 0 });
    }));
    const queue = lengths.map((_, i) => i).filter((i) => lengths[i]!.outside);
    for (const i of queue) for (const { to } of lengths[i]!.next) if (lengths[to]!.farM === Infinity) {
      lengths[to]!.farM = lengths[i]!.farM + SIZE;
      queue.push(to);
    }
    // Warm air rises to the higher opening and draws fresh air in at the lower, if there is a way between them.
    const heights = lengths.filter((one) => one.outside).map((one) => one.y), top = Math.max(...heights);
    const reached = new Set(lengths.flatMap((one, i) => (one.outside && one.y === top ? [i] : [])));
    for (const i of reached) for (const { to } of lengths[i]!.next) reached.add(to);
    if ([...reached].some((i) => lengths[i]!.outside && top - lengths[i]!.y > 2.5)) {
      const pull = lengths.map((one) => (one.outside ? one.y : 0));
      const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
      lengths.forEach((one, i) => void (one.outside || (pull[i] = mean)));
      for (let n = 0; n < 400; n++) for (let k = 0; k < lengths.length; k++) {
        const i = n % 2 ? lengths.length - 1 - k : k, one = lengths[i]!;
        if (one.outside || !one.next.length) continue;
        let sum = 0, area = 0;
        for (const door of one.next) {
          sum += pull[door.to]! * door.area;
          area += door.area;
        }
        pull[i] = sum / area;
      }
      lengths.forEach((one, i) => one.next.forEach((door) => void (door.flow = one.outside && lengths[door.to]!.outside ? 0 : (pull[door.to]! - pull[i]!) * (door.area / SIZE) * DRAWS * 4)));
    }
    // Air that was here stays; what was just dug takes the air beside it.
    const was = gas;
    gas = new Map();
    for (const one of lengths) {
      // In a hill just opened from a save, what is not named there is fresh.
      const beside = opening ? undefined : one.next.map(({ to }) => was.get(lengths[to]!.key)).find((g) => g);
      gas.set(one.key, was.get(one.key) ?? (beside ? [...beside] : [FRESH, 0]));
    }
    opening = false;
  };

  /** Lets the air mix for some seconds, however many: each length settles against its neighbours. */
  const mix = (seconds: number, uses: ReadonlyMap<number, [number, number]>) => {
    const now = lengths.map((one) => gas.get(one.key)!);
    const before = now.map(([o, s]) => [o, s] as const);
    const stir = (one: Length) => (one.farM === Infinity ? 0 : STIRS * Math.exp(-one.farM / STIRS_OVER_M));
    const stirs = lengths.map(stir), dead = lengths.map((one) => one.farM > DEAD_M);
    // To and fro, so that it carries the length of the drift in a few passes, and no longer than it still changes.
    let changes = 1;
    for (let n = 0; n < 16 && changes > 1e-4; n++) {
      changes = 0;
      for (let k = 0; k < lengths.length; k++) {
        const i = n % 2 ? lengths.length - 1 - k : k, one = lengths[i]!, mine = now[i]!;
        if (one.outside) {
          mine[0] = FRESH;
          mine[1] = 0;
          continue;
        }
        let weight = one.volume, o = before[i]![0] * one.volume, s = before[i]![1] * one.volume;
        for (const { to, area, flow } of one.next) {
          const trade = dead[i] !== dead[to] ? TRADES : dead[i] ? STIRS_DEAD : Math.min(stirs[i]!, stirs[to]!);
          // `flow` below zero comes in.
          const w = seconds * ((area / SIZE) * trade + Math.max(0, -flow));
          weight += w;
          o += w * now[to]![0];
          s += w * now[to]![1];
        }
        const used = uses.get(one.key);
        if (used) {
          o -= used[0] * seconds;
          s += used[1] * seconds;
        }
        const oxygen = Math.max(6, Math.min(FRESH, o / weight)), smoke = clamp01(s / weight);
        changes = Math.max(changes, Math.abs(oxygen - mine[0]), Math.abs(smoke - mine[1]));
        mine[0] = oxygen;
        mine[1] = smoke;
      }
    }
  };
  /** Air as good as fresh is fresh: a save leaves it out, and the hill goes on from what the save says. */
  const settle = () => {
    for (const one of gas.values()) {
      if (one[0] > FRESH - 1e-3) one[0] = FRESH;
      if (one[1] < 1e-4) one[1] = 0;
    }
  };
  const lengthAt = (p: Vec3): number => {
    // The length round the head, or the nearest open one below it.
    for (const down of [0, -0.6, -1.2, 0.5]) {
      const i = index.get(keyAt(add(p, [0, down, 0])));
      if (i !== undefined) return i;
    }
    return -1;
  };
  const head = () => add(world.player.at, [0, world.player.heightM - 0.25, 0]);
  const usesNow = () => {
    const uses = new Map<number, [number, number]>();
    const use = (p: Vec3, o: number, s: number) => {
      const i = lengthAt(p);
      if (i < 0) return;
      const { key } = lengths[i]!, was = uses.get(key) ?? [0, 0];
      uses.set(key, [was[0] + o, was[1] + s]);
    };
    use(head(), BODY_USES + (world.player.lampLit ? LAMP_USES : 0), 0);
    for (const { at, heat01 } of burning()) use(add(at, [0, 0.5, 0]), FIRE_USES * heat01, FIRE_SMOKES * heat01);
    return uses;
  };

  const air: Air = {
    at(p) {
      rebuild();
      const i = lengthAt(p);
      const [oxygen, smoke01] = i < 0 ? [FRESH, 0] : gas.get(lengths[i]!.key)!;
      return { oxygen, smoke01 };
    },
    report() {
      const { oxygen, smoke01 } = air.at(head());
      const i = lengthAt(head());
      let draught: Vec3 = [0, 0, 0];
      if (i >= 0) {
        const one = lengths[i]!, from = chunkAt(one.key);
        for (const { to, area, flow } of one.next) {
          const there = chunkAt(lengths[to]!.key);
          draught = add(draught, [there[0] - from[0], there[1] - from[1], there[2] - from[2]], flow / Math.max(area, 0.05) / 8);
        }
      }
      return { oxygen, smoke01, draught };
    },
    second() {
      rebuild();
      if (lengths.length) mix(1, usesNow());
      settle();
    },
    breathe() {
      const { oxygen, smoke01 } = air.at(head());
      if (oxygen >= FLAME_OUT + 0.5) lampTold = false;
      if (oxygen < FLAME_OUT && world.player.lampLit && !lampTold) {
        lampTold = true;
        world.tell({ type: 'air', what: 'lampOut' });
      }
      const bad = oxygen < FLAME_OUT || smoke01 > CHOKES;
      badS = bad ? badS + ROCK.dt : 0;
      if (!bad) faintTold = false;
      if (badS >= FAINTS_S && !faintTold) {
        faintTold = true;
        world.tell({ type: 'air', what: 'fainted' });
      }
    },
    advance(hours) {
      rebuild();
      // The player is elsewhere for these hours. A day's hour is six minutes of play.
      const seconds = hours * 360, steps = Math.min(40, Math.ceil(seconds / 10));
      const uses = new Map<number, [number, number]>();
      if (lengths.length) for (let n = 0; n < steps; n++) mix(seconds / steps, uses);
      settle();
    },
    save() {
      rebuild();
      return { gas: [...gas].filter(([, [o, s]]) => o < FRESH || s > 0).map(([key, [o, s]]) => [key, o, s]), badS, lampTold, faintTold };
    },
  };
  return air;
}
