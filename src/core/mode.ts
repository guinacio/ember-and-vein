/**
 * Which game this page plays (docs/19 decision 6). Each has its own save, its own start and its own rules, so changing
 * over loads the page again rather than taking one apart while the other is built.
 */
import type { GameMode } from '../contracts/presentation';

export const MODE_KEY = 'ev-mode';

const isMode = (value: unknown): value is GameMode => value === 'journey' || value === 'forge';

/** `?mode=` in the address wins, then the player's last choice, then the Journey. */
export function readMode(search: string, storage: Pick<Storage, 'getItem'> | undefined): GameMode {
  const asked = new URLSearchParams(search).get('mode');
  if (isMode(asked)) return asked;
  try {
    const kept = storage?.getItem(MODE_KEY);
    return isMode(kept) ? kept : 'journey';
  } catch {
    // Storage may be blocked.
    return 'journey';
  }
}

/** Keeps the choice and starts again in it. */
export function changeMode(mode: GameMode, page: Pick<Location, 'href' | 'assign'>, storage: Pick<Storage, 'setItem'> | undefined): void {
  try {
    storage?.setItem(MODE_KEY, mode);
  } catch {
    // The address says it too.
  }
  const url = new URL(page.href);
  url.searchParams.set('mode', mode);
  page.assign(url.href);
}
