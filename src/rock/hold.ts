/**
 * Why a block stays and when it comes (docs/03 §2.3): what it rests on, friction where it is squeezed, and the bonds
 * that are left. If weight and push beat all three in a direction that is free, it moves that way. Undercutting, prying
 * and keying all follow from this one rule.
 */
import type { Vec3 } from '../contracts/rock';
import { massOf, type Block, type Contact, type RockMass } from './mass';
import { add, clamp01, cross, dot, length, scale, unit } from './vec';

const G = 9.81;
const FRICTION = 0.6;
/** The squeeze of the hill on the sides of a block (Pa). */
const SQUEEZE = 1200;
/** Play in the joints: a block turned this little against its neighbour still slides past it. Rock that fire has cracked gives more. */
const PLAY = 0.045, HOT_PLAY = 0.14;
/** Contacts smaller than this break off as the block moves (m²). */
const CRUMB_M2 = 6e-4;
/** What heat leaves of the strength of rock: a fifth. */
export const heated = (heat01: number) => 1 - 0.8 * clamp01(heat01);

/** Newtons that would tear a contact open now. */
export function holds(mass: RockMass, block: Block, contact: Contact): number {
  if (!contact.other) return Infinity;
  return contact.bond * heated(Math.max(block.heat01, contact.other.heat01)) * (1 - mass.opened(block, contact)) * contact.area;
}

export interface Way {
  dir: Vec3;
  /** Newtons along `dir`, and against it. Above 1 between them, it moves. */
  drive: number;
  held: number;
}

/** The free direction in which the block is nearest to moving under its weight and `push` (N). Null: it is keyed in. */
export function wayOut(mass: RockMass, block: Block, push: Vec3 = [0, 0, 0]): Way | null {
  const { contacts, bare } = mass.touch(block);
  const real = contacts.filter((one) => one.area > CRUMB_M2);
  const normals: Vec3[] = [];
  for (const { face } of real) if (!normals.includes(face.n)) normals.push(face.n);
  const weight = massOf(block) * G;
  const force = add(push, [0, -weight, 0]);
  const ways: Vec3[] = [[0, -1, 0]];
  if (length(push) > 0) ways.push(unit(push), unit(force));
  block.solid.faces.forEach((face, i) => void (bare[i]! > CRUMB_M2 && ways.push(face.n)));
  for (const n of normals) {
    ways.push(scale(n, -1));
    // Sliding down along a face.
    const along = add([0, -1, 0], n, n[1]);
    if (length(along) > 0.05) ways.push(unit(along));
  }
  for (let i = 0; i < normals.length; i++) for (let j = 0; j < i; j++) {
    const edge = cross(normals[i]!, normals[j]!);
    if (length(edge) > 0.2) ways.push(unit(edge), scale(unit(edge), -1));
  }
  const play = PLAY + HOT_PLAY * block.heat01;
  let best: Way | null = null;
  for (const dir of ways) {
    const drive = dot(force, dir);
    if (drive <= 0 || normals.some((n) => dot(n, dir) > play)) continue;
    let held = 0, rests = 0;
    for (const one of real) {
      const along = dot(one.face.n, dir);
      held += holds(mass, block, one);
      if (Math.abs(along) < 0.4 && one.other) held += FRICTION * SQUEEZE * one.area;
      if (along > -0.4) rests = Math.max(rests, dot(force, one.face.n));
    }
    held += FRICTION * rests;
    if (!best || drive - held > best.drive - best.held) best = { dir, drive, held };
  }
  return best;
}
export const comes = (way: Way): boolean => way.drive > way.held;
