/** Items as tools (`ToolsPort`): which tool a thing is, and which edge it really has (docs/05 §6). `wearing.ts` says what use does. */
import type { Item, ItemId } from '../../contracts/item';
import type { MiningTool } from '../../contracts/mining';
import { THINGS } from '../../contracts/stuff';
import type { ToolEdge } from '../../contracts/tool';
import { edgeAt, MINING_PIECES, MINING_THINGS, partEdge, workingEnd } from '../../game/tools/edge';
import type { AreaHost, ToolsPort } from '../areas/area';
import { reading } from './pieces';
import { createWearing, type Wearing } from './wearing';

/** Hammer faces: hard, broad and round. The things table has no edge for them. */
const FACES: Readonly<Record<string, ToolEdge>> = {
  hammer: { hardnessHV: 520, toughness01: 0.8, radiusM: 0.02, angleRad: 3, widthM: 0.035, massKg: THINGS.hammer!.massKg },
  sledge: { hardnessHV: 500, toughness01: 0.85, radiusM: 0.025, angleRad: 3, widthM: 0.05, massKg: THINGS.sledge!.massKg },
};

export type Tools = ToolsPort & Wearing;

/** `headOff`: the head has come off its handle in the hands. */
export function createTools(host: AreaHost, headOff: (id: ItemId) => void): Tools {
  // Not taken from the host's parts yet: the ports are there from the first update on.
  const { items } = host;
  const edges = new WeakMap<object, ToolEdge>();

  const edgeOf = (item: Readonly<Item>): ToolEdge | null => {
    if (item.kind === 'thing') return THINGS[item.thing]?.edge ?? FACES[item.thing] ?? null;
    if (item.kind !== 'piece' && item.kind !== 'part') return null;
    const read = item.kind === 'piece' ? reading(item, host.clock.atH) : null;
    const kept = edges.get(read ?? item);
    if (kept) return kept;
    const edge = item.kind === 'part' ? partEdge(item.quality, items.massKg(item) / item.count) : edgeAt(read!, workingEnd(read!), items.massKg(item));
    edges.set(read ?? item, edge);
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
    ...createWearing(host, headOff),
  };
}
