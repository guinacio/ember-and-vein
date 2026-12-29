/**
 * What use does to a tool (docs/05 §6.4), written into the item itself. A blow that shows is written at once. What nobody
 * could see is gathered first: every change of an item draws it anew and asks for a save, and a pick strikes once a second.
 */
import type { HeapItem, ItemId, ItemStore, NewItem, PartItem, PieceItem } from '../../contracts/item';
import type { ToolWear } from '../../contracts/tool';
import { damageIsReal } from '../../game/settings';
import { NO_WEAR, type Damage } from '../../game/journey/trials';
import { otherEnd, workingEnd } from '../../game/tools/edge';
import { loosened, looseWords } from '../../game/tools/handle';
import { within } from '../../game/tools/reading';
import { addWear, bentShape, BROKE_WORDS, endState, openedShape, wearWords, wornPart, wornShape } from '../../game/tools/wear';
import type { AreaHost, ToolsPort } from '../areas/area';
import { broken, reading } from './pieces';

/** What breaks off with an edge or a head (m). */
const CHIP_OFF_M = 0.006;
/** Wear that shows nothing yet is written this long after it began (s): as often as the game saves by itself. */
const WRITE_AFTER_S = 10;

export interface Wearing extends Pick<ToolsPort, 'wear'> {
  /** Writes what a trial did into the piece. */
  damage(id: ItemId, what: Damage): void;
  /** Writes what has been gathered, for one tool or for all: before it is read, and when the player leaves. */
  settle(id?: ItemId): void;
  /** Every frame. */
  tick(timeS: number): void;
}

/** What a tool has suffered since its item was last written. */
interface Suffered {
  wear: ToolWear;
  blows: number;
  sinceS: number;
  moved: boolean;
}
type Tool = Readonly<PieceItem | PartItem>;

/** `headOff`: the head has come off its handle in the hands. */
export function createWearing(host: AreaHost, headOff: (id: ItemId) => void): Wearing {
  const items: ItemStore = host.items;
  const suffered = new Map<ItemId, Suffered>();
  let nowS = 0;
  /** Else a break is only said (docs/06 §7). Iron still dulls and bends. */
  const breaks = () => damageIsReal(host.settings(), 'journey');
  const toolOf = (id: ItemId): Tool | null => {
    const item = items.get(id);
    return item?.kind === 'piece' || item?.kind === 'part' ? item : null;
  };
  items.subscribe(({ type, item }) => {
    const one = type === 'moved' && suffered.get(item.id);
    if (one) one.moved = true;
  });

  // ---- wear, little by little

  /** The tool with all it has suffered: what there is to write, and what there is to say. */
  const outcome = (tool: Tool, { wear, blows }: Suffered) => {
    if (tool.kind === 'part') {
      const quality = wornPart(tool.quality, wear);
      return { change: quality === tool.quality ? null : { quality }, words: null, loose: null };
    }
    const end = workingEnd(reading(tool, host.clock.atH));
    const { piece, handle: was } = tool;
    const shape = wornShape(piece.shape, end, wear);
    let handle = was;
    if (was?.kind === 'eye') for (let i = 0; i < blows; i++) handle = loosened(handle!);
    return {
      change: shape === piece.shape && handle === was ? null
        : { ...(shape === piece.shape ? {} : { piece: { ...piece, shape } }), ...(handle && handle !== was ? { handle } : {}) },
      words: shape === piece.shape ? null : wearWords(endState(piece.shape, end), endState(shape, end), wear),
      loose: was && handle ? looseWords(was.loose01, handle.loose01) : null,
    };
  };

  const write = (id: ItemId) => {
    const one = suffered.get(id), tool = toolOf(id);
    suffered.delete(id);
    // In the forge the piece is the forge's to write.
    if (!one || !tool || tool.where.at === 'live') return;
    const { change, words, loose } = outcome(tool, one);
    if (!change) return;
    items.change(id, change, 'lost');
    if (words) {
      host.say(words.text, `wear:${words.how}`);
      host.happen({ type: 'toolFailed', tool: id, how: words.how });
    }
    if (loose) host.say(loose, 'loose');
    const now = items.get(id);
    if (now?.kind === 'piece' && now.handle && now.handle.loose01 >= 1) {
      host.happen({ type: 'toolFailed', tool: id, how: 'cameLoose' });
      headOff(id);
    }
  };
  const settle = (id?: ItemId) => {
    for (const one of id === undefined ? [...suffered.keys()] : [id]) write(one);
  };

  const gather = (id: ItemId, wear: ToolWear) => {
    const tool = toolOf(id);
    if (!tool) return;
    const before = suffered.get(id) ?? { wear: NO_WEAR, blows: 0, sinceS: nowS, moved: false };
    const one = { ...before, wear: addWear(before.wear, wear), blows: before.blows + 1 };
    suffered.set(id, one);
    const { words, loose } = outcome(tool, one);
    if (words || loose) write(id);
  };

  // ---- breaks

  /** What came off lies at the player's feet. */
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
  const breakTool = (tool: Tool, wear: ToolWear) => {
    const { id } = tool;
    if (tool.kind === 'part') {
      // One of the set is gone. Its iron is still iron.
      const each = items.massKg(tool) / tool.count;
      const { c, s, p, slag } = tool.quality;
      const less = tool.count > 1 ? items.change(id, { count: tool.count - 1 }, 'forge') : items.remove(id, 'forge');
      if (less.ok) drop({ kind: 'heap', stuff: 'scrap', massKg: each, iron: { c, s, p, slag } });
      return;
    }
    const read = reading(tool, host.clock.atH), end = workingEnd(read), { length } = read.stations;
    if (wear.broke === 'edge') return patch(tool, wornShape(tool.piece.shape, end, { ...wear, chipM: CHIP_OFF_M }));
    const off = wear.broke === 'head' ? within(read, otherEnd(end), CHIP_OFF_M).length : Math.round(length / 2);
    breakAt(tool, end === 'tip' ? off : length - off);
  };

  return {
    wear(id, wear) {
      if (!toolOf(id)) return;
      if (!wear.broke) return gather(id, wear);
      settle(id);
      const tool = toolOf(id);
      if (!tool) return;
      if (breaks()) breakTool(tool, wear);
      host.say(tool.kind === 'part' ? 'One of the wedges has broken.' : BROKE_WORDS[wear.broke], 'wear:snapped');
      host.happen({ type: 'toolFailed', tool: id, how: 'snapped' });
      const { broke: _broke, ...rest } = wear;
      gather(id, breaks() ? NO_WEAR : rest);
    },
    damage(id, what) {
      settle(id);
      const item = toolOf(id);
      if (item?.kind !== 'piece') return;
      const { shape } = item.piece;
      if (what.type === 'bend') patch(item, bentShape(shape, what.station, what.rad));
      else if (what.type === 'open') patch(item, openedShape(shape, what.stations));
      else if (breaks() && (what.type === 'crack' || !breakAt(item, what.station))) crack(item, what.station);
    },
    settle,
    tick(timeS) {
      nowS = timeS;
      for (const [id, one] of suffered) if (one.moved || timeS >= one.sinceS + WRITE_AFTER_S) write(id);
    },
  };
}
