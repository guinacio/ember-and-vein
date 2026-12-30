/** Turns what a place can do into the words a player needs now, and remembers what they have learnt (`game/lessons.ts`). */
import type { GameMode, Press, Prompt } from '../contracts/presentation';
import { NOTHING_LEARNT, practised, told, type Learnt } from '../game/lessons';
import type { Input } from './input';

export const learntKey = (mode: GameMode) => `ev-learnt-${mode}`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;
type Hands = Pick<Input, 'pressed' | 'leftPressed' | 'rightPressed' | 'wheelDelta'>;

export interface Teacher {
  /** The words of a prompt for this player. The last one of a frame is what the next frame's keys are held against. */
  words(prompt: Prompt): string | null;
  /** Before the frame's rules read the input. */
  practise(dtS: number): void;
}

function read(storage: Store | undefined, key: string): Learnt['uses'] {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(key) ?? '{}');
    return Object.fromEntries(Object.entries(raw ?? {}).filter((one): one is [string, number] => Number.isFinite(one[1])));
  } catch {
    // Blocked, or not ours: they are taught again.
    return {};
  }
}

/** Each game teaches for itself, and one that starts fresh starts from nothing. */
export function createTeacher(input: Hands, { mode, fresh, storage }: { mode: GameMode; fresh: boolean; storage: Store | undefined }): Teacher {
  const key = learntKey(mode);
  let learnt: Learnt = fresh ? NOTHING_LEARNT : { ...NOTHING_LEARNT, uses: read(storage, key) };
  let said: Prompt = null;

  const used = (press: Press): boolean => press === 'left' ? input.leftPressed() : press === 'right' ? input.rightPressed()
    : press === 'wheel' ? input.wheelDelta() !== 0 : input.pressed(press);
  const keep = () => {
    try {
      storage?.setItem(key, JSON.stringify(learnt.uses));
    } catch {
      // Known for as long as the page is open.
    }
  };
  if (fresh) keep();

  return {
    words(prompt) {
      said = prompt;
      return told(prompt, learnt);
    },
    practise(dtS) {
      const { uses } = learnt;
      learnt = practised(said, learnt, used, dtS);
      if (learnt.uses !== uses) keep();
    },
  };
}
