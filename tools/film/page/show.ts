/** What the test rig lacks for a film: the real HUD and sound, the film's clock, and every step's inputs written down. */
import { createAudioWith } from '../../../src/audio/engine';
import type { AudioApi } from '../../../src/contracts/presentation';
import { createHud } from '../../../src/ui';
import type { Hands, JourneyRig, Watched } from '../../../tests/helpers/journeyRig';

/** One step of the script: what the hands did. A part that is left out did nothing. */
export interface Rec {
  /** Playing, or on the title card. */
  a: 0 | 1;
  /** Keys pressed and held. */
  p?: string[]; h?: string[];
  /** Left button (held, pressed, released), right button (held, pressed), mouse (dx, dy, notches). */
  l?: number[]; r?: number[]; m?: number[];
  /** Where the script put the player, when it did. */
  s?: number[];
  /** How it all stood after the step, to prove that a replay is the same. */
  c: string;
}
export const state = {
  recs: [] as Rec[], recording: true,
  onStep: null as null | (() => void),
  audioContext: null as null | (() => OfflineAudioContext),
  api: null as null | AudioApi,
};

type Player = JourneyRig['player'];
const poseOf = ({ x, y, z, yaw, pitch }: Player) => [x, y, z, yaw, pitch];
/** Where the last step left the player. */
let ended: number[] | null = null;

export const sign = (rig: JourneyRig): string => {
  const { place, aimed, target, location, live, work } = rig.state();
  return [...poseOf(rig.player).map((v) => v.toFixed(3)), place, aimed, target, location, live, work].join('|');
};
function write({ pressed, held, left, right, mouse }: Hands, player: Player, active: boolean) {
  const now = poseOf(player), rec: Rec = { a: active ? 1 : 0, c: '' };
  if (pressed.size) rec.p = [...pressed];
  if (held.size) rec.h = [...held];
  if (left.held || left.pressed || left.released) rec.l = [left.held, left.pressed, left.released].map(Number);
  if (right.held || right.pressed) rec.r = [right.held, right.pressed].map(Number);
  if (mouse.dx || mouse.dy || mouse.notches) rec.m = [mouse.dx, mouse.dy, mouse.notches];
  if (!ended || now.some((v, i) => v !== ended![i])) rec.s = now;
  state.recs.push(rec);
}

/** Set by `index.html`: the film's time (ms), and what has waited long enough by it. */
const page = window as unknown as { filmMs: number; runDue(): void };

export function watched(): Watched {
  const hud = createHud(document.querySelector<HTMLElement>('#hud')!);
  hud.setTitleVisible(false);
  state.api = createAudioWith({ createContext: () => state.audioContext!() as never });
  return {
    // 60 a second, as on a good screen.
    hud, audio: state.api, frames: 3,
    elapse(s) {
      page.filmMs += s * 1000;
      page.runDue();
    },
    before: ({ hands, player }, active) => {
      if (state.recording) write(hands, player, active);
    },
    after(rig) {
      if (state.recording) {
        state.recs.at(-1)!.c = sign(rig);
        ended = poseOf(rig.player);
      }
      state.onStep?.();
    },
  };
}
