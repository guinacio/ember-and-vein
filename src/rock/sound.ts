/** Sounding the rock with a tap (docs/03 §3): what rings, knocks, drums or rattles is really there. */
import type { SoundKind, Vec3 } from '../contracts/rock';
import { STUFF } from '../contracts/stuff';
import { heated } from './hold';
import type { Block, RockMass } from './mass';
import { add, clamp01, dot } from './vec';

/** How far a tap hears (m). */
export const HEARS_M = 1.5;
const STEP_M = 0.05;
/** Rock this much heavier than limestone sounds dead. */
const HEAVY = 1.12;
/** Earth swallows a tap, unless what is struck or lies this close behind it (m) has at least this share of ore. */
const CLOSE_M = 0.4, RICH_01 = 0.3;

export interface Sounded { kind: SoundKind; pitchHz: number; lastsS: number; gain: number }

const density = ({ cell: { layer, ore01 } }: Block) => (layer.ore ? ore01 * STUFF[layer.ore.stuff]!.density : 0) + (1 - (layer.ore ? ore01 : 0)) * STUFF[layer.waste]!.density;

/** Share of what holds a block from behind and all round that has let go. */
function looseness(mass: RockMass, block: Block, dir: Vec3): { behind01: number; all01: number } {
  let behind = 0, behindOpen = 0, all = 0, allOpen = 0;
  for (const one of mass.touch(block).contacts) {
    const open = one.other ? mass.opened(block, one) : 0;
    all += one.area;
    allOpen += open * one.area;
    if (dot(one.face.n, dir) < 0.6) continue;
    behind += one.area;
    behindOpen += open * one.area;
  }
  // A block with nothing behind it hangs by its sides.
  return { behind01: behind > 0 ? behindOpen / behind : 1, all01: all > 0 ? allOpen / all : 1 };
}

const knock = (near01: number, heavy: number): Sounded => ({ kind: 'knock', pitchHz: Math.max(175, 310 - 70 * near01 - 120 * heavy), lastsS: 0.1, gain: 0.5 + 0.3 * near01 });
/** Earth neither rings nor rattles, and it weighs little beside rock. Lumps of ore in it are what a tap finds. */
function soundEarth(mass: RockMass, struck: Block, at: Vec3, dir: Vec3): Sounded | null {
  let block: Block | null = struck;
  for (let s = 0; s <= CLOSE_M; s += STEP_M) {
    if (s > 0) block = mass.blockAt(add(at, dir, s));
    if (block && block.cell.ore01 >= RICH_01) return knock(1 - s / HEARS_M, block.cell.ore01 - RICH_01);
  }
  return null;
}

/** What a tap on a standing block at `at` sounds like, listening along `dir` into the rock. `hangs`: its bed is a roof that is giving. Null: nothing to hear. */
export function sound(mass: RockMass, block: Block, at: Vec3, dir: Vec3, hangs = false): Sounded | null {
  if (block.cell.layer.soft) return soundEarth(mass, block, at, dir);
  const { behind01, all01 } = looseness(mass, block, dir);
  if (hangs || (behind01 > 0.6 && all01 > 0.5)) return { kind: 'rattle', pitchHz: 210 - 90 * clamp01(all01), lastsS: 0.08, gain: 0.8 };
  const own = density(block);
  let passed = block;
  for (let s = STEP_M; s <= HEARS_M; s += STEP_M) {
    const p = add(at, dir, s);
    const near01 = 1 - s / HEARS_M;
    if (s > 0.15 && mass.isOpen(p)) return { kind: 'drum', pitchHz: 90 + 75 * near01, lastsS: 0.45, gain: 0.5 + 0.4 * near01 };
    passed = mass.blockAt(p) ?? passed;
    const heavy = Math.max(own, density(passed)) / STUFF.limestone!.density;
    if (heavy > HEAVY) return knock(near01, heavy - HEAVY);
  }
  const { ringHz } = block.cell.layer;
  return { kind: 'ring', pitchHz: Math.max(620, Math.min(920, ringHz * (0.9 + 0.1 * heated(block.heat01)) * (1 - 0.12 * all01))), lastsS: 0.2, gain: 0.7 };
}
