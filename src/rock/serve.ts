/**
 * The worker's side of the rock, without the worker: commands in order, fixed ticks while awake, and one reply for each
 * tick. Kept apart from `rock.worker.ts` so that a test can run both ends in one thread.
 */
import { ROCK, type CreateRockCore, type RockCommand, type RockCore, type RockEvent, type RockHello, type RockOptions, type RockSave, type RockSnapshot } from '../contracts/rock';

export type RockRequest =
  | { type: 'start'; options: RockOptions; saved?: RockSave }
  | { type: 'command'; seq: number; command: RockCommand }
  /** Asleep, the rock does what it is told but its clock stands still. */
  | { type: 'awake'; on: boolean }
  | { type: 'save'; id: number };

export type RockReply =
  | { type: 'hello'; hello: RockHello }
  | { type: 'tick'; snapshot: RockSnapshot; events: RockEvent[] }
  | { type: 'saved'; id: number; save: RockSave }
  /** The core threw. The hill is then as it was in the last tick, and must not be saved over. */
  | { type: 'failed'; why: string }
  /** The worker itself is gone, or never started. */
  | { type: 'dead'; why: string };

/** Most ticks run for one stretch of time; beyond this, it is dropped rather than caught up with. */
const MAX_TICKS = 5;

export function serveRock(create: CreateRockCore, send: (reply: RockReply, transfer: Transferable[]) => void) {
  let core: RockCore | null = null;
  let awake = false;
  let owedS = 0;

  const publish = () => {
    const snapshot = core!.snapshot();
    const buffers = [...snapshot.chunks.flatMap((c) => [c.positions, c.normals, c.rest, c.outline, c.gapes, c.ground, c.planes, c.blocks, c.open]), ...snapshot.opens.map(({ open }) => open)];
    for (const { mesh } of snapshot.bodies) if (mesh) buffers.push(mesh.positions, mesh.normals, mesh.rest, mesh.outline, mesh.gapes, mesh.ground, mesh.planes);
    send({ type: 'tick', snapshot, events: core!.events() }, [...new Set(buffers.map((b) => b.buffer as ArrayBuffer))]);
  };
  const guarded = (work: () => void) => {
    try {
      work();
    } catch (error) {
      core = null;
      send({ type: 'failed', why: error instanceof Error ? error.message : String(error) }, []);
    }
  };

  return {
    receive(request: RockRequest) {
      guarded(() => {
        switch (request.type) {
          case 'start':
            core = create(request.options, request.saved);
            send({ type: 'hello', hello: core.hello() }, []);
            publish();
            break;
          case 'command':
            core?.handle(request.command, request.seq);
            // While it sleeps there is no tick to carry the answer.
            if (core && !awake) publish();
            break;
          case 'awake':
            awake = request.on;
            owedS = 0;
            // No tick will carry the answer to what it was told since the last one.
            if (core && !awake) publish();
            break;
          case 'save':
            if (core) send({ type: 'saved', id: request.id, save: core.save() }, []);
            break;
        }
      });
    },
    elapse(seconds: number) {
      if (!core || !awake) return;
      guarded(() => {
        owedS += Math.max(0, seconds);
        let ticks = 0;
        while (core && owedS >= ROCK.dt && ticks < MAX_TICKS) {
          core.step();
          owedS -= ROCK.dt;
          ticks++;
        }
        if (owedS >= ROCK.dt) owedS = 0;
        if (ticks > 0) publish();
      });
    },
  };
}
