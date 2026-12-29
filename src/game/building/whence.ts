/** Where what a build is made of comes from, for whoever has none of it (docs/05 §2). Pure. */
import type { Need } from './builds';

const STUFF_FROM: Readonly<Record<string, string>> = {
  firebrick: 'Firebrick is clay, sand and old brick, pressed in the mould at the dressing stone, dried for a night and burnt in the roast pit.',
  mortar: 'Mortar is limestone burnt in the roast pit, mixed with sand at the trough.',
  buildingStone: 'Building stone is the limestone of the old drift, wedged out and broken square with the sledge.',
  clay: 'Clay is dug from the bank of the stream.',
  sand: 'Sand is dug from the bank of the stream.',
  fieldstone: 'Fieldstone is picked out of the bank of the stream.',
  cordwood: 'Firewood is cut on the trestles, from a tree felled at the wood\'s edge.',
};
const TIMBER_FROM = 'Posts, beams and planks are sawn on the trestles, from a tree felled at the wood\'s edge.';
const PART_FROM = 'What is iron is made at the anvil.';

export const whence = (need: Need): string | null =>
  ('stuff' in need ? STUFF_FROM[need.stuff] ?? null : 'timber' in need ? TIMBER_FROM : 'part' in need ? PART_FROM : null);
