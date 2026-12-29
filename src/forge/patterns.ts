import { FORGE_PATTERNS, TOOL_PATTERNS, type BilletShape, type ForgePattern, type Pattern, type ToolPattern } from '../contracts/billet';
import { STOCK } from '../contracts/constants';
import { at, N, R, sectionArea } from './shape';
import { STRIKE } from './tuning';

export const patterns: readonly Pattern[] = FORGE_PATTERNS;

// Stylised game silhouettes in material coordinates. The third value is
// usually stretch. The Knife outline specifies both spans directly.
type Knot = [position: number, width: number, stretchOrHeight: number];
const outlines: Record<ForgePattern, Knot[]> = {
  Spatula: [[0, 1, 1], [.35, .75, 1.45], [.62, 2.3, 1.35], [1, 2.65, 1.4]],
  Paddle: [[0, 1, 1], [.25, .85, 1.25], [.55, 1.6, 1.25], [.84, 1.8, 1.3], [1, 1.1, 1.5]],
  Knife: [[0, 1, 1], [.04, 1.12, .68], [.08, 1.98, .52], [.32, 2.06, .45],
    [.64, 1.98, .41], [.84, 1.8, .39], [.95, 1.04, .37], [1, .12, .34]],
  'Short sword': [[0, 1, 1], [.1, 1.95, 1.3], [.19, 1.25, 2.2], [.8, 1.05, 2.45], [1, .28, 3.7]],
};

/**
 * Base game: the Journey's tools and parts (docs/05 §6), width and thickness in millimetres. They are shown straight and
 * whole: the bend, the eye and the holes come after the hammering, and the advice line names them then.
 */
const tools: Record<ToolPattern, Knot[]> = {
  Drill: [[0, 21, 21], [.8, 19, 19], [.93, 24, 13], [1, 28, 5]],
  Wedge: [[0, 24, 24], [.3, 25, 21], [1, 29, 4]],
  Feather: [[0, 22, 11], [1, 20, 7]],
  Gad: [[0, 24, 24], [.55, 20, 20], [1, 6, 6]],
  Chisel: [[0, 20, 20], [.6, 21, 14], [1, 25, 4]],
  Pick: [[0, 28, 21], [.35, 24, 20], [1, 8, 8]],
  'Pry bar': [[0, 24, 22], [.7, 24, 18], [1, 32, 6]],
  Nail: [[0, 9, 9], [1, 4, 4]],
  Bracket: [[0, 32, 8], [1, 32, 8]],
  'Strap hinge': [[0, 34, 8], [.6, 32, 7], [1, 24, 7]],
  Strap: [[0, 34, 6], [1, 34, 6]],
  Pin: [[0, 16, 16], [1, 14, 14]],
  Crank: [[0, 18, 18], [1, 16, 16]],
  'Pruning hook': [[0, 26, 11], [.7, 27, 6], [1, 9, 4]],
  'Flat spring': [[0, 24, 4.5], [1, 20, 3.5]],
  Touchmark: [[0, 20, 20], [1, 14, 14]],
};
const isTool = (pattern: Pattern): pattern is ToolPattern => pattern in tools;
/** Guides a Journey's anvil cycles through: what the hill and the smithy need first, then Free forge's blades. */
export const journeyPatterns: readonly Pattern[] = [...TOOL_PATTERNS, ...FORGE_PATTERNS];

/** The last station of the handle: the guide scores those past it. */
export const HANDLE_TO = Math.ceil(N * .42);
const start = HANDLE_TO;

export function profile(pattern: Pattern, i: number) {
  const t = Math.max(0, (i - start) / (N - 1 - start));
  const knots = isTool(pattern) ? tools[pattern] : outlines[pattern];
  let j = 1;
  while (knots[j]![0] < t) j++;
  const [x, w, l] = knots[j - 1]!;
  const [end, width, length] = knots[j]!;
  const f = (t - x) / (end - x);
  const u = w + f * (width - w);
  const z = l + f * (length - l);
  if (isTool(pattern)) return { width: u / 1000, height: z / 1000 };
  return { width: STOCK.widthM * u, height: STOCK.thicknessM * (pattern === 'Knife' ? z : 1 / (u * z)) };
}

/** Project the two reference spans about the original axis. */
export function guideBounds(pattern: Pattern, i: number, sin: number, cos: number) {
  const { width, height } = profile(pattern, i);
  const w = -sin * width, h = Math.abs(cos) * height / 2;
  const radius = Math.abs(w) / 2 + h;
  return { min: -radius, max: radius };
}

/** A section in metres. `spansOf` and `targetOf` write theirs into one each, so measuring a bar allocates nothing. */
interface Spans { width: number; height: number }
const spansHere: Spans = { width: 0, height: 0 };

function spansOf(shape: BilletShape, i: number): Readonly<Spans> {
  // A clipped corner may no longer lie at either extreme.
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (let j = 0; j < R; j++) {
    const k = at(i, j);
    const u = shape.section[k], v = shape.section[k + 1];
    left = Math.min(u, left);
    right = Math.max(u, right);
    bottom = Math.min(v, bottom);
    top = Math.max(v, top);
  }
  spansHere.width = right-left;
  spansHere.height = top-bottom;
  return spansHere;
}

export const dimensions = (shape: BilletShape, i: number): Spans => ({ ...spansOf(shape, i) });

/**
 * What a hammer can draw this station to. A station keeps its volume (area times length) and may draw out only to
 * `STRIKE.maxStationM`, so its area cannot fall below `volume / maxStationM`; no direction may go thinner than
 * `STRIKE.minThicknessM`. A guide finer than that is out of reach: its target here is the nearest section a
 * hammer can reach, so the fit can still read 100 % by hammering. That section keeps the guide's thickness (at least
 * the minimum) and takes the floor area in width, so it agrees with the guide drawn on the strip and with the blade
 * beside it: the Knife's tip is 17.6 by 8.2 mm, next to a station asking for 19.9 by 8.7 mm.
 */
export const reachableTarget = (shape: BilletShape, pattern: Pattern, i: number): Spans & { unreachable: boolean } =>
  ({ ...targetOf(profile(pattern, i), floorAreaOf(shape, i)) });

const floorAreaOf = (shape: BilletShape, i: number): number =>
  sectionArea(shape.section, i) * shape.ds[i]! / Math.max(STRIKE.maxStationM, shape.ds[i]!);

const targetHere = { width: 0, height: 0, unreachable: false };
function targetOf(guide: Readonly<Spans>, floorArea: number): Readonly<typeof targetHere> {
  let width = Math.max(guide.width, STRIKE.minThicknessM);
  const height = Math.max(guide.height, STRIKE.minThicknessM);
  if (width * height < floorArea) width = floorArea / height;
  targetHere.width = width;
  targetHere.height = height;
  targetHere.unreachable = width > guide.width * (1 + 1e-9) || height > guide.height * (1 + 1e-9);
  return targetHere;
}

/** The floor area of fresh stock, which the fit's scale is measured against so it does not drift as the bar is worked. */
const STOCK_FLOOR_M2 = STOCK.widthM * STOCK.thicknessM * (STOCK.lengthM / N) / STRIKE.maxStationM;

/**
 * Playtest F1: what one station still needs against the guide, in metres and not yet in words (`game/guidance.ts`
 * turns it into marks and advice). Errors are signed, current minus target, so positive is too thick or too wide.
 * Null for the handle, which lies outside the guide.
 */
export interface StationCompare {
  thicknessErrM: number;
  widthErrM: number;
  /** The section a hammer is asked to reach: the guide, or the nearest reachable section where the guide is finer. */
  targetThicknessM: number;
  targetWidthM: number;
  /** The guide is finer here than a hammer can draw: the rest is cut or ground at the bench. */
  unreachable: boolean;
}

export function compareStation(shape: BilletShape, pattern: Pattern, i: number): StationCompare | null {
  if (i <= start) return null;
  const current = dimensions(shape, i);
  const target = reachableTarget(shape, pattern, i);
  return {
    thicknessErrM: current.height - target.height,
    widthErrM: current.width - target.width,
    targetThicknessM: target.height,
    targetWidthM: target.width,
    unreachable: target.unreachable,
  };
}

/** Log distance from one section to another: the larger of each axis and the area. */
const logDistance = (u: number, v: number) => Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v));

/** A guide's sections, and the whole distance from fresh stock to them: the same for every bar, so worked out once. */
const guides = new Map<Pattern, { sections: Spans[]; total: number }>();
function guideOf(pattern: Pattern) {
  let guide = guides.get(pattern);
  if (!guide) {
    guide = { sections: Array.from({ length: N }, (_, i) => profile(pattern, i)), total: 0 };
    for (let i = start + 1; i < N; i++) {
      const wanted = targetOf(guide.sections[i]!, STOCK_FLOOR_M2);
      guide.total += Math.max(Math.abs(Math.log(wanted.width / STOCK.widthM)), Math.abs(Math.log(wanted.height / STOCK.thicknessM)),
        Math.abs(Math.log(wanted.width * wanted.height / (STOCK.widthM * STOCK.thicknessM))));
    }
    guides.set(pattern, guide);
  }
  return guide;
}

const measured = { fit: 0, squaredError: 0 };

/**
 * How near a bar is to its guide, over the stations the guide scores, in one pass that allocates nothing: the anvil
 * measures a bar for every blow it tries (`core/stations/coach.ts`). The object is written again by the next call.
 *
 * - `fit`: how much of the work toward the guide is done, 0..1. Only what a hammer can reach counts: where the guide is
 *   finer than that, the target is the nearest reachable section.
 * - `squaredError`: the mean of the squared log errors of both spans: smooth where the fit has corners.
 */
export function measure(shape: BilletShape, pattern: Pattern): Readonly<typeof measured> {
  const { sections, total } = guideOf(pattern);
  let remaining = 0, squares = 0;
  for (let i = start + 1; i < N; i++) {
    const current = spansOf(shape, i), wanted = targetOf(sections[i]!, floorAreaOf(shape, i));
    const u = Math.log(wanted.width / current.width), v = Math.log(wanted.height / current.height);
    remaining += logDistance(u, v);
    squares += u * u + v * v;
  }
  measured.fit = Math.max(0, 1 - remaining / total);
  measured.squaredError = squares / (N - 1 - start);
  return measured;
}

export const fit = (shape: BilletShape, pattern: Pattern): number => measure(shape, pattern).fit;
