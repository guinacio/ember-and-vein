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

export type Settings = ReturnType<typeof createSettings>;

/** Loads the settings, shows them on the title card and keeps every worker given to it in step with each change. */
export function createSettings(hud: Pick<Hud, 'setSettings'>, ...sims: Pick<SimClient, 'send'>[]) {
  let current = parseSettings(read());
  const tell = (sim: Pick<SimClient, 'send'>) => sim.send({ type: 'settings', ...simSettings(current) });
  const show = () =>
    hud.setSettings(current, (next) => {
      current = parseSettings(next);
      write(current);
      sims.forEach(tell);
      show();
    });
  sims.forEach(tell);
  show();
  return {
    current: () => current,
    /** A place's worker joins: it hears the settings now and after every change. */
    follow(sim: Pick<SimClient, 'send'>) {
      sims.push(sim);
      tell(sim);
    },
  };
}
