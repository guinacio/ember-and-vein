/** Pieces a player could have made, for the tests of the Journey: a shape, a make-up and a hardness, without the hours at the anvil. */
import * as THREE from 'three';
import type { Pattern } from '../../src/contracts/billet';
import { BILLET } from '../../src/contracts/constants';
import type { Composition, NewItem, Origin, PieceItem } from '../../src/contracts/item';
import type { Handle } from '../../src/contracts/tool';
import type { Eye } from '../../src/contracts/workpiece';
import { oldPiece, reading as readAt, shaped, type Outline } from '../../src/core/journey/pieces';
import { forge } from '../../src/forge';
import { abrade, flatWidth, MEET_FLAT_M, toolNormal, workedEdge } from '../../src/forge/bench';
import { profile } from '../../src/forge/patterns';
import { sever } from '../../src/forge/sever';
import { GRIND } from '../../src/game/stations/grindstone';

const N = BILLET.stations;
export const CLEAN: Composition = { c: 0.1, s: 0.01, p: 0.03, slag: 1 };
export const STEEL: Composition = { c: 0.6, s: 0.01, p: 0.03, slag: 0.5 };

export interface Make {
  name?: string;
  lengthM: number;
  outline: Outline;
  iron?: Composition;
  /** Hardness by place along the piece, 0 the tang (HV, before what phosphorus adds). Annealed when left out. */
  hv?: number | ((t: number) => number);
  /** In the plane of its width, toward +u; or the flat way, toward +v. */
  bend?: { from: number; to: number; rad: number; flat?: boolean };
  eye?: Partial<Eye>;
  crack?: (i: number) => number;
  /** An edge bevelled along the tip half, to this corner (rad). */
  bevelRad?: number;
  origin?: Origin;
}

export function make({ name = 'Bar', lengthM, outline, iron = CLEAN, hv, bend, eye, crack, bevelRad, origin }: Make): Extract<NewItem, { kind: 'piece' }> {
  const shape = shaped(lengthM, outline);
  if (bevelRad) for (let i = N >> 1; i < N; i++) bevel(shape.section, i, bevelRad);
  if (bend) shape.bend = Float32Array.from({ length: 2 * N }, (_, k) => (k % 2 === (bend.flat ? 0 : 1) && k >> 1 >= bend.from && k >> 1 < bend.to ? bend.rad / (bend.to - bend.from) : 0));
  return oldPiece({
    name, shape, composition: iron, ...(crack ? { crack } : {}), ...(origin ? { origin } : {}), ...(hv === undefined ? {} : { hv: typeof hv === 'number' ? () => hv : hv }),
    ...(eye ? { eyes: [{ station: 4, along01: 0.5, axisRad: Math.PI / 2, acrossM: 0, lengthM: 0.022, widthM: 0.014, depth01: 1, ...eye }] } : {}),
  }, 6, { at: 'hands' });
}

/** The ruin's pick as the anvil gives it back: its point drawn out to this (m), as hard as this, and on a handle. */
export const pickHead = (pointM: number, hv: number, handle: Partial<Handle> = {}): Extract<NewItem, { kind: 'piece' }> => ({
  ...make({
    name: 'Pick', lengthM: 0.42, outline: [[0, 0.02, 0.016], [0.42, 0.036, 0.026], [0.8, 0.018, 0.016], [1, 0.013, pointM]], iron: { c: 0.45, s: 0.012, p: 0.03, slag: 1.2 }, hv,
    eye: { station: 20, along01: 0, lengthM: 0.032, widthM: 0.018 },
  }),
  handle: { wood: 'ash', moisture01: 0.12, kind: 'eye', loose01: 0, ...handle },
});

/** Turns the right half of a rectangular outline into an edge: a wedge whose point is `rad` wide. */
function bevel(section: Float32Array, i: number, rad: number): void {
  const R = BILLET.radial;
  let u1 = 0, v1 = 0;
  for (let j = 0; j < R; j++) [u1, v1] = [Math.max(u1, section[(i * R + j) * 2]!), Math.max(v1, section[(i * R + j) * 2 + 1]!)];
  for (let j = 0; j < R; j++) {
    const k = (i * R + j) * 2;
    const most = Math.tan(rad / 2) * (u1 - section[k]!);
    section[k + 1] = Math.sign(section[k + 1]!) * Math.min(Math.abs(section[k + 1]!), most);
  }
}

/** A bar drawn all along to a guide, and then perhaps parted: the last `partedM` of it. */
export function drawnTo(pattern: Pattern, lengthM: number, partedM?: number): PieceItem {
  const item = asItem(make({ lengthM, outline: [[0, 1, 1], [1, 1, 1]] }));
  const { section } = item.piece.shape;
  for (let k = 0; k < section.length; k += 2) {
    const { width, height } = profile(pattern, Math.floor(k / (2 * BILLET.radial)));
    section[k]! *= width;
    section[k + 1]! *= height;
  }
  const cut = partedM === undefined ? null : sever(item.piece.shape, lengthM - partedM, 'tip');
  if (cut && 'blocked' in cut) throw new Error(cut.blocked);
  return { ...item, piece: { ...item.piece, guide: pattern, shape: cut?.shape ?? item.piece.shape, status: { ...item.piece.status, worked: true } } };
}

/** Its tip half ground on the wheel, this far tilted, on both faces of the edge toward +u, until the bevels meet or the wheel takes no more. */
export function ground(item: PieceItem, tiltDeg: number): PieceItem {
  let { shape } = item.piece;
  const lengthM = forge.lengthM(shape), tilt = (tiltDeg * Math.PI) / 180;
  for (let fromM = lengthM / 2; fromM < lengthM; fromM += 2 * GRIND.halfBandM) {
    for (let bitten = true; bitten;) {
      bitten = false;
      for (const [roll, tiltRad] of [[0, tilt], [Math.PI, -tilt]] as const) {
        const [nu, nv] = toolNormal(roll, tiltRad), edgeDir = workedEdge(roll, tiltRad)!;
        const pass = abrade(shape, { fromM, toM: fromM + 2 * GRIND.halfBandM, nu, nv, depthM: 6e-5, minEdgeM: GRIND.minEdgeM, edgeDir });
        shape = pass.shape;
        bitten ||= pass.touched.some((i) => flatWidth(shape.section, i, ...edgeDir) > MEET_FLAT_M);
      }
    }
  }
  return { ...item, piece: { ...item.piece, shape } };
}

/** What a tool rule sees of a piece, long after it was put down. */
export const reading = (item: Pick<PieceItem, 'piece' | 'rest'>) => readAt(item, item.rest.atH + 24);

/** The hottest a look is painted (K). */
export function drawnK(look: THREE.Object3D): number {
  let hottest = 0;
  look.traverse((part) => {
    if (part instanceof THREE.Mesh) for (const k of part.geometry.getAttribute('aTempK')?.array ?? []) hottest = Math.max(hottest, k);
  });
  return hottest;
}

export const asItem = (made: Extract<NewItem, { kind: 'piece' }>, id = 1): PieceItem => ({ ...made, id });

const WEDGE: Outline = [[0, 0.026, 0.022], [1, 0.024, 0.004]];
/** The right piece for each commission, and the same one with the old flaw (docs/06 §3). */
export const RIGHT = {
  alden: (more: Partial<Make> = {}) => make({ name: 'Wedge', lengthM: 0.15, outline: WEDGE, iron: { ...CLEAN, p: 0.04 }, ...more }),
  mara: (more: Partial<Make> = {}) => make({
    name: 'Pruning hook', lengthM: 0.3, outline: [[0, 0.014, 0.01], [0.3, 0.022, 0.006], [1, 0.02, 0.004]], iron: STEEL, hv: 560, bend: { from: 26, to: 44, rad: 1.5 }, bevelRad: 0.5, ...more,
  }),
  miller: (more: Partial<Make> = {}) => make({ name: 'Strap hinge', lengthM: 0.28, outline: [[0, 0.034, 0.011], [1, 0.026, 0.011]], bend: { from: 30, to: 38, rad: 1.4, flat: true }, eye: {}, ...more }),
  corin: (more: Partial<Make> = {}) => make({ name: 'Flat spring', lengthM: 0.5, outline: [[0, 0.02, 0.004], [1, 0.02, 0.0036]], iron: STEEL, hv: 450, ...more }),
};
