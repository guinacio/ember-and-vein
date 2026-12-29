/** The worker's side of the smelting core, without the worker, as `rock/serve.ts` is for the rock. */
import { createSmeltCore } from './index';
import { SMELT, type SmeltCommand, type SmeltCore, type SmeltEvent, type SmeltSnapshot, type SmeltState } from './types';

export type SmeltRequest =
  | { type: 'start'; saved?: SmeltState }
  | { type: 'command'; command: SmeltCommand }
  /** Asleep, it does what it is told but nothing burns on. */
  | { type: 'awake'; on: boolean };

export type SmeltReply =
  | { type: 'tick'; snapshot: SmeltSnapshot; events: SmeltEvent[] }
  /** The core threw, or its worker is gone. What it held must not be saved over. */
  | { type: 'failed'; why: string };

/** Most steps run for one stretch of time; beyond this, it is dropped rather than caught up with. */
const MAX_STEPS = 10;

export function serveSmelt(send: (reply: SmeltReply) => void) {
  let core: SmeltCore | null = null;
  let awake = false;
  let owedS = 0;
  const guarded = (work: (core: SmeltCore) => boolean) => {
    if (!core) return;
    try {
      if (work(core)) send({ type: 'tick', snapshot: core.snapshot(), events: core.events() });
    } catch (error) {
      core = null;
      send({ type: 'failed', why: error instanceof Error ? error.message : String(error) });
    }
  };
  return {
    receive(request: SmeltRequest) {
      if (request.type === 'start') core = createSmeltCore(request.saved);
      if (request.type === 'awake') awake = request.on;
      guarded((it) => {
        if (request.type === 'command') it.handle(request.command);
        return true;
      });
    },
    elapse(seconds: number) {
      if (!awake) return;
      guarded((it) => {
        owedS += Math.max(0, seconds);
        let steps = 0, changed = false;
        // A hair of rounding must not cost a step.
        for (; owedS >= SMELT.dt - 1e-9 && steps < MAX_STEPS; owedS -= SMELT.dt) {
          changed = it.step() || changed;
          steps++;
        }
        if (steps === MAX_STEPS) owedS = 0;
        return changed;
      });
    },
  };
}
