/** The player's settings (M5): kept in localStorage, shown on the title card, sent to the worker. */
import type { GameSettings } from '../contracts/settings';
import type { Hud } from '../contracts/presentation';
import { parseSettings, serializeSettings, simSettings } from '../game/settings';
import type { SimClient } from './simClient';

export const SETTINGS_KEY = 'ev-settings';

/** Storage that may be missing or throw (private mode, a blocked origin): settings then live for the session. */
function read(): unknown {
  try {
    return globalThis.localStorage?.getItem(SETTINGS_KEY) ?? null;
  } catch {
    return null;
  }
}

function write(settings: GameSettings): void {
  try {
    globalThis.localStorage?.setItem(SETTINGS_KEY, serializeSettings(settings));
  } catch {
    // Not persisted; the session keeps them.
  }
}

/** Loads the settings, shows them on the title card and keeps the worker in step with every change. */
export function createSettings(hud: Pick<Hud, 'setSettings'>, sim: Pick<SimClient, 'send'>) {
  let current = parseSettings(read());
  const apply = () => sim.send({ type: 'settings', ...simSettings(current) });
  const show = () =>
    hud.setSettings(current, (next) => {
      current = parseSettings(next);
      write(current);
      apply();
      show();
    });
  apply();
  show();
  return { current: () => current };
}
