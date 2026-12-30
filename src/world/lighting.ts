/**
 * Dusk lighting (doc 02 §2.1, signature dusk): indigo sky fill, low amber-violet sun through the
 * doorway (shadow slot 1), cool spill inside the door, and a small equirect environment for IBL.
 * The hearth's lights (shadow slot 2) live in hearth.ts, and the two bench lamps (small unshadowed point lights,
 * always on) in bench.ts. With them the scene holds eight lights: this hemisphere, sun and two fills, the hearth's
 * glow and mouth, and the lamps. The count is fixed at build time; the billet's own spill light is the engine's.
 */
import {
  Color,
  DataTexture,
  DataUtils,
  DirectionalLight,
  EquirectangularReflectionMapping,
  HalfFloatType,
  HemisphereLight,
  LinearFilter,
  RGBAFormat,
  SpotLight,
  Vector3,
  type Object3D,
} from 'three';
import { DOOR, ROOM, WINDOW } from './layout';

/** Direction toward the low sun: front-right, just above the ridge line. */
export const SUN_DIR = new Vector3(0.52, 0.27, 0.81).normalize();

export interface DuskLights {
  hemi: HemisphereLight;
  sun: DirectionalLight;
  doorFill: SpotLight;
  windowFill: SpotLight;
}

export function createDuskLights(parent: Object3D): DuskLights {
  // ACES has a firm toe, so the dusk fill is generous: the cold smithy must still be readable.
  const hemi = new HemisphereLight(0x939da9, 0x9e8977, 2.65);
  hemi.name = 'sky:hemi';

  const sun = new DirectionalLight(0xffb775, 2.0);
  sun.name = 'sky:sun';
  const target = new Vector3(0.6, 0, 0.2);
  sun.position.copy(target).addScaledVector(SUN_DIR, 12);
  sun.target.position.copy(target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const cam = sun.shadow.camera;
  cam.left = -5.5;
  cam.right = 5.5;
  cam.top = 5.5;
  cam.bottom = -5.5;
  cam.near = 2;
  cam.far = 24;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;

  // Cool sky spill just inside the doorway, falling across the floor. It stands for a whole doorway of sky, so it fades with the
  // distance and not with its square: that burnt a white spot into the lintel and the jambs beside it.
  const doorFill = new SpotLight(0x9cb9dc, 7.5, 7, 0.95, 1, 1);
  doorFill.name = 'sky:door';
  doorFill.position.set((DOOR.minX + DOOR.maxX) / 2, DOOR.topY - 0.3, ROOM.maxZ + 0.6);
  doorFill.target.position.set(0.2, 0, 0.0);
  doorFill.castShadow = false;

  const windowFill = new SpotLight(0x94bded, 13, 5.8, .84, .9, 2);
  windowFill.name = 'sky:window';
  windowFill.position.set(ROOM.minX - .18, WINDOW.maxY - .1, (WINDOW.minZ + WINDOW.maxZ) / 2);
  windowFill.target.position.set(-.7, .25, -.3);
  parent.add(windowFill, windowFill.target);
  parent.add(hemi, sun, sun.target, doorFill, doorFill.target);
  return { hemi, sun, doorFill, windowFill };
}

/**
 * A tiny HDR equirect of the room as seen from the anvil: dark stone all round, cool sky through
 * the door (+Z, right) and the roof gap, warm glow low toward the hearth (-Z, left).
 * three converts it to a PMREM on first use.
 */
export function createEnvironment(): DataTexture {
  const W = 64;
  const H = 32;
  const data = new Uint16Array(W * H * 4);
  const sky = new Color(0x92add4).multiplyScalar(1.6);
  const stone = new Color(0x413e3d).multiplyScalar(0.55);
  const warm = new Color(0xff8a3d).multiplyScalar(0.12);
  const floor = new Color(0x231d18).multiplyScalar(0.25);
  const dir = new Vector3();
  const c = new Color();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const v = (y + 0.5) / H;
      const phi = u * Math.PI * 2;
      const theta = v * Math.PI;
      // With flipY off, three samples +Y at v = 1.
      dir.set(-Math.cos(phi) * Math.sin(theta), -Math.cos(theta), -Math.sin(phi) * Math.sin(theta));
      c.copy(dir.y < 0 ? floor : stone);
      const door = Math.max(0, dir.dot(new Vector3(0.35, 0.15, 0.93).normalize()));
      c.lerp(sky, Math.pow(door, 10) * 0.9);
      const gap = Math.max(0, dir.dot(new Vector3(0.5, 0.75, 0.43).normalize()));
      c.lerp(sky, Math.pow(gap, 16) * 0.7);
      const hearth = Math.max(0, dir.dot(new Vector3(-0.3, -0.05, -0.95).normalize()));
      c.add(warm.clone().multiplyScalar(Math.pow(hearth, 6)));
      const i = (y * W + x) * 4;
      data[i] = DataUtils.toHalfFloat(c.r);
      data[i + 1] = DataUtils.toHalfFloat(c.g);
      data[i + 2] = DataUtils.toHalfFloat(c.b);
      data[i + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const tex = new DataTexture(data, W, H, RGBAFormat, HalfFloatType);
  tex.mapping = EquirectangularReflectionMapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.flipY = false;
  tex.needsUpdate = true;
  tex.name = 'smithy.env';
  return tex;
}
