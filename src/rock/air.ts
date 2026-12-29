/**
 * Air (docs/03 §6): the open space in lengths of half a metre, joined where they meet. One opening freshens only what is near
 * it. Two at different heights make a draught through everything between them. Smoke goes the same ways.
 */
import { ROCK, type RockAir, type Vec3 } from '../contracts/rock';
import { createDraught } from './draught';
import { createLengths, lengthKeyAt, SIZE, type Lengths } from './lengths';
import { chunkAt } from './mass';
import { add, clamp01, sub } from './vec';
import type { World } from './world';

const FRESH = 20.9;
/** The flame dies, and the body fails, below this (%). */
export const FLAME_OUT = 15.5;
/** Seconds without air before the player falls. */
export const FAINTS_S = 25;
/** Smoke this thick chokes as surely as bad air. */
const CHOKES = 0.85;
/** Exchange between still lengths (m²/s) at an opening, how far it halves and more, and the distance past which air stands dead (m). */
const STIRS = 5.4, STIRS_OVER_M = 8, DEAD_M = 19;
/** Past that distance a body's own warmth stirs the air among itself, but next to none of it trades places with the live air (m²/s). */
const STIRS_DEAD = 0.3, TRADES = 0.0004;
/** What a body and a lamp use, and a fire (% m³/s). Hurried: a shift is minutes here, not hours. */
const BODY_USES = 0.17, LAMP_USES = 0.1, FIRE_USES = 4;
const FIRE_SMOKES = 0.35;

export interface SavedAir { gas: [number, number, number][]; badS: number; lampTold: boolean; faintTold: boolean }

export interface Air {
  at(p: Vec3): { oxygen: number; smoke01: number };
  report(): RockAir;
  /** One second of it. */
  second(): void;
  /** What the player notices, each tick. */
  breathe(): void;
  /** Hours pass with nobody there: `burning` says what still burns some seconds into them. */
  advance(hours: number, burning: (laterS: number) => readonly Burning[]): void;
  save(): SavedAir;
}

export interface Burning { at: Vec3; heat01: number }
/** What is used of the oxygen in a length (% m³/s), and the smoke put into it. */
type Uses = Map<number, [number, number]>;

export function createAir(world: World, burning: () => readonly Burning[], saved?: SavedAir): Air {
  const lengthsNow = createLengths(world.mass), draughtIn = createDraught();
  let lengths: Lengths | null = null;
  let flow: Float64Array = new Float64Array(0);
  /** What a doorway lets through each second by stirring and by draught (m³/s), for the length that takes it in. */
  let trade = new Float64Array(0);
  /** Oxygen (%) and smoke (0..1) of each length. */
  let oxygen = new Float64Array(0), smoke = new Float64Array(0);
  let badS = saved?.badS ?? 0, lampTold = saved?.lampTold ?? false, faintTold = saved?.faintTold ?? false;

  /** The lengths as they are now, with the air that was in them. */
  const current = (): Lengths => {
    const now = lengthsNow();
    if (now === lengths) return now;
    const { keys, index, first, to, area, farM, volume } = now, n = keys.length, was = lengths, had = [oxygen, smoke] as const;
    oxygen = new Float64Array(n).fill(FRESH);
    smoke = new Float64Array(n);
    if (!was) for (const [key, o, s] of saved?.gas ?? []) {
      // In a hill just opened from a save, what is not named there is fresh.
      const i = index.get(key);
      if (i !== undefined) [oxygen[i], smoke[i]] = [o, s];
    } else for (let i = 0; i < n; i++) {
      // Air that was here stays; what was just dug takes the air beside it.
      let from = was.index.get(keys[i]!);
      for (let k = first[i]!; from === undefined && k < first[i + 1]!; k++) from = was.index.get(keys[to[k]!]!);
      if (from !== undefined) [oxygen[i], smoke[i]] = [had[0][from]!, had[1][from]!];
    }
    flow = draughtIn(now);
    trade = new Float64Array(to.length);
    const stirs = Float64Array.from(farM, (far) => (far === Infinity ? 0 : STIRS * Math.exp(-far / STIRS_OVER_M)));
    for (let i = 0; i < volume.length; i++) for (let k = first[i]!; k < first[i + 1]!; k++) {
      const dead = farM[i]! > DEAD_M, by = dead !== farM[to[k]!]! > DEAD_M ? TRADES : dead ? STIRS_DEAD : Math.min(stirs[i]!, stirs[to[k]!]!);
      // `flow` below zero comes in.
      trade[k] = (area[k]! / SIZE) * by + Math.max(0, -flow[k]!);
    }
    return (lengths = now);
  };

  /** Lets the air mix for a second: each length settles against its neighbours. False: it stood still. */
  const mix = (uses: Uses): boolean => {
    const { volume, mouthY, first, to } = current(), n = volume.length;
    const o0 = oxygen.slice(), s0 = smoke.slice(), usedO = new Float64Array(n), usedS = new Float64Array(n);
    for (const [i, [o, s]] of uses) [usedO[i], usedS[i]] = [o, s];
    // To and fro, so that it carries the length of the drift in a few passes, and no longer than it still changes.
    let changes = 1, moved = false;
    for (let pass = 0; pass < 16 && changes > 1e-4; pass++) {
      changes = 0;
      for (let k = 0; k < n; k++) {
        const i = pass % 2 ? n - 1 - k : k;
        if (!Number.isNaN(mouthY[i]!)) {
          oxygen[i] = FRESH;
          smoke[i] = 0;
          continue;
        }
        let weight = volume[i]!, o = o0[i]! * weight - usedO[i]!, s = s0[i]! * weight + usedS[i]!;
        for (let door = first[i]!; door < first[i + 1]!; door++) {
          const w = trade[door]!;
          weight += w;
          o += w * oxygen[to[door]!]!;
          s += w * smoke[to[door]!]!;
        }
        o = Math.max(6, Math.min(FRESH, o / weight));
        s = clamp01(s / weight);
        changes = Math.max(changes, Math.abs(o - oxygen[i]!), Math.abs(s - smoke[i]!));
        oxygen[i] = o;
        smoke[i] = s;
      }
      moved ||= changes > 1e-6;
    }
    return moved;
  };
  /** Air as good as fresh is fresh: a save leaves it out, and the hill goes on from what the save says. */
  const settle = () => {
    for (let i = 0; i < oxygen.length; i++) {
      if (oxygen[i]! > FRESH - 1e-3) oxygen[i] = FRESH;
      if (smoke[i]! < 1e-4) smoke[i] = 0;
    }
  };
  const lengthAt = (p: Vec3): number => {
    // The length round the head, or the nearest open one below it.
    for (const down of [0, -0.6, -1.2, 0.5]) {
      const i = current().index.get(lengthKeyAt(add(p, [0, down, 0])));
      if (i !== undefined) return i;
    }
    return -1;
  };
  const head = () => add(world.player.at, [0, world.player.heightM - 0.25, 0]);
  const use = (uses: Uses, p: Vec3, o: number, s: number) => {
    const i = lengthAt(p);
    if (i < 0) return;
    const was = uses.get(i) ?? [0, 0];
    uses.set(i, [was[0] + o, was[1] + s]);
  };
  const usesOf = (fires: readonly Burning[]): Uses => {
    const uses: Uses = new Map();
    for (const { at, heat01 } of fires) use(uses, add(at, [0, 0.5, 0]), FIRE_USES * heat01, FIRE_SMOKES * heat01);
    return uses;
  };

  const air: Air = {
    at(p) {
      const i = lengthAt(p);
      return i < 0 ? { oxygen: FRESH, smoke01: 0 } : { oxygen: oxygen[i]!, smoke01: smoke[i]! };
    },
    report() {
      const i = lengthAt(head());
      let draught: Vec3 = [0, 0, 0];
      if (i >= 0) {
        const { keys, first, to, area } = current(), from = chunkAt(keys[i]!);
        for (let k = first[i]!; k < first[i + 1]!; k++) draught = add(draught, sub(chunkAt(keys[to[k]!]!), from), flow[k]! / Math.max(area[k]!, 0.05) / 8);
      }
      return { ...air.at(head()), draught };
    },
    second() {
      const uses = usesOf(burning());
      use(uses, head(), BODY_USES + (world.player.lampLit ? LAMP_USES : 0), 0);
      mix(uses);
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
    advance(hours, burningThen) {
      // The player breathes elsewhere for these hours. A day's hour is six minutes of play, and its seconds count one by one,
      // as they do in play, until the last fire is out and the air stands still.
      for (let s = 1; s <= hours * 360; s++) {
        const lit = burningThen(s);
        if (!mix(usesOf(lit)) && !lit.length) break;
      }
      settle();
    },
    save() {
      const { keys } = current();
      return { gas: keys.flatMap((key, i): SavedAir['gas'] => (oxygen[i]! < FRESH || smoke[i]! > 0 ? [[key, oxygen[i]!, smoke[i]!]] : [])), badS, lampTold, faintTold };
    },
  };
  return air;
}
