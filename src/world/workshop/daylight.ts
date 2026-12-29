/**
 * The light of the day in the smithy and the yard (docs/02 §3): morning, noon, dusk and night, blended by the clock. The
 * lights are the same four objects all day and are never switched off, so no shader is built again. Dusk is Free forge's.
 */
import { Color, Vector3, type Fog, type Scene } from 'three';
import { DUSK_SKY, skyUniform, type SkyColours } from '../architecture';
import { turnWithTheDay } from './painted';
import type { Room } from './room';

type Rgb = readonly [number, number, number];
interface Light {
  /** Sky fill, its light from the ground, and how strong. */
  sky: Rgb;
  ground: Rgb;
  fill: number;
  sun: Rgb;
  sunPower: number;
  /** Cool light through the door and the window. */
  spill: Rgb;
  spillPower: number;
  fog: Rgb;
  /** Of the room's own reflections, against dusk. */
  shine: number;
  /** Of the light painted on its walls: the sun's, and the sky's. */
  painted: readonly [sun: number, sky: number];
  colours: SkyColours;
}

const hex = (value: number): Rgb => new Color(value).toArray() as [number, number, number];

const DUSK: Light = {
  sky: hex(0x939da9), ground: hex(0x9e8977), fill: 2.65, sun: hex(0xffb775), sunPower: 2, spill: hex(0x9cb9dc), spillPower: 1, fog: hex(0x1a2130), shine: 1, painted: [1, 1],
  colours: DUSK_SKY,
};
const MORNING: Light = {
  sky: hex(0xb4bfca), ground: hex(0x94887c), fill: 3.7, sun: hex(0xffc4a0), sunPower: 2.8, spill: hex(0xb8cce0), spillPower: 1.2, fog: hex(0x69737d), shine: 1.1, painted: [0.9, 1.25],
  colours: {
    zenith: [.13, .2, .33], high: [.24, .33, .46], horizon: [.55, .6, .65], sunward: [.7, .5, .4], glow: [.2, .11, .07], cloud: [.35, .37, .42], cloudLit: [.68, .52, .46],
    hills: [1.25, 1.25, 1.25], stars: [0, 0, 0],
  },
};
const NOON: Light = {
  sky: hex(0xc3d0de), ground: hex(0x9a9082), fill: 4.3, sun: hex(0xfff1dc), sunPower: 4.2, spill: hex(0xcfdcea), spillPower: 1.4, fog: hex(0x8493a1), shine: 1.35, painted: [0.35, 1.7],
  colours: {
    zenith: [.09, .2, .42], high: [.2, .35, .58], horizon: [.55, .66, .75], sunward: [.62, .68, .72], glow: [.05, .05, .04], cloud: [.5, .54, .6], cloudLit: [.72, .73, .74],
    hills: [1.6, 1.6, 1.55], stars: [0, 0, 0],
  },
};
const NIGHT: Light = {
  sky: hex(0x5f7696), ground: hex(0x4a4a50), fill: 1.4, sun: hex(0x8ea8d2), sunPower: 0.6, spill: hex(0x7f9ccb), spillPower: 0.5, fog: hex(0x0a0e17), shine: 0.4, painted: [0, 0.2],
  colours: {
    zenith: [.004, .007, .018], high: [.009, .015, .034], horizon: [.03, .044, .075], sunward: [.03, .044, .075], glow: [0, 0, 0], cloud: [.012, .015, .025], cloudLit: [.02, .025, .04],
    hills: [.12, .14, .2], stars: [.8, .87, 1],
  },
};

/** The day's light at some hours; between two it is blended. */
const DAY: readonly (readonly [number, Light])[] = [
  [0, NIGHT], [4.5, NIGHT], [6, MORNING], [8, MORNING], [11, NOON], [15, NOON], [18.5, DUSK], [19.5, DUSK], [21.5, NIGHT], [24, NIGHT],
];
/** The sun is up between these hours; the moon has the light the rest of the time. */
const SUNRISE_H = 5, SUNSET_H = 20.5;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Where the light comes from: the sun from the east through the south to the west, low at both ends; then a high moon. */
export function sunAt(hour: number): Vector3 {
  if (hour < SUNRISE_H || hour > SUNSET_H) return new Vector3(-0.35, 0.8, 0.45).normalize();
  const t = (hour - SUNRISE_H) / (SUNSET_H - SUNRISE_H);
  const across = Math.cos(t * Math.PI);
  return new Vector3(0.75 * across, 0.16 + 0.95 * Math.sin(t * Math.PI), 0.62).normalize();
}

export function lightAt(hour: number): Light {
  const next = Math.max(1, DAY.findIndex(([h]) => h >= hour));
  const [h0, a] = DAY[next - 1]!, [h1, b] = DAY[next]!;
  const s = Math.min(1, Math.max(0, (hour - h0) / (h1 - h0)));
  const t = s * s * (3 - 2 * s);
  // The one light goes from sun to moon while it is out.
  const turning = Math.min(1, Math.min(Math.abs(hour - SUNRISE_H), Math.abs(hour - SUNSET_H)) / 0.5);
  return {
    sky: mix3(a.sky, b.sky, t), ground: mix3(a.ground, b.ground, t), fill: mix(a.fill, b.fill, t),
    sun: mix3(a.sun, b.sun, t), sunPower: mix(a.sunPower, b.sunPower, t) * turning,
    spill: mix3(a.spill, b.spill, t), spillPower: mix(a.spillPower, b.spillPower, t),
    fog: mix3(a.fog, b.fog, t), shine: mix(a.shine, b.shine, t), painted: [mix(a.painted[0], b.painted[0], t), mix(a.painted[1], b.painted[1], t)],
    colours: Object.fromEntries((Object.keys(DUSK_SKY) as (keyof SkyColours)[]).map((name) => [name, mix3(a.colours[name], b.colours[name], t)])) as SkyColours,
  };
}

/** The clock moves the light on in steps this small (h): a third of a real minute. */
const STEP_H = 0.05;
/** The shadows' square follows the player in steps of this (m): within one its edges do not swim. */
const SHADOW_STEP_M = 2;

export function createDaylight(room: Room, scene: Scene) {
  const { hemi, sun, doorFill, windowFill } = room.lights;
  const door = doorFill.intensity, window = windowFill.intensity;
  const painted = room.painted ??= turnWithTheDay(room.mats);
  let shownH = NaN, shine = 1, lit: Light['painted'] = [1, 1];
  const dir = new Vector3();
  const target = sun.target.position;
  return {
    /** For tooling. */
    sun: () => ({ power: sun.intensity, colour: sun.color.getHexString() }),
    /** Every frame, after the smithy set its own reflections. */
    update(hour: number, player: { x: number; z: number }, roofOpen: boolean) {
      if (!(Math.abs(hour - shownH) < STEP_H)) {
        shownH = hour;
        const light = lightAt(hour);
        hemi.color.setRGB(...light.sky);
        hemi.groundColor.setRGB(...light.ground);
        hemi.intensity = light.fill;
        sun.color.setRGB(...light.sun);
        sun.intensity = light.sunPower;
        for (const [one, power] of [[doorFill, door], [windowFill, window]] as const) {
          one.color.setRGB(...light.spill);
          one.intensity = power * light.spillPower;
        }
        (scene.fog as Fog).color.setRGB(...light.fog);
        shine = light.shine;
        lit = light.painted;
        dir.copy(sunAt(hour));
        const { uniforms } = room.sky.material;
        uniforms.uSunDir!.value.copy(dir);
        for (const [name, rgb] of Object.entries(light.colours)) uniforms[skyUniform(name)]!.value.set(...rgb);
      }
      painted.uPaintedSun.value = roofOpen ? lit[0] : 0;
      painted.uPaintedRoof.value = roofOpen ? lit[1] : 0;
      painted.uPaintedSky.value = lit[1];
      const step = (v: number) => Math.round(v / SHADOW_STEP_M) * SHADOW_STEP_M;
      target.set(step(player.x), 0, step(player.z));
      sun.position.copy(target).addScaledVector(dir, 12);
      scene.environmentIntensity *= shine;
    },
  };
}
