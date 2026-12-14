/**
 * Backspace scraps the piece for fresh stock, but only when pressed twice: a long piece is not lost to a slip. The
 * first press only arms it; the engine shows `discardPrompt` in place of the station's prompt until it lapses.
 */
import type { StationEffect } from '../contracts/station';

/** The second press must come within this long of the first (s). */
export const DISCARD_CONFIRM_S = 3;

/** What the HUD's prompt says while a scrap is asked for: the second press, and nothing else. */
export const DISCARD_ASK = 'Backspace again to scrap this piece and take fresh stock.';

/** Game time until which a second press discards, or null when not asked. */
export type DiscardState = number | null;

/** The prompt that replaces the station's own while the second press is awaited, or null when none is. */
export function discardPrompt(armedUntilS: DiscardState, timeS: number): string | null {
  return armedUntilS !== null && timeS <= armedUntilS ? DISCARD_ASK : null;
}

export function stepDiscard(armedUntilS: DiscardState, pressed: boolean, timeS: number): { state: DiscardState; effects: StationEffect[] } {
  const armed = armedUntilS !== null && timeS <= armedUntilS;
  if (!pressed) return { state: armed ? armedUntilS : null, effects: [] };
  if (armed) return { state: null, effects: [{ type: 'freshStock' }] };
  return { state: timeS + DISCARD_CONFIRM_S, effects: [] };
}
