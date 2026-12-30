/** What the two pieces of a bar that came apart are called in a Journey (docs/04 §8.5). One rule, for the hardy, the saw and a break. */
import type { ToolPattern } from '../../contracts/billet';
import type { Workpiece } from '../../contracts/workpiece';
import { fit, HANDLE_TO } from '../../forge/patterns';
import { madeByParting } from '../../game/anvilTools';

/** A piece this long is a bar like any other (m); shorter, it is scrap. */
export const BAR_LEAST_M = 0.1;
/** A bar forged this near its guide carries the part the guide names. */
export const PART_FIT = 0.5;
/** A cut this far into the shape is still at its beginning (m): the width of the hardy's edge. */
const AT_BEGINNING_M = 0.001;

export interface CameApart {
  /** Where, from the tang (m), which end fell, and how long it is. */
  atM: number;
  end: 'tang' | 'tip';
  lengthM: number;
  /** The bar broke. Nobody cut it. */
  broke: boolean;
}

/**
 * `falls`: the piece on the ground, null for scrap. `stays`: the piece in the tongs, null for the name it had.
 *
 * A guide whose last step is parting names the piece that holds all of its shape, however long or short, when the bar was
 * cut behind that shape and was near enough to it. The rest of the bar is stock again.
 */
export function partedNames(piece: Readonly<Pick<Workpiece, 'shape' | 'guide'>>, { atM, end, lengthM, broke }: CameApart): { falls: 'Bar' | ToolPattern | null; stays: 'Bar' | ToolPattern | null } {
  const { shape, guide } = piece;
  const stock = lengthM >= BAR_LEAST_M ? 'Bar' : null;
  // The guide shapes the bar past its handle, to the tip.
  const shapeBeginsM = shape.ds.subarray(0, HANDLE_TO + 1).reduce((sum, ds) => sum + ds, 0);
  if (broke || !madeByParting(guide) || atM > shapeBeginsM + AT_BEGINNING_M || fit(shape, guide) < PART_FIT) return { falls: stock, stays: null };
  return end === 'tip' ? { falls: guide, stays: 'Bar' } : { falls: stock, stays: guide };
}
