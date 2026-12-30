/** DOM-free helpers for the anvil panel's drawing (M1): scales, runs, labels. Testable in node. */
import { GUIDE_MARKS, type AnvilReadout, type GuideMark } from '../contracts/presentation';

/** Cross-section canvas, in pixels. */
export const SLICE_W = 148;
export const SLICE_H = 128;
/** Fixed world scale of the support view: 2.2 px per mm, so a 24 mm bar plus ~15 mm of gap fits. */
export const SLICE_PX_PER_M = 2200;
/** Where the bar's tong axis (the section origin) lands on the canvas. */
export const SLICE_AXIS_X = SLICE_W / 2;
export const SLICE_AXIS_Y = 44;

/** A station touches wherever the solver says it does: a corner-down line contact scores only ~0.03. */
export const isTouching = (contact01: number): boolean => contact01 > 0;

/** The narrowest contact patch drawn (px): a line contact [l, l] still shows as a short bar. */
export const MIN_PATCH_PX = 3;

/** Canvas x span of a contact patch, padded about its middle to at least MIN_PATCH_PX. */
export function patchSpanPx(patch: readonly [number, number]): [number, number] {
  const a = sliceX(patch[0]), b = sliceX(patch[1]);
  const pad = Math.max(0, MIN_PATCH_PX - (b - a)) / 2;
  return [a - pad, b + pad];
}

/** The line under the profile that says what is under the aim, in words; null when there is nothing to say. */
export function supportCaption(view: { sighting: boolean; cutting: boolean; label?: string }): string | null {
  if (view.sighting) return 'Sighting down the bar, tongs to free end';
  if (view.cutting || !view.label) return null;
  return `Under the aim: ${view.label}`;
}

/** Section metres to canvas pixels for the fixed support view. */
export const sliceX = (x: number): number => SLICE_AXIS_X + x * SLICE_PX_PER_M;
export const sliceY = (y: number): number => SLICE_AXIS_Y + y * SLICE_PX_PER_M;

/**
 * Splits packed (x, y) points into runs of valid points. A NaN pair (either coordinate not finite) ends a run.
 * Returns [start, end) offsets into the packed array (even numbers); runs of fewer than two points are dropped.
 */
export function splitRuns(packed: ArrayLike<number>): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  const close = (end: number) => {
    if (start >= 0 && end - start >= 4) runs.push([start, end]);
    start = -1;
  };
  for (let i = 0; i + 1 < packed.length; i += 2) {
    if (Number.isFinite(packed[i]) && Number.isFinite(packed[i + 1])) {
      if (start < 0) start = i;
    } else close(i);
  }
  close(packed.length - (packed.length % 2));
  return runs;
}

/**
 * Strike v2 phase B: half the width the peen's edge bites across the bar when it is turned along it (m), the 10 mm
 * contact of the forge's `DIES.peenAlong`.
 */
export const PEEN_EDGE_HALF_M = 0.005;

/**
 * Half the hammer's footprint across the bar (m). The face is round and ignores its yaw. The peen's edge lies across
 * the bar at yaw 0 (its full half width) and along it at π/2 (only its bite, `PEEN_EDGE_HALF_M`), blending by sin²
 * of the yaw between, as the forge's dies do.
 */
export function footprintHalfWidth(h: { halfWidth: number; kind: string; yawRad?: number }): number {
  if (h.kind !== 'peen') return h.halfWidth;
  const s = Math.sin(Number.isFinite(h.yawRad) ? h.yawRad! : 0);
  return h.halfWidth + (PEEN_EDGE_HALF_M - h.halfWidth) * s * s;
}

/** The peen is turned along the bar: the section view draws its edge end-on, as a wedge over the footprint. */
export const peenAlong = (h: { kind: string; yawRad?: number }): boolean =>
  h.kind === 'peen' && Math.abs(Math.sin(Number.isFinite(h.yawRad) ? h.yawRad! : 0)) > Math.SQRT1_2;

/**
 * Endpoints of the hammer's footprint line in section metres; positive tilt lowers the right-hand side. Its width is
 * `footprintHalfWidth`: a peen turned along the bar is a short line.
 */
export function hammerLine(h: { x: number; y: number; halfWidth: number; tiltRad: number; kind?: string; yawRad?: number }): [number, number, number, number] {
  const half = h.kind === undefined ? h.halfWidth : footprintHalfWidth({ halfWidth: h.halfWidth, kind: h.kind, yawRad: h.yawRad });
  const dx = half * Math.cos(h.tiltRad);
  const dy = half * Math.sin(h.tiltRad);
  return [h.x - dx, h.y - dy, h.x + dx, h.y + dy];
}

/** Largest y of a packed outline (its underside), or 0 when empty. */
export function lowestY(packed: ArrayLike<number>): number {
  let low = -Infinity;
  for (let i = 1; i < packed.length; i += 2) if (packed[i] > low) low = packed[i];
  return Number.isFinite(low) ? low : 0;
}

/** Monospace glyph advance as a share of the font size. */
const GLYPH = 0.6;

/** A caption that fits `maxWidth` px: shrinks from `size` to `minSize`, then truncates with an ellipsis. The panel shows the inset at half its size. */
export function fitCaption(text: string, maxWidth: number, size = 25, minSize = 10): { text: string; size: number } {
  const fits = (s: number) => Math.floor(maxWidth / (s * GLYPH));
  let s = size;
  while (s > minSize && text.length > fits(s)) s--;
  const room = Math.max(1, fits(s));
  if (text.length <= room) return { text, size: s };
  return { text: text.slice(0, Math.max(0, room - 1)) + '\u2026', size: s };
}

/**
 * Scale for the side profile. `base` is the radius from the bar and its guides; finite anvil heights below the
 * axis may widen it, but never past `maxGrow` times `base`, so a bar lifted far off the anvil keeps a readable profile.
 */
export function profileRadius(base: number, under: ArrayLike<number> | undefined, maxGrow = 2): number {
  if (!under) return base;
  let need = 0;
  for (let i = 0; i < under.length; i++) if (Number.isFinite(under[i]) && -under[i] > need) need = -under[i];
  return Math.max(base, Math.min(need, base * maxGrow));
}

/** Fit-to-content map for the sight view over many packed outlines: centre in section metres, px per metre. */
export function fitOutlines(outlines: readonly ArrayLike<number>[], span = 100): { cx: number; cy: number; zoom: number } {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const o of outlines) {
    for (let i = 0; i + 1 < o.length; i += 2) {
      if (o[i] < x0) x0 = o[i];
      if (o[i] > x1) x1 = o[i];
      if (o[i + 1] < y0) y0 = o[i + 1];
      if (o[i + 1] > y1) y1 = o[i + 1];
    }
  }
  if (!Number.isFinite(x0)) return { cx: 0, cy: 0, zoom: SLICE_PX_PER_M };
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom: span / Math.max(x1 - x0, y1 - y0, 0.001) };
}

/** Mean of a packed outline's points. */
export function centroid(packed: ArrayLike<number>): [number, number] {
  let sx = 0, sy = 0, n = 0;
  for (let i = 0; i + 1 < packed.length; i += 2) {
    sx += packed[i];
    sy += packed[i + 1];
    n++;
  }
  return n ? [sx / n, sy / n] : [0, 0];
}

/** Opacity of the sight outline at `index` of `count`: the tong end faint, the free end brightest. */
export function sightAlpha(index: number, count: number): number {
  return count <= 1 ? 1 : 0.22 + 0.78 * (index / (count - 1));
}

/**
 * The colour a surface heat (K) is drawn in on the anvil's profile and the hearth's strip: grey below a faint red
 * (750 K), then through red and orange to a pale yellow at 1470 K.
 */
export function heatColour(tempK: number): string {
  const heat = Math.max(0, Math.min(1, (tempK - 750) / 720));
  return heat ? `hsl(${heat * 44} 90% ${33 + 35 * heat}%)` : '#737d85';
}

/** Replay fix H1: the hearth's heat strip canvas, in pixels. */
export const HEAT_W = 400;
export const HEAT_H = 16;

/** Where the coals end on the hearth strip (px): the strip runs from the tongs, and the coals cover the free end. */
export const coalsEdgePx = (inFire01: number, width = HEAT_W): number => (1 - Math.max(0, Math.min(1, inFire01))) * width;

/** The strip canvas, in pixels: the profile, the power bar under it, then the guide band on its own row. */
export const STRIP_W = 800;
export const STRIP_H = 122;
/** Round 3: the notch over the tip end of the anvil strip, its size (px) and colour. */
export const TIP_MARK_W = 10;
export const TIP_MARK_COLOUR = '#ffe6ac';
export const BAND_Y = 110;
export const BAND_H = 10;

/**
 * Playtest F1: the colour of each guide mark in the band; null draws nothing (the handle, or no guide). The hues
 * differ in lightness as well, and the legend names them, so the band does not depend on telling colours apart.
 */
export const MARK_COLOURS: Record<GuideMark, string | null> = {
  none: null,
  done: '#6fcf7a',
  thick: '#f0a03c',
  wide: '#4fa8e0',
  thickWide: '#c77be0',
  thin: '#e5534b',
  cut: '#d8dce0',
};

/** The legend beside the advice line: every mark that is drawn, in the words the advice uses. */
export const MARK_LEGEND: readonly { mark: GuideMark; label: string }[] = [
  { mark: 'done', label: 'on guide' },
  { mark: 'thick', label: 'too thick' },
  { mark: 'wide', label: 'too wide' },
  { mark: 'thickWide', label: 'both' },
  { mark: 'thin', label: 'too thin' },
  { mark: 'cut', label: 'cut or grind' },
];

export interface MarkRun { from: number; to: number; mark: GuideMark }

/**
 * Adjacent stations with the same mark joined into runs, `to` exclusive, so the band is a few rectangles and not
 * 48 hairline seams. `none` stations are skipped; an index outside `GUIDE_MARKS` reads as `none`.
 */
export function markRuns(marks: ArrayLike<number>): MarkRun[] {
  const runs: MarkRun[] = [];
  for (let i = 0; i < marks.length; i++) {
    const mark = GUIDE_MARKS[marks[i]] ?? 'none';
    if (mark === 'none') continue;
    const last = runs[runs.length - 1];
    if (last && last.to === i && last.mark === mark) last.to = i + 1;
    else runs.push({ from: i, to: i + 1, mark });
  }
  return runs;
}

/** The station the aim (0..1 along the bar) is over, given the station edges (0..1, one more than stations). */
export function stationAtAim(edges: ArrayLike<number>, aim01: number): number {
  for (let i = 0; i + 1 < edges.length; i++) if (aim01 < edges[i + 1]) return i;
  return Math.max(0, edges.length - 2);
}

/** Strip x (px) of a place along the bar, 0..1 in the frame of `aim`, where the aim marker is drawn for it. */
export const stripX = (at01: number): number => 4 + at01 * 792;

const clamp01 = (value: number): number => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

/**
 * docs/18 S1b: the saw's kerf on the strip, a dark notch at its place from the profile's top down `depth01` of the
 * bar's height there (the saw cuts down from the face that looks up). `y` maps a height to canvas px, as the strip
 * does. Null without a kerf, or before the first stroke bites.
 */
export function kerfNotch(data: Pick<AnvilReadout, 'kerf' | 'edges' | 'top' | 'bottom'>, y: (height: number) => number):
  { x: number; top: number; bottom: number } | null {
  const kerf = data.kerf;
  if (!kerf || !(kerf.depth01 > 0)) return null;
  const i = stationAtAim(data.edges, kerf.at);
  const top = y(data.top[i] ?? 0), base = y(data.bottom[i] ?? 0);
  return { x: stripX(kerf.at), top, bottom: top + clamp01(kerf.depth01) * (base - top) };
}

/** The kerf notch's and a hole's dark fill on the strip. */
export const KERF_COLOUR = '#1b1714';

/** The largest hole ring drawn on the strip (px radius). */
export const HOLE_RING_R = 5;

/**
 * docs/18 D1c: a ring per hole on the strip, at its place and the middle of the bar's height there, no larger than
 * the bar is tall. `fill01` is how much of it to fill: all of it through, else how deep the hole goes.
 */
export function holeRings(data: Pick<AnvilReadout, 'holes' | 'edges' | 'top' | 'bottom'>, y: (height: number) => number):
  { x: number; y: number; r: number; fill01: number }[] {
  return (data.holes ?? []).map((hole) => {
    const i = stationAtAim(data.edges, hole.at);
    const top = y(data.top[i] ?? 0), base = y(data.bottom[i] ?? 0);
    return {
      x: stripX(hole.at), y: (top + base) / 2,
      r: Math.max(2.5, Math.min(HOLE_RING_R, Math.abs(base - top) * 0.4)),
      fill01: hole.through ? 1 : clamp01(hole.depth01),
    };
  });
}

/**
 * docs/18 S1b: how much of the "At aim" section to shade from its top, when the aim is on the kerf's station: at the
 * kerf the section lies in the plane of the cut, so the cut is a band across its full width. 0 elsewhere.
 */
export function kerfShadeAtAim(data: Pick<AnvilReadout, 'kerf' | 'edges' | 'aim'>): number {
  const kerf = data.kerf;
  if (!kerf || stationAtAim(data.edges, kerf.at) !== stationAtAim(data.edges, data.aim)) return 0;
  return clamp01(kerf.depth01);
}

/**
 * The advice line the panel shows and the mark that colours its edge: with a guide, or without one (round 4: Freehand
 * shows the parting warning in the same slot, uncoloured); none while a cut is previewed.
 */
export function adviceLine(data: Pick<AnvilReadout, 'advice' | 'cut' | 'guideMarks' | 'edges' | 'aim'>): { text: string; mark: GuideMark } {
  const text = data.cut ? '' : data.advice ?? '';
  const marks = data.guideMarks;
  return { text, mark: marks ? GUIDE_MARKS[marks[stationAtAim(data.edges, data.aim)]!] ?? 'none' : 'none' };
}

/**
 * docs/18 U1: the words over the anvil strip's two ends, left (by the tongs) and right. The strip runs from the tang
 * to the tip, and turns end for end when the tip is held (`AnvilReadout.mirrored`), so the tongs' end stays on the left.
 */
export function stripEnds(mirrored: boolean): { left: string; right: string } {
  return mirrored ? { left: 'tip', right: 'tang' } : { left: 'tang', right: 'tip' };
}
