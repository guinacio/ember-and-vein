/**
 * The forge in a Journey: one bar at a time is live, and comes from the item store and goes back to it with its heat,
 * its structure and its shape (docs/07 §4). While no bar is live the piece store holds plain stock that nobody sees.
 */
import { TEMP_K } from '../../contracts/constants';
import type { Done, ItemId, ItemStore, PieceAtRest, PieceItem, Refusal, Where } from '../../contracts/item';
import type { SavedPart } from '../../contracts/journey';
import type { SaveGame } from '../../contracts/save';
import type { SimRestore } from '../../contracts/sim';
import { forge } from '../../forge';
import { parseSave } from '../../game/save';
import { ironHardness } from '../../forge/chemistry';
import { createSimCore, type IronRestore } from '../../sim/simCore';
import { soundPiece } from '../../game/pieceFacts';
import { atRest } from '../stations/history';
import type { SimClient } from '../simClient';
import type { WorkpieceStore } from '../workpiece';
import type { SmithySide } from './journey';

export interface SmithySidePorts {
  items: ItemStore;
  hoursNow(): number;
  store: WorkpieceStore;
  sim: SimClient;
  /** The bar that was live when the game was saved. */
  live: ItemId | null;
  /** The forge as Free forge would save it, or null while the worker is behind. */
  collect(): SaveGame | null;
  /** Another bar is in the tongs: the hands and stations start over. */
  taken(): void;
  /** The bar has gone: plain stock takes its place, out of sight. */
  gone(): void;
}

/** What the smithy keeps in a Journey's save. */
export interface SavedForge {
  live: ItemId | null;
  game: SaveGame;
}
const VERSION = 1;

/** Throws when it cannot be read. */
export function readForge({ version, data }: SavedPart): SavedForge {
  const { live, game: raw } = (data ?? {}) as Partial<SavedForge>;
  const game = version === VERSION ? parseSave(raw) : null;
  if (!game || !(live === null || Number.isInteger(live))) throw new Error('The saved forge has the wrong form');
  soundPiece(game.piece);
  return { live: live as ItemId | null, game };
}

/**
 * A bar as its item kept it, after `hours` in still air. The heat core works it out, so a bar put down red has gone soft
 * by the time it is picked up, and not hard as a cold bar full of austenite would.
 */
function restored(rest: Readonly<PieceAtRest>, hours: number, store: WorkpieceStore): Omit<IronRestore, 'hearth'> {
  const { composition, shape } = store.piece();
  const geometry = forge.summarize(shape), carbonPct = store.carbonPct();
  const made = { geometry, carbonPct, bar: rest.bar, ...(rest.phases ? { phases: rest.phases } : {}), ...ironHardness(composition) };
  if (!(hours > 0)) return made;
  const core = createSimCore();
  core.handle({ type: 'restore', state: { ...made, hearth: { lit: false, fire01: 0, bedK: TEMP_K.ambient } } });
  core.handle({ type: 'rest', hours });
  const { bar, phases } = atRest(core.snapshot(), 0);
  return { ...made, bar, ...(phases ? { phases } : {}) };
}

const refuse = (why: string): Refusal => ({ ok: false, why });

export function createSmithySide({ items, hoursNow, store, sim, live: first, collect, taken, gone }: SmithySidePorts): SmithySide {
  let live = first;
  /** The fire as last heard of: a new bar comes with the hearth it finds. */
  let hearth: SimRestore['hearth'] = { lit: false, fire01: 0, bedK: TEMP_K.ambient };
  const latest = () => {
    const snapshot = sim.latest();
    if (snapshot) hearth = { lit: snapshot.lit, fire01: snapshot.fire01, bedK: snapshot.bedK, plateK: snapshot.plateK };
    return snapshot;
  };

  return {
    forge: {
      live() {
        if (live === null) return null;
        const surfaceK = latest()?.surfaceK;
        return { id: live, location: store.location(), hottestK: surfaceK ? Math.max(...surfaceK) : TEMP_K.ambient };
      },
      fire() {
        latest();
        return hearth;
      },
      take(id): Done {
        const item = items.get(id);
        if (item?.kind !== 'piece') return refuse('Only a bar can go to the forge.');
        if (live !== null) return refuse('There is already a bar in the forge.');
        const inHands = items.inHands();
        if (inHands && inHands.id !== id) return refuse('Your hands are full.');
        const moved = items.move(id, { at: 'live' });
        if (!moved.ok) return moved;
        live = id;
        latest();
        store.load(soundPiece(structuredClone(item.piece)), 'held');
        const state = restored(item.rest, hoursNow() - item.rest.atH, store);
        sim.send({
          type: 'restore',
          state: { ...state, hearth } as IronRestore,
        });
        taken();
        return moved;
      },
      putAway(to: Where): Done {
        const id = live;
        if (id === null || store.location() !== 'held') return refuse('There is nothing in the tongs.');
        const snapshot = latest();
        if (!snapshot) return refuse('The bar is not still yet.');
        // Free the tongs first: the item store asks whether the hands are busy.
        live = null;
        const moved = items.move(id, to);
        if (!moved.ok) {
          live = id;
          return moved;
        }
        const patch: Partial<PieceItem> = { piece: structuredClone(store.piece()), rest: atRest(snapshot, hoursNow()) };
        const kept = items.change(id, patch, 'forge');
        if (!kept.ok) console.error(`The bar went back as it was before: ${kept.why}`);
        gone();
        return moved;
      },
    },
    save() {
      const game = collect();
      return game && { version: VERSION, data: { live, game } satisfies SavedForge };
    },
    run: (on) => sim.setPaused(!on),
    rest: (hours) => sim.send({ type: 'rest', hours }),
  };
}
