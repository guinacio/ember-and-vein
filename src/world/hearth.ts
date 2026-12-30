/** Masonry hearth with fire pot, sooty hood and chimney, an instanced coal bed and the fire lights. */
import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Quaternion,
  SpotLight,
  Vector3,
  type IUniform,
} from 'three';
import { blackbodyGlsl, createBlackbodyLUT, noiseGlsl } from '../render';
import { fieldstone, bevelBox, jitterGeometry, trs, type StaticBatch } from './kit';
import { BAR_POSES, HEARTH } from './layout';
import { mulberry32, range, type Rng } from './rng';
import { timber } from './architecture';

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ---------------------------------------------------------------- masonry

/** Lays a course of bevelled stones along a face. `along` is the unit axis the course runs on. */
function stoneFace(
  batch: StaticBatch,
  rng: Rng,
  origin: Vector3,
  along: Vector3,
  outward: Vector3,
  length: number,
  height: number,
  depth: number,
): void {
  const chips = mulberry32(Math.round((origin.x + origin.z) * 1000));
  let y = 0;
  const courses = Math.round(height/.165);
  for (let row = 0; row < courses; row++) {
    // Share the remaining height so there is never a sliver under the cap.
    const remaining = courses - row;
    const rh = (height-y)/remaining * (remaining === 1 ? 1 : range(rng,.94,1.06));
    let s = row % 2 === 0 ? 0 : -range(rng, 0.1, 0.18);
    while (s < length - 0.02) {
      const candidate = range(rng, .19, .33);
      const sl = length-s-candidate < .114 ? length-s : candidate;
      const s0 = Math.max(0, s);
      const s1 = Math.min(length, s + sl);
      const w = s1 - s0;
      if (w > 0.05) {
        const centre = origin
          .clone()
          .addScaledVector(along, s0 + w / 2)
          .addScaledVector(outward, -depth / 2 + range(rng, -.002, .005));
        centre.y = y + rh / 2;
        const yaw = Math.atan2(-along.z, along.x);
        const stone = fieldstone(w - .004, rh - .005, depth, chips);
        batch.add('hearthStone', stone, trs(centre.x, centre.y, centre.z, range(rng, -0.015, 0.015), yaw + range(rng, -0.012, 0.012), range(rng, -0.012, 0.012)), {
          keepUV: true, vary: 0.17,
        });
      }
      s += sl;
    }
    y += rh;
  }
}

export function buildHearthMasonry(batch: StaticBatch, rng: Rng): void {
  const { minX, maxX, minZ, maxZ, topY, pot } = HEARTH;
  const bodyTop = topY - 0.07;
  // Core fill (hidden behind the stones), carved around the fire pot.
  const core = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) =>
    batch.add('hearthStone', bevelBox(x1 - x0, y1 - y0, z1 - z0, 0.004), trs((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), { tint: new Color(1.55,1.38,1.18) });
  const ci = .009;
  core(minX + ci, maxX - ci, minZ, maxZ - ci, 0, pot.floorY);
  core(minX + ci, pot.minX, minZ, maxZ - ci, pot.floorY, bodyTop);
  core(pot.maxX, maxX - ci, minZ, maxZ - ci, pot.floorY, bodyTop);
  core(pot.minX, pot.maxX, minZ, pot.minZ, pot.floorY, bodyTop);
  core(pot.minX, pot.maxX, pot.maxZ, maxZ - ci, pot.floorY, bodyTop);

  // Front and side faces of dressed stone.
  stoneFace(batch, rng, v3(minX, 0, maxZ), v3(1, 0, 0), v3(0, 0, 1), maxX - minX, bodyTop, 0.2);
  // Sides stop behind the front course so corner stones never share a plane.
  stoneFace(batch, rng, v3(minX, 0, minZ), v3(0, 0, 1), v3(-1, 0, 0), maxZ - minZ - 0.2, bodyTop, 0.2);
  stoneFace(batch, rng, v3(maxX, 0, maxZ - 0.2), v3(0, 0, -1), v3(1, 0, 0), maxZ - minZ - 0.2, bodyTop, 0.2);

  // Top slabs around the pot, with a lip overhanging the front.
  const chips = mulberry32(753);
  const slab = (x0: number, x1: number, z0: number, z1: number, detail: Rng) => {
    const block = fieldstone(x1-x0-.002, .07, z1-z0-.002, detail);
    const pose = trs((x0+x1)/2, topY-.035, (z0+z1)/2, range(rng,-.004,.004), 0, range(rng,-.003,.003));
    batch.add('hearthStone', block, pose, { keepUV: true, tint: 0xaba59e, vary: .08 });
  };
  const lip = .04;
  // A single stone spans the working edge. The side stones butt against it.
  slab(minX - lip, maxX + lip, pot.maxZ, maxZ + lip, chips);
  slab(minX - lip, maxX + lip, minZ, pot.minZ, chips);
  // Use the old corner pieces' random draws for the shoulders, keeping the
  // seed sequence of the coals and the rest of the room unchanged.
  slab(minX - lip, pot.minX, pot.minZ, pot.maxZ, rng);
  slab(pot.maxX, maxX + lip, pot.minZ, pot.maxZ, rng);
  // Ash floor of the pot and its walls (soot-dark).
  batch.add('ash', bevelBox(pot.maxX - pot.minX, 0.04, pot.maxZ - pot.minZ, 0.005), trs((pot.minX + pot.maxX) / 2, pot.floorY + 0.02, (pot.minZ + pot.maxZ) / 2));
}

/** Timber posts and bressummer carrying the hood. */
export function buildHoodFrame(batch: StaticBatch): void {
  const { minX, maxX, maxZ, topY } = HEARTH;
  const beamY = HEARTH.hoodBottomY - 0.09;
  for (const x of [minX + 0.06, maxX - 0.06]) timber(batch, 'oak', v3(x, topY, maxZ - 0.04), v3(x, beamY - 0.09, maxZ - 0.04), 0.11, 0.11, { tint: 0xa39689 });
  timber(batch, 'oak', v3(minX - 0.06, beamY, maxZ - 0.04), v3(maxX + 0.06, beamY, maxZ - 0.04), 0.15, 0.18, { tint: 0xab9d90 });
}

/** Open, double-sided frustum hood plus the chimney stack. */
export function buildHood(batch: StaticBatch): void {
  const { minX, maxX, minZ, maxZ, hoodBottomY, hoodTopY } = HEARTH;
  const b = { x0: minX - 0.03, x1: maxX + 0.03, z0: minZ, z1: maxZ + 0.04 };
  const t = { x0: -1.31, x1: -0.69, z0: minZ, z1: minZ + 0.48 };
  const rows = 4;
  const pos: number[] = [];
  const idx: number[] = [];
  const ring = (r: number) => {
    const f = r / rows;
    const y = hoodBottomY + (hoodTopY - hoodBottomY) * f;
    // gentle concave flare like a plastered hood
    const e = 1 - Math.pow(1 - f, 1.4);
    const x0 = b.x0 + (t.x0 - b.x0) * e;
    const x1 = b.x1 + (t.x1 - b.x1) * e;
    const z1 = b.z1 + (t.z1 - b.z1) * e;
    // three visible sides: left, front, right (back is the wall)
    pos.push(x0, y, b.z0, x0, y, z1, x1, y, z1, x1, y, b.z0);
  };
  for (let r = 0; r <= rows; r++) ring(r);
  for (let r = 0; r < rows; r++)
    for (let k = 0; k < 3; k++) {
      const a = r * 4 + k;
      const c = a + 4;
      idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  batch.add('hood', flat);
  // A plastered rim along the bottom edge gives the hood thickness.
  batch.add('hood', bevelBox(b.x1 - b.x0 + 0.06, 0.08, 0.07, 0.02), trs((b.x0 + b.x1) / 2, hoodBottomY + 0.04, b.z1));
  for (const x of [b.x0, b.x1]) batch.add('hood', bevelBox(0.07, 0.08, b.z1 - b.z0, 0.02), trs(x, hoodBottomY + 0.04, (b.z0 + b.z1) / 2));
  // Chimney stack up through the roof.
  const ch = { x0: t.x0 - 0.04, x1: t.x1 + 0.04, z0: minZ - 0.5, z1: t.z1 + 0.04 };
  batch.add('stone', bevelBox(ch.x1 - ch.x0, 4.8 - hoodTopY, ch.z1 - ch.z0, 0.03), trs((ch.x0 + ch.x1) / 2, (4.8 + hoodTopY) / 2, (ch.z0 + ch.z1) / 2), { tint: 0x9a9088 });
  batch.add('hearthStone', bevelBox(ch.x1 - ch.x0 + 0.08, 0.08, ch.z1 - ch.z0 + 0.08, 0.02), trs((ch.x0 + ch.x1) / 2, 4.82, (ch.z0 + ch.z1) / 2));
}

// ---------------------------------------------------------------- coal bed

export interface CoalBed {
  mesh: InstancedMesh;
  uniforms: { uBedK: IUniform<number>; uFire: IUniform<number>; uAir: IUniform<number>; uTime: IUniform<number>; uBlackbodyLUT: IUniform };
}

/**
 * Height of the coal heap surface at (x, z): a mound over the pot, peaking at the fire point.
 * Exported so the hearth anchor can be placed against it.
 */
export function coalSurfaceY(x: number, z: number): number {
  const { pot, fire } = HEARTH;
  const cx = (pot.minX + pot.maxX) / 2;
  const cz = (pot.minZ + pot.maxZ) / 2;
  const rx = (pot.maxX - pot.minX) / 2 + 0.05;
  const rz = (pot.maxZ - pot.minZ) / 2 + 0.05;
  const d = Math.hypot((x - cx) / rx, (z - cz) / rz);
  const mound = Math.max(0, 1 - d * d * d);
  const peak = Math.exp(-((x - fire.x) ** 2 + (z - fire.z) ** 2) / 0.04);
  // Coals banked up along the resting bar so it lies in them, not on them.
  const along = barDistance(x, z);
  const ridge = 0.025 * Math.exp(-(along.lateral ** 2) / 0.004) * (along.s > 0.08 ? 1 : 0);
  return HEARTH.topY - .017 + .074 * mound + .025 * peak + ridge * mound;
}

const BAR_T = BAR_POSES.hearth.tang;
const BAR_D = BAR_POSES.hearth.dir;

/** Distance along the hearth bar (s, from the tang, horizontal) and lateral offset from it. */
function barDistance(x: number, z: number): { s: number; lateral: number } {
  const dx = x - BAR_T[0];
  const dz = z - BAR_T[2];
  const hx = BAR_D[0];
  const hz = BAR_D[2];
  const hl = Math.hypot(hx, hz) || 1;
  const s = (dx * hx + dz * hz) / hl;
  return { s, lateral: Math.abs(dx * hz - dz * hx) / hl };
}

/** True when a lump at (x, y, z) of radius r would intrude into the resting bar (up to 0.55 m). */
function hitsBar(x: number, y: number, z: number, r: number): boolean {
  const { s, lateral } = barDistance(x, z);
  if (s < -0.02 || s > 0.56) return false;
  const barY = BAR_T[1] + (BAR_D[1] / Math.hypot(BAR_D[0], BAR_D[2])) * s;
  return lateral < r + 0.017 && Math.abs(y - barY) < r + 0.017;
}

export function buildCoalBed(rng: Rng): CoalBed {
  const { pot, fire } = HEARTH;
  const lump = jitterGeometry(new IcosahedronGeometry(1, 2), 0.103, rng);
  const uniforms: CoalBed['uniforms'] = {
    uBedK: { value: 293 },
    uFire: { value: 0 },
    uAir: { value: 0 },
    uTime: { value: 0 },
    uBlackbodyLUT: { value: createBlackbodyLUT() },
  };
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 aCoal; // heat bias 0..1, seed 0..1
varying vec2 vCoal;
varying vec3 vLumpPos;
varying vec3 vWorldN;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vCoal = aCoal;
vLumpPos = position;
vWorldN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * mix(objectNormal, normalize(position), .65));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uBedK;
uniform float uFire;
uniform float uAir;
uniform float uTime;
uniform sampler2D uBlackbodyLUT;
varying vec2 vCoal;
varying vec3 vLumpPos;
varying vec3 vWorldN;
${blackbodyGlsl}
${noiseGlsl}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 lp = vLumpPos * 1.4 + vCoal.y * 17.0;
vec3 cells = ev_cells(lp);
float seam = 1.0 - smoothstep(0.02, 0.22, cells.y - cells.x);
float ashN = .72 * ev_vnoise(vLumpPos * 5.0 + vCoal.y * 9.0)
            + .28 * ev_vnoise(vLumpPos * 38.0 + vCoal.y * 19.0);
float ashMask = smoothstep(0.55, 0.95, ashN + 0.35 * max(vWorldN.y, 0.0)) * mix(.56, .16, uFire);
vec3 charcoal = vec3(.012, .016, .019) * mix(0.7, 1.3, cells.z);
vec3 ash = vec3(0.12, 0.11, 0.1) * mix(0.8, 1.1, ashN);
diffuseColor.rgb = mix(charcoal, ash, ashMask);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  float speed = 1.2 + 2.5 * uAir;
  float flick = .975 + .036 * sin(uTime * speed * (1.0 + vCoal.y * 2.0) + vCoal.y * 40.0)
              + 0.019 * sin(uTime * 7.3 + vCoal.y * 91.0);
  float localK = uBedK * mix(.822, .946, vCoal.x) * flick;
  // Keep the seams amber even at high airflow so individual lumps stay legible.
  vec3 glow = blackbody(localK);
  glow *= vec3(1.,1.08,.92) / (1. + .38*glow.g);
  // Glow lives in the seams and undersides; ash skins the exposed tops.
  float lumpHot = smoothstep(0.35, 0.95, vCoal.x + 0.3 * (vCoal.y - 0.5));
  float crust = smoothstep(-.025, .47, normalize(vWorldN).y + .82 * (ashN - .44));
  float fissure = pow(seam, 3.0) * smoothstep(.39,.74,ashN);
  float ashEdge = pow(seam,5.) * smoothstep(.4,.68,ashN) * crust;
  diffuseColor.rgb += vec3(.039,.056,.075)*ashEdge;
  float expose = mix(.6, 1.48, lumpHot) * (1.0 - .997 * crust) + .053 * fissure;
  totalEmissiveRadiance += glow * expose * uFire;
}`,
      );
  };
  material.customProgramCacheKey = () => 'ev-coals-v1';

  // Scatter lumps in layers over the pot, tops following the heap surface.
  const placements: { m: Matrix4; heat: number; seed: number }[] = [];
  const q = new Quaternion();
  const s = new Vector3();
  const p = new Vector3();
  const cx = (pot.minX + pot.maxX) / 2;
  const cz = (pot.minZ + pot.maxZ) / 2;
  const hx = (pot.maxX - pot.minX) / 2 + .021;
  const hz = (pot.maxZ - pot.minZ) / 2 + .014;
  let tries = 0;
  while (placements.length < 100 && tries++ < 4000) {
    const x = cx + (rng() * 2 - 1) * hx;
    const z = cz + (rng() * 2 - 1) * hz;
    if (Math.hypot((x - cx) / hx, (z - cz) / hz) > 1) continue;
    const top = coalSurfaceY(x, z);
    const r = range(rng, .035, .066);
    const depth = rng() * rng() * .078;
    const y = Math.max(pot.floorY + 0.04 + r, top - r * 0.6 - depth);
    if (hitsBar(x, y, z, r * 0.8)) continue;
    p.set(x, y, z);
    q.setFromAxisAngle(new Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), rng() * Math.PI * 2);
    s.set(r * range(rng, .94, 1.55), r * range(rng, .57, .8), r * range(rng, 0.8, 1.2));
    const hot = Math.exp(-((x - fire.x) ** 2 + (z - fire.z) ** 2) / .157);
    placements.push({ m: new Matrix4().compose(p.clone(), q.clone(), s.clone()), heat: Math.min(1, 0.35 + 0.65 * hot + depth * 2), seed: rng() });
  }
  // A lower layer closes gaps between the large lumps. Keep the layer below
  // the stock channel and independent of the random sequence used by props.
  const fines = mulberry32(812);
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 11; col++) {
      p.set(pot.minX + .027 + col*.054 + fines()*.01, HEARTH.topY - .056 + fines()*.012,
        pot.minZ + .025 + row*.055 + fines()*.01);
      s.set(.043, .033, .043);
      const heat = .74 + .18*fines();
      placements.push({ m: new Matrix4().compose(p,q,s), heat, seed: fines() });
    }
  }
  // Fill the dark trough under the reserved stock channel with deep embers.
  for (let row = 0; row < 10; row++) {
    for (const side of [-1, 1]) {
      p.set(fire.x + side * .019, HEARTH.topY - .039, pot.minZ + .032 + row * .055);
      s.set(.035, .031, .041);
      placements.push({ m: new Matrix4().compose(p, q, s), heat: .88, seed: row*.09 });
    }
  }
  const mesh = new InstancedMesh(lump, material, placements.length);
  const coal = new Float32Array(placements.length * 2);
  placements.forEach((pl, i) => {
    mesh.setMatrixAt(i, pl.m);
    coal[i * 2] = pl.heat;
    coal[i * 2 + 1] = pl.seed;
  });
  lump.setAttribute('aCoal', new InstancedBufferAttribute(coal, 2));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.name = 'coals';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return { mesh, uniforms };
}

// ---------------------------------------------------------------- fire lights

export interface FireLights {
  /** Unshadowed glow that fills the hood and room. */
  glow: PointLight;
  /** Shadow-casting light thrown out of the hearth mouth across the anvil and floor. */
  mouth: SpotLight;
  update(dtS: number, timeS: number, fire01: number, bedK: number, airflow01: number, kindling01?: number): { color: Color; power: number };
}

/** Of a full kindling flame, where a bed under the bellows gives about 1.8. */
const KINDLING_POWER = 3;

export function createFireLights(parent: Object3D): FireLights {
  const { fire, maxZ } = HEARTH;
  const glow = new PointLight(0xff8a3d, 0, 9, 2);
  glow.position.set(fire.x, fire.y + .35, fire.z + .12);
  glow.castShadow = false;
  glow.name = 'fire:glow';

  const mouth = new SpotLight(0xff8a3d, 0, 11, 1.15, 0.85, 2);
  mouth.position.set(fire.x, HEARTH.hoodBottomY - 0.3, maxZ - 0.12);
  mouth.target.position.set(fire.x + 0.3, 0, maxZ + 1.3);
  mouth.castShadow = true;
  mouth.shadow.mapSize.set(1024, 1024);
  mouth.shadow.camera.near = 0.08;
  mouth.shadow.camera.far = 9;
  mouth.shadow.bias = -0.0006;
  mouth.shadow.normalBias = 0.02;
  mouth.shadow.radius = 3;
  mouth.name = 'fire:mouth';
  parent.add(glow, mouth, mouth.target);

  const base = new Vector3().copy(glow.position);
  // Light colour is art direction (doc 02 §2.2), separate from the calibrated surface emission.
  const color = new Color();
  const banked = new Color(0xf5792a);
  const roaring = new Color(0xffac62);
  let smoothed = 0;

  return {
    glow,
    mouth,
    update(dtS, t, fire01, bedK, air, kindling = 0) {
      // Layered, irregular flicker; faster and stronger with airflow.
      const f =
        1 +
        (0.07 + 0.05 * air + 0.06 * kindling) *
          (Math.sin(t * 11.3) * 0.5 + Math.sin(t * 17.9 + 1.3) * 0.3 + Math.sin(t * 4.1 + 0.4) * 0.6 + Math.sin(t * 29.7) * 0.15);
      const target = fire01 * (0.6 + 0.55 * air) * Math.min(1.6, Math.max(0.25, (bedK - 600) / 700)) + KINDLING_POWER * kindling;
      smoothed += (target - smoothed) * (1 - Math.exp(-dtS * 10));
      const power = Math.max(0, smoothed * f);
      color.copy(banked).lerp(roaring, Math.min(1, Math.max(0, (bedK - 950) / 600, 0.8 * kindling)));
      glow.color.copy(color);
      mouth.color.copy(color);
      glow.intensity = .68 * power;
      mouth.intensity = 1.15 * power;
      glow.position.set(base.x + Math.sin(t * 7.7) * 0.02 * power, base.y + Math.sin(t * 5.3) * 0.025, base.z + Math.cos(t * 6.1) * 0.02);
      return { color, power };
    },
  };
}
