/** The day's clock (docs/06, `contracts/journey.ts`). It counts hours from the midnight before the first morning. */
import { DAY, type Clock } from '../../contracts/journey';

export interface RunningClock extends Clock {
  /** Real seconds of play. */
  run(realS: number): void;
  advance(hours: number): void;
  /** Stands still while the player reads (docs/06 §5). Resting still passes hours. */
  hold(on: boolean): void;
}

/** Hours from now to the next time it is `DAY.wakeH`: never none, so resting at dawn is a whole day. */
export const untilMorning = ({ hour }: Pick<Clock, 'hour'>): number => (DAY.wakeH - hour + 24) % 24 || 24;

export function createClock(startH: number = DAY.startH): RunningClock {
  let atH = startH;
  let held = false;
  return {
    get atH() { return atH; },
    get day() { return Math.floor(atH / 24) + 1; },
    get hour() { return atH % 24; },
    run: (realS) => void (atH += held ? 0 : Math.max(0, realS) * DAY.hoursPerRealS),
    advance: (hours) => void (atH += Math.max(0, hours)),
    hold: (on) => void (held = on),
  };
}

/** Mornings that have come since the Journey began: 0 on the first day. */
export const morningsAt = (atH: number): number => Math.floor((atH - DAY.wakeH) / 24 + 1e-9);
