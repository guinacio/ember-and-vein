/** Four cutouts laid out by species. Each is a twig or spray, never a whole tree. */
import { DoubleSide, MeshLambertMaterial, type DataTexture } from 'three';
import { mulberry32, range } from '../rng';
import { dataTexture } from '../textures';

let atlas: DataTexture | undefined;

function sprays(): DataTexture {
  const n = 384, width = n * 2;
  const pixels = new Uint8Array(width * width * 4);
  const rng = mulberry32(2307), pick = (a: number, b: number) => range(rng, a, b);
  // Leave colour in clear texels so that mipmaps keep the edges green.
  for (let i = 0; i < pixels.length; i += 4) pixels[i] = pixels[i + 1] = pixels[i + 2] = 158;
  for (let tile = 0; tile < 4; tile++) {
    const ox = tile % 2 * n, oy = Math.floor(tile / 2) * n;
    // Pencil a twig or a leaf along its midrib. Darken one side of the fold.
    const stroke = (x: number, y: number, dx: number, dy: number, r: number, light: number, leaf = false) => {
      const len = Math.hypot(dx, dy), c = dx / len, s = dy / len;
      for (let i = 0; i <= len; i += 0.7) {
        const t = i / len;
        let w = leaf ? r * Math.sin(t * Math.PI) ** 0.68 : r * (1 - t * 0.74);
        if (leaf && tile === 3) w *= 0.83 + 0.17 * Math.sin(t * 26);
        for (let j = -w; j <= w; j += 0.75) {
          const u = Math.round(x + i * c - j * s), v = Math.round(y + i * s + j * c);
          if (u < 3 || v < 2 || u >= n - 3 || v >= n - 3) continue;
          const k = ((oy + v) * width + ox + u) * 4;
          const value = Math.min(255, light * (0.76 + t * 0.29 + (j > 0 ? 0.11 : 0) + rng() * 0.07));
          pixels[k] = value;
          pixels[k + 1] = leaf ? value : value * 0.83;
          pixels[k + 2] = leaf ? value * 0.9 : value * 0.68;
          pixels[k + 3] = 255;
        }
      }
    };
    const pine = tile < 2, count = pine ? 34 : 16;
    stroke(n / 2, 1, 0, n * 0.95, 6, 117);
    for (let i = 0; i < count; i++) {
      const t = (i + rng()) / count, side = i % 2 ? 1 : -1;
      const x = n / 2, y = 8 + 311 * t;
      const dx = side * (pine ? 162 - 138 * t : 141 - 92 * t) * pick(0.58, 1.06);
      const dy = (1 - t) * pick(55, 124) + pick(12, 39);
      const light = pick(132, 216) * (0.76 + 0.34 * t);
      stroke(x, y, dx, dy, 2.6, 122);
      const leaflets = pine ? 28 : 11;
      for (let k = 0; k < leaflets; k++) {
        const p = (k + 0.5) / leaflets, sign = k % 2 ? 1 : -1;
        const a = Math.atan2(dy, dx) + sign * pick(0.37, 1.22);
        const length = pick(0.68, 1.21) * [46, 34, 55, 68][tile]! * (1 - 0.3 * p);
        stroke(x + p * dx, y + p * dy, Math.cos(a) * length, Math.sin(a) * length,
          [2.7, 2.3, 8, 14][tile]! * pick(0.7, 1.26), light * pick(0.78, 1.23), true);
      }
    }
  }
  // A solid swatch for the trunks sharing the distant canopy draw call.
  for (let y = 0; y < 5; y++) pixels.fill(255, y * width * 4, (y * width + 5) * 4);
  const texture = dataTexture(pixels, width, width, true, 'yard.sprays');
  texture.anisotropy = 2;
  return texture;
}

export function canopyMaterial(): MeshLambertMaterial {
  const m = new MeshLambertMaterial({
    map: atlas ??= sprays(), alphaTest: 0.41, vertexColors: true, side: DoubleSide,
  });
  // Upper and lower surfaces share the light of the whole spray.
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  return m;
}
