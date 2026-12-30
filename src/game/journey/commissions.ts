/** The four commissions (docs/06 §3): who writes, when a parcel comes, and what they say of what they got. */
import type { NewItem } from '../../contracts/item';
import type { Drawing, Known } from './known';
import type { Outcome } from './trials';

export const COMMISSIONS = ['alden', 'mara', 'miller', 'corin'] as const;
export type CommissionId = (typeof COMMISSIONS)[number];

type Gift = NewItem extends infer I ? (I extends NewItem ? Omit<I, 'where'> : never) : never;

export interface Commission {
  who: string;
  /** What they want, as a prompt can say it. */
  wants: string;
  /** Names a piece for this may have (`nameFor`), so that the right one of several trials is offered. */
  names: readonly string[];
  broken: string;
  letter: readonly string[];
  drawing: Drawing;
  /** What can be seen in the broken tool once it is in the hand. Never the cause. */
  seen: string;
  answers: Partial<Record<Outcome, string>>;
  gifts: readonly Gift[];
  /** What the owner adds for the ledger when it is done. */
  page: string;
}

const seasonedAsh: Gift = { kind: 'timber', wood: 'ash', form: 'billet', lengthM: 0.9, widthM: 0.06, thicknessM: 0.06, moisture01: 0.12 };

export const COMMISSION: Readonly<Record<CommissionId, Commission>> = {
  alden: {
    who: 'Alden', wants: 'a splitting wedge', names: ['Wedge', 'Gad'], broken: "Alden's wedge", drawing: 'wedge',
    letter: [
      'I cut stone at the south quarry. The old smith made my wedges and I have one of them left, or had.',
      'Tuesday was cold. I set it in a good line, struck it as I always do, and half of it stayed in the rock. The iron came from the bog, he said, as it always had.',
      'Make me one that takes a full blow on a cold morning. I will leave a block at your gate to try it on.',
      'Alden',
    ],
    seen: 'The break is flat and bright, and coarse, like broken sugar. It did not bend first.',
    answers: {
      held: 'It went in and it came out, and it took one from me besides. I will take it.',
      heldButSpread: 'It works. The head is spreading. I will dress it as I go.',
      snapped: 'It broke, the same as the last. Flat across.',
      bent: 'It bent over. It wants more iron in the body, or harder iron.',
      blunt: 'It would not go in. It wants to be thin at one end and to thicken evenly.',
      headBroke: 'A piece flew off the head and past my ear. The end that is struck has to be soft, and this one breaks.',
    },
    gifts: [{ kind: 'part', part: 'feather', count: 6, quality: { hardnessHV: 190, toughness01: 0.95, fit01: 0.95, c: 0.15, s: 0.01, p: 0.03, slag: 1.5 } }],
    page: 'The feathers are my father\'s. If it was my drift I would go on from the old face about three metres, and up with the beds. The wall is stained there.',
  },
  mara: {
    who: 'Mara', wants: 'a pruning hook', names: ['Pruning hook', 'Knife'], broken: "Mara's hook", drawing: 'hook',
    letter: [
      'I grow herbs above the mill, and I have an ash hedge to keep back.',
      'This hook takes one branch well enough. By the third the edge has folded over like a leaf and I am tearing at the bark. I have ground it so often that it is half gone.',
      'I need one that is still sharp at the end of the hedge.',
      'Mara',
    ],
    seen: 'The edge is rolled over along its length. A file bites into it easily, right to the point.',
    answers: {
      held: 'I did the whole hedge and shaved a stick with it after.',
      edgeRolled: 'It cut two and then it bruised. The edge has folded, like the old one.',
      edgeChipped: 'A piece as long as my thumbnail broke out of the edge. It was sharp until then.',
      noHook: 'It is sharp, but it does not curve toward its edge. The branch slides off the end.',
    },
    gifts: [seasonedAsh, seasonedAsh, seasonedAsh],
    page: 'The ash has been under my roof for three years. Split it, never saw it, and keep the bark side out.',
  },
  miller: {
    who: 'The miller', wants: 'a hinge for the sluice gate', names: ['Strap hinge', 'Bracket', 'Strap'], broken: "The miller's hinge", drawing: 'hinge',
    letter: [
      'My sluice gate hangs by one hinge and a rope. The other never got as far as the gate.',
      'I tried to make it myself from a bar the old smith left with me. It was going well. Then at the bend it came apart, hot as it was, with edges like torn bread.',
      'An eye for the pin at one end and a hook at the other. The gate is as heavy as I am, and the stream slams it.',
      'The miller',
    ],
    seen: 'It is torn half through at the bend, ragged and dark right into the tear. The straight part looks sound.',
    answers: {
      held: 'The gate is up, and the rope is back on the boat.',
      noPin: 'I cannot hang a gate on that. It wants an eye for the pin, and a hook.',
      opened: 'The bend opened as soon as the gate leaned on it. There is not enough iron there, or it is too soft.',
      tore: 'It tore at the bend with the gate on it. There was a crack there before I hung it.',
    },
    gifts: [{ kind: 'heap', stuff: 'firebrick', massKg: 60 }],
    page: 'The bricks are out of the old bread oven. They have had forty years of fire and will not mind yours.',
  },
  corin: {
    who: 'Corin', wants: 'a flat spring', names: ['Flat spring', 'Strap', 'Knife'], broken: "Corin's spring", drawing: 'spring',
    letter: [
      'I repair clocks. This one belongs to the church and has not struck since the spring failed.',
      'It opened along its length, in leaves. I bound it with wire, and then it bent and stayed bent.',
      'I need it flat, even and a little springier than you think. It must bend by a third of a right angle and come back straight.',
      'Corin',
    ],
    seen: 'It has opened into leaves, and there is something dark and glassy between them. What is left bends in the fingers and stays.',
    answers: {
      held: 'It has struck every hour since, and at night I am sorry I asked.',
      tookSet: 'It did not come back straight. It is too soft, or too thick for its length.',
      splitAlong: 'It opened in leaves, as the old one did.',
      springSnapped: 'It snapped like glass. It is too hard, or too thick for its length.',
    },
    gifts: [{ kind: 'thing', thing: 'graver' }, { kind: 'thing', thing: 'touchmarkBlank' }],
    page: 'A graver and a blank. People should know whose work they are holding.',
  },
};

export interface CommissionState {
  id: CommissionId;
  /** `come`: the parcel lies at the gate. `open`: its letter was read. */
  stage: 'waiting' | 'come' | 'open' | 'done';
  /** The morning it came (`morningsAt`). */
  came?: number;
  /** The broken tool, while it exists. */
  parcel?: number;
  /** The player has had the broken tool in their hands. */
  looked?: boolean;
  /** What came of each trial, in order. */
  tries: Outcome[];
}

export const startCommissions = (): CommissionState[] => COMMISSIONS.map((id) => ({ id, stage: 'waiting', tries: [] }));

/** Mornings between two parcels at least. */
const APART = 2;

/** What each waits for besides the one before it: a sign that the player has met what it is about. */
const ABOUT: Readonly<Record<CommissionId, (seen: Known['seen']) => boolean>> = {
  alden: (seen) => (seen.smelted ?? 0) > 0,
  mara: (seen) => (seen.split ?? 0) > 0,
  miller: (seen) => (seen.folded ?? 0) > 0 || (seen.built ?? 0) > 3,
  corin: (seen) => (seen.steeled ?? 0) > 0,
};

/**
 * Whose parcel comes this morning, or null. One at a time and in order. A finished commission always brings the next, so
 * nothing the player leaves out can hold them back.
 */
export function comesOn(morning: number, list: readonly CommissionState[], seen: Known['seen']): CommissionId | null {
  const at = list.findIndex((one) => one.stage === 'waiting');
  if (at < 0) return null;
  const next = list[at]!, before = list[at - 1];
  if (before && morning < (before.came ?? 0) + APART) return null;
  return ABOUT[next.id](seen) || before?.stage === 'done' ? next.id : null;
}

/** The open commission a piece of this name is meant for; failing that, the oldest open one. */
export function meantFor(name: string, list: readonly CommissionState[]): CommissionId | null {
  const open = list.filter((one) => one.stage === 'open');
  return (open.find((one) => COMMISSION[one.id].names.includes(name)) ?? open[0])?.id ?? null;
}
