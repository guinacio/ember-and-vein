/**
 * Pooled, camera-facing particle quads in one draw call per pool.
 *
 * Each particle has a head position, a tail offset (world space; zero for round puffs), an HDR
 * colour + alpha and a half-width in metres. Streaks are stretched along the screen-projected
 * tail so sparks read as velocity-aligned streaks. CPU-side state lives in preallocated typed
 * arrays; `kill` swap-removes, so the live set stays contiguous and nothing allocates per frame.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  ShaderMaterial,
  DynamicDrawUsage,
} from 'three';

export type ParticleLook = 'streak' | 'puff' | 'flame';

const vertexShader = /* glsl */ `
attribute vec2 corner;
attribute vec3 iPos;
attribute vec3 iTail;
attribute vec4 iColor;
attribute float iSize;
varying vec2 vUv;
varying vec4 vColor;
varying float vSeed;
void main() {
  vec4 h = projectionMatrix * viewMatrix * vec4(iPos, 1.0);
  vec4 t = projectionMatrix * viewMatrix * vec4(iPos + iTail, 1.0);
  float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
  vec2 hs = h.xy / max(h.w, 1e-4);
  vec2 ts = t.xy / max(t.w, 1e-4);
  vec2 dir = (hs - ts) * vec2(aspect, 1.0);
  float len = length(dir);
  vec2 d = len > 1e-5 ? dir / len : vec2(0.0, 1.0);
  vec2 n = vec2(-d.y, d.x);
  vec4 base = mix(t, h, corner.x * 0.5 + 0.5);
  vec2 off = (n * corner.y + d * corner.x) * iSize * projectionMatrix[1][1];
  off.x /= aspect;
  base.xy += off;
  gl_Position = (h.w <= 0.0 || t.w <= 0.0) ? vec4(0.0, 0.0, 2.0, 1.0) : base;
  vUv = corner;
  vColor = iColor;
  vSeed = fract(iPos.x * 13.1 + iPos.z * 7.7);
}
`;

const streakFrag = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
void main() {
  float across = 1.0 - vUv.y * vUv.y;
  float along = 1.0 - smoothstep(0.55, 1.0, abs(vUv.x));
  float head = mix(0.45, 1.0, vUv.x * 0.5 + 0.5);
  float a = across * across * along * head * vColor.a;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor.rgb, a);
}
`;

const flameFrag = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
varying float vSeed;
void main() {
  float t = vUv.x * .5 + .5;
  float curl = sin(8.0*t + 6.28*vSeed)*.28*t;
  float edge = abs(vUv.y - curl) / max(.04, 1.-t);
  float mask = (1. - smoothstep(.05, .98, edge)) * smoothstep(.0,.32,t) * (1.-t);
  gl_FragColor = vec4(vColor.rgb * mix(vec3(1.),vec3(1.,.45,.1),t), vColor.a * mask);
}
`;

const puffFrag = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
varying float vSeed;
void main() {
  float r = length(vUv);
  float wob = 0.12 * sin(atan(vUv.y, vUv.x) * 3.0 + vSeed * 30.0);
  float wisps = sin(vUv.x*14.0 + sin(vUv.y*4.0 + vSeed*6.28)*2.0);
  float a = (1.0 - smoothstep(.05, 1., r + wob)) * vColor.a * (.76 + .24 * wisps);
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor.rgb, a);
}
`;

export class ParticlePool {
  readonly capacity: number;
  count = 0;
  /** Simulation state; index i in [0, count). */
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly age: Float32Array;
  readonly life: Float32Array;
  /** Free per-particle scalars for the emitter (temperature, size, seed...). */
  readonly a: Float32Array;
  readonly b: Float32Array;
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly gPos: InstancedBufferAttribute;
  private readonly gTail: InstancedBufferAttribute;
  private readonly gColor: InstancedBufferAttribute;
  private readonly gSize: InstancedBufferAttribute;

  constructor(capacity: number, look: ParticleLook, name: string) {
    this.capacity = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.a = new Float32Array(capacity);
    this.b = new Float32Array(capacity);

    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('corner', new BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
    // A position attribute is required by three for draw-range bookkeeping; corner drives the shader.
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const inst = (n: number) => new InstancedBufferAttribute(new Float32Array(capacity * n), n).setUsage(DynamicDrawUsage);
    this.gPos = inst(3);
    this.gTail = inst(3);
    this.gColor = inst(4);
    this.gSize = inst(1);
    geometry.setAttribute('iPos', this.gPos);
    geometry.setAttribute('iTail', this.gTail);
    geometry.setAttribute('iColor', this.gColor);
    geometry.setAttribute('iSize', this.gSize);
    geometry.instanceCount = 0;

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader: look === 'flame' ? flameFrag : look === 'streak' ? streakFrag : puffFrag,
      transparent: true,
      depthWrite: false,
      blending: look === 'puff' ? NormalBlending : AdditiveBlending,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = look === 'streak' ? 10 : 11;
  }

  /** Returns the new index, or -1 when full. */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number): number {
    if (this.count >= this.capacity) return -1;
    const i = this.count++;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.a[i] = 0;
    this.b[i] = 0;
    return i;
  }

  /** Swap-removes particle i (the caller must not advance its loop index after this). */
  kill(i: number): void {
    const last = --this.count;
    if (i === last) return;
    for (let k = 0; k < 3; k++) {
      this.pos[i * 3 + k] = this.pos[last * 3 + k]!;
      this.vel[i * 3 + k] = this.vel[last * 3 + k]!;
    }
    this.age[i] = this.age[last]!;
    this.life[i] = this.life[last]!;
    this.a[i] = this.a[last]!;
    this.b[i] = this.b[last]!;
  }

  /** Writes the draw data for particle i. */
  setVisual(i: number, tx: number, ty: number, tz: number, r: number, g: number, b: number, alpha: number, size: number): void {
    const p = this.gPos.array as Float32Array;
    const t = this.gTail.array as Float32Array;
    const c = this.gColor.array as Float32Array;
    const s = this.gSize.array as Float32Array;
    p[i * 3] = this.pos[i * 3]!;
    p[i * 3 + 1] = this.pos[i * 3 + 1]!;
    p[i * 3 + 2] = this.pos[i * 3 + 2]!;
    t[i * 3] = tx;
    t[i * 3 + 1] = ty;
    t[i * 3 + 2] = tz;
    c[i * 4] = r;
    c[i * 4 + 1] = g;
    c[i * 4 + 2] = b;
    c[i * 4 + 3] = alpha;
    s[i] = size;
  }

  /** Uploads the first `count` instances. */
  commit(): void {
    const n = this.count;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const attr of [this.gPos, this.gTail, this.gColor, this.gSize]) {
      attr.clearUpdateRanges();
      if (n > 0) attr.addUpdateRange(0, n * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
