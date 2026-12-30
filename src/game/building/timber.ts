/** Timber from the tree to the plank, and how it dries (docs/05 §4). */
import type { TimberForm } from '../../contracts/item';
import type { PropSpec } from '../../contracts/rock';
import { WOODS } from '../../contracts/stuff';

/** Water as a share of dry mass. */
export const GREEN = 0.8, SEASONED = 0.15;
/** Wetter than this, a joint shrinks and works loose. */
export const JOINT_DRY = 0.3;
/** Hours under cover from green to seasoned: four nights with the days between them. */
export const SEASON_H = 96;

export interface Timber {
  wood: string;
  form: TimberForm;
  lengthM: number;
  widthM: number;
  thicknessM: number;
  moisture01: number;
}

const LOG = { lengthM: 2, greenKg: 48 } as const;
export const LOGS_PER_TREE = 6;

/** One length of a felled tree: as thick as one person can still lift, so a dense wood gives thinner ones. */
export function log(wood: string): Timber {
  const side = Math.sqrt(LOG.greenKg / (WOODS[wood]!.density * (1 + GREEN) * LOG.lengthM));
  return { wood, form: 'log', lengthM: LOG.lengthM, widthM: side, thicknessM: side, moisture01: GREEN };
}

/** What one log is sawn into: how many, and their size (m). The slabs and sawdust go to the woodpile. */
export const CUTS = {
  post: { count: 1, lengthM: 2, widthM: 0.11, thicknessM: 0.11 },
  beam: { count: 1, lengthM: 2, widthM: 0.1, thicknessM: 0.12 },
  plank: { count: 3, lengthM: 2, widthM: 0.13, thicknessM: 0.03 },
  billet: { count: 6, lengthM: 0.9, widthM: 0.055, thicknessM: 0.055 },
} as const;
export type Cut = keyof typeof CUTS;
/** Firewood is no timber any more: the whole log goes to the woodpile. */
export type SawnInto = Cut | 'firewood';

export const timberKg = ({ wood, lengthM, widthM, thicknessM, moisture01 }: Timber): number =>
  WOODS[wood]!.density * lengthM * widthM * thicknessM * (1 + moisture01);

/** Sawing a log: the pieces, as wet as it was, and what is left for the fire (kg). */
export function saw(from: Timber, cut: SawnInto): { pieces: Timber[]; offcutsKg: number } {
  if (cut === 'firewood') return { pieces: [], offcutsKg: timberKg(from) };
  const { count, ...size } = CUTS[cut];
  const pieces = Array.from({ length: count }, (): Timber => ({ wood: from.wood, form: cut, ...size, moisture01: from.moisture01 }));
  return { pieces, offcutsKg: timberKg(from) - pieces.reduce((kg, one) => kg + timberKg(one), 0) };
}

/** What a prop or a set is made of when nobody remembers its timber: the posts, and the cap over them. */
export function timberOf({ kind, heightM, widthM, thicknessM, wood, moisture01 }: Readonly<PropSpec>): Timber[] {
  const thick = { wood, widthM: thicknessM, thicknessM, moisture01 }, post: Timber = { ...thick, form: 'post', lengthM: heightM };
  return kind === 'prop' ? [post] : [post, { ...post }, { ...thick, form: 'beam', lengthM: widthM + 2 * thicknessM }];
}

/** Where timber lies. In a drift nothing dries. */
export type Air = 'chimney' | 'cover' | 'open' | 'none';
const DRIES: Readonly<Record<Air, number>> = { chimney: 2, cover: 1, open: 0.25, none: 0 };

/** Moisture after some hours. Steady, so nine hours at once end as nine of one do. */
export const seasoned = (moisture01: number, hours: number, air: Air): number =>
  moisture01 <= SEASONED ? moisture01 : Math.max(SEASONED, moisture01 - ((GREEN - SEASONED) / SEASON_H) * hours * DRIES[air]);

/** What a knock on it says. */
export const woodWord = (moisture01: number): string => (moisture01 > 0.5 ? 'green' : moisture01 > JOINT_DRY ? 'half dry' : 'seasoned');
