/** The player's settings (M5): kept in localStorage, shown on the title card, sent to the worker. */
import type { GameSettings } from '../contracts/settings';
import type { GameMode, Hud } from '../contracts/presentation';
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
  const followers = sims.map((sim) => ({ sim, mode: 'forge' as GameMode }));
  let current = parseSettings(read());
  const tell = ({ sim, mode }: (typeof followers)[number]) => sim.send({ type: 'settings', ...simSettings(current, mode) });
  const show = () =>
    hud.setSettings(current, (next) => {
      current = parseSettings(next);
      write(current);
      followers.forEach(tell);
      show();
    });
  followers.forEach(tell);
  show();
  return {
    current: () => current,
    /** A place's worker joins: it hears the settings now and after every change, as its game reads them. */
    follow(sim: Pick<SimClient, 'send'>, mode: GameMode = 'forge') {
      const follower = { sim, mode };
      followers.push(follower);
      tell(follower);
    },
  };
}
