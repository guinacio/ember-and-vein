/** Items as tools (`ToolsPort`): which edge a piece really has, and what use does to it (docs/05 §6). */
import type { HeapItem, Item, ItemId, ItemStore, NewItem, PieceItem } from '../../contracts/item';
import type { MiningTool } from '../../contracts/mining';
import { THINGS } from '../../contracts/stuff';
import type { ToolEdge } from '../../contracts/tool';
import type { Damage } from '../../game/journey/trials';
import { damageIsReal } from '../../game/settings';
import { edgeAt, MINING_PIECES, MINING_THINGS, otherEnd, partEdge, workingEnd } from '../../game/tools/edge';
import { loosened, looseWords } from '../../game/tools/handle';
import { endHalfM, wearWords, wornPart, wornShape } from '../../game/tools/wear';
import type { AreaHost, ToolsPort } from '../areas/area';
import { broken, reading } from './pieces';

/** Hammer faces: hard, broad and round. The things table has no edge for them. */
const FACES: Readonly<Record<string, ToolEdge>> = {
  hammer: { hardnessHV: 520, toughness01: 0.8, radiusM: 0.02, angleRad: 3, widthM: 0.035, massKg: THINGS.hammer!.massKg },
  sledge: { hardnessHV: 500, toughness01: 0.85, radiusM: 0.025, angleRad: 3, widthM: 0.05, massKg: THINGS.sledge!.massKg },
};
/** What breaks off with an edge or a head (m). */
const CHIP_OFF_M = 0.006;

export interface Tools extends ToolsPort {
  /** Writes what a trial did into the piece. */
  damage(id: ItemId, what: Damage): void;
}

/** `headOff`: the head has come off its handle in the hands. */
export function createTools(host: AreaHost, headOff: (id: ItemId) => void): Tools {
  // Not taken from the host's parts yet: the ports are there from the first update on.
  const items: ItemStore = host.items;
  const edges = new WeakMap<object, ToolEdge>();
  /** Else a break is only said (docs/06 §7). Iron still dulls and bends. */
  const breaks = () => damageIsReal(host.settings(), 'journey');

  /** A half that came off lies at the player's feet. */
  const drop = (half: Omit<PieceItem, 'id' | 'where'> | Omit<HeapItem, 'id' | 'where'>) => {
    const { x, y, z, yaw } = host.player;
    items.add({ ...half, where: { at: 'floor', place: host.place(), pose: { x, y, z, yaw } } } as NewItem, 'forge');
  };
  const breakAt = (item: Readonly<PieceItem>, station: number): boolean => {
    const halves = broken(item, station);
    if (!halves) return false;
    const done = items.change(item.id, halves.kept, 'forge');
    if (done.ok) drop(halves.other);
    return done.ok;
  };
  const patch = (item: Readonly<PieceItem>, shape: PieceItem['piece']['shape']) => {
    if (shape !== item.piece.shape) items.change(item.id, { piece: { ...item.piece, shape } }, 'lost');
  };
  const crack = (item: Readonly<PieceItem>, station: number) => {
    const { rest } = item;
    items.change(item.id, { rest: { ...rest, bar: { ...rest.bar, crack: rest.bar.crack.map((c, i) => (Math.abs(i - station) < 2 ? Math.max(c, 0.9) : c)) } } });
  };

  const edgeOf = (item: Readonly<Item>): ToolEdge | null => {
    if (item.kind === 'thing') return THINGS[item.thing]?.edge ?? FACES[item.thing] ?? null;
    if (item.kind !== 'piece' && item.kind !== 'part') return null;
    const kept = edges.get(item);
    if (kept) return kept;
    const read = item.kind === 'piece' ? reading(item) : null;
    const edge = item.kind === 'part' ? partEdge(item.quality, items.massKg(item) / item.count) : edgeAt(read!, workingEnd(read!), items.massKg(item));
    edges.set(item, edge);
    return edge;
  };

  return {
    miningTool(item): MiningTool | null {
      if (item.kind === 'thing') return MINING_THINGS[item.thing] ?? null;
      if (item.kind === 'part') return item.part === 'wedge' ? 'wedge' : null;
      if (item.kind !== 'piece') return null;
      const tool = MINING_PIECES[item.name ?? ''] ?? null;
      // A bare head cannot be swung.
      return tool === 'pick' && !item.handle ? null : tool;
    },
    edgeOf,
    wear(id, wear) {
      const item = items.get(id);
      if (item?.kind === 'part') {
        const quality = wornPart(item.quality, wear);
        if (wear.broke && breaks()) {
          // One of the set is gone. Its iron is still iron.
          const each = items.massKg(item) / item.count;
          const { c, s, p, slag } = item.quality;
          const less = item.count > 1 ? items.change(id, { count: item.count - 1 }, 'forge') : items.remove(id, 'forge');
          if (less.ok) drop({ kind: 'heap', stuff: 'scrap', massKg: each, iron: { c, s, p, slag } });
        } else if (quality !== item.quality) items.change(id, { quality });
      } else if (item?.kind === 'piece') {
        const read = reading(item);
        const end = workingEnd(read);
        const beforeM = read.endRadiusM[end];
        const broke = breaks() ? wear.broke : undefined;
        if (broke !== 'body' || !breakAt(item, Math.round(read.stations.length / 2))) {
          const chipped = broke ? { ...wear, chipM: CHIP_OFF_M } : wear;
          patch(item, wornShape(item.piece.shape, broke === 'head' ? otherEnd(end) : end, chipped));
        }
        const now = items.get(id) as PieceItem;
        const words = wearWords(beforeM, wear.broke ? beforeM : endHalfM(now.piece.shape, end), wear);
        if (words) {
          host.say(words.text, `wear:${words.how}`);
          host.happen({ type: 'toolFailed', tool: id, how: words.how });
        }
        if (now.handle?.kind === 'eye') {
          const handle = loosened(now.handle);
          const loose = looseWords(now.handle.loose01, handle.loose01);
          items.change(id, { handle });
          if (loose) host.say(loose, 'loose');
          if (handle.loose01 >= 1) {
            host.happen({ type: 'toolFailed', tool: id, how: 'cameLoose' });
            headOff(id);
          }
        }
        return;
      } else return;
      if (wear.broke) {
        host.say('One of the wedges has broken.', 'wear:snapped');
        host.happen({ type: 'toolFailed', tool: id, how: 'snapped' });
      }
    },
    damage(id, what) {
      const item = items.get(id);
      if (item?.kind !== 'piece') return;
      if (what.type === 'bend') {
        const { shape } = item.piece;
        const bend = shape.bend?.slice() ?? new Float32Array(2 * shape.ds.length);
        bend[2 * what.station + 1]! += what.rad;
        patch(item, { ...shape, bend });
      } else if (breaks() && (what.type === 'crack' || !breakAt(item, what.station))) crack(item, what.station);
    },
  };
}
