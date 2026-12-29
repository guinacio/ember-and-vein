/** A Journey's save, changed from outside the game, for a piece that would take a spec half an hour at the forge. */
import { expect, type Page } from './fixtures';

export interface Change {
  /** The first piece of this name, and what it is called from then on. */
  piece: string;
  name?: string;
  composition?: Record<string, number>;
  /** Of its length. */
  length01?: number;
  /** Thinner from `at01` of its length to the tip, evenly from one share of its thickness to another. */
  thin: { at01: number; from: number; to: number };
  /** Things the player has met with since. */
  seen?: readonly string[];
}

/** Leaves the game, writes the change into what it saved, and loads it. What the piece lost is booked as scale of the forge. */
export async function changeSave(page: Page, change: Change): Promise<void> {
  await page.evaluate(() => {
    document.exitPointerLock();
    (window as unknown as { __ev: { leave(): void } }).__ev.leave();
  });
  await expect.poll(() => page.evaluate(({ piece, name, composition, length01 = 1, thin, seen = [] }) => new Promise<boolean>((resolve) => {
    const opening = indexedDB.open('ember-and-vein');
    opening.onsuccess = () => {
      const db = opening.result, store = db.transaction('saves', 'readwrite').objectStore('saves'), get = store.get('journey');
      get.onsuccess = () => {
        const save = get.result;
        if (!save) { db.close(); return resolve(false); }
        for (const one of seen) save.parts.journey.data.known.seen[one] = 1;
        const item = save.parts.items.data.items.find((one: { name?: string }) => one.name === piece);
        const { ds, section } = item.piece.shape as { ds: Float32Array; section: Float32Array }, count = ds.length;
        const volume = () => {
          let sum = 0;
          for (let i = 0; i < count; i++) for (let j = 0; j < 16; j++) {
            const k = (i * 16 + j) * 2, n = (i * 16 + ((j + 1) % 16)) * 2;
            sum += ((section[k]! * section[n + 1]! - section[n]! * section[k + 1]!) / 2) * ds[i]!;
          }
          return sum;
        };
        const was = volume();
        for (let i = 0; i < count; i++) {
          const along = (i / count - thin.at01) / (1 - thin.at01);
          ds[i]! *= length01;
          if (along >= 0) for (let j = 0; j < 16; j++) section[(i * 16 + j) * 2 + 1]! *= thin.from + (thin.to - thin.from) * along;
        }
        const { out } = save.parts.items.data;
        out.forge = (out.forge ?? 0) + (was - volume()) * 7850;
        if (name) item.name = name;
        if (composition) item.piece.composition = composition;
        store.put(save, 'journey').onsuccess = () => { db.close(); resolve(true); };
      };
    };
  }), change)).toBe(true);
  await page.reload();
}
