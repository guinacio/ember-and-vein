/**
 * The forge in a Journey: one bar at a time is live, and comes from the item store and goes back to it with its heat,
 * its structure and its shape (docs/07 §4). While no bar is live the piece store holds plain stock that nobody sees.
 */
import { TEMP_K } from '../../contracts/constants';
import type { Done, ItemId, ItemStore, PieceItem, Refusal, Where } from '../../contracts/item';
import type { SavedPart } from '../../contracts/journey';
import type { SaveGame } from '../../contracts/save';
import type { SimRestore } from '../../contracts/sim';
import { forge } from '../../forge';
import { cooled } from '../../game/items/cooling';
import { parseSave } from '../../game/save';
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
  return { live: live as ItemId | null, game };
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
        const { bar, phases } = cooled(item.rest, hoursNow());
        store.load(structuredClone(item.piece), 'held');
        sim.send({
          type: 'restore',
          state: { geometry: forge.summarize(store.piece().shape), carbonPct: store.carbonPct(), bar, ...(phases ? { phases } : {}), hearth },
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
        const { surfaceK, coreK, scale01, workHardening, crack, burn, phases } = snapshot;
        const patch: Partial<PieceItem> = {
          piece: structuredClone(store.piece()),
          rest: { atH: hoursNow(), bar: { surfaceK, coreK, scale01, workHardening, crack, burn }, phases },
        };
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
