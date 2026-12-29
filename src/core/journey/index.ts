/** The Journey (track J, docs/06): the day, pieces as tools, the ledger, the letters and the four trials, and the end. */
import type { Happening, SavedPart } from '../../contracts/journey';
import type { Handle } from '../../contracts/tool';
import { morningsAt, untilMorning } from '../../game/journey/clock';
import { notTheBlade } from '../../game/journey/ending';
import { noted } from '../../game/journey/known';
import { createLedgerBook } from '../../ui/ledger';
import { BLOCK, createJourneyProps, STANDING } from '../../world/journey';
import { thingLook } from '../../world/journey/things';
import type { AreaHost, Fixture, JourneyArea } from '../areas/area';
import { createGate } from './gate';
import { asPole, handleBlock } from './handles';
import { ledgerActivity } from './ledger';
import { createNaming } from './naming';
import { compositionOf, reading } from './pieces';
import { play } from './sounds';
import { freshState, readState, saveState } from './state';
import { createTools } from './tools';

/** A word about the morning's post waits until the morning itself has been said (s). */
const POST_AFTER_S = 5;
/** Whoever has not gone up to the hearth by now is told of the letter (s of play). */
const LETTER_AFTER_S = 15;
/** The fire has caught by now, and its first words have been read (s). */
const PICK_AFTER_S = 6;
/** Where a bar at the forge has the hands, whatever the runner thinks. */
const AT_WORK = ['anvil', 'vise', 'grindstone', 'held'];

export function createJourneyArea(host: AreaHost, saved?: SavedPart): JourneyArea {
  const state = saved ? readState(saved) : freshState();
  const { items, clock } = host;
  const props = createJourneyProps(host.scenes.smithy);
  props.letter.visible = !state.letterRead;

  const root = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('#hud');
  const ledger = ledgerActivity(host, () => state, root && createLedgerBook(root), () => play(host.audio(), 'page'));
  // Tab must not walk the focus out of the game.
  if (root) window.addEventListener('keydown', (event) => { if (event.code === 'Tab' && host.input.active()) event.preventDefault(); });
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

  /** On the pegs over the hearth, which are the workshop's (`core/building`). */
  const hung = (id: number) => {
    const item = items.get(id);
    if (item?.kind !== 'piece' || state.endedAtH !== null) return;
    const why = notTheBlade(item.name, item.piece.origin, compositionOf(item.piece), reading(item, clock.atH));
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
  ];

  // ---- what happens to pieces
  const naming = createNaming(host, state);
  /** Pieces hung on the pegs, to be judged once they have their names: the forge writes what a piece is after it has moved. */
  const hungUp = new Set<number>();
  items.subscribe(({ type, item }) => {
    if (type !== 'moved') return;
    if (item.where.at === 'hands') gate.lookedAt(item.id);
    if (item.kind !== 'piece') return;
    if (item.where.at === 'live' && item.handle?.kind === 'eye') {
      strip(item.id, item.handle, { x: BLOCK.x + 0.55, y: 0, z: BLOCK.z, yaw: Math.PI / 2 });
      host.say('The head slips off its handle, which stays by the block.');
    }
    if (item.where.at === 'holder' && host.holder(item.where.holder)?.takes.join() === 'blade') hungUp.add(item.id);
  });
  const burnHandle = () => {
    const live = host.forge.live();
    const item = live?.location === 'hearth' ? items.get(live.id) : null;
    if (item?.kind !== 'piece' || !item.handle) return;
    items.change(item.id, { handle: undefined }, 'fire');
    host.say('The handle chars and falls away.');
  };

  const happened: Happening[] = [];
  /** Something to say after so many more seconds of play in the smithy, unless it has been seen to by then. */
  let later: { inS: number; text: string; seen?: () => boolean } | null = {
    inS: LETTER_AFTER_S, text: 'There is a letter nailed to the hearth.', seen: () => state.letterRead,
  };

  /** What the first fire is for. Said at each lighting, and after a reload, until the pick has been under the hammer. */
  let lit = false;
  const firstFire = () => {
    const was = lit;
    lit = host.forge.fire().lit;
    const dull = () => items.all().some((item) => item.kind === 'piece' && item.name === 'Pick' && item.record.blows === 0);
    if (lit && !was && dull()) later = { inS: PICK_AFTER_S, text: 'That is fire enough for the pick. Its point is rolled over.', seen: () => !dull() };
  };

  return {
    id: 'journey',
    fixtures: () => fixtures,
    colliders: () => STANDING,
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
    },
    update({ active, dtS, timeS }) {
      if (active) tools.tick(timeS);
      else tools.settle();
      naming.settle(gate.reforged);
      for (const id of hungUp) hung(id);
      hungUp.clear();
      if (!active) return;
      burnHandle();
      firstFire();
      if (host.input.pressed('Tab')) openLedger();
      const morning = morningsAt(clock.atH);
      if (morning > state.morning) {
        state.morning = morning;
        if (gate.morning(morning)) later = { inS: POST_AFTER_S, text: 'There is a parcel at the gate.' };
      }
      // All of it is about the smithy and its yard, and waits for whoever is in the hill.
      if (later && host.place() === 'smithy' && (later.inS -= dtS) <= 0) {
        if (!later.seen?.()) host.say(later.text);
        later = null;
      }
    },
    reading: () => ledger.shown() !== null,
    save() {
      tools.settle();
      return saveState(state);
    },
    debugState: () => ({
      happened: happened.map((what) => what.type), ledger: ledger.shown(),
      notes: state.known.notes.map((one) => one.key), commissions: Object.fromEntries(state.commissions.map(({ id, stage, tries }) => [id, { stage, tries }])),
      ended: state.endedAtH !== null,
    }),
  };
}
