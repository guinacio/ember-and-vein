/** The Journey (track J, docs/06): the day, pieces as tools, the ledger, the letters and the four trials, and the end. */
import type { Happening, SavedPart } from '../../contracts/journey';
import type { Where } from '../../contracts/item';
import type { Handle } from '../../contracts/tool';
import { forge } from '../../forge';
import { untemperedRemark } from '../../game/anvilTools';
import { morningsAt, untilMorning } from '../../game/journey/clock';
import { notTheBlade } from '../../game/journey/ending';
import { noted } from '../../game/journey/known';
import { endHalfM } from '../../game/tools/wear';
import { createLedgerBook } from '../../ui/ledger';
import { createJourneyProps, STANDING } from '../../world/journey';
import { thingLook } from '../../world/journey/things';
import type { AreaHost, Fixture, JourneyArea } from '../areas/area';
import { createGate } from './gate';
import { asTimber, bareHead, HANDLE_LIES, handleBlock } from './handles';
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
/** Whoever has put the pick together again and does not go digging hears where (s of play). */
const DIG_AFTER_S = 6;
/** Where the handle lies is read before the next words come (s). */
const READS_S = 5;
/**
 * Drawn out to this, half the thickness at its end, the pick has a point again (m). The rolled-over stub had 5.7 mm. A hammer
 * that stays where it was aimed gets no further than 3.3 mm, because the end grows on past it. A blow after a quarter turn
 * brings it back over 4 mm; past `BLUNT_M` it is a stub again.
 */
const POINT_M = 0.0035, BLUNT_M = 0.005;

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
    if (host.forge.atWork()) {
      host.say('Step back from the work first.');
      return false;
    }
    if (at) ledger.openAt(at);
    return host.begin(ledger);
  };

  /** The head is off its handle, which is then a thing by itself. */
  const strip = (id: number, handle: Handle, pose: Extract<Where, { at: 'floor' }>['pose']) => {
    items.change(id, { handle: undefined }, 'build');
    items.add({ ...asTimber(handle), where: { at: 'floor', place: host.place(), pose } }, 'build');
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
    handleBlock(host, props, tools, () => naming.settle(gate.reforged)),
    gate.fixture,
  ];
  const bare = bareHead(host);

  // ---- what happens to pieces
  const naming = createNaming(host, state);
  /** Pieces hung on the pegs, to be judged once they have their names: the forge writes what a piece is after it has moved. */
  const hungUp = new Set<number>();
  items.subscribe(({ type, item }) => {
    if (type !== 'moved') return;
    if (item.where.at === 'hands') gate.lookedAt(item.id);
    if (item.kind !== 'piece') return;
    if (item.where.at === 'live' && item.handle?.kind === 'eye') {
      strip(item.id, item.handle, HANDLE_LIES);
      host.say('The head slips off its handle, which waits on the chopping block, under the window.');
      readsS = READS_S;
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

  /** The pick on the anvil: whether it still wants a point, how long it was when it was laid down, and whether that has been spoken of. Null: it does not lie there. */
  let point: { stub: boolean; laidM: number; spoken: boolean } | null = null;
  /** The pick that has its point, on the anvil or off it, until it is blunt again. */
  let pointed: number | null = null;
  /** Where the handle went is still being read (s). */
  let readsS = 0;
  /** How thick its end was when that was last said (mm). */
  let toldMm = 0;
  /** Says when the old pick has a point again, or is taken off without one: nobody can see from its outline how thin is thin enough. */
  const watchPoint = () => {
    const live = host.forge.live(), item = live ? items.get(live.id) : null;
    if (item?.kind !== 'piece' || item.name !== 'Pick') return void (point = null);
    const { shape } = live!.piece;
    const endM = Math.min(endHalfM(shape, 'tip'), endHalfM(shape, 'tang')), lengthM = forge.lengthM(shape), endMm = Math.ceil(2000 * endM);
    if (live!.location !== 'anvil') {
      // Every blow draws it out a little.
      if (point?.stub && lengthM !== point.laidM) {
        host.say(`Not a point yet: its end is ${endMm} mm thick. At ${2000 * POINT_M} it bites.`);
        toldMm = endMm;
      }
      return void (point = null);
    }
    if (endM <= POINT_M) {
      if (point?.stub) host.say('That is a point again. Heat it once more, and put only its tip in the water: then it is a hard one.');
      pointed = item.id;
    } else if (endM > BLUNT_M) pointed = null;
    point = { laidM: lengthM, spoken: false, ...point, stub: pointed !== item.id };
    if (point.spoken || readsS > 0) return;
    point.spoken = true;
    if (point.stub && endMm !== toldMm) {
      host.say(`Its end is ${endMm} mm thick. Drawn out to ${2000 * POINT_M}, it is a point again.`);
      toldMm = endMm;
    }
  };

  return {
    id: 'journey',
    fixtures: () => fixtures,
    colliders: () => STANDING,
    tools,
    inHand: () => bare.with(),
    look: (item) => (item.kind === 'thing' ? thingLook(item.thing) : null),
    happened(what) {
      happened.push(what);
      if (happened.length > 50) happened.shift();
      const item = 'item' in what ? items.get(what.item) : undefined;
      state.known = noted(state.known, what, clock.atH, item?.kind === 'piece' ? item.piece.origin : undefined);
      const tool = what.type === 'toolFailed' && what.how === 'chipped' ? items.get(what.tool) : null;
      if (tool?.kind === 'piece' && tool.record.quenches.length > 0 && tool.record.temperedK === undefined) {
        const { id } = tool, first = tool.record.quenches.length;
        later = {
          inS: 1, text: untemperedRemark(tool.name ?? null),
          seen: () => { const now = items.get(id); return now?.kind !== 'piece' || now.record.quenches.length > first; },
        };
      }
      if (what.type === 'handled' && item?.kind === 'piece' && item.name === 'Pick' && item.record.blows > 0) {
        later = { inS: DIG_AFTER_S, text: 'Out by the stream the ground runs rusty. That is ore, and the pick is for it.', seen: () => (state.known.seen.dug ?? 0) > 0 };
      }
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
      readsS = Math.max(0, readsS - dtS);
      watchPoint();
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
