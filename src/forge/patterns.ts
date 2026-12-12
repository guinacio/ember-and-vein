import type { BilletShape, Pattern } from '../contracts/billet';
import { STOCK } from '../contracts/constants';
import { at, N, R } from './shape';

export const patterns: Pattern[] = ['Spatula', 'Paddle', 'Knife', 'Short sword'];

// Stylised game silhouettes in material coordinates. Each pair specifies width
// relative to stock and axial stretch. The third dimension follows from volume.
type Knot = [position: number, width: number, stretch: number];
const outlines: Record<Pattern, Knot[]> = {
  Spatula: [[0, 1, 1], [.35, .75, 1.45], [.62, 2.3, 1.35], [1, 2.65, 1.4]],
  Paddle: [[0, 1, 1], [.25, .85, 1.25], [.55, 1.6, 1.25], [.84, 1.8, 1.3], [1, 1.1, 1.5]],
  Knife: [[0, 1, 1], [.12, 1.65, 1.45], [.62, 1.55, 1.55], [.85, 1.12, 1.75], [1, .32, 3.2]],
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
  const stretch = l + f * (length - l);
  return { width: STOCK.widthM * u, height: STOCK.thicknessM / (u * stretch) };
}

export function dimensions(shape: BilletShape, i: number) {
  // Opposite stock corners remain opposite under the game's quarter-turn blows.
  const a = at(i, 0);
  const b = at(i, R / 2);
  return { width: shape.section[b]! - shape.section[a]!, height: shape.section[b + 1]! - shape.section[a + 1]! };
}

function difference(shape: BilletShape, pattern: Pattern, i: number) {
  const current = dimensions(shape, i);
  const target = profile(pattern, i);
  const u = Math.log(target.width / current.width);
  const v = Math.log(target.height / current.height);
  return { u, v, error: Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v)) };
}

// A virtual closed die redirects the local strain budget along all three
// axes. The caller recovers slab length from conserved volume.
export function press(shape: BilletShape, pattern: Pattern, i: number, budget: number) {
  if (i <= start) return 0;
  const { u, v, error } = difference(shape, pattern, i);
  if (error < 1e-6) return 0;
  const used = Math.min(budget, error);
  const su = Math.exp(u * used / error);
  const sv = Math.exp(v * used / error);
  for (let j = 0; j < R; j++) {
    const k = at(i, j);
    shape.section[k]! *= su;
    shape.section[k + 1]! *= sv;
  }
  return used;
}

export function fit(shape: BilletShape, pattern: Pattern) {
  let remaining = 0;
  let total = 0;
  for (let i = start + 1; i < N; i++) {
    const { width, height } = profile(pattern, i);
    const initial = Math.max(Math.abs(Math.log(width / STOCK.widthM)), Math.abs(Math.log(height / STOCK.thicknessM)),
      Math.abs(Math.log(width * height / (STOCK.widthM * STOCK.thicknessM))));
    total += initial;
    remaining += difference(shape, pattern, i).error;
  }
  return Math.max(0, 1 - remaining / total);
}
