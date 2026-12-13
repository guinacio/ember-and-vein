/** The smith's hold on the bar, shared by every station: a piece carried away keeps its roll. */
import { fitHearthDraw, restingHands, settleRoll, type HandsState } from '../../game/hands';

export interface Hands {
  state: HandsState;
  /** M1: hold the shown roll where it is (a blow is on its way: it lands at the roll it was released at). */
  still: boolean;
  /** Ease the shown roll toward the asked-for one, unless held still. Once per frame, after the camera moves. */
  settle(dtS: number): void;
  /** A different piece is in the tongs. */
  reset(): void;
  /** The bar's length or the bite changed: bring the hearth draw back within reach. */
  fit(lengthM: number, biteM: number): void;
}

export function createHands(): Hands {
  const hands: Hands = {
    state: restingHands,
    still: false,
    settle: (dtS) => {
      if (!hands.still) hands.state = settleRoll(hands.state, dtS);
    },
    reset: () => {
      hands.state = restingHands;
      hands.still = false;
    },
    fit: (lengthM, biteM) => void (hands.state = fitHearthDraw(hands.state, lengthM, biteM)),
  };
  return hands;
}
