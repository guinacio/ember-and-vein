/**
 * A tool hardened at its end alone, in a Journey: from the moment it leaves the water, the heat behind runs back into the
 * end, and its colour is read and called until water stops it. The rules and the words are `game/runBack.ts`; the heat is the
 * heat core's own.
 */
import { BILLET } from '../../contracts/constants';
import type { StationEffect } from '../../contracts/station';
import { forge } from '../../forge';
import { fit } from '../../forge/patterns';
import { temperFor } from '../../game/anvilTools';
import { stationSpan } from '../../game/quench';
import {
  endReading, endWords, reached, reachedRemark, REACH_M, rubbed, runsBackRemark, stoppedRemark, STILL_RUNS_REMARK, type EndReading,
  type TemperColour,
} from '../../game/runBack';
import { FILM_FROM, FILM_GONE } from '../../game/temper';
import { workingEnd } from '../../game/tempering';
import { called as namedBy } from '../../game/tools/edge';
import type { StationFrame } from './station';

export interface RunBack {
  /** What the end away from the tongs shows, or null while it is not hard. */
  read(frame: StationFrame): EndReading | null;
  /** That end is hard and has not been heated past its colours: a bath stops its temper, or cools it, and quenches nothing. */
  tempers(frame: StationFrame): boolean;
  /** The bar leaves a bath. Null: no heat runs back into a hard end, and there is nothing to do or say. */
  out(frame: StationFrame): StationEffect[] | null;
  /** It goes into one, `whole` or by its end, and what ran back is stopped. */
  into(frame: StationFrame, whole: boolean): StationEffect[];
  /** Once a frame in the tongs. */
  watch(frame: StationFrame): StationEffect[];
  /** For the prompt, while the heat runs. */
  tail(frame: StationFrame): string | null;
  reset(): void;
}

/** `named`: what the piece in the tongs is called, which says what colour it wants. */
export function createRunBack(named: () => string | null): RunBack {
  /** The colour has come, and been called. */
  let called = false;

  /** A piece gets its name when it leaves the tongs: until then it wants what the guide it was forged to wants. */
  const wanted = ({ piece: { shape, guide } }: StationFrame): TemperColour => {
    const name = named() ?? 'Bar';
    return temperFor(name === 'Bar' ? namedBy(name, guide, guide ? fit(shape, guide) : 0) : name);
  };
  const read = ({ snapshot, piece: { shape, grip } }: StationFrame): EndReading | null => {
    if (!snapshot) return null;
    const tip = grip.end === 'tang', reach = REACH_M / forge.lengthM(shape);
    return endReading({ ...snapshot.phases, surfaceK: snapshot.surfaceK, hardnessHRC: snapshot.hardnessHRC, oxide01: snapshot.oxide01 },
      tip ? BILLET.stations - 1 : 0, tip ? stationSpan(shape.ds, 1 - reach, 1) : stationSpan(shape.ds, 0, reach));
  };

  return {
    read,
    tempers(frame) {
      const now = read(frame);
      return !!now && (now.running || now.oxide01 < FILM_GONE);
    },
    out(frame) {
      const now = read(frame);
      if (!now?.running) return null;
      const to = wanted(frame);
      called = reached(now, to);
      if (now.oxide01 > FILM_FROM) return [{ type: 'remark', text: STILL_RUNS_REMARK }];
      const { shape, surface, grip } = frame.piece;
      return [
        { type: 'surface', finish: rubbed(surface.finish, workingEnd(shape.ds, grip.end === 'tang' ? 'tip' : 'tang')) },
        { type: 'remark', text: runsBackRemark(now, to) },
      ];
    },
    into(frame, whole) {
      const now = read(frame);
      if (!now?.running) return [];
      return [{ type: 'remark', text: stoppedRemark(now, wanted(frame), whole ? 'in' : frame.location === 'tub' ? 'follows' : 'stays') }];
    },
    watch(frame) {
      const now = called ? null : read(frame);
      if (!now?.running) return [];
      const to = wanted(frame);
      if (!reached(now, to)) return [];
      called = true;
      const text = reachedRemark(now, to);
      return text ? [{ type: 'remark', text }] : [];
    },
    tail(frame) {
      const now = read(frame);
      return now?.running ? endWords(now) : null;
    },
    reset() {
      called = false;
    },
  };
}
