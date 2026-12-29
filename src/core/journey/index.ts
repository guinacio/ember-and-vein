/** The Journey (track J, docs/06): the day, pieces as tools, the ledger, the letters and the four trials, and the end. */
import type { Happening, SavedPart } from '../../contracts/journey';
import type { Handle } from '../../contracts/tool';
import { fit } from '../../forge/patterns';
import { morningsAt, untilMorning, type RunningClock } from '../../game/journey/clock';
import { notTheBlade } from '../../game/journey/ending';
import { noted } from '../../game/journey/known';
import { BLADES, called, nameFor } from '../../game/tools/edge';
import { createLedgerBook } from '../../ui/ledger';
import { cooled, hottestK } from '../../game/items/cooling';
import { BLOCK, createJourneyProps, PEGS } from '../../world/journey';
import { thingLook } from '../../world/journey/things';
import type { AreaHost, Fixture, JourneyArea } from '../areas/area';
import { createGate } from './gate';
import { asPole, handleBlock } from './handles';
import { ledgerActivity } from './ledger';
import { compositionOf, reading } from './pieces';
import { play } from './sounds';
import { freshState, readState, saveState } from './state';
import { createTools } from './tools';

/** A word about the morning's post waits until the morning itself has been said (s). */
const POST_AFTER_S = 5;
/** A player who has not looked behind them by now is told of the letter (s of play). */
const LETTER_AFTER_S = 25;
const COOL_EVERY_S = 3;
/** Cooler than this (K), nothing shows. */
const GLOWS_K = 650;
/** Where a bar at the forge has the hands, whatever the runner thinks. */
const AT_WORK = ['anvil', 'vise', 'grindstone', 'held'];

export function createJourneyArea(host: AreaHost, saved?: SavedPart): JourneyArea {
  const state = saved ? readState(saved) : freshState();
  const { items } = host;
  const clock = host.clock as RunningClock;
  const props = createJourneyProps(host.scenes.smithy);
  props.letter.visible = !state.letterRead;

  const root = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('#hud');
  const ledger = ledgerActivity(host, () => state, root && createLedgerBook(root), () => play(host.audio(), 'page'), (on) => clock.hold(on));
  // Tab must not walk the focus out of the game.
  if (root) window.addEventListener('keydown', (event) => { if (event.code === 'Tab' && host.input.active()) event.preventDefault(); });
  /** The book was open a frame ago: the key that closed it is still down. */
  let wasOpen = false;
  /** Says why when it cannot, and whether it did. */
  const openLedger = (at?: 'letters'): boolean => {
    if (AT_WORK.includes(host.forge.live()?.location ?? '')) {
      host.say('Your hands are full. Put the bar down first.');
      return false;
    }
    if (at) ledger.openAt(at);
    return host.begin(ledger);
  };

  /** The head is off its handle, which is then a stick like any other. */
  const strip = (id: number, handle: Handle, at: { x: number; y: number; z: number; yaw: number }) => {
    items.change(id, { handle: undefined }, 'build');
    items.add({ ...asPole(handle), where: { at: 'floor', place: host.place(), pose: at } }, 'build');
  };
  const tools = createTools(host, (id) => {
    const item = items.get(id);
    const { x, y, z, yaw } = host.player;
    if (item?.kind === 'piece' && item.handle) strip(id, item.handle, { x, y, z, yaw });
  });
  const gate = createGate(host, props, tools, state, () => void openLedger('letters'));

  // ---- the pegs over the hearth
  /** The workshop's own pegs, once it has them. */
  const ownPegs = () => host.provides().holders.some(({ takes }) => takes.length === 1 && takes[0] === 'blade');
  const blade = () => {
    const item = items.inHands();
    return item?.kind === 'piece' && BLADES.includes(item.name ?? '') ? item : null;
  };
  const hung = (id: number) => {
    const item = items.get(id);
    if (item?.kind !== 'piece' || state.endedAtH !== null) return;
    const why = notTheBlade(item.name, item.piece.origin, compositionOf(item.piece), reading(item));
    if (why) return host.say(why);
    state.endedAtH = clock.atH;
    play(host.audio(), 'done');
    host.say('It hangs over the hearth.');
    openLedger('letters');
  };

  const fixtures: Fixture[] = [
    {
      id: 'cot', place: 'smithy', object: props.cot,
      prompt: () => 'E — rest until morning',
      use() {
        host.rest(untilMorning(clock));
        host.say(`Morning, day ${clock.day}.`);
      },
    },
    {
      id: 'letter', place: 'smithy', object: props.letter,
      prompt: () => (state.letterRead ? null : 'E — read the letter'),
      use() {
        // The book opens at it, so it has to be in there already. If the hands are too full, it stays on its nail.
        state.letterRead = true;
        state.letterRead = openLedger('letters');
        props.letter.visible = !state.letterRead;
      },
    },
    handleBlock(host, props, tools),
    gate.fixture,
    {
      id: 'pegs', place: 'smithy', object: props.pegs, reachM: 2.4,
      prompt: () => (blade() && !ownPegs() ? 'E — hang it on the pegs' : null),
      use() {
        const item = blade();
        if (!item) return;
        const done = items.move(item.id, { at: 'floor', place: 'smithy', pose: { x: PEGS.x, y: PEGS.y + 0.03, z: PEGS.z + 0.05, yaw: 0 } });
        if (done.ok) host.happen({ type: 'hung', item: item.id, holder: 'pegs' });
        else host.say(done.why);
      },
    },
  ];

  // ---- what happens to pieces
  /** Pieces that came out of the forge, to be named by what they have become. */
  const forged = new Set<number>();
  /** Pieces hung on the pegs, to be judged once they have their names: the forge writes what a piece is after it has moved. */
  const hungUp = new Set<number>();
  items.subscribe(({ type, item, from }) => {
    if (type !== 'moved') return;
    if (from?.at === 'live') forged.add(item.id);
    if (item.where.at === 'hands') gate.lookedAt(item.id);
    if (item.kind !== 'piece') return;
    if (item.where.at === 'live' && item.handle?.kind === 'eye') {
      strip(item.id, item.handle, { x: BLOCK.x + 0.55, y: 0, z: BLOCK.z, yaw: Math.PI / 2 });
      host.say('The head slips off its handle, which stays by the block.');
    }
    if (item.where.at === 'holder' && host.holder(item.where.holder)?.takes.join() === 'blade') hungUp.add(item.id);
  });
  const nameForged = () => {
    for (const id of forged) {
      const item = items.get(id);
      if (item?.kind !== 'piece' || item.where.at === 'live') continue;
      const { guide, status } = item.piece;
      if (!status.worked) continue;
      gate.reforged(id);
      const name = called(nameFor(reading(item), item.name), guide, guide ? fit(item.piece.shape, guide) : 0);
      if (name !== item.name) items.change(id, { name });
      const made = state.made.find((one) => one.id === id);
      if (name === 'Bar') {
        if (made) state.made.splice(state.made.indexOf(made), 1);
      } else if (made?.name !== name) {
        const nth = 1 + Math.max(0, ...state.made.filter((one) => one.name === name).map((one) => one.nth));
        if (made) Object.assign(made, { name, nth });
        else state.made.push({ id, name, nth });
      }
    }
    forged.clear();
  };
  const burnHandle = () => {
    const live = host.forge.live();
    const item = live?.location === 'hearth' ? items.get(live.id) : null;
    if (item?.kind !== 'piece' || !item.handle) return;
    items.change(item.id, { handle: undefined }, 'fire');
    host.say('The handle chars and falls away.');
  };

  /**
   * A piece that lies about is drawn as hot as its record says, and the record is only brought up to the clock when it goes
   * back to the forge. Until then it would glow for ever, so it is brought up to the clock while it can be seen to be warm.
   */
  let cooledAtS = 0;
  const coolLying = (timeS: number) => {
    if (timeS < cooledAtS + COOL_EVERY_S) return;
    cooledAtS = timeS;
    for (const item of items.all()) {
      if (item.kind === 'piece' && item.where.at !== 'live' && clock.atH > item.rest.atH && hottestK(item.rest) > GLOWS_K) items.change(item.id, { rest: cooled(item.rest, clock.atH) });
    }
  };

  const happened: Happening[] = [];
  /** Something to say a little later, unless it has been seen to by then. */
  let later: { atS: number; text: string; seen?: () => boolean } | null = {
    atS: LETTER_AFTER_S, text: 'Somebody has nailed a letter to the wall by the door.', seen: () => state.letterRead,
  };

  return {
    id: 'journey',
    fixtures: () => fixtures,
    colliders: () => props.colliders,
    tools,
    look: (item) => (item.kind === 'thing' ? thingLook(item.thing) : null),
    happened(what) {
      happened.push(what);
      if (happened.length > 50) happened.shift();
      const item = 'item' in what ? items.get(what.item) : undefined;
      state.known = noted(state.known, what, clock.atH, item?.kind === 'piece' ? item.piece.origin : undefined);
      if (what.type === 'split') {
        for (const id of what.tools) {
          const tool = items.get(id);
          if (tool?.kind === 'piece') items.change(id, { record: { ...tool.record, uses: { ...tool.record.uses, split: (tool.record.uses.split ?? 0) + 1 } } });
        }
      }
      if (what.type === 'hung') hungUp.add(what.item);
    },
    update({ active, timeS }) {
      if (active) tools.tick(timeS);
      else tools.settle();
      if (forged.size) nameForged();
      for (const id of hungUp) hung(id);
      hungUp.clear();
      if (!active) return;
      burnHandle();
      coolLying(timeS);
      if (host.input.pressed('Tab') && !wasOpen) openLedger();
      wasOpen = ledger.shown() !== null;
      const morning = morningsAt(clock.atH);
      if (morning > state.morning) {
        state.morning = morning;
        if (gate.morning(morning)) later = { atS: timeS + POST_AFTER_S, text: 'There is a parcel at the gate.' };
      }
      if (later && timeS >= later.atS) {
        if (!later.seen?.()) host.say(later.text);
        later = null;
      }
    },
    save: () => saveState(state),
    debugState: () => ({
      happened: happened.map((what) => what.type), ledger: ledger.shown(),
      notes: state.known.notes.map((one) => one.key), commissions: Object.fromEntries(state.commissions.map(({ id, stage, tries }) => [id, { stage, tries }])),
      ended: state.endedAtH !== null,
    }),
  };
}
