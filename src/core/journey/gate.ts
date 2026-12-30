/** The gate (docs/06 §3): parcels that come, and the stand beside it where the player's piece is tried. */
import type { NewItem, PartItem, PieceItem } from '../../contracts/item';
import { COMMISSION, comesOn, meantFor, type CommissionId } from '../../game/journey/commissions';
import { hingeTrial, hookTrial, passes, springTrial, type Beat, type Outcome, type Trial } from '../../game/journey/trials';
import { struckBody, struckPart } from '../../game/tools/struck';
import { createRockCore } from '../../rock';
import { LAID, type JourneyProps } from '../../world/journey';
import type { Activity, AreaHost, Fixture } from '../areas/area';
import { eyeOf } from '../areas/pieceLook';
import { pageOf } from './ledger';
import { BROKEN, oldPiece, reading } from './pieces';
import { play } from './sounds';
import type { JourneyState } from './state';
import { strokeActivity } from './strokes';
import type { Tools } from './tools';
import { wedgeTrial } from './wedgeTrial';

/** Nearer than this, two things would lie on each other (m). */
const LAID_APART_M = 0.4;

export interface Gate {
  fixture: Fixture;
  /** A new morning. Says whether a parcel came. */
  morning(n: number): boolean;
  /** The player has a thing in the hands: is it one of the broken ones? */
  lookedAt(id: number): void;
  /** A piece came out of the forge changed: a broken one is then iron like any other. */
  reforged(id: number): void;
}

/** `read`: opens the ledger at the letters. */
export function createGate(host: AreaHost, props: JourneyProps, tools: Tools, state: JourneyState, read: () => void): Gate {
  const { items } = host;
  const come = () => state.commissions.find((one) => one.stage === 'come');
  const of = (id: CommissionId) => state.commissions.find((one) => one.id === id)!;
  props.parcel(come() !== undefined);

  /** What comes in lies in a row inside the gate, each where nothing lies yet. */
  const lay = (item: Omit<NewItem, 'where'>): number | undefined => {
    const lies = ({ x, z }: { x: number; z: number }) => items.all().some(({ where }) =>
      where.at === 'floor' && where.place === 'smithy' && Math.hypot(where.pose.x - x, where.pose.z - z) < LAID_APART_M);
    const { x, z } = LAID.find((spot) => !lies(spot)) ?? LAID[0]!;
    const put = items.add({ ...item, where: { at: 'floor', place: 'smithy', pose: { x, y: 0, z, yaw: 0 } } } as NewItem, 'gift');
    return put.ok ? put.id : undefined;
  };

  /** What the hands hold, if it can go on trial, and for whom. */
  const offered = (): { item: Readonly<PieceItem | PartItem>; id: CommissionId } | null => {
    const item = items.inHands();
    if (!item || (item.kind !== 'piece' && item.kind !== 'part')) return null;
    if (state.commissions.some((one) => one.parcel === item.id)) return null;
    // Nobody gives their own pick away by mistake, and a plain bar is not a piece of work.
    if (item.kind === 'piece' && (item.name === 'Pick' || item.name === undefined || item.name === 'Bar')) return null;
    if (item.kind === 'part') return item.part === 'wedge' && of('alden').stage === 'open' ? { item, id: 'alden' } : null;
    const id = meantFor(item.name!, state.commissions);
    return id && { item, id };
  };

  /** The owner has seen how it ended. */
  const conclude = (id: CommissionId, itemId: number, how: Outcome) => {
    const { who, answers, gifts } = COMMISSION[id];
    const commission = of(id);
    commission.tries.push(how);
    const item = items.get(itemId);
    if (item?.kind === 'piece') items.change(itemId, { record: { ...item.record, uses: { ...item.record.uses, trial: (item.record.uses.trial ?? 0) + 1 } } });
    host.say(`${who}: “${answers[how] ?? ''}”`);
    if (!passes(how)) return;
    commission.stage = 'done';
    const given = items.get(itemId);
    if (given?.kind === 'piece') {
      const made = state.made.find((one) => one.id === itemId);
      if (made) made.gone = { to: who, ...pageOf(host, given) };
      items.remove(itemId, 'commission');
    } else if (given?.kind === 'part') {
      if (given.count > 1) items.change(itemId, { count: given.count - 1 }, 'commission');
      else items.remove(itemId, 'commission');
    }
    for (const gift of gifts) lay(gift);
    play(host.audio(), 'done');
  };

  const trialOf = (id: CommissionId, item: Readonly<PieceItem | PartItem>): Trial => {
    if (id === 'alden' || item.kind === 'part') {
      return wedgeTrial(createRockCore, tools.edgeOf(item)!, item.kind === 'part' ? struckPart(item.quality) : struckBody(reading(item, host.clock.atH)));
    }
    return { mara: hookTrial, miller: hingeTrial, corin: springTrial }[id](reading(item, host.clock.atH));
  };

  const begin = (id: CommissionId, itemId: number) => {
    // It is tried as it is, with the last blows it struck in the hill.
    tools.settle(itemId);
    const trial = trialOf(id, items.get(itemId) as Readonly<PieceItem | PartItem>);
    const stand = props.stand(id)!;
    stand.over(false);
    stand.pose(0, 0);
    let beat: Beat | null = null;
    /** What is drawn follows what happened, a little behind it. */
    let shown = 0;
    const activity: Activity = strokeActivity(host, {
      id: 'trial', view: props.standCamera,
      prompt: () => (beat?.end ? 'E — step back' : `${trial.prompt()}   ·   E — take it back`),
      stroke(power01) {
        if (beat?.end) return host.end();
        beat = trial.act(power01);
        play(host.audio(), beat.sound);
        // The piece has it from here on, whether the player sees the trial through or takes the piece back.
        if (beat.wear) tools.wear(itemId, beat.wear);
        if (beat.end?.damage) tools.damage(itemId, beat.end.damage);
        if (beat.text) host.say(beat.text);
        if (beat.gaveWay || beat.end) stand.over(beat.gaveWay || passes(beat.end!.how));
      },
      use: () => host.end(),
      pose(look, windup01, { dtS }) {
        shown += ((beat?.moved ?? 0) - shown) * (1 - Math.exp(-dtS * 9));
        stand.pose(shown, windup01);
        if (!look) return;
        if (look.parent !== stand.holds) stand.holds.add(look);
        look.visible = true;
        const eyeX = stand.pinX === undefined ? null : eyeOf(look);
        // On the pin with its eye, whichever end that is in.
        look.position.set(eyeX === null ? 0 : stand.pinX! + Math.abs(eyeX), 0, 0);
        look.rotation.set(0, eyeX !== null && eyeX > 0 ? Math.PI : 0, 0);
      },
      paused: () => tools.settle(itemId),
      ended() {
        props.stand(null);
        tools.settle(itemId);
        if (beat?.end) conclude(id, itemId, beat.end.how);
      },
    });
    if (!host.begin(activity)) props.stand(null);
  };

  return {
    fixture: {
      id: 'gate', place: 'smithy', object: props.gate, reachM: 2.4,
      prompt() {
        const waiting = come();
        if (waiting) return `E — open the parcel from ${COMMISSION[waiting.id].who.replace(/^The /, 'the ')}`;
        const offer = offered();
        if (offer) return `E — try it as ${COMMISSION[offer.id].wants}`;
        // Full hands lay down what they hold, here as anywhere.
        return items.inHands() || host.forge.live()?.location === 'held' ? null : 'Letters and parcels come here   ·   none today';
      },
      use() {
        const waiting = come();
        if (waiting) {
          waiting.stage = 'open';
          props.parcel(come() !== undefined);
          const { broken } = COMMISSION[waiting.id];
          const parcel = lay(oldPiece({ name: broken, ...BROKEN[waiting.id]() }, host.clock.atH, { at: 'hands' }));
          if (parcel !== undefined) waiting.parcel = parcel;
          return read();
        }
        const offer = offered();
        if (offer) begin(offer.id, offer.item.id);
      },
    },
    morning(n) {
      const id = comesOn(n, state.commissions, state.known.seen);
      if (!id) return false;
      Object.assign(of(id), { stage: 'come', came: n });
      props.parcel(true);
      return true;
    },
    lookedAt(id) {
      const one = state.commissions.find(({ parcel }) => parcel === id);
      if (!one || one.looked) return;
      one.looked = true;
      host.say(COMMISSION[one.id].seen);
    },
    reforged(id) {
      for (const one of state.commissions) if (one.parcel === id) delete one.parcel;
    },
  };
}
