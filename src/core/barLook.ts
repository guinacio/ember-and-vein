/**
 * How a piece is drawn from its facts: the outline its eyes push apart, and its holes and eyes where the bends have taken
 * them. The bar in the forge and a piece lying about are drawn by the same rules.
 */
import type { BilletShape } from '../contracts/billet';
import { isBent, spineOf } from '../contracts/spine';
import type { HoleView } from '../contracts/world';
import type { Workpiece } from '../contracts/workpiece';
import { swell } from '../forge/hotWork';
import { holeView, throughDepthM } from '../game/holes';

type Drawn = Readonly<Pick<Workpiece, 'shape' | 'eyes' | 'holes'>>;

/** The shape to draw: its own object while there is no eye in it. */
export const drawnShape = ({ shape, eyes }: Drawn): BilletShape => swell(shape, eyes);

export function drawnHoles(piece: Drawn): HoleView[] {
  const shape = drawnShape(piece);
  const views: { view: HoleView; station: number }[] = (piece.holes ?? []).map((hole) => ({ view: holeView(shape, hole), station: hole.station }));
  for (const eye of piece.eyes ?? []) {
    const { station, along01, axisRad, acrossM } = eye;
    const bore = { station, along01, axisRad, acrossM, diameterM: eye.widthM, depthM: 0 };
    const depthM = eye.depth01 * throughDepthM(shape, bore);
    views.push({ view: { ...holeView(shape, { ...bore, depthM }), along: [1, 0, 0], longM: eye.lengthM / 2 }, station });
  }
  if (!isBent(shape)) return views.map(({ view }) => view);
  const { at, m } = spineOf(shape);
  return views.map(({ view, station: i }) => {
    let begins = 0;
    for (let n = 0; n < i; n++) begins += shape.ds[n]!;
    const turned = ([x, y, z]: readonly number[]) => [0, 1, 2].map((a) => m[i * 9 + a]! * x! + m[i * 9 + 3 + a]! * y! + m[i * 9 + 6 + a]! * z!);
    const [x, y, z] = view.entry;
    const entry = turned([x - begins, y, z]).map((p, a) => p + at[3 * i + a]!);
    return { ...view, entry, axis: turned(view.axis), along: turned(view.along ?? [1, 0, 0]) } as unknown as HoleView;
  });
}
