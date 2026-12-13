import type { BilletShape, Pattern } from '../contracts/billet';
import { STOCK } from '../contracts/constants';
import { at, N, R } from './shape';

export const patterns: Pattern[] = ['Spatula', 'Paddle', 'Knife', 'Short sword'];

// Stylised game silhouettes in material coordinates. The third value is
// usually stretch. The Knife outline specifies both spans directly.
type Knot = [position: number, width: number, stretchOrHeight: number];
const outlines: Record<Pattern, Knot[]> = {
  Spatula: [[0, 1, 1], [.35, .75, 1.45], [.62, 2.3, 1.35], [1, 2.65, 1.4]],
  Paddle: [[0, 1, 1], [.25, .85, 1.25], [.55, 1.6, 1.25], [.84, 1.8, 1.3], [1, 1.1, 1.5]],
  Knife: [[0, 1, 1], [.04, 1.12, .68], [.08, 1.98, .52], [.32, 2.06, .45],
    [.64, 1.98, .41], [.84, 1.8, .39], [.95, 1.04, .37], [1, .12, .34]],
  'Short sword': [[0, 1, 1], [.1, 1.95, 1.3], [.19, 1.25, 2.2], [.8, 1.05, 2.45], [1, .28, 3.7]],
};

const start = Math.ceil(N * .42);

export function profile(pattern: Pattern, i: number) {
  const t = Math.max(0, (i - start) / (N - 1 - start));
  const knots = outlines[pattern];
  let j = 1;
  while (knots[j]![0] < t) j++;
  const [x, w, l] = knots[j - 1]!;
  const [end, width, length] = knots[j]!;
  const f = (t - x) / (end - x);
  const u = w + f * (width - w);
  const z = l + f * (length - l);
  return { width: STOCK.widthM * u, height: STOCK.thicknessM * (pattern === 'Knife' ? z : 1 / (u * z)) };
}

/** Project the two reference spans about the original axis. */
export function guideBounds(pattern: Pattern, i: number, sin: number, cos: number) {
  const { width, height } = profile(pattern, i);
  const w = -sin * width, h = Math.abs(cos) * height / 2;
  const radius = Math.abs(w) / 2 + h;
  return { min: -radius, max: radius };
}

export function dimensions(shape: BilletShape, i: number) {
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
  return { width: right-left, height: top-bottom };
}

function difference(shape: BilletShape, pattern: Pattern, i: number) {
  const current = dimensions(shape, i);
  const target = profile(pattern, i);
  const u = Math.log(target.width / current.width);
  const v = Math.log(target.height / current.height);
  return Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v));
}

/** Report both axes so the HUD can distinguish a match from a hidden mismatch. */
export function sectionStatus(shape: BilletShape, pattern: Pattern, i: number) {
  if (i <= start) return 'Outside pattern';
  return difference(shape, pattern, i) < .01 ? 'Matched here' : 'Workable';
}

export function fit(shape: BilletShape, pattern: Pattern) {
  let remaining = 0;
  let total = 0;
  for (let i = start + 1; i < N; i++) {
    const { width, height } = profile(pattern, i);
    const initial = Math.max(Math.abs(Math.log(width / STOCK.widthM)), Math.abs(Math.log(height / STOCK.thicknessM)),
      Math.abs(Math.log(width * height / (STOCK.widthM * STOCK.thicknessM))));
    total += initial;
    remaining += difference(shape, pattern, i);
  }
  return Math.max(0, 1 - remaining / total);
}
