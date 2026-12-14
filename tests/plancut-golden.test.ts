/**
 * Golden outputs of `planCut`, recorded before the section operations moved to forge/section.ts.
 * The comparison is bit-exact: each typed array is stored as a SHA-256 digest of its raw bytes, and
 * scalars keep NaN, infinities and -0. The digests were checked against a full byte dump of the
 * original outputs before that dump was replaced, to keep the fixture small. Re-recorded for strike v2 phase A, which
 * changed the struck bars the cuts are planned on (the stock cases did not move). Regenerate only for an intended
 * behaviour change:
 *   GOLDEN_WRITE=1 npx vitest run tests/plancut-golden.test.ts
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape, HammerKind } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { forge } from '../src/forge';
import { planCut, type CutMode, type CutPlan } from '../src/forge/cut';

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures/plancut-golden.json');
const N = BILLET.stations;
const R = BILLET.radial;

const bytes = (a: Float32Array | Uint8Array) =>
  createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('base64').slice(0, 22);
// JSON drops the sign of zero and turns NaN and infinities into null.
const num = (x: number | undefined): number | string | null =>
  x === undefined ? null : Object.is(x, -0) || !Number.isFinite(x) ? String(x) : x;

function encodeShape(s: BilletShape) {
  return {
    ds: bytes(s.ds), offset: bytes(s.offset), section: bytes(s.section),
    cutEdges: s.cutEdges ? bytes(s.cutEdges) : null,
    endBias: s.endBias ? s.endBias.map(num) : null,
    endScale: num(s.endScale),
    trimmed: s.trimmed ?? null,
  };
}

function encode(p: CutPlan) {
  return {
    mode: p.mode, start: num(p.start), depth: num(p.depth), removed: num(p.removed), blocked: p.blocked ?? null,
    source: bytes(p.source), planes: bytes(p.planes), shape: encodeShape(p.shape),
  };
}

function copy(s: BilletShape): BilletShape {
  return {
    ds: s.ds.slice(), offset: s.offset.slice(), section: s.section.slice(), cutEdges: s.cutEdges?.slice(),
    endScale: s.endScale, endBias: s.endBias && [...s.endBias] as [number, number], trimmed: s.trimmed,
  };
}

const hot = (): BilletMaterialState => ({
  surfaceK: new Float32Array(N).fill(1273), coreK: new Float32Array(N).fill(1273), workHardening: new Float32Array(N),
});

function struck(): BilletShape {
  const shape = forge.createStock(STOCK);
  const blows: [number, number, HammerKind][] = [
    [.2, 0, 'face'], [.22, .37, 'face'], [.25, Math.PI/2, 'peen'], [.15, 1.1, 'face'], [.27, 0, 'face'], [.05, 2.3, 'peen'],
  ];
  for (const [atM, rollRad, hammer] of blows) forge.applyStrike(shape, hot(), { atM, rollRad, energyJ: 90, hammer }, STOCK.carbonPct);
  return shape;
}

function tapered(base: BilletShape, endScale: number, endBias: [number, number]): BilletShape {
  return { ...copy(base), endScale, endBias };
}

function stretched(): BilletShape {
  const shape = forge.createStock(STOCK);
  for (let i = 0; i < N; i++) {
    const k = .5 + 2*i/(N-1);
    for (let j = i*R*2; j < (i+1)*R*2; j += 2) {
      shape.section[j] *= k;
      shape.section[j+1] /= k;
    }
  }
  return shape;
}

type Call = { label: string; shape: BilletShape; mode: CutMode; aim: number; turns: number; fraction: number };

function calls(): Call[] {
  const fresh = forge.createStock(STOCK);
  const hit = struck();
  const bevelled = planCut(fresh, 'Bevel', .16, 1, .5).shape;
  const twice = planCut(planCut(stretched(), 'Bevel', .12, 1, .4).shape, 'Slope', .2, 2, .3).shape;
  const shapes: Record<string, BilletShape> = {
    fresh,
    struck: hit,
    tapered: tapered(fresh, .08, [.005, .002]),
    struckTapered: tapered(hit, .3, [-.001, .003]),
    stretched: stretched(),
    bevelled,
    cutTwice: twice,
    trimmed: planCut(bevelled, 'Trim', .226, 0, .5).shape,
    taperedCut: planCut(tapered(fresh, .2, [0, 0]), 'Bevel', .1, 3, .6).shape,
  };
  const turns = [0, 1, 2, 3, -1, -3, 1.4];
  const aims = [0, .12, .16, .21, .27, -1, 9];
  const depths = [.01, .3, .5, .91, .99];
  const list: Call[] = [];
  for (const [name, shape] of Object.entries(shapes)) {
    const length = forge.lengthM(shape);
    const aimAt = (k: number) => aims[k] === -1 ? length - .001 : aims[k] === 9 ? length + .05 : aims[k]!;
    for (const mode of ['Bevel', 'Slope'] as const) {
      for (let k = 0; k < 7; k++) {
        const aim = aimAt((k*3 + (mode === 'Slope' ? 1 : 0)) % aims.length);
        const t = turns[(k + name.length) % turns.length]!;
        const fraction = depths[(k*2 + name.length) % depths.length]!;
        list.push({ label: `${name} ${mode} aim=${aim} turns=${t} depth=${fraction}`, shape, mode, aim, turns: t, fraction });
      }
    }
    for (const aim of [.08, .16, .226, length - .001, length]) {
      list.push({ label: `${name} Trim aim=${aim}`, shape, mode: 'Trim', aim, turns: 0, fraction: .5 });
    }
  }
  const small = planCut(fresh, 'Slope', .23, 0, .97).shape;
  const special: [string, BilletShape, CutMode, number, number, number][] = [
    ['too small: slope on slope', small, 'Slope', .23, 0, .97],
    ['too small: bevel on bevel', planCut(fresh, 'Bevel', .15, 0, .45).shape, 'Bevel', .15, 0, .45],
    ['nothing selected: past the end', fresh, 'Slope', .31, 0, .5],
    ['invalid: NaN aim', fresh, 'Bevel', NaN, 0, .5],
    ['invalid: NaN turns', fresh, 'Slope', .2, NaN, .5],
    ['invalid: infinite depth', fresh, 'Trim', .2, 0, Infinity],
    ['short trim', fresh, 'Trim', .08, 0, .5],
    ['clamped depth: deep bevel on struck', hit, 'Bevel', .2, 1, .99],
    ['clamped depth: shallow slope on struck', hit, 'Slope', .1, 2, .01],
  ];
  for (const [label, shape, mode, aim, t, fraction] of special) list.push({ label, shape, mode, aim, turns: t, fraction });
  return list;
}

function run() {
  return calls().map(({ label, shape, mode, aim, turns, fraction }) => {
    const before = encodeShape(shape);
    const plan = planCut(shape, mode, aim, turns, fraction);
    // planCut previews; it must never edit its input.
    expect(encodeShape(shape), label).toEqual(before);
    return { label, ...encode(plan) };
  });
}

describe('planCut golden outputs', () => {
  it('match the recorded fixture bit for bit', () => {
    const actual = run();
    if (process.env.GOLDEN_WRITE) {
      writeFileSync(FIXTURE, '[\n' + actual.map((c) => JSON.stringify(c)).join(',\n') + '\n]\n');
    }
    const expected = JSON.parse(readFileSync(FIXTURE, 'utf8')) as typeof actual;
    expect(actual.length).toBe(expected.length);
    actual.forEach((c, k) => expect(c, c.label).toEqual(expected[k]));
  });

  it('cover every outcome', () => {
    const outcomes = new Set(run().map((c) => c.blocked));
    for (const b of [null, 'Section too small · reduce depth', 'Keep at least 16 cm', 'No material selected', 'Invalid cut', 'Move the cut inside the bar']) {
      expect(outcomes).toContain(b);
    }
  });
});
