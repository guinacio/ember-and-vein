/**
 * Shared wiring for the bench stations (M6, vise and grindstone): bar-frame geometry in the world, tool poses,
 * the side-view readout, and turning a tool pass into effects. Station rules live in `game/stations`.
 */
import * as THREE from 'three';
import { BILLET } from '../../contracts/constants';
import type { BilletShape } from '../../contracts/billet';
import type { AnvilReadout } from '../../contracts/presentation';
import type { SimSnapshot } from '../../contracts/sim';
import type { StationEffect } from '../../contracts/station';
import type { FinishLevel, Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import {
  abrade, bevelsMeet, edgeThickness, edgeWidth, flatWidth, readoutEdge, stationAt, stationsIn, supportOf, toolNormal, workedEdge,
} from '../../forge/bench';
import { crossSection, minWidth } from '../../forge/shape';
import { edgeGrade, withToolFinish } from '../../game/finish';
import { holeAtM, isThrough, throughDepthM } from '../../game/holes';
import { remapFinish } from '../workpiece';
import type { createBilletRig } from '../billetRig';

const R = BILLET.radial;
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** Pose of the bar: the tang end's world pose (before the roll) and the roll. */
export interface BarPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  rollRad: number;
}

/** World point of bar-frame point (x along the bar, section u, v incl. offset). Mesh local is (x, y = v, z = u). */
export function barPoint(bar: BarPose, x: number, u: number, v: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(x, v, u).applyAxisAngle(X_AXIS, bar.rollRad).applyQuaternion(bar.quaternion).add(bar.position);
}

/** World direction of section-plane direction (u, v). */
export function barDirection(bar: BarPose, u: number, v: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(0, v, u).applyAxisAngle(X_AXIS, bar.rollRad).applyQuaternion(bar.quaternion).normalize();
}

const basis = new THREE.Matrix4();
const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();

/** Where a flat tool bears on the bar (G1): it rides the highest metal under it, not the aim. */
export interface Bite {
  /** The station with the highest support along the tool normal under the band: the one the tool bears on. */
  station: number;
  /** That support, in the bar frame (m). */
  highM: number;
  /** How far the aim's station lies below it (m): 0 when the tool bears at the aim. */
  gapM: number;
  /** From the aim to the middle of the bite's slab (m), positive toward the tip. */
  alongM: number;
}

/** Supports this close to the highest (m) count as level with it: a bar ground flat bears at the aim. */
const LEVEL_M = 1e-6;

/**
 * Where a flat tool with outward normal (nu, nv) over [fromM, toM] bears: the band's high point, as `abrade` cuts
 * to it and `toolPose` lays the tool on it, and how far the aim at `aimM` lies below it. A forged bar is never flat,
 * so a wheel 24 mm across can grind a bend beside the aim for tens of seconds before it reaches the aim. Null for an
 * empty band.
 */
export function biteOf(shape: BilletShape, fromM: number, toM: number, nu: number, nv: number, aimM = (fromM + toM) / 2): Bite | null {
  const aim = stationAt(shape, aimM);
  let station = -1, highM = -Infinity, aimHighM = -Infinity;
  for (const { station: i } of stationsIn(shape, fromM, toM)) {
    const support = supportOf(shape, i, nu, nv);
    if (support > highM) {
      highM = support;
      station = i;
    }
    if (i === aim) aimHighM = support;
  }
  if (station < 0) return null;
  const hasAim = Number.isFinite(aimHighM);
  if (hasAim && highM - aimHighM <= LEVEL_M) station = aim;
  let start = 0;
  for (let i = 0; i < station; i++) start += shape.ds[i]!;
  return { station, highM, gapM: hasAim ? Math.max(0, highM - aimHighM) : 0, alongM: start + shape.ds[station]! / 2 - aimM };
}

/**
 * A bite in words, in tip and tang words because the grindstone's strip is mirrored: where it lies from the aim
 * (`9 mm toward the tip`) and how far below it the aim is (`0.6 mm`; hundredths under a tenth).
 */
export function biteWords(bite: Bite): { where: string; gap: string } {
  const gapMm = bite.gapM * 1000;
  return {
    where: `${Math.round(Math.abs(bite.alongM) * 1000)} mm toward the ${bite.alongM >= 0 ? 'tip' : 'tang'}`,
    gap: `${gapMm.toFixed(gapMm < 0.1 ? 2 : 1)} mm`,
  };
}

/** The bite in the stats line: `wheel on a high spot 9 mm toward the tip · aim 0.6 mm below`. */
export function highSpotText(tool: string, bite: Bite): string {
  const { where, gap } = biteWords(bite);
  return `${tool} on a high spot ${where} · aim ${gap} below`;
}

/**
 * Pose of a tool at the high point of the band, its face normal along (nu, nv), stroking across the bar (or along
 * it), advanced by its stroke travel and sunk by `sinkM` (a saw in its kerf).
 */
export function toolPose(bar: BarPose, piece: Readonly<Workpiece>, band: { fromM: number; toM: number }, nu: number, nv: number,
  opts: { along: boolean; travel: number; sinkM: number; spinRad?: number; at?: { x: number; u: number; v: number } },
): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
  const { shape } = piece;
  let position: THREE.Vector3;
  if (opts.at) {
    // A point given in the bar frame (the brace's bit, where its hole goes).
    position = barPoint(bar, opts.at.x, opts.at.u, opts.at.v, new THREE.Vector3());
  } else {
    const high = biteOf(shape, band.fromM, band.toM, nu, nv)?.highM ?? 0;
    const reach = high - opts.sinkM;
    position = barPoint(bar, (band.fromM + band.toM) / 2, nu * reach, nv * reach, new THREE.Vector3());
  }
  barDirection(bar, nu, nv, ay);
  const along = ax.copy(X_AXIS).applyQuaternion(bar.quaternion);
  if (opts.along) ax.copy(along);
  else ax.crossVectors(ay, along).normalize();
  if (opts.spinRad) ax.applyAxisAngle(ay, opts.spinRad);
  position.addScaledVector(ax, opts.travel);
  az.crossVectors(ax, ay).normalize();
  basis.makeBasis(ax, ay, az);
  return { position, quaternion: new THREE.Quaternion().setFromRotationMatrix(basis) };
}

/**
 * Wheel notches as whole tilt steps (G3). Scroll travel adds up frame by frame and whole notches come out, signed, the
 * rest kept for the next frame. `input.wheel()` gives one step per gesture, so notches scrolled closer together than
 * its quiet window, or in the same frame, were lost. A trackpad's fractions add up to steps too.
 */
export function createNotchCounter() {
  let notches = 0;
  return {
    take(delta: number): number {
      if (Number.isFinite(delta)) notches += delta;
      // A hair over the sum keeps 0.8 + 1.2 a whole 2 in floating point.
      const whole = Math.trunc(notches + Math.sign(notches) * 1e-9);
      notches -= whole;
      return whole;
    },
    reset() {
      notches = 0;
    },
  };
}

/** The hardest steel under a band (HRC), or 0 without a snapshot. */
export function hardestIn(piece: Readonly<Workpiece>, snapshot: SimSnapshot | null, fromM: number, toM: number): number {
  if (!snapshot) return 0;
  let hardest = 0;
  for (const { station } of stationsIn(piece.shape, fromM, toM)) hardest = Math.max(hardest, snapshot.hardnessHRC[station] ?? 0);
  return hardest;
}

/** The hottest surface under a band (K), or 0 without a snapshot. */
export function hottestIn(piece: Readonly<Workpiece>, snapshot: SimSnapshot | null, fromM: number, toM: number): number {
  if (!snapshot) return 0;
  let hottest = 0;
  for (const { station } of stationsIn(piece.shape, fromM, toM)) hottest = Math.max(hottest, snapshot.surfaceK[station] ?? 0);
  return hottest;
}

/**
 * A tool pass as effects: the new shape, then the tool's finish on the faces it made (none if it took nothing).
 * `touched` and `limitedAt` are the stations it took metal from and those it rode over at its edge limit.
 */
export function passEffects(piece: Readonly<Workpiece>, pass: {
  fromM: number; toM: number; depthM: number; rollRad: number; tiltRad: number; minEdgeM: number; finish: FinishLevel;
}): { effects: StationEffect[]; removedM3: number; limited: boolean; touched: number[]; limitedAt: number[] } {
  const [nu, nv] = toolNormal(pass.rollRad, pass.tiltRad);
  const result = abrade(piece.shape, {
    fromM: pass.fromM, toM: pass.toM, nu, nv, depthM: pass.depthM, minEdgeM: pass.minEdgeM,
    edgeDir: workedEdge(pass.rollRad, pass.tiltRad),
  });
  const stations = { touched: result.touched, limitedAt: result.limited };
  if (result.touched.length === 0) return { effects: [], removedM3: 0, limited: result.limited.length > 0, ...stations };
  const finish = withToolFinish(remapFinish(piece.surface.finish, result.source, result.slots), result.slots, pass.finish);
  const effects: StationEffect[] = [
    { type: 'remove', shape: result.shape, source: result.source, slots: result.slots },
    { type: 'surface', finish },
  ];
  // Said once as the flat on the edge the readout shows closes, not on every station of a sweep along the blade.
  const edgeDir = readoutEdge(pass.rollRad, pass.tiltRad);
  if (edgeDir && result.touched.some((i) => bevelsMeet(piece.shape.section, result.shape.section, i, edgeDir))) {
    effects.push({ type: 'remark', text: MEET_REMARK, key: 'meet', everyS: 30 });
  }
  return { effects, removedM3: result.removedM3, limited: result.limited.length > 0, ...stations };
}

export const MEET_REMARK = 'The bevels meet: the flat on the edge is gone.';

/** A tool as it lies on the bar: the piece's roll and the tool's tilt about the bar (rad). */
export interface ToolAngle {
  rollRad: number;
  tiltRad: number;
}

/**
 * The edge at station `i`: its width just behind the apex, the finish there, and the grade.
 *
 * Under a tilted tool this is the edge that tool's facet closes on (`readoutEdge`), measured along that one
 * direction, with the width of the bevel facet the tool lies on: both move from the first stroke. Untilted (or with
 * no tool), it is the finest edge anywhere on the section, which a square corner holds at 1 mm until every corner is
 * worked.
 *
 * `flank`: a blade on edge under a tool tilted 45° or less. The tool lies on the narrow edge face, and the measure
 * along the edge direction runs across the broad flank (30 mm on a 32 x 4.6 blade): no edge thickness at all.
 */
export function edgeAt(piece: Readonly<Workpiece>, i: number, tool?: ToolAngle) {
  const { section } = piece.shape;
  const dir = tool && readoutEdge(tool.rollRad, tool.tiltRad);
  const { widthM, apex } = dir ? edgeThickness(section, i, dir) : edgeWidth(section, i);
  const finish = piece.surface.finish;
  const apexFinish = Math.min(finish[i * R + apex]!, finish[i * R + ((apex + R - 1) % R)]!);
  const bevel = tool && dir
    ? { facetM: flatWidth(section, i, ...toolNormal(tool.rollRad, tool.tiltRad)), tiltRad: Math.abs(tool.tiltRad) }
    : null;
  const flank = !!dir && widthM > FLANK_RATIO * minWidth(section, i * R * 2);
  return { widthM, apexFinish, grade: edgeGrade(widthM, apexFinish), bevel, flank };
}

/** A measured edge this many times the section's thinnest extent lies across the flank, not at an edge. */
const FLANK_RATIO = 2;
/** Untilted, an edge no finer than this (m) is a square corner (it reads 1 mm): no edge has been worked yet. */
const SQUARE_EDGE_M = 0.000995;

/**
 * The edge in the stats line (G5), with `tool` naming what lies on the bar (`wheel`, `file`). Tilted:
 * `bevel 8.1 mm @15° · 2.64 mm left at the edge`, the grade following once the edge is past blunt; on the narrow
 * edge of a blade on edge, what to do instead. Untilted: `tilt to work an edge` while every corner is square, else
 * the finest edge, `edge 0.20 mm fine`.
 */
export function edgeText(edge: ReturnType<typeof edgeAt>, tool = 'tool'): string {
  const thickness = `${(edge.widthM * 1000).toFixed(2)} mm`;
  if (!edge.bevel) return edge.widthM < SQUARE_EDGE_M ? `edge ${thickness} ${edge.grade}` : 'tilt to work an edge';
  const bevel = `bevel ${(edge.bevel.facetM * 1000).toFixed(1)} mm @${degrees(edge.bevel.tiltRad)}`;
  if (edge.flank) return `${bevel} · the ${tool} is on the narrow edge: lay the blade flat (Q) to bevel it`;
  return `${bevel} · ${thickness} left at the edge${edge.grade === 'blunt' ? '' : `, ${edge.grade}`}`;
}

/** Said once when X or Q Q turns a tilted, bevelled piece over under `tool` (G5). */
export const turnedOverRemark = (tool: string) =>
  `Turned over: the ${tool} now meets the other edge. Tilt the other way for the same edge.`;

/**
 * Whether a turn just put the other edge under a tilted tool: the piece is half a turn from where it was last worked,
 * the tool is tilted, and the edge it was working there has a bevel at station `i`.
 */
export function turnedOver(piece: Readonly<Workpiece>, i: number, workedTurns: number, turns: number, tiltRad: number): boolean {
  if ((turns - workedTurns + 4) % 4 !== 2 || Math.abs(tiltRad) < 1e-6) return false;
  const before = edgeAt(piece, i, { rollRad: (workedTurns * Math.PI) / 2, tiltRad });
  return (before.bevel?.facetM ?? 0) > TURNED_BEVEL_M;
}

/** A facet narrower than this (m) is not yet a bevel worth a remark on turning over. */
const TURNED_BEVEL_M = 0.0001;

/** Where a tool touches the bar, in words: `contact 133 mm from tang · 167 mm to tip`. */
export const contactText = (aimM: number, lengthM: number) =>
  `contact ${Math.round(aimM * 1000)} mm from tang · ${Math.round(Math.max(0, lengthM - aimM) * 1000)} mm to tip`;

/** How long a readout may be drawn from a snapshot the worker has since replaced (s). */
export const READOUT_HOLD_S = 0.5;

/**
 * The snapshot a bench readout draws from. Every `remove` sends the worker a `cut`, and the sim client has no
 * snapshot until the worker answers, so a readout that needs one would blink off on every stroke. This keeps the
 * last one for at most `READOUT_HOLD_S`. It is for drawing only: whether a stroke may land is decided from the
 * live snapshot. A controller must `drop` it when station indices change (a sever) or the piece is replaced.
 */
export function createReadoutMemory(holdS = READOUT_HOLD_S) {
  let kept: SimSnapshot | null = null;
  let keptAtS = 0;
  return {
    /** This frame's snapshot, or the last one seen if it is no older than the hold. */
    read(snapshot: SimSnapshot | null, timeS: number): SimSnapshot | null {
      if (snapshot) {
        kept = snapshot;
        keptAtS = timeS;
      } else if (kept && !(timeS >= keptAtS && timeS - keptAtS <= holdS)) {
        kept = null;
      }
      return kept;
    },
    drop() {
      kept = null;
    },
  };
}

const FINISH_NAMES = ['scale', 'forged', 'filed', 'ground', 'polished'];
export const finishName = (level: number) => FINISH_NAMES[level] ?? 'scale';

/**
 * The side view and section of the bar at the work point, in the anvil readout's form.
 *
 * The strip is drawn tang left, tip right. `mirror` draws it tip left for a station whose camera shows the bar that
 * way round (the grindstone): edges, profile, heat and aim are reversed, and a tapered tip's cap, which the strip
 * can only draw on its right-hand end, is left out.
 */
export function benchReadout(piece: Readonly<Workpiece>, billet: ReturnType<typeof createBilletRig>, snapshot: SimSnapshot,
  view: {
    name: string; stats: string; aimM: number; rollRad: number; power: number; mirror?: boolean;
    /** The saw's kerf (S1b): where along the bar (m) and how far through, 0..1. */
    kerf?: { atM: number; depth01: number };
  }): AnvilReadout {
  const { shape } = piece;
  const length = forge.lengthM(shape);
  const edges = [0], top: number[] = [], bottom: number[] = [];
  for (let j = 0; j < shape.ds.length; j++) {
    edges.push(edges[j]! + shape.ds[j]! / length);
    const { min, max } = billet.extent(j, view.rollRad);
    top.push(max);
    bottom.push(min);
  }
  const i = billet.stationAt(view.aimM);
  const readout: AnvilReadout = {
    name: view.name, stats: view.stats, aim: view.aimM / length, edges, top, bottom, guideTop: [], guideBottom: [],
    heat: snapshot.surfaceK, power: Math.max(0, Math.min(1, view.power)),
    section: crossSection(shape, i, view.rollRad),
    cap: shape.endScale === undefined ? undefined : billet.extent(shape.ds.length - 1, view.rollRad, shape.endScale),
  };
  // S1b, D1c: the kerf and the holes along the strip, which the shape itself does not show.
  if (view.kerf) readout.kerf = { at: view.kerf.atM / length, depth01: Math.max(0, Math.min(1, view.kerf.depth01)) };
  if (piece.holes?.length) {
    readout.holes = piece.holes.map((hole) => ({
      at: holeAtM(shape, hole) / length,
      through: isThrough(shape, hole),
      depth01: Math.max(0, Math.min(1, hole.depthM / throughDepthM(shape, hole))),
    }));
  }
  if (!view.mirror) return readout;
  return {
    ...readout,
    aim: 1 - readout.aim,
    edges: edges.map((edge) => 1 - edge).reverse(),
    top: top.reverse(),
    bottom: bottom.reverse(),
    heat: Float32Array.from(snapshot.surfaceK).reverse(),
    cap: undefined,
    ...(readout.kerf && { kerf: { ...readout.kerf, at: 1 - readout.kerf.at } }),
    ...(readout.holes && { holes: readout.holes.map((hole) => ({ ...hole, at: 1 - hole.at })) }),
  };
}

export const degrees = (rad: number) => `${Math.round((rad * 180) / Math.PI)}°`;
