/** Shell of the smithy: walls, floor, roof, doorway, window, and the dusk valley outside. */
import {
  BackSide,
  DoubleSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Path,
  Shape,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  CircleGeometry,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import { bevelBox, trs, type StaticBatch } from './kit';
import { DOOR, ROOM, WINDOW } from './layout';
import { range, type Rng } from './rng';

const SLOPE = 0.5; // roof rise per metre
const ROOF_TOP = 4.02; // top surface of the rafters at the ridge
const roofY = (absZ: number) => ROOF_TOP - SLOPE * absZ;
const ALPHA = Math.atan(SLOPE);

// ---------------------------------------------------------------- timber helper

const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const UP = new Vector3(0, 1, 0);

/** Matrix whose local X runs a->b (length along X), local Y kept as upright as possible. */
export function basisAlong(a: Vector3, b: Vector3, roll = 0): Matrix4 {
  _x.subVectors(b, a).normalize();
  const ref = Math.abs(_x.dot(UP)) > 0.98 ? new Vector3(0, 0, 1) : UP;
  _z.crossVectors(_x, ref).normalize();
  _y.crossVectors(_z, _x).normalize();
  if (roll) {
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const y2 = _y.clone().multiplyScalar(c).addScaledVector(_z, s);
    const z2 = _z.clone().multiplyScalar(c).addScaledVector(_y, -s);
    _y.copy(y2);
    _z.copy(z2);
  }
  const m = new Matrix4().makeBasis(_x, _y, _z);
  m.setPosition(new Vector3().addVectors(a, b).multiplyScalar(0.5));
  return m;
}

/** A bevelled timber of cross-section w (local Z) x h (local Y) from a to b. */
export function timber(batch: StaticBatch, key: string, a: Vector3, b: Vector3, w: number, h: number, opts: { tint?: number; r?: number; roll?: number } = {}): void {
  const len = a.distanceTo(b);
  batch.add(key, bevelBox(len, h, w, opts.r ?? 0.012), basisAlong(a, b, opts.roll), { tint: opts.tint });
}

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ---------------------------------------------------------------- walls

function extrudeWall(shape: Shape, depth: number): ExtrudeGeometry {
  return new ExtrudeGeometry(shape, {
    depth: depth - 0.04,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 4,
  });
}

function rectShape(pts: [number, number][]): Shape {
  const s = new Shape();
  s.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i]![0], pts[i]![1]);
  s.closePath();
  return s;
}

export function buildWalls(batch: StaticBatch, rng: Rng): void {
  const { wallT, eaveY } = ROOM;
  const outerX = ROOM.maxX + wallT;
  const outerZ = ROOM.maxZ + wallT;
  const base = -0.1;
  const i = 0.02; // bevel inset

  // Front wall (doorway), in XY, extruded +Z from the inner face z = +2.4.
  const front = rectShape([
    [-outerX + i, base],
    [DOOR.minX - i, base],
    [DOOR.minX - i, DOOR.topY + i],
    [DOOR.maxX + i, DOOR.topY + i],
    [DOOR.maxX + i, base],
    [outerX - i, base],
    [outerX - i, eaveY - i],
    [-outerX + i, eaveY - i],
  ]);
  batch.add('stone', extrudeWall(front, wallT), trs(0, 0, ROOM.maxZ + 0.02));

  // Back wall.
  const back = rectShape([
    [-outerX + i, base],
    [outerX - i, base],
    [outerX - i, eaveY - i],
    [-outerX + i, eaveY - i],
  ]);
  batch.add('stone', extrudeWall(back, wallT), trs(0, 0, -outerZ + 0.02));

  // Gables in (z, y), rotated so local X -> world Z and extrusion -> world -X.
  const gable = (ruined: boolean): Shape => {
    const pts: [number, number][] = [
      [ROOM.minZ + i, base],
      [ROOM.maxZ - i, base],
      [ROOM.maxZ - i, eaveY - i],
      [outerZ - i, eaveY - i],
    ];
    if (ruined) {
      // Broken masonry on the front half of the right gable, where the roof has fallen in.
      pts.push([2.1, roofY(2.1) - 0.12], [1.7, 2.78], [1.35, 3.0], [1.0, 2.82], [0.62, 3.2], [0.3, 3.55]);
    }
    pts.push([0, roofY(0) - 0.07], [-outerZ + i, eaveY - i], [ROOM.minZ + i, eaveY - i]);
    return rectShape(pts);
  };
  const left = gable(false);
  const hole = new Path();
  hole.moveTo(WINDOW.minZ, WINDOW.minY);
  hole.lineTo(WINDOW.minZ, WINDOW.maxY);
  hole.lineTo(WINDOW.maxZ, WINDOW.maxY);
  hole.lineTo(WINDOW.maxZ, WINDOW.minY);
  hole.closePath();
  left.holes.push(hole);
  batch.add('stone', extrudeWall(left, wallT), trs(ROOM.minX - 0.02, 0, 0, 0, -Math.PI / 2, 0));
  batch.add('stone', extrudeWall(gable(true), wallT), trs(outerX - 0.02, 0, 0, 0, -Math.PI / 2, 0));

  // Quoins around the doorway (both faces) and the window: slightly proud dressed stones.
  for (const face of [ROOM.maxZ - 0.012, ROOM.maxZ + wallT + 0.012]) {
    let y = 0;
    let k = 0;
    while (y < DOOR.topY - 0.05) {
      const h = range(rng, 0.22, 0.32);
      const hh = Math.min(h, DOOR.topY - y);
      for (const side of [-1, 1]) {
        const long = (k + (side > 0 ? 1 : 0)) % 2 === 0;
        const w = long ? 0.36 : 0.22;
        const x = side < 0 ? DOOR.minX - w / 2 + 0.03 : DOOR.maxX + w / 2 - 0.03;
        batch.add('hearthStone', bevelBox(w, hh - 0.012, 0.06, 0.018), trs(x, y + hh / 2, face), { tint: 0xd8d0c4, vary: 0.1 });
      }
      y += hh;
      k++;
    }
  }
  // Threshold slab.
  batch.add('hearthStone', bevelBox(DOOR.maxX - DOOR.minX + 0.1, 0.08, wallT + 0.12, 0.02), trs((DOOR.minX + DOOR.maxX) / 2, -0.015, ROOM.maxZ + wallT / 2));
  // Window sill and lintel.
  batch.add('hearthStone', bevelBox(wallT + 0.14, 0.07, WINDOW.maxZ - WINDOW.minZ + 0.2, 0.015), trs(ROOM.minX - wallT / 2, WINDOW.minY - 0.03, (WINDOW.minZ + WINDOW.maxZ) / 2));
  timber(batch, 'oak', v3(ROOM.minX + 0.04, WINDOW.maxY + 0.08, WINDOW.minZ - 0.15), v3(ROOM.minX + 0.04, WINDOW.maxY + 0.08, WINDOW.maxZ + 0.15), 0.1, 0.14);
  // Door lintel through the wall.
  for (const z of [ROOM.maxZ - 0.03, ROOM.maxZ + wallT + 0.03])
    timber(batch, 'oak', v3(DOOR.minX - 0.2, DOOR.topY + 0.09, z), v3(DOOR.maxX + 0.2, DOOR.topY + 0.09, z), 0.1, 0.18);

  // Rubble from the broken gable, inside and outside the right-front corner.
  for (let n = 0; n < 9; n++) {
    const inside = n < 4;
    const x = inside ? range(rng, 2.45, 2.9) : range(rng, 3.6, 4.6);
    const z = inside ? range(rng, 1.55, 2.3) : range(rng, 0.2, 2.6);
    const s = range(rng, 0.1, 0.24);
    batch.add('hearthStone', bevelBox(s * 1.4, s * 0.7, s, 0.025), trs(x, s * 0.3, z, range(rng, -0.2, 0.2), rng() * 3, range(rng, -0.2, 0.2)), { tint: 0xc8c0b4, vary: 0.15 });
  }
}

// ---------------------------------------------------------------- floor

export function floorGeometry(): BufferGeometry {
  const { minX, maxX, minZ, maxZ } = ROOM;
  const nx = 24;
  const nz = 20;
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const v = j / nz;
      pos.push(minX + u * (maxX - minX), 0, minZ + v * (maxZ - minZ));
      uv.push(u, v);
      nor.push(0, 1, 0);
    }
  const idx: number[] = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- roof

export function buildRoof(batch: StaticBatch, rng: Rng): void {
  const eaveZ = 3.2;
  const xs: number[] = [];
  for (let x = -3.35; x <= 3.36; x += 0.56) xs.push(x);
  const slopeLen = eaveZ / Math.cos(ALPHA);
  // Gap in the front slope over the right-front corner (ruin), in slope distance from the ridge.
  const inGap = (x: number, s: number, d: number) => s > 0 && x > 1.0 && d > 0.7 && d < 2.6 - (x > 2.6 ? 0 : 0.3);

  for (const s of [-1, 1]) {
    for (const x of xs) {
      // Rafters: two of them in the gap are snapped short.
      const broken = s > 0 && x > 1.2 && x < 2.6 && Math.round(x * 10) % 2 === 0;
      const zEnd = broken ? s * 1.6 : s * eaveZ;
      const top = v3(x, roofY(0) - 0.06, 0);
      const end = v3(x, roofY(Math.abs(zEnd)) - 0.06, zEnd);
      timber(batch, 'timber', top, end, 0.07, 0.12, { tint: 0x8a7a6a });
    }
    // Boards and slates in panels along the slope.
    const strips = 12;
    const panelW = 1.2;
    for (let k = 0; k < strips; k++) {
      const d0 = (k / strips) * slopeLen;
      const d1 = ((k + 1) / strips) * slopeLen;
      const dm = (d0 + d1) / 2;
      const zc = s * dm * Math.cos(ALPHA);
      const yc = roofY(Math.abs(zc));
      for (let px = -3.6; px < 3.6 - 1e-3; px += panelW) {
        const xm = px + panelW / 2;
        if (inGap(xm, s, dm) || (inGap(xm, s, d0) && rng() < 0.6) || (inGap(xm, s, d1) && rng() < 0.4)) continue;
        const width = d1 - d0 + 0.005;
        // boards (seen from inside)
        batch.add('timber', bevelBox(panelW, 0.025, width, 0), trs(xm, yc + 0.0125, zc, s * ALPHA, 0, 0), { tint: 0x7a6656, vary: 0.15 });
        // slates, each course lifted slightly at its lower edge
        batch.add('slate', bevelBox(panelW, 0.03, width + 0.04, 0), trs(xm, yc + 0.045, zc + s * 0.01, s * (ALPHA - 0.03), 0, 0), { vary: 0.12 });
      }
    }
  }
  // Ridge beam, wall plates, tie beams, king posts and struts.
  timber(batch, 'oak', v3(-3.5, roofY(0) - 0.15, 0), v3(3.5, roofY(0) - 0.15, 0), 0.12, 0.18);
  for (const s of [-1, 1]) timber(batch, 'oak', v3(-3.5, 2.535, s * 2.65), v3(3.5, 2.535, s * 2.65), 0.22, 0.07);
  for (const x of [-2.15, 0.35, 2.15]) {
    timber(batch, 'oak', v3(x, 2.6, -2.85), v3(x, 2.6, 2.85), 0.14, 0.17, { r: 0.018 });
    timber(batch, 'oak', v3(x, 2.68, 0), v3(x, roofY(0) - 0.22, 0), 0.12, 0.12);
    for (const s of [-1, 1]) timber(batch, 'oak', v3(x, 2.75, s * 0.08), v3(x, roofY(1.25) - 0.15, s * 1.25), 0.09, 0.09);
  }
}

// ---------------------------------------------------------------- door leaf

export function buildDoorLeaf(batch: StaticBatch, rng: Rng): void {
  const hinge = v3(DOOR.maxX - 0.02, 0, ROOM.maxZ + ROOM.wallT + 0.04);
  const ang = (110 * Math.PI) / 180;
  const dir = v3(-Math.cos(ang), 0, Math.sin(ang));
  const width = DOOR.maxX - DOOR.minX - 0.04;
  const planks = 5;
  const pw = width / planks;
  for (let p = 0; p < planks; p++) {
    const c = hinge.clone().addScaledVector(dir, pw * (p + 0.5));
    const h = 2.0 - rng() * 0.04;
    timber(batch, 'timber', v3(c.x, 0.04, c.z), v3(c.x, 0.04 + h, c.z), pw - 0.006, 0.035, { roll: Math.atan2(-dir.z, dir.x), tint: 0x9a8676 });
  }
  for (const y of [0.35, 1.7]) {
    const a = hinge.clone().addScaledVector(dir, 0.04).setY(y);
    const b = hinge.clone().addScaledVector(dir, width - 0.04).setY(y);
    const n = v3(dir.z, 0, -dir.x).multiplyScalar(-0.035);
    timber(batch, 'oak', a.add(n), b.add(n), 0.03, 0.12);
  }
}

// ---------------------------------------------------------------- outside

const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}
`;

const skyFrag = /* glsl */ `
uniform vec3 uSunDir;
varying vec3 vDir;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n21(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 sunH = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
  float toward = max(dot(normalize(vec3(d.x, 0.0, d.z)), sunH), 0.0);
  vec3 zenith = vec3(0.010, 0.018, 0.045);
  vec3 indigo = vec3(0.035, 0.060, 0.125);
  vec3 horizonCool = vec3(0.10, 0.11, 0.15);
  vec3 peach = vec3(0.62, 0.24, 0.10);
  vec3 col = mix(indigo, zenith, smoothstep(0.15, 0.85, h));
  vec3 hz = mix(horizonCool, peach, pow(toward, 3.0));
  col = mix(hz, col, smoothstep(-0.02, 0.28 + 0.12 * toward, h));
  // Afterglow right above the set sun.
  col += vec3(0.35, 0.12, 0.04) * pow(toward, 24.0) * smoothstep(0.25, 0.0, h);
  // Long streaks of cloud, lit underneath on the sunset side.
  vec2 cp = d.xz / max(h + 0.12, 0.05);
  float c = n21(cp * vec2(1.2, 5.0)) * 0.6 + n21(cp * vec2(2.7, 11.0)) * 0.4;
  float cloud = smoothstep(0.55, 0.85, c) * smoothstep(0.02, 0.12, h) * smoothstep(0.6, 0.2, h);
  col = mix(col, mix(vec3(0.05, 0.05, 0.08), vec3(0.42, 0.16, 0.09), pow(toward, 2.0)), cloud * 0.7);
  // A few early stars.
  vec2 sp = d.xz / max(h, 0.05) * 60.0;
  float star = step(0.9975, h21(floor(sp))) * smoothstep(0.35, 0.8, h);
  col += vec3(0.5, 0.55, 0.7) * star;
  col = mix(vec3(0.02, 0.022, 0.03), col, smoothstep(-0.08, 0.0, h));
  gl_FragColor = vec4(col, 1.0);
}
`;

export function buildOutside(parent: Object3D, ground: MeshStandardMaterial, sunDir: Vector3, rng: Rng): void {
  const sky = new Mesh(
    new SphereGeometry(450, 32, 16),
    new ShaderMaterial({
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      uniforms: { uSunDir: { value: sunDir.clone().normalize() } },
      side: BackSide,
      depthWrite: false,
    }),
  );
  sky.name = 'sky';
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  parent.add(sky);

  const g = new CircleGeometry(300, 48);
  g.rotateX(-Math.PI / 2);
  const uv = g.getAttribute('uv') as BufferAttribute;
  const pos = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
  const colors = new Float32Array(pos.count * 3).fill(1);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  const groundMesh = new Mesh(g, ground);
  ground.vertexColors = true;
  groundMesh.position.y = -0.02;
  groundMesh.receiveShadow = true;
  groundMesh.name = 'ground';
  parent.add(groundMesh);

  // Two ridges of mountains; the far one paler with distance.
  const ridge = (radius: number, height: number, color: number, seed: number): Mesh => {
    const seg = 160;
    const p: number[] = [];
    const idx: number[] = [];
    const ph = [rng() * 6, rng() * 6, rng() * 6, rng() * 6];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const n =
        0.55 * Math.sin(a * 3 + ph[0]! + seed) +
        0.3 * Math.sin(a * 7 + ph[1]!) +
        0.18 * Math.sin(a * 13 + ph[2]!) +
        0.08 * Math.sin(a * 29 + ph[3]!);
      const hgt = height * (0.55 + 0.45 * n);
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      p.push(x, -4, z, x, Math.max(2, hgt), z);
    }
    for (let i = 0; i < seg; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(p, 3));
    geo.setIndex(idx);
    const mat = new MeshBasicMaterial({ color: new Color(color), side: DoubleSide, fog: false, depthWrite: false });
    // Pin to the far plane like the sky so the camera's far distance never clips the ridges.
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\ngl_Position.z = gl_Position.w;',
      );
    };
    const m = new Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = -9;
    return m;
  };
  const far = ridge(380, 70, 0x2c3a52, 1);
  const near = ridge(200, 30, 0x161c28, 2);
  far.name = 'ridge:far';
  near.name = 'ridge:near';
  parent.add(far, near);
}
