/**
 * Tables of what the world is made of. Adding an ore, a wood, a part or a thing is adding a row. No rule may name a row:
 * rules read the numbers.
 *
 * Frozen for the base game (docs/19): agents report a missing row or a wrong number, and the lead changes it.
 */
import type { OreMake } from './item';
import type { ToolEdge } from './tool';

export type StuffClass = 'ore' | 'rock' | 'earth' | 'fuel' | 'masonry' | 'iron' | 'waste';

export interface Stuff {
  name: string;
  is: StuffClass;
  /** Solid density (kg/m³). */
  density: number;
  /** Density of a heap of it, with the gaps (kg/m³): how full a bin looks. */
  heapDensity: number;
  /** For an ore: what it is like as it comes out of the hill. */
  ore?: OreMake;
}

const raw = (fe: number, silica: number, s: number, p: number): OreMake =>
  ({ fe, silica, s, p, size01: 1, roasted01: 0, washed: false });

export const STUFF: Readonly<Record<string, Stuff>> = {
  bogIron: { name: 'Bog iron', is: 'ore', density: 3400, heapDensity: 1700, ore: raw(42, 16, 0.06, 0.4) },
  hematite: { name: 'Hematite', is: 'ore', density: 4600, heapDensity: 2500, ore: raw(55, 14, 0.1, 0.04) },
  magnetite: { name: 'Magnetite', is: 'ore', density: 4900, heapDensity: 2700, ore: raw(60, 12, 0.6, 0.02) },
  fieldstone: { name: 'Fieldstone', is: 'rock', density: 2600, heapDensity: 1600 },
  /** Limestone broken to about 17 kg, square enough to lay. */
  buildingStone: { name: 'Building stone', is: 'rock', density: 2600, heapDensity: 1700 },
  limestone: { name: 'Limestone', is: 'rock', density: 2600, heapDensity: 1500 },
  rubble: { name: 'Rubble', is: 'waste', density: 2600, heapDensity: 1500 },
  clay: { name: 'Clay', is: 'earth', density: 1900, heapDensity: 1300 },
  /** Dug with the bog iron. It is not clay: no brick is made of it. */
  peat: { name: 'Peat', is: 'earth', density: 1000, heapDensity: 600 },
  sand: { name: 'Sand', is: 'earth', density: 2650, heapDensity: 1600 },
  oldBrick: { name: 'Old brick', is: 'masonry', density: 1900, heapDensity: 1200 },
  firebrick: { name: 'Firebrick', is: 'masonry', density: 2000, heapDensity: 1300 },
  rawBrick: { name: 'Unfired brick', is: 'masonry', density: 1900, heapDensity: 1300 },
  quicklime: { name: 'Burnt lime', is: 'masonry', density: 3300, heapDensity: 1000 },
  mortar: { name: 'Lime mortar', is: 'masonry', density: 1800, heapDensity: 1800 },
  slate: { name: 'Roof slates', is: 'masonry', density: 2700, heapDensity: 1800 },
  charcoal: { name: 'Charcoal', is: 'fuel', density: 400, heapDensity: 220 },
  /** Half-burnt wood from a clamp opened too soon. */
  brands: { name: 'Half-burnt brands', is: 'fuel', density: 500, heapDensity: 260 },
  cordwood: { name: 'Cordwood', is: 'fuel', density: 600, heapDensity: 400 },
  scrap: { name: 'Scrap iron', is: 'iron', density: 7800, heapDensity: 3000 },
  slag: { name: 'Slag', is: 'waste', density: 3500, heapDensity: 1900 },
};

export interface Wood {
  name: string;
  /** Seasoned density (kg/m³); water adds to it. */
  density: number;
  /** Strength against larch. */
  strength: number;
  /** Seconds of creaking before a prop of it fails; 0 breaks without warning. */
  warnS: number;
  /** Springs back rather than snapping: right for a handle. */
  springy: boolean;
}

export const WOODS: Readonly<Record<string, Wood>> = {
  larch: { name: 'Larch', density: 590, strength: 1, warnS: 40, springy: false },
  oak: { name: 'Oak', density: 710, strength: 1.8, warnS: 0, springy: false },
  ash: { name: 'Ash', density: 690, strength: 1.5, warnS: 3, springy: true },
};

export interface Part {
  name: string;
  /** Mass of one (kg). */
  massKg: number;
  /** How many one bar gives. */
  perBar: number;
}

export const PARTS: Readonly<Record<string, Part>> = {
  nail: { name: 'Nail', massKg: 0.06, perBar: 20 },
  bracket: { name: 'Bracket', massKg: 0.6, perBar: 2 },
  hinge: { name: 'Strap hinge', massKg: 0.6, perBar: 2 },
  strap: { name: 'Iron strap', massKg: 1.2, perBar: 1 },
  pin: { name: 'Iron pin', massKg: 0.6, perBar: 2 },
  crank: { name: 'Crank', massKg: 1.2, perBar: 1 },
  wedge: { name: 'Wedge', massKg: 0.35, perBar: 3 },
  feather: { name: 'Feather', massKg: 0.18, perBar: 6 },
};

export interface Thing {
  name: string;
  massKg: number;
  /** Small things hang on the belt, long ones go in the hands, and a basket is worn on the back. */
  size: 'small' | 'long' | 'worn';
  /** Found tools that cut or strike: the same numbers a forged one has. */
  edge?: ToolEdge;
}

export const THINGS: Readonly<Record<string, Thing>> = {
  hammer: { name: 'Hammer', massKg: 1.4, size: 'small' },
  sledge: { name: 'Sledge', massKg: 4.5, size: 'long' },
  pryBar: {
    name: 'Pry bar', massKg: 5, size: 'long',
    edge: { hardnessHV: 260, toughness01: 0.85, radiusM: 0.002, angleRad: 0.6, widthM: 0.03, massKg: 5 },
  },
  lamp: { name: 'Lamp', massKg: 0.9, size: 'small' },
  basket: { name: 'Basket', massKg: 1.5, size: 'worn' },
  waterFlask: { name: 'Water flask', massKg: 1.2, size: 'small' },
  compass: { name: 'Compass', massKg: 0.1, size: 'small' },
  woodSaw: { name: 'Wood saw', massKg: 1.1, size: 'long' },
  axe: { name: 'Axe', massKg: 1.9, size: 'long' },
  woodChisel: { name: 'Wood chisel', massKg: 0.3, size: 'small' },
  drawknife: { name: 'Drawknife', massKg: 0.6, size: 'small' },
  brickMould: { name: 'Brick mould', massKg: 0.8, size: 'small' },
  eyePunch: { name: 'Eye punch', massKg: 0.8, size: 'small' },
  drift: { name: 'Drift', massKg: 0.9, size: 'small' },
  hardy: { name: 'Hardy', massKg: 0.9, size: 'small' },
  nailPlate: { name: 'Nail plate', massKg: 1.2, size: 'small' },
  oilPot: { name: 'Oil pot', massKg: 9, size: 'long' },
  temperPlate: { name: 'Temper plate', massKg: 13, size: 'long' },
  touchmarkBlank: { name: 'Touchmark blank', massKg: 0.2, size: 'small' },
  graver: { name: 'Graver', massKg: 0.1, size: 'small' },
};
