/**
 * What each kind of ground looks like (docs/02 §6.1), as rows of numbers for the rock's shader. The rock's layers and the
 * stuff in a heap share the table, so a lump of limestone matches the wall it came from. A new layer or ore is a new row.
 */
export interface GroundLook {
  /** The rock's colour, and the darker one its bands and hollows run to. */
  base: number;
  dark: number;
  roughness: number;
  /** How strongly the bedding shows, 0..1, and how many bands there are to a metre. */
  bands01: number;
  bandsPerM: number;
  /** Small bright faces that flash as the lamp moves, 0..1. */
  glint01: number;
  /** Earth: it lies close and shows no cracks between its lumps. */
  close?: true;
  /** Dug up it falls into clods of about this radius (m); 0: it pours. Rock breaks into stones as large as the heap allows. */
  clodM?: number;
  /** White quartz in veins, 0..1. */
  veins01?: number;
  /** How a tool finds it, for the ear: 0 peat, 0.5 limestone, 1 quartz. */
  hard01: number;
  /**
   * What the ore share in the mesh data draws. `band`: seams along the bed. `lump`: nodules and pods. `stain`: the rock is
   * barren, and a little iron in it is the rust that has run down from hidden ore.
   */
  ore: { form: 'band' | 'lump' | 'stain'; colour: number; roughness: number; metalness: number; glint01: number };
}

const STAIN: GroundLook['ore'] = { form: 'stain', colour: 0x8a5426, roughness: 0.95, metalness: 0, glint01: 0 };
const HEMATITE: GroundLook['ore'] = { form: 'band', colour: 0x64362f, roughness: 0.55, metalness: 0.4, glint01: 0.3 };
const MAGNETITE: GroundLook['ore'] = { form: 'lump', colour: 0x23282f, roughness: 0.38, metalness: 0.55, glint01: 0.9 };
const BOG_IRON: GroundLook['ore'] = { form: 'lump', colour: 0x8f5b2c, roughness: 0.92, metalness: 0, glint01: 0 };
const plain = (base: number, dark: number, hard01: number, roughness = 0.95): GroundLook => ({ base, dark, roughness, bands01: 0, bandsPerM: 6, glint01: 0, hard01, ore: STAIN });

const LIMESTONE: GroundLook = { base: 0x9c968a, dark: 0x625d53, roughness: 0.93, bands01: 0.65, bandsPerM: 9, glint01: 0.04, hard01: 0.5, ore: STAIN };

const TABLE = {
  limestone: LIMESTONE,
  shale: { base: 0x646b75, dark: 0x363b43, roughness: 0.78, bands01: 1, bandsPerM: 34, glint01: 0.08, hard01: 0.25, ore: STAIN },
  ironstone: { ...LIMESTONE, base: 0x978a79, bandsPerM: 21, hard01: 0.6, ore: HEMATITE },
  hardRock: { base: 0x6d776c, dark: 0x3e463f, roughness: 0.66, bands01: 0.25, bandsPerM: 4, glint01: 0.5, veins01: 1, hard01: 1, ore: MAGNETITE },
  /** Hard rock with a pod of black ore in it. */
  magnetite: { base: 0x5c655d, dark: 0x363d38, roughness: 0.66, bands01: 0.2, bandsPerM: 4, glint01: 0.5, veins01: 1, hard01: 1, ore: MAGNETITE },
  bog: { close: true,  base: 0x594433, dark: 0x32261c, roughness: 0.97, bands01: 0.5, bandsPerM: 14, glint01: 0, hard01: 0.05, ore: BOG_IRON },
  bogCrust: { close: true,  base: 0x6a4a2c, dark: 0x3a2818, roughness: 0.95, bands01: 0.4, bandsPerM: 18, glint01: 0, hard01: 0.15, ore: BOG_IRON },
  peat: { close: true, clodM: 0.03, ...plain(0x3d2f24, 0x211912, 0, 0.98), bands01: 0.6, bandsPerM: 22, ore: BOG_IRON },
  clay: { close: true, clodM: 0.05, ...plain(0x8b7a67, 0x5d5146, 0.05, 0.86), ore: BOG_IRON },
  sand: { close: true, clodM: 0, ...plain(0xa8976f, 0x7d6f50, 0, 0.97) },
  fieldstone: plain(0x625f56, 0x413f39, 0.6),
  rubble: { ...plain(0x827b6d, 0x524d44, 0.4), bands01: 0.3 },
  bogIron: { clodM: 0.045, ...plain(0x8a5b28, 0x553617, 0.3), ore: BOG_IRON },
  hematite: { ...plain(0x66403a, 0x352626, 0.6, 0.6), bands01: 0.6, bandsPerM: 20, glint01: 0.25 },
  blackOre: { ...plain(0x2b3037, 0x15181c, 0.8, 0.42), glint01: 0.9 },
} satisfies Record<string, GroundLook>;
export type GroundId = keyof typeof TABLE;
export const GROUNDS: Readonly<Record<GroundId, GroundLook>> = TABLE;

export const GROUND_IDS = Object.keys(GROUNDS) as GroundId[];
const rowNamed = (id: string): number => {
  const row = GROUND_IDS.indexOf(id as GroundId);
  return row < 0 ? GROUND_IDS.indexOf('rubble') : row;
};
/** Stuff that looks like something under another name. The layer that holds magnetite is mostly hard rock; the ore is not. */
const STUFF_LOOKS: Readonly<Record<string, GroundId>> = { buildingStone: 'limestone', magnetite: 'blackOre' };

/** Row of a layer of the core, or of a stuff of `STUFF`. What nobody has drawn yet looks like rubble. */
export const layerRow = (id: string): number => rowNamed(id);
export const stuffRow = (id: string): number => rowNamed(STUFF_LOOKS[id] ?? id);
export const layerLook = (id: string): GroundLook => GROUNDS[GROUND_IDS[layerRow(id)]!];
