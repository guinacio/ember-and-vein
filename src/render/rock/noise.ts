/**
 * One small block of noise that every rock and timber shader reads (docs/02 §6.1): a tiling 3D texture, so that a face is
 * drawn in the rock's own space at any angle, for a few texture reads and without shimmer in the distance.
 */
import { Data3DTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, type TextureDataType } from 'three';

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
  return (made = tiling(data, HalfFloatType, 'rock.noise'));
}

function tiling(data: Uint16Array | Uint8Array, type: TextureDataType, name: string): Data3DTexture {
  const texture = new Data3DTexture(data as Uint16Array<ArrayBuffer>, N, N, N);
  texture.format = RGBAFormat;
  texture.type = type;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.name = name;
  texture.needsUpdate = true;
  return texture;
}

/** The steepest slope that is kept. */
export const STEEPEST = 1.6;

/** Adds chips, `cells` along each side of the block: flat, each tilted its own way and of its own tone. */
function chips(height: Float32Array, tone: Float32Array, cells: number, gain: number, random: () => number) {
  const sites = Float32Array.from({ length: cells ** 3 * 5 }, random);
  const wrap = (i: number) => ((i % cells) + cells) % cells;
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
    const px = (x / N) * cells, py = (y / N) * cells, pz = (z / N) * cells;
    const cx = Math.floor(px), cy = Math.floor(py), cz = Math.floor(pz);
    let near = 9, one = 0, h = 0;
    for (let k = cz - 1; k <= cz + 1; k++) for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
      const s = ((wrap(k) * cells + wrap(j)) * cells + wrap(i)) * 5;
      const dx = px - i - sites[s]!, dy = py - j - sites[s + 1]!, dz = pz - k - sites[s + 2]!, far = dx * dx + dy * dy + dz * dz;
      if (far >= near) continue;
      [near, one] = [far, s];
      // Its tilt is taken from where it lies, so that neighbours lean apart.
      h = dx * (sites[s + 3]! - 0.5) + dy * (sites[s + 4]! - 0.5) + dz * (sites[s]! - 0.5);
    }
    height[o]! += (gain * h * 1.5) / cells;
    tone[o]! += gain * sites[one + 3]!;
  }
}

let chipped: Data3DTexture | null = null;
/**
 * The relief of broken stone: large chips, small ones over them, and grit. RGB: how much it rises along x, y and z, from
 * -`STEEPEST` to `STEEPEST`, so that no slope has to be worked out from heights. A: the chips' own tones. It tiles.
 */
export function rockChips(): Data3DTexture {
  if (chipped) return chipped;
  const random = hashes(733);
  const height = new Float32Array(N ** 3), tone = new Float32Array(N ** 3);
  chips(height, tone, 5, 0.6, random);
  chips(height, tone, 12, 0.4, random);
  octave(height, 9, 0.02, random);
  octave(height, 21, 0.012, random);
  const wrap = (i: number) => (i + N) % N;
  const at = (x: number, y: number, z: number) => height[(wrap(z) * N + wrap(y)) * N + wrap(x)]!;
  const data = new Uint8Array(N ** 3 * 4);
  const kept = (rise: number) => Math.round((0.5 + 0.5 * Math.max(-1, Math.min(1, (rise * N) / 2 / STEEPEST))) * 255);
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
    data[o] = kept(at(x + 1, y, z) - at(x - 1, y, z));
    data[o + 1] = kept(at(x, y + 1, z) - at(x, y - 1, z));
    data[o + 2] = kept(at(x, y, z + 1) - at(x, y, z - 1));
    data[o + 3] = Math.round(tone[o / 4]! * 255);
  }
  return (chipped = tiling(data, UnsignedByteType, 'rock.chips'));
}
