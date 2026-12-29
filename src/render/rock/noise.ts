/**
 * One small block of noise that every rock and timber shader reads (docs/02 §6.1): a tiling 3D texture, so that a face is
 * drawn in the rock's own space at any angle, for a few texture reads and without shimmer in the distance.
 */
import { Data3DTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';

const N = 64;

/** Repeatable numbers from 0 to 1. */
export function hashes(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Adds one octave of smooth noise with `cells` cells along each side; it tiles. */
function octave(out: Float32Array, cells: number, gain: number, random: () => number) {
  const lattice = Float32Array.from({ length: cells ** 3 }, random);
  const at = new Uint16Array(N), next = new Uint16Array(N), t = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const f = (i / N) * cells;
    at[i] = Math.floor(f);
    next[i] = (at[i]! + 1) % cells;
    const u = f - at[i]!;
    t[i] = u * u * (3 - 2 * u);
  }
  const mix = (a: number, b: number, k: number) => a + (b - a) * k;
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) {
    const row = (zz: number, yy: number) => (zz * cells + yy) * cells;
    const r00 = row(at[z]!, at[y]!), r01 = row(at[z]!, next[y]!), r10 = row(next[z]!, at[y]!), r11 = row(next[z]!, next[y]!);
    for (let x = 0; x < N; x++, o++) {
      const [a, b, k] = [at[x]!, next[x]!, t[x]!];
      const low = mix(mix(lattice[r00 + a]!, lattice[r00 + b]!, k), mix(lattice[r01 + a]!, lattice[r01 + b]!, k), t[y]!);
      const high = mix(mix(lattice[r10 + a]!, lattice[r10 + b]!, k), mix(lattice[r11 + a]!, lattice[r11 + b]!, k), t[y]!);
      out[o]! += gain * mix(low, high, t[z]!);
    }
  }
}

let made: Data3DTexture | null = null;
/** R: broad and fine clouds. G: the same, elsewhere. B: ridges, for broken stone. A: grains, each its own value. */
export function rockNoise(): Data3DTexture {
  if (made) return made;
  const random = hashes(1907);
  const channel = (...octaves: [cells: number, gain: number][]) => {
    const out = new Float32Array(N ** 3);
    for (const [cells, gain] of octaves) octave(out, cells, gain, random);
    return out;
  };
  const r = channel([3, 0.5], [6, 0.36], [12, 0.14]);
  const g = channel([4, 0.5], [7, 0.36], [13, 0.14]);
  const b = channel([5, 0.65], [9, 0.35]);
  // Half floats: a relief is drawn from its slope, and in whole bytes every step would show.
  const data = new Uint16Array(N ** 3 * 4);
  const half = DataUtils.toHalfFloat;
  for (let i = 0; i < N ** 3; i++) {
    data[i * 4] = half(r[i]!);
    data[i * 4 + 1] = half(g[i]!);
    data[i * 4 + 2] = half(1 - Math.min(1, Math.abs(b[i]! - 0.5) * 4));
    data[i * 4 + 3] = half(random());
  }
  made = new Data3DTexture(data, N, N, N);
  made.format = RGBAFormat;
  made.type = HalfFloatType;
  made.wrapS = made.wrapT = made.wrapR = RepeatWrapping;
  made.magFilter = LinearFilter;
  made.minFilter = LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  made.name = 'rock.noise';
  made.needsUpdate = true;
  return made;
}
