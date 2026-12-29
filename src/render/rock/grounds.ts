/**
 * What each kind of ground looks like (docs/02 §6.1), as rows of numbers for the rock's shader. The rock's layers and the
 * stuff in a heap share the table, so a lump of limestone matches the wall it came from. A new ore is a new row.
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
  /** How a tool finds it, for the ear: 0 peat, 0.5 limestone, 1 quartz. */
  hard01: number;
  /**
   * What the ore share in the mesh data draws. `band`: seams along the bed. `lump`: nodules and pods. `stain`: the rock is
   * barren, and a little iron in it is the rust that has run down from hidden ore.
   */
  ore: { form: 'band' | 'lump' | 'stain'; colour: number; roughness: number; metalness: number; glint01: number };
}

const STAIN: GroundLook['ore'] = { form: 'stain', colour: 0x8a5426, roughness: 0.95, metalness: 0, glint01: 0 };
const HEMATITE: GroundLook['ore'] = { form: 'band', colour: 0x6e2a24, roughness: 0.52, metalness: 0.35, glint01: 0.25 };
const MAGNETITE: GroundLook['ore'] = { form: 'lump', colour: 0x23282f, roughness: 0.38, metalness: 0.55, glint01: 0.9 };
const BOG_IRON: GroundLook['ore'] = { form: 'lump', colour: 0xa06a2c, roughness: 0.92, metalness: 0, glint01: 0 };
const plain = (base: number, dark: number, hard01: number, roughness = 0.95): GroundLook => ({ base, dark, roughness, bands01: 0, bandsPerM: 6, glint01: 0, hard01, ore: STAIN });

const LIMESTONE: GroundLook = { base: 0xa39a86, dark: 0x6f6757, roughness: 0.93, bands01: 0.45, bandsPerM: 9, glint01: 0.04, hard01: 0.5, ore: STAIN };

export const GROUNDS = {
  limestone: LIMESTONE,
  shale: { base: 0x646b75, dark: 0x363b43, roughness: 0.78, bands01: 1, bandsPerM: 34, glint01: 0.08, hard01: 0.25, ore: STAIN },
  ironstone: { ...LIMESTONE, base: 0x94826e, hard01: 0.6, ore: HEMATITE },
  hardRock: { base: 0x6d776c, dark: 0x3e463f, roughness: 0.66, bands01: 0.25, bandsPerM: 4, glint01: 0.5, hard01: 1, ore: MAGNETITE },
  bog: { base: 0x594433, dark: 0x32261c, roughness: 0.97, bands01: 0.5, bandsPerM: 14, glint01: 0, hard01: 0.05, ore: BOG_IRON },
  peat: { ...plain(0x3d2f24, 0x211912, 0, 0.98), bands01: 0.6, bandsPerM: 22, ore: BOG_IRON },
  clay: { ...plain(0x8b7a67, 0x5d5146, 0.05, 0.86), ore: BOG_IRON },
  sand: plain(0xa8976f, 0x7d6f50, 0, 0.97),
  fieldstone: plain(0x77756d, 0x4d4b46, 0.6),
  rubble: { ...plain(0x827b6d, 0x524d44, 0.4), bands01: 0.3 },
  bogIron: { ...plain(0x8a5b28, 0x553617, 0.3), ore: BOG_IRON },
  hematite: { ...plain(0x693029, 0x3b1d1b, 0.6, 0.6), bands01: 0.6, bandsPerM: 20, glint01: 0.25 },
  magnetite: { ...plain(0x2b3037, 0x15181c, 0.8, 0.42), glint01: 0.9 },
} satisfies Record<string, GroundLook>;
export type GroundId = keyof typeof GROUNDS;

export const GROUND_IDS = Object.keys(GROUNDS) as GroundId[];
/** Same thing under another name: building stone is limestone, a layer called "hematite bed" would be added here. */
const ALSO: Readonly<Record<string, GroundId>> = { buildingStone: 'limestone' };

/** Its row in the table. What nobody has drawn yet looks like rubble. */
export function groundRow(id: string): number {
  const row = GROUND_IDS.indexOf((ALSO[id] ?? id) as GroundId);
  return row < 0 ? GROUND_IDS.indexOf('rubble') : row;
}
export const groundLook = (id: string): GroundLook => GROUNDS[GROUND_IDS[groundRow(id)]!];
