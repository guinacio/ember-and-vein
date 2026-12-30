/**
 * Surface textures as DataTextures. Node tests and offline fallback use procedural maps.
 * Each set is an sRGB albedo map, a tangent-space normal map from a height field and a
 * roughness map (G channel). Generated once per page and cached.
 */
import {
  ClampToEdgeWrapping,
  DataTexture,
  Texture,
  LinearFilter,
  MirroredRepeatWrapping,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';
import { TUB } from './layout';
import { mulberry32, type Rng } from './rng';

export interface TextureSet {
  map: DataTexture;
  normalMap: DataTexture;
  roughnessMap: DataTexture;
}

// ---------------------------------------------------------------- noise

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Tileable value noise: lattice wraps with period (px, py). */
export function vnoise(x: number, y: number, px: number, py: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const ax = ((x0 % px) + px) % px;
  const ay = ((y0 % py) + py) % py;
  const bx = (ax + 1) % px;
  const by = (ay + 1) % py;
  const a = hash(ax, ay, seed);
  const b = hash(bx, ay, seed);
  const c = hash(ax, by, seed);
  const d = hash(bx, by, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Tileable fbm over u, v in [0,1) with base frequency (fx, fy) lattice cells. 0..1. */
export function fbm(u: number, v: number, fx: number, fy: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = fx;
  let py = fy;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(u * px, v * py, px, py, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** sRGB hex channel helpers (0..1). */
const hex = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

// ---------------------------------------------------------------- texture assembly

export function dataTexture(data: Uint8Array, w: number, h: number, srgb: boolean, name: string): DataTexture {
  const tex = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  tex.name = name;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a set from per-pixel albedo (sRGB 0..1), roughness and height (metres-ish, arbitrary).
 * `bumpScale` converts height differences per texel into normal tilt.
 */
function buildSet(
  name: string,
  w: number,
  h: number,
  pixel: (u: number, v: number, x: number, y: number, out: Float32Array) => void,
  bumpScale: number,
): TextureSet {
  const albedo = new Uint8Array(w * h * 4);
  const rough = new Uint8Array(w * h * 4);
  const height = new Float32Array(w * h);
  const out = new Float32Array(6); // r g b rough height, optional joint depth
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      pixel((x + 0.5) / w, (y + 0.5) / h, x, y, out);
      const i = y * w + x;
      albedo[i * 4] = Math.round(clamp01(out[0]!) * 255);
      albedo[i * 4 + 1] = Math.round(clamp01(out[1]!) * 255);
      albedo[i * 4 + 2] = Math.round(clamp01(out[2]!) * 255);
      albedo[i * 4 + 3] = 255;
      const r = Math.round(clamp01(out[3]!) * 255);
      rough[i * 4] = 255;
      rough[i * 4 + 1] = r;
      rough[i * 4 + 2] = Math.round(clamp01(out[5]!) * 255);
      rough[i * 4 + 3] = 255;
      height[i] = out[4]!;
    }
  }
  const normal = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const xl = (x - 1 + w) % w;
      const xr = (x + 1) % w;
      const yd = (y - 1 + h) % h;
      const yu = (y + 1) % h;
      const dx = (height[y * w + xr]! - height[y * w + xl]!) * bumpScale;
      const dy = (height[yu * w + x]! - height[yd * w + x]!) * bumpScale;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      normal[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      normal[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      normal[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      normal[i + 3] = 255;
    }
  }
  return {
    map: dataTexture(albedo, w, h, true, `${name}.albedo`),
    normalMap: dataTexture(normal, w, h, false, `${name}.normal`),
    roughnessMap: dataTexture(rough, w, h, false, `${name}.rough`),
  };
}

// Decode the local colour maps before constructing the scene. Derive relief
// from both grain and broader recesses so highlights stay aligned to the image.
let forgedIron: TextureSet | undefined;
let slate: Texture | undefined;
let basalt: TextureSet | undefined;
let valley: Texture | undefined;
let fieldstone: TextureSet | undefined;
let smokedOak: TextureSet | undefined;

async function decode(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

function colourTexture(image: HTMLImageElement): Texture {
  const tex = new Texture(image);
  tex.wrapS = tex.wrapT = MirroredRepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Wrap at the tile edges. Sliding sums keep broad falloff inexpensive at load time. */
export function blurRelief(src: Float32Array, w: number, h: number, radius: number) {
  const tmp = new Float32Array(src.length);
  const dst = new Float32Array(src.length);
  const width = radius*2 + 1;
  for (let y = 0; y < h; y++) {
    const base = y*w;
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += src[base + (i+w)%w];
    for (let x = 0; x < w; x++) {
      tmp[base+x] = sum/width;
      sum += src[base+(x+radius+1)%w] - src[base+(x+w-radius)%w];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += tmp[x + ((i+h)%h)*w];
    for (let y = 0; y < h; y++) {
      dst[x+y*w] = sum/width;
      sum += tmp[x+((y+radius+1)%h)*w] - tmp[x+((y+h-radius)%h)*w];
    }
  }
  return dst;
}

function surfaceMap(img: HTMLImageElement, name: 'iron' | 'smokedOak' | 'fieldstone' | 'basalt' | 'cliff'): TextureSet {
  const timber = name === 'smokedOak';
  const metal = name === 'iron';
  const canvas = document.createElement('canvas');
  const wall = name === 'fieldstone';
  const w = canvas.width = wall ? img.naturalWidth : 1024;
  const h = canvas.height = wall ? img.naturalHeight : timber ? 512 : 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) {
    light[i] = (pixels[4*i] + pixels[4*i+1]*2 + pixels[4*i+2]) / 1020;
  }
  // Light mortar is recessed. Invert only broad forms on the wall and
  // retain the fine chisel marks from the reconstructed colour texture.
  const mid = metal ? light : blurRelief(light, w, h, 2);
  const broad = wall ? blurRelief(mid, w, h, 6) : mid;
  // Chipped planes sit between the large forms and the photographic grain.
  // Stretch the cuts along the fibres of timber. Bake them into the same
  // maps so the detail follows each piece when it is rotated or moved.
  const fx = timber ? 40 : 54;
  const fy = timber ? 92 : fx;
  const maps = buildSet(name, w, h, (u, v, x, y, out) => {
    const i = (h - 1 - y) * w + x;
    const l = light[i];
    const relief = x < 2 || x >= w - 2 || y < 2 || y >= h - 2 ? l :
      (light[i-2] + light[i+2] + light[i-2*w] + light[i+2*w]) * .25;
    for (let c = 0; c < 3; c++) out[c] = pixels[i*4+c] / 255;
    if (metal) {
      // Rubbed high spots expose brighter, smoother steel. Keep the pits dark.
      const worn = smooth(.20, .56, .7*l + .3*relief);
      for (let c = 0; c < 3; c++) out[c] = .095 + out[c] * (.81 + .15 * worn);
      out[3] = mix(.85, .48, worn);
      out[4] = .26*l + .44*relief;
      return;
    }
    if (wall) {
      const joint = smooth(.305, .455, broad[i]);
      const grit = l - mid[i];
      for (let c = 0; c < 3; c++) {
        const mineral = out[c] - l;
        out[c] = .114 + .986*l + .78*mineral + .55*grit + .029*joint
          + (c-1)*(.014 - .023*joint);
      }
      // Blue is unused by three's roughness sampler. Retain the low-frequency
      // joint depth here for parallax, independently of fine normal detail.
      out[5] = joint;
      out[3] = .72 + .19*joint - .36*grit;
      out[4] = 1.18*grit + 1.68*(mid[i]-broad[i]) - 1.14*joint;
      return;
    }
    if (name === 'cliff') {
      // Nobody dressed it. The chisel's flakes below are a hand wide there, and look like blots.
      for (let c = 0; c < 3; c++) out[c] = .15 + .695*out[c] + .13*(l-mid[i]);
      out[4] = .62*l + 1.56*mid[i];
      return;
    }
    const warp = .48*(relief-l) + .25*(vnoise(u*144,v*144,144,144,31)-.5);
    const along = name === 'basalt' ? u - .54*v : u;
    const cut = vnoise(along*fx+warp,v*fy+warp,fx,fy,37);
    const flake = smooth(.31,.56,cut) - .5;
    const cleft = smooth(.13,.015,Math.abs(.51-cut));
    const height = flake - .56*cleft;
    if (timber) {
      // Long, interrupted checks follow the grain. A raised pale sliver
      // beside a dark split keeps the cuts legible on unlit trusses.
      const fibre = v + .015*(vnoise(u*5,v*7,5,7,48)-.5) + .002*warp;
      const split = vnoise(u*9, fibre*104, 9, 104, 91);
      const check = smooth(.71,.91,split);
      const sliver = smooth(.59,.72,split)*(1-check);
      const groove = .078*sliver - .19*check + .038*height;
      out[0] = .11 + .57*out[0] + .12*l;
      out[1] = .075 + .6*out[1] + .14*l;
      out[2] = .05 + .62*out[2] + .14*l;
      for (let c = 0; c < 3; c++) out[c] += groove;
      out[3] = .87 - .32*l - .12*sliver;
      out[4] = .86*l + 2.45*mid[i] + .33*height + .15*sliver - .54*check;
      return;
    }
    // Broken edges on the dressed stone have a pale worn lip and a narrow
    // dark fracture below it. Keep their colour aligned with the relief.
    const chipEdge = smooth(.096,.018,Math.abs(cut-.624)) - cleft*.87;
    for (let c = 0; c < 3; c++) {
      out[c] = .15 + .695*out[c] + .13*(l-mid[i]) + .048*height + .022*chipEdge;
    }
    out[3] = .86 - .24*l - .1*height;
    out[4] = .62*l + 1.56*mid[i] + .62*height + .105*chipEdge;
  }, timber ? .95 : 1.35);
  if (name === 'fieldstone' || name === 'cliff') return maps;
  maps.map.wrapS = maps.map.wrapT = MirroredRepeatWrapping;
  maps.roughnessMap.wrapS = maps.roughnessMap.wrapT = MirroredRepeatWrapping;
  maps.normalMap.wrapS = maps.normalMap.wrapT = MirroredRepeatWrapping;
  return maps;
}

export async function prepareSurfaces() {
  const [stone, oak, block, sky, iron, flagstone] = await Promise.allSettled([
    decode(new URL('./assets/smithy-wall.jpg', import.meta.url).href).then((img) => surfaceMap(img, 'fieldstone')),
    decode(new URL('./assets/oak.jpg', import.meta.url).href).then((img) => surfaceMap(img, 'smokedOak')),
    decode(new URL('./assets/basalt.jpg', import.meta.url).href).then((img) => {
      cliffPicture = img;
      return surfaceMap(img, 'basalt');
    }),
    decode(new URL('./assets/valley.jpg', import.meta.url).href),
    decode(new URL('./assets/iron.jpg', import.meta.url).href).then((img) => surfaceMap(img, 'iron')),
    decode(new URL('./assets/flagstone.jpg', import.meta.url).href),
  ]);
  if (block.status === 'fulfilled') basalt = block.value;
  if (sky.status === 'fulfilled') {
    valley = colourTexture(sky.value);
    valley.wrapT = ClampToEdgeWrapping;
  }
  if (iron.status === 'fulfilled') forgedIron = iron.value;
  if (flagstone.status === 'fulfilled') slate = colourTexture(flagstone.value);
  if (stone.status === 'fulfilled') fieldstone = stone.value;
  if (oak.status === 'fulfilled') smokedOak = oak.value;
}

let cliffPicture: HTMLImageElement | null = null;
let cliff: TextureSet | null = null;
/** The blocks' picture as it was taken, for the face of the hill. Only the Journey has one, so it is made when it is asked for. Null: there is no picture. */
export function cliffTextures(): TextureSet | null {
  return (cliff ??= cliffPicture && surfaceMap(cliffPicture, 'cliff'));
}

// ---------------------------------------------------------------- stone wall

/** Metres covered by one tile of the wall texture. */
export const STONE_TILE_M = 2.28;

function stoneWall(): TextureSet {
  const N = 1024;
  const rng = mulberry32(1701);
  // Random rubble: a tileable jittered grid of stone sites, cells wider than tall (bedded stones),
  // with mortar where the two nearest sites are nearly equidistant (F2 - F1).
  const nx = 8;
  const ny = 13;
  const cw = STONE_TILE_M / nx;
  const ch = STONE_TILE_M / ny;
  const palette = [0x9c9486, 0xa39a88, 0x8f8a80, 0xa58f74, 0x938a7a, 0xb0a691, 0x857e74, 0x9a8c7c];
  const sites: { x: number; y: number; tint: [number, number, number]; lift: number }[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const base = hex(palette[Math.floor(rng() * palette.length)]!);
      const k = 0.84 + rng() * 0.24;
      sites.push({
        x: (i + 0.2 + rng() * 0.6 + (j % 2) * 0.5) * cw,
        y: (j + 0.25 + rng() * 0.5) * ch,
        tint: [base[0] * k, base[1] * k, base[2] * k],
        lift: rng(),
      });
    }
  const mortar = hex(0x948b7c);
  const wash = hex(0xc8bfa8);
  const T = STONE_TILE_M;
  return buildSet(
    'stoneWall',
    N,
    N,
    (u, v, _x, _y, out) => {
      const wob = (fbm(u, v, 20, 20, 3, 5) - 0.5) * 0.05;
      const px = u * T + wob;
      const py = v * T + (fbm(u, v, 16, 16, 2, 9) - 0.5) * 0.03;
      const ci = Math.floor(px / cw);
      const cj = Math.floor(py / ch);
      let d1 = 9;
      let d2 = 9;
      let best = 0;
      for (let dj = -2; dj <= 2; dj++)
        for (let di = -2; di <= 2; di++) {
          const jj = cj + dj;
          const ii = ci + di;
          const wj = ((jj % ny) + ny) % ny;
          const wi = ((ii % nx) + nx) % nx;
          const s = sites[wj * nx + wi]!;
          // site position in this tile copy
          const sx = s.x + Math.floor(ii / nx) * T - (wj !== jj ? 0 : 0);
          const sy = s.y + Math.floor(jj / ny) * T;
          const ddx = (px - sx) * 0.62;
          const ddy = py - sy;
          const d = Math.sqrt(ddx * ddx + ddy * ddy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            best = wj * nx + wi;
          } else if (d < d2) d2 = d;
        }
      const site = sites[best]!;
      const edge = (d2 - d1) * 0.5 - 0.01;
      const stoneness = smooth(0, 0.01, edge);
      const dome = smooth(0, 0.045, edge);
      const detail = fbm(u, v, 48, 48, 4, 11);
      const grit = vnoise(u * 400, v * 400, 400, 400, 3);
      const tint = site.tint;
      const lowWash = fbm(u, v, 4, 4, 4, 21);
      const streak = fbm(u, v * 0.25, 40, 3, 3, 33);
      const washMask = clamp01(smooth(0.5, 0.66, lowWash + 0.12 * (1 - stoneness) + 0.12 * (streak - 0.5)));
      const k = 0.8 + 0.3 * detail + 0.1 * (grit - 0.5);
      let cr = mix(mortar[0] * (0.9 + 0.2 * detail), tint[0] * k, stoneness);
      let cg = mix(mortar[1] * (0.9 + 0.2 * detail), tint[1] * k, stoneness);
      let cb = mix(mortar[2] * (0.9 + 0.2 * detail), tint[2] * k, stoneness);
      const wk = 0.9 + 0.12 * streak;
      cr = mix(cr, wash[0] * wk, washMask * 0.8);
      cg = mix(cg, wash[1] * wk, washMask * 0.8);
      cb = mix(cb, wash[2] * wk, washMask * 0.8);
      out[0] = cr;
      out[1] = cg;
      out[2] = cb;
      out[3] = mix(0.95, 0.78 + 0.14 * detail, stoneness);
      out[4] = (dome * (0.016 + site.lift * 0.008) + detail * 0.006 + grit * 0.0012) * (1 - 0.5 * washMask) + washMask * 0.008;
    },
    (N / STONE_TILE_M) * 1.1,
  );
}

// ---------------------------------------------------------------- floor

/** The floor texture covers the interior exactly once (not tiled). */
function floor(minX: number, maxX: number, minZ: number, maxZ: number): TextureSet {
  const W = 1024;
  const H = Math.round((W * (maxZ - minZ)) / (maxX - minX));
  const sx = maxX - minX;
  const sz = maxZ - minZ;
  const rng = mulberry32(99);
  // Bake irregular splashes once. Multiple droplet sizes keep the edge of
  // each pool broken without adding transparent decals or per-frame work.
  const water = new Float32Array(W * H);
  const scatter = mulberry32(728);
  const drop = (x: number, z: number, radius: number) => {
    const cx = (x-minX)*W/sx;
    const cy = (z-minZ)*H/sz;
    const r = radius*W/sx;
    for (let j = Math.max(0, Math.floor(cy-r)); j <= Math.min(H-1, cy+r); j++) {
      for (let i = Math.max(0, Math.floor(cx-r)); i <= Math.min(W-1, cx+r); i++) {
        const coverage = smooth(r, .62*r, Math.hypot(i-cx, j-cy));
        water[j*W+i] = Math.max(water[j*W+i], coverage);
      }
    }
  };
  for (let i = 0; i < 7; i++) {
    const angle = scatter()*Math.PI;
    const distance = TUB.radius + .06 + scatter()*.42;
    const x = TUB.x + Math.cos(angle)*distance;
    const z = TUB.z + Math.sin(angle)*distance;
    for (let k = 0; k < 18; k++) {
      const span = k < 6 ? .065 : .26;
      drop(x + (scatter()-.5)*span, z + (scatter()-.5)*span,
        .005 + scatter()**3 * (k < 6 ? .037 : .011));
    }
  }
  // Jittered grid of flagstone sites.
  const cell = 0.52;
  const nx = Math.ceil(sx / cell) + 2;
  const nz = Math.ceil(sz / cell) + 2;
  const sites: { x: number; z: number; tint: number; tilt: number }[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      sites.push({
        x: minX + (i - 1 + 0.15 + rng() * 0.7) * cell,
        z: minZ + (j - 1 + 0.15 + rng() * 0.7) * cell,
        tint: 0.82 + rng() * 0.3,
        tilt: rng(),
      });
    }
  }
  const flagA = hex(0x404140);
  const flagB = hex(0x3f3e3d);
  const earth = hex(0x564839);
  const ash = hex(0x6f6a64);
  const soot = hex(0x221e1c);
  return buildSet(
    'floor',
    W,
    H,
    (u, v, x, y, out) => {
      const wx = minX + u * sx;
      const wz = minZ + v * sz;
      // nearest two sites
      const ci = Math.floor((wx - minX) / cell) + 1;
      const cj = Math.floor((wz - minZ) / cell) + 1;
      let d1 = 9;
      let d2 = 9;
      let best = 0;
      for (let j = cj - 1; j <= cj + 1; j++) {
        if (j < 0 || j >= nz) continue;
        for (let i = ci - 1; i <= ci + 1; i++) {
          if (i < 0 || i >= nx) continue;
          const s = sites[j * nx + i]!;
          const d = Math.hypot(wx - s.x, wz - s.z);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            best = j * nx + i;
          } else if (d < d2) d2 = d;
        }
      }
      const site = sites[best]!;
      const joint = (d2 - d1) * 0.5 + (fbm(u, v, 30, 24, 3, 7) - 0.5) * 0.019 - 0.004;
      const flagSurf = smooth(0, .007, joint);
      // Flags cover the working area and the path to the door; packed earth elsewhere.
      const n = fbm(u, v, 6, 5, 3, 41);
      const work = smooth(0.15, -0.15, Math.max(wx - 2.3, -2.75 - wx, wz - 0.75) + (n - 0.5) * 0.5);
      const path = smooth(0.15, -0.1, Math.abs(wx - 1.4) - 0.65 + (n - 0.5) * 0.4) * smooth(0.0, 0.4, wz + 0.5);
      const flagMask = Math.max(work, path) * flagSurf;
      const detail = fbm(u, v, 80, 64, 4, 13);
      const grit = vnoise(u * 600, v * 480, 600, 480, 2);
      const fk = site.tint * (.82 + .44 * detail + .12 * (grit - .5));
      const fc = site.tilt > 0.5 ? flagA : flagB;
      const ek = 0.75 + 0.45 * fbm(u, v, 40, 32, 4, 17) + 0.15 * (grit - 0.5);
      let r = mix(earth[0] * ek, fc[0] * fk, flagMask);
      let g = mix(earth[1] * ek, fc[1] * fk, flagMask);
      let b = mix(earth[2] * ek, fc[2] * fk, flagMask);
      // Straw flecks on the earth.
      const straw = smooth(0.82, 0.9, vnoise(u * 260, v * 900, 260, 900, 23)) * (1 - work) * (1 - path) * 0.4;
      r = mix(r, 0.62, straw);
      g = mix(g, 0.52, straw);
      b = mix(b, 0.3, straw);
      // Ash and soot spilt around the hearth mouth and bellows.
      const dh = Math.hypot((wx + 1.0) / 1.5, (wz + 1.45) / 0.9);
      const ashAmt = smooth(1.1, 0.2, dh + (fbm(u, v, 20, 16, 3, 51) - 0.5) * 0.6) * 0.75;
      const sootAmt = smooth(0.9, 0.1, dh + (fbm(u, v, 14, 12, 3, 61) - 0.5) * 0.7) * 0.5;
      r = mix(mix(r, ash[0], ashAmt), soot[0], sootAmt);
      g = mix(mix(g, ash[1], ashAmt), soot[1], sootAmt);
      b = mix(mix(b, ash[2], ashAmt), soot[2], sootAmt);
      // Worn, darker trodden zone in front of the anvil.
      const worn = smooth(0.9, 0.2, Math.hypot(wx + 0.5, wz - 0.05)) * 0.18;
      r *= 1 - worn;
      g *= 1 - worn;
      b *= 1 - worn;
      out[0] = r;
      out[1] = g;
      out[2] = b;
      // Dust collects in joints, with loose cinders clustered near the fire.
      const dust = (.026 + .16*smooth(.057,0,joint) + .094*ashAmt)
        * smooth(.41,.72,detail + .35*(grit-.5));
      const cinder = smooth(.84,.95,grit) * ashAmt * smooth(.83,.24,dh);
      const splash = Math.hypot(wx - TUB.x, wz - TUB.z);
      const damp = Math.max(water[y*W+x], smooth(.81,.3,splash)
        * smooth(.48,.65,detail + .22*(grit-.5)));
      for (let c = 0; c < 3; c++) {
        const dirt = (.49 - c*.064) * (.47 + grit);
        out[c] = mix(out[c], dirt, dust) * (1 - .55*cinder) * (1 - .37*damp);
      }
      out[3] = mix(.94, .46 + .25*detail + .22*dust - .43*damp, flagMask);
      out[4] = flagMask * (0.012 + site.tilt * 0.004) + detail * 0.009 + grit * 0.002 * (1 - flagMask);
    },
    (W / sx) * 1.2,
  );
}

// ---------------------------------------------------------------- timber

/** Metres along the grain (u) and across (v) covered by one tile. */
export const TIMBER_TILE_M = { u: 1.83, v: 0.48 } as const;

function timber(): TextureSet {
  const W = 512;
  const H = 256;
  const base = hex(0x7e6449);
  const late = hex(0x4a3828);
  return buildSet(
    'timber',
    W,
    H,
    (u, v, _x, _y, out) => {
      const warp = fbm(u, v, 3, 2, 3, 71) * 2.2 + fbm(u, v, 12, 4, 2, 73) * 0.25;
      const rings = v * 34 + warp * 3;
      const ring = Math.pow(Math.abs(Math.sin(rings * Math.PI)), 6);
      const fibre = vnoise(u * 6, v * 220, 6, 220, 77);
      const blotch = fbm(u, v, 5, 2, 3, 79);
      const check = smooth(0.965, 0.995, vnoise(u * 3, v * 60, 3, 60, 83)) * smooth(0.3, 0.7, vnoise(u * 8, v * 8, 8, 8, 85));
      const k = 0.78 + 0.35 * blotch + 0.1 * (fibre - 0.5);
      let r = mix(base[0] * k, late[0], ring * 0.55);
      let g = mix(base[1] * k, late[1], ring * 0.55);
      let b = mix(base[2] * k, late[2], ring * 0.55);
      r *= 1 - 0.7 * check;
      g *= 1 - 0.7 * check;
      b *= 1 - 0.7 * check;
      out[0] = r;
      out[1] = g;
      out[2] = b;
      out[3] = 0.72 + 0.16 * fibre + 0.1 * check;
      out[4] = -ring * 0.0015 + fibre * 0.0008 - check * 0.004;
    },
    (W / TIMBER_TILE_M.u) * 3,
  );
}

// ---------------------------------------------------------------- small generic sets

/** Generic tiling noise set (leather, iron, hessian, ground...). */
function noiseSet(
  name: string,
  size: number,
  color: number,
  opts: { freq: number; contrast: number; roughness: [number, number]; bump: number; wrinkle?: number; dimple?: number; seed: number; stretch?: number },
): TextureSet {
  const c = hex(color);
  const st = opts.stretch ?? 1;
  return buildSet(
    name,
    size,
    size,
    (u, v, _x, _y, out) => {
      const n = fbm(u, v, opts.freq, opts.freq * st, 5, opts.seed);
      const fine = vnoise(u * size * 0.5, v * size * 0.5, size * 0.5, size * 0.5, opts.seed + 3);
      let hgt = n * 0.004 + fine * 0.0008;
      let k = 1 + (n - 0.5) * opts.contrast + (fine - 0.5) * 0.08;
      if (opts.wrinkle) {
        const w = 1 - Math.abs(fbm(u, v, opts.freq * 2, opts.freq * 2 * st, 3, opts.seed + 9) * 2 - 1);
        const ridge = Math.pow(w, 8);
        hgt -= ridge * opts.wrinkle;
        k *= 1 - ridge * 0.35;
      }
      if (opts.dimple) {
        const d = vnoise(u * opts.freq * 3, v * opts.freq * 3, opts.freq * 3, opts.freq * 3, opts.seed + 5);
        hgt += Math.sin(d * Math.PI) * opts.dimple;
      }
      if (name === 'iron') {
        const scoring = smooth(.74, .91, vnoise(u*11,v*490,11,490,531));
        const pits = smooth(.77,.95,fine) * smooth(.28,.65,n);
        k *= 1 + .28 * scoring - .55 * pits + .27 * (fine-.5);
        hgt -= .00065 * scoring + .0016 * pits;
      }
      out[0] = c[0] * k;
      out[1] = c[1] * k;
      out[2] = c[2] * k;
      out[3] = mix(opts.roughness[0], opts.roughness[1], clamp01(n * 1.4 - 0.2));
      out[4] = hgt;
    },
    opts.bump,
  );
}

let bark: TextureSet | undefined;

/** Tall flaking plates, short transverse breaks, pale lichen on the raised faces. */
export function barkTextures(): TextureSet {
  return bark ??= buildSet('bark', 512, 768, (u, v, _x, _y, out) => {
    const twist = fbm(u, v, 5, 6, 3, 31);
    const across = u + 0.038 * (twist - 0.5) + 0.016 * (fbm(u, v, 18, 23, 3, 29) - 0.5);
    const ridge = fbm(across, v, 38, 9, 3, 37);
    const grain = fbm(across, v, 147, 82, 3, 99);
    const plate = smooth(0.08, 0.25, Math.abs(ridge - 0.5) * 1.8 + (grain - 0.5) * 0.18);
    const moss = smooth(0.68, 0.87, fbm(u, v, 18, 46, 4, 58) + (grain - 0.5) * 0.32);
    const tone = (0.67 + 0.25 * plate + 0.11 * ridge) * (0.45 + 0.71 * grain + 0.32 * twist);
    out[0] = mix(0.39 * tone, 0.44, moss);
    out[1] = mix(0.31 * tone, 0.43, moss);
    out[2] = mix(0.25 * tone, 0.33, moss);
    out[3] = 0.86 + grain * 0.13;
    out[4] = plate * 0.0028 + grain * 0.0034 + twist * 0.005;
  }, 205);
}

/** Animated-friendly ripple normal map for water (tileable). */
function waterNormals(): DataTexture {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  const hgt = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) hgt[y * N + x] = fbm(x / N, y / N, 6, 6, 4, 301);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = (hgt[y * N + ((x + 1) % N)]! - hgt[y * N + ((x - 1 + N) % N)]!) * 6;
      const dy = (hgt[((y + 1) % N) * N + x]! - hgt[((y - 1 + N) % N) * N + x]!) * 6;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * N + x) * 4;
      data[i] = Math.round((-dx / len * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  return dataTexture(data, N, N, false, 'water.normal');
}

// ---------------------------------------------------------------- cache

export interface SmithyTextures {
  stone: TextureSet;
  block: TextureSet;
  floor: TextureSet;
  timber: TextureSet;
  leather: TextureSet;
  iron: TextureSet;
  hessian: TextureSet;
  ground: TextureSet;
  water: DataTexture;
  valley?: Texture;
  slate?: Texture;
}

let cache: SmithyTextures | null = null;

export function smithyTextures(room: { minX: number; maxX: number; minZ: number; maxZ: number }): SmithyTextures {
  if (cache) return cache;
  cache = {
    stone: fieldstone ?? stoneWall(),
    valley,
    slate,
    block: basalt ?? noiseSet('roughBlock', 512, 0x938675, { freq: 6, contrast: .91, roughness: [.6, .98], bump: 360, wrinkle: .0015, seed: 279 }),
    floor: floor(room.minX, room.maxX, room.minZ, room.maxZ),
    timber: smokedOak ?? timber(),
    leather: noiseSet('leather', 256, 0x6a4329, { freq: 6, contrast: 0.5, roughness: [0.55, 0.85], bump: 60, wrinkle: 0.004, seed: 401 }),
    iron: forgedIron ?? noiseSet('iron', 512, 0x96989c, { freq: 25, contrast: 0.45, roughness: [0.46, 0.78], bump: 115, dimple: 0.0006, seed: 501 }),
    hessian: noiseSet('hessian', 256, 0x8a7656, { freq: 32, contrast: 0.35, roughness: [0.85, 1.0], bump: 50, seed: 601, stretch: 1 }),
    ground: noiseSet('ground', 256, 0x4a4e34, { freq: 8, contrast: 0.7, roughness: [0.85, 1.0], bump: 30, seed: 701 }),
    water: waterNormals(),
  };
  return cache;
}

export type { Rng };
