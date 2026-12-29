/** What the old smith wrote: the letter on the hearth, and his pages on tools. Plain, and only what he knew (docs/06 §2, docs/05 §6.2). */
import type { Drawing } from './known';

export const FIRST_LETTER = {
  title: 'Nailed to the hearth',
  body: [
    'To whoever has the key now.',
    'The hood came down the winter I left, and I was past lifting it. The fire is laid under it, dry. Take the stones off. The flint is on the ledge.',
    'Some of my things went down with it. What you find there is yours, and so is this book.',
    'The pick has rolled its point. Heat it, draw it out thin again, and dig where the stream runs rusty. There is better ore in the hill, but it wants tools I had stopped making. My drift goes in across the yard, on your left as you come out of the door.',
    'The bench split. The grindstone is sound and wants a frame.',
    'The pegs over the hearth were for something I never finished.',
  ],
} as const;

export interface ToolPage {
  id: string;
  title: string;
  drawing: Drawing;
  body: readonly string[];
}

export const TOOL_PAGES: readonly ToolPage[] = [
  { id: 'pick', title: 'Pick', drawing: 'pick', body: [
    'Two tapers and an eye between them, with a little curve. One bar makes a light one.',
    'Hard at the points, soft at the eye. When it rounds over, draw it out in the fire. That costs nothing but scale.',
  ] },
  { id: 'drill', title: 'Drill', drawing: 'drill', body: [
    'A bar with a chisel edge a little wider than the bar, so that it does not bind in its hole.',
    'Hard at the edge, and let the colour run to straw or bronze. Leave the head soft. A hard head throws chips at whoever strikes it.',
    'If it blunts it was too soft. If it loses a corner it was too hard.',
  ] },
  { id: 'wedge', title: 'Wedge', drawing: 'wedge', body: [
    'An even taper, thin to thick, with no belly in it.',
    'Tough, not hard. It is struck all day and must not mind.',
  ] },
  { id: 'gad', title: 'Gad and chisel', drawing: 'drill', body: ['A short point, or a short edge. Hard at the end and soft at the head, as a drill.'] },
  { id: 'bar', title: 'Pry bar', drawing: 'bent', body: ['Long, with a bent foot. Temper it to blue. If it takes a bend and keeps it, it was too soft.'] },
  { id: 'knife', title: 'Knife', drawing: 'blade', body: [
    'Steel, thin toward the edge, hardened, and tempered to straw. Plain iron takes an edge and loses it in an hour.',
    'Drill the wood, warm the tang and burn it in, with the blade wrapped wet.',
  ] },
  { id: 'handles', title: 'Handles', drawing: 'handle', body: [
    'Ash, split along the grain and never sawn. Shave it until it fills the eye. Drive the head on and set a wedge.',
    'Dry wood. Green wood shrinks and lets go.',
  ] },
];

export const ENDING = {
  title: 'Over the hearth',
  body: [
    'I hung it on the pegs this evening. It is my iron, out of that hill, and I know what is in it.',
    'The hearth wants banking, and there is a drill to dress before morning.',
  ],
} as const;
