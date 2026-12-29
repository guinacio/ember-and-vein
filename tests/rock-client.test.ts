/** The main thread's handle on the rock, and the rules of walking on what it reports. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BODY } from '../src/contracts/place';
import { ROCK, type CreateRockCore, type RockChunk, type RockEvent, type RockSnapshot } from '../src/contracts/rock';
import { createRockClient, rockWorker, type RockPort } from '../src/core/rockClient';
import { chunkId, rockWalk } from '../src/core/rockWalk';
import { createRockCore } from '../src/rock';
import { serveRock, type RockReply } from '../src/rock/serve';

const HILL = { scene: 'hill', drillGain: 1 } as const;

/** Both ends in one thread. Answers wait until `deliver`. */
function connect(create: CreateRockCore = createRockCore, saved?: { version: number; data: unknown }) {
  const replies: RockReply[] = [];
  const port: RockPort = { onmessage: null, postMessage: (request) => server.receive(structuredClone(request)) };
  const server = serveRock(create, (reply) => void replies.push(structuredClone(reply)));
  const client = createRockClient(port, HILL, saved);
  const deliver = () => replies.splice(0).forEach((data) => port.onmessage?.({ data }));
  return { client, server, deliver };
}
const tap = { type: 'tap', at: [21, 1, 5.2], dir: [1, 0, 0] } as const;

describe('the rock client', () => {
  it('is settled only when every command has been answered, awake or asleep', () => {
    const { client, server, deliver } = connect();
    expect(client.settled(), 'before it has started').toBe(false);
    deliver();
    expect(client.settled()).toBe(true);
    const heard: RockEvent[] = [];
    client.subscribe({ event: (event) => void heard.push(event) });
    const asleep = client.send(tap);
    expect(client.settled()).toBe(false);
    deliver();
    expect(client.settled()).toBe(true);
    client.setAwake(true);
    const awake = client.send(tap);
    deliver();
    expect(client.settled(), 'awake, the next tick answers').toBe(false);
    server.elapse(ROCK.dt);
    deliver();
    expect(client.settled()).toBe(true);
    expect(heard.filter((event) => event.type === 'heard').map((event) => event.seq)).toEqual([asleep, awake]);
  });

  it('is answered when it falls asleep, for what it was told since the last tick', () => {
    const { client, deliver } = connect();
    deliver();
    client.setAwake(true);
    client.send(tap);
    client.setAwake(false);
    deliver();
    expect(client.awake()).toBe(false);
    expect(client.settled(), 'else the Journey is not saved until the player is back at the hill').toBe(true);
  });

  it('counts time only while awake, and drops what it cannot catch up with', () => {
    const { client, server, deliver } = connect();
    server.elapse(10);
    deliver();
    expect(client.near().tick).toBe(0);
    client.setAwake(true);
    for (let i = 0; i < 10; i++) server.elapse(ROCK.dt);
    deliver();
    expect(client.near().tick).toBe(10);
    server.elapse(10);
    deliver();
    expect(client.near().tick).toBe(15);
  });

  it('tells a late listener of every chunk there is', () => {
    const { client, deliver } = connect();
    client.send({ type: 'player', at: [15, 0, 5.2], heightM: 1.75, lampLit: true });
    deliver();
    let first: RockSnapshot | null = null;
    client.subscribe({ changed: (snapshot) => void (first ??= snapshot) });
    expect(first!.chunks.length).toBe(client.near().chunks.size);
    expect(first!.chunks.length).toBeGreaterThan(0);
  });

  it('takes in ground that changed while its rock did not: the rock stays, and walking knows', () => {
    const open = new Uint8Array(ROCK.openCells ** 3 / 8).fill(255);
    let tell = false;
    const { client, deliver } = connect((options) => {
      const core = createRockCore(options);
      let key: RockChunk['key'] | null = null;
      return {
        ...core,
        snapshot() {
          const said = core.snapshot();
          key ??= said.chunks[0]!.key;
          return tell ? { ...said, opens: [{ key, open }, { key: [99, 0, 99], open }] } : said;
        },
      };
    });
    deliver();
    const [id, was] = [...client.near().chunks][0]!;
    const changed: RockSnapshot[] = [];
    client.subscribe({ changed: (snapshot) => void changed.push(snapshot) });
    tell = true;
    client.send(tap);
    deliver();
    const now = client.near().chunks.get(id)!;
    expect(now.open).toEqual(open);
    expect(now.positions).toBe(was.positions);
    expect(changed.at(-1)!.opens).toHaveLength(2);
    expect(client.near().chunks.has(chunkId(99, 0, 99)), 'of a chunk it does not have it wants nothing').toBe(false);
  });

  it('starts a fresh hill when the saved one cannot be read, and says so', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client, deliver } = connect(createRockCore, { version: 99, data: null });
    deliver();
    deliver();
    expect(client.readable()).toBe(false);
    expect(client.hello()).not.toBeNull();
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it('never saves a hill that broke: the old save must stay', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client, deliver } = connect((options) => ({ ...createRockCore(options), handle() { throw new Error('a stone in the works'); } }));
    deliver();
    client.send(tap);
    expect(client.failed()).toBe(false);
    deliver();
    expect(client.failed()).toBe(true);
    expect(client.settled()).toBe(false);
    await expect(client.save()).rejects.toThrow('a stone in the works');
    error.mockRestore();
  });

  describe('with a worker that never starts', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('has failed, with or without a saved hill, and does not call the save unreadable', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      let worker: { onerror: ((event: object) => void) | null } | null = null;
      vi.stubGlobal('Worker', class {
        onerror = null;
        constructor() { worker = this; }
        postMessage() {}
      });
      for (const saved of [undefined, { version: 1, data: null }]) {
        const client = createRockClient(rockWorker(), HILL, saved);
        worker!.onerror!({});
        expect(client.failed()).toBe(true);
        expect(client.readable()).toBe(true);
      }
      error.mockRestore();
    });
  });
});

describe('walking on rock', () => {
  /** One chunk at the origin, open where `isOpen` says (in cells). */
  const ground = (isOpen: (x: number, y: number, z: number) => boolean) => {
    const n = ROCK.openCells;
    const open = new Uint8Array(n ** 3 / 8);
    for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const bit = x + n * (z + n * y);
      if (isOpen(x, y, z)) open[bit >> 3]! |= 1 << (bit & 7);
    }
    const chunks = new Map([[chunkId(0, 0, 0), { open }]]);
    return rockWalk(() => chunks);
  };

  it('finds the highest floor within a step, below that the one further down, and none in solid rock', () => {
    const stairs = ground((x, y) => y >= (x < 20 ? 5 : 8));
    expect(stairs.floorAt(1, 1, 0.5)).toBeCloseTo(0.5, 6);
    expect(stairs.floorAt(3, 1, 0.5), 'a step of 30 cm up').toBeCloseTo(0.8, 6);
    expect(stairs.floorAt(1, 1, 2.9), 'a drop of 2.4 m').toBeCloseTo(0.5, 6);
    expect(ground(() => false).floorAt(1, 1, 1)).toBeNull();
    expect(stairs.floorAt(100, 1, 1), 'where nothing is known yet').toBeNull();
  });

  it('climbs a step, stops at anything higher, and needs headroom', () => {
    const stairs = ground((x, y) => y >= (x < 20 ? 5 : 8));
    expect(stairs.blocked(1.9, 2, 0.5, BODY.standingM)).toBe(false);
    const wall = ground((x, y) => y >= (x < 20 ? 5 : 9));
    expect(wall.blocked(1.9, 2, 0.5, BODY.standingM)).toBe(true);
    expect(wall.blocked(1.5, 2, 0.5, BODY.standingM), 'an arm\'s length off').toBe(false);
    const low = ground((_x, y) => y >= 5 && y < 5 + 14);
    expect(low.blocked(1.5, 2, 0.5, BODY.standingM)).toBe(true);
    expect(low.blocked(1.5, 2, 0.5, BODY.crouchedM)).toBe(false);
  });
});
