/** The hill as the rest of the game knows it (`contracts/rock.ts`): commands in, events and what changed out. */
import {
  ROCK, type CreateRockCore, type RockBody, type RockChunk, type RockEvent, type RockSnapshot, type Vec3,
} from '../contracts/rock';
import { SITE } from '../contracts/site';
import { createBodies, heapHeightAt, heapShape, kgOfBody, reportBody, solidOfBody, type Body } from './bodies';
import { createAir, type SavedAir } from './air';
import { BURNS_S, burn, burning, lightFire, type Fire } from './fire';
import { BARE_GROUND, LAYERS, THE_HILL } from './hill';
import { chunkAt, chunkKey, createMass, kgOf, loadBlock, mark, saveBlock, type Block, type SavedBlock } from './mass';
import { meshBlock, meshOf, partsOf, sameParts, type ChunkParts } from './mesh';
import { createRoof, TRICKLES, type SavedRoof } from './roof';
import { sound } from './sound';
import { underside } from './span';
import { add, clamp01, length, sub, unit } from './vec';
import { blow, clearHole, drill, HAND_KG, pry, pullWedge, setWedge, tapWedge } from './work';
import { bySeq, holeInWorld, holesIn, loseHoles, lotOf, struck, tryUnsure, type Hole, type World } from './world';

/** Of what is kept of a hill. Raise it when that changes, or when the hill or its beds and joints are cut another way: `tests/rock-core.test.ts` watches. */
export const VERSION = 2;
/** Everything this near the player is told (m). */
const NEAR_M = 14;
/** Cells looked at again in one tick, so that a slope comes down over a few of them. */
const UNSURE_PER_TICK = 10;
/** A loose block lighter than this is pushed aside by a foot (kg). */
const SHOVED_KG = 25;
/** Room kept round the player where something comes to lie (m). */
const PLAYER_R = 0.32;
const DUST_AT_MOST = 12, DRIPS_AT_MOST = 16;
const N = ROCK.openCells;

interface Saved {
  blocks: [number, SavedBlock[]][];
  nextId: number;
  bodies: (Omit<Body, 'block'> & { block: SavedBlock | null })[];
  holes: Hole[];
  unsure: number[];
  opened: Vec3[];
  lots: number;
  tick: number;
  player: World['player'];
  fires: Fire[];
  roof: SavedRoof;
  air: SavedAir;
}

export const createRock: CreateRockCore = (options, savedRock) => {
  const saved = savedRock?.data as Saved | undefined;
  if (savedRock && (savedRock.version !== VERSION || !Array.isArray(saved?.blocks))) throw new Error('This hill was saved by another rock');
  const mass = createMass(options.scene === 'hill' ? THE_HILL : BARE_GROUND, saved);
  const bodies = createBodies(mass, saved?.bodies.map((body) => ({ ...body, block: body.block && loadBlock(body.block, mass.cells) })));
  let tick = saved?.tick ?? 0;
  let handled = 0;
  let events: RockEvent[] = [];

  const world: World = {
    mass, bodies, drillGain: options.drillGain,
    holes: new Map(saved?.holes.map((hole) => [hole.id, structuredClone(hole)])),
    player: saved?.player ?? { at: [SITE.adit.line[0][0], 0, SITE.adit.line[0][1]], heightM: 1.75, lampLit: true },
    unsure: new Set(saved?.unsure), opened: [...(saved?.opened ?? [])], lots: saved?.lots ?? 0,
    tell: (event) => void events.push({ ...event, tick } as RockEvent),
    lot: () => lotOf(world.lots++),
  };
  const hillside = options.scene === 'hill';
  let fires: Fire[] = saved?.fires.map((fire) => ({ ...fire })) ?? [];
  const roof = createRoof(world, saved?.roof);
  const air = createAir(world, () => burning(fires), saved?.air);
  if (!hillside && !saved) {
    const block = mass.blocks(mass.cells.at(-1)!)[0]!;
    const id = mass.newId(), at: Vec3 = [0, -block.solid.min[1], 0];
    bodies.all.set(id, {
      id, block, kg: kgOf(block.solid.volume, block.cell), at, turn: [0, 0, 0, 1], speed: [0, 0, 0], spin: [0, 0, 0],
      resting: true, quietTicks: 0, ageS: 0, out: null, landed: true, lay: { at, turn: [0, 0, 0, 1] }, beatenJ: 0,
    });
  }

  // ---- what was told
  /** What the receiver has of each chunk near the player: what it was drawn from, and its open space. Null: there is nothing in it. */
  const sent = new Map<number, { parts: ChunkParts; open: Uint8Array } | null>();
  /** Chunks whose rock changed, and those where only what lies in them may have. */
  const stale = new Set<number>(), shuffled = new Set<number>();
  /** Chunks where something lies in the player's own space: told again once they step away. */
  const waiting = new Set<number>();
  /** The shape of each loose block as it was last told. */
  const shapes = new Map<number, Block>();
  /** Where each body lay when the ground was last told of it. */
  const lay = new Map<number, string>();

  const near = (at: Vec3) => length(sub(at, world.player.at)) < NEAR_M;
  const nearChunks = (): number[] => {
    if (!hillside) return [];
    const out: number[] = [];
    const reach = Math.ceil(NEAR_M / ROCK.chunkM);
    const [cx, cy, cz] = world.player.at.map((v) => Math.floor(v / ROCK.chunkM)) as unknown as Vec3;
    for (let x = cx - reach; x <= cx + reach; x++) for (let y = cy - 2; y <= cy + 2; y++) for (let z = cz - reach; z <= cz + reach; z++) {
      const off = [x, y, z].map((c, i) => Math.max(c * ROCK.chunkM - world.player.at[i]!, 0, world.player.at[i]! - (c + 1) * ROCK.chunkM)) as unknown as Vec3;
      if (length(off) < NEAR_M) out.push(chunkKey(x, y, z));
    }
    return out;
  };
  const boxOf = (body: Body): [Vec3, Vec3] => {
    const r = body.block ? length(sub(body.block.solid.max, body.block.solid.min)) / 2 : heapShape(body.kg).radiusM;
    return [add(body.at, [1, 1, 1], -r), add(body.at, [1, 1, 1], r)];
  };
  const chunksIn = ([min, max]: [Vec3, Vec3]): number[] => {
    const out: number[] = [];
    const at = (v: number) => Math.floor(v / ROCK.chunkM);
    for (let x = at(min[0]); x <= at(max[0]); x++) for (let y = at(min[1]); y <= at(max[1]); y++) for (let z = at(min[2]); z <= at(max[2]); z++) out.push(chunkKey(x, y, z));
    return out;
  };
  const lies = (body: Body) => body.resting && (!body.block || kgOfBody(body) > SHOVED_KG);
  /** Where what lies loose has moved, the ground under the feet is another. */
  const tendGround = () => {
    for (const body of bodies.all.values()) {
      const now = lies(body) ? JSON.stringify([boxOf(body), body.block?.id, Math.round(kgOfBody(body))]) : '';
      const was = lay.get(body.id) ?? '';
      if (now === was) continue;
      for (const box of [was, now]) if (box) for (const key of chunksIn(JSON.parse(box)[0])) shuffled.add(key);
      lay.set(body.id, now);
    }
    for (const [id, was] of lay) if (!bodies.all.has(id)) {
      if (was) for (const key of chunksIn(JSON.parse(was)[0])) shuffled.add(key);
      lay.delete(id);
    }
  };
  /** The open space of a chunk with what lies in it. The player is never walled in by what falls round their feet. */
  const openOf = (key: number): Uint8Array | null => {
    const grid = mass.grid(key);
    if (!grid) return null;
    const open = grid.slice(), at = chunkAt(key), from = at.map((c) => c * ROCK.chunkM) as unknown as Vec3;
    waiting.delete(key);
    const lying = [...bodies.all.values()].filter((body) => lies(body) && chunksIn(boxOf(body)).includes(key));
    if (!lying.length) return open;
    for (const body of lying) {
      if (body.block) {
        mark(open, at, solidOfBody(body), false);
        continue;
      }
      const [min, max] = boxOf(body);
      for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) {
        const px = from[0] + (x + 0.5) * ROCK.openCellM, pz = from[2] + (z + 0.5) * ROCK.openCellM;
        if (px < min[0] || px > max[0] || pz < min[2] || pz > max[2]) continue;
        const top = body.at[1] + heapHeightAt(body, px, pz);
        for (let y = 0; y < N; y++) {
          const py = from[1] + (y + 0.5) * ROCK.openCellM;
          if (py > body.at[1] && py < top) open[(x + N * (z + N * y)) >> 3]! &= ~(1 << ((x + N * (z + N * y)) & 7));
        }
      }
    }
    const { at: feet, heightM } = world.player, CELL = ROCK.openCellM;
    const range = (axis: number, min: number, max: number): [number, number] =>
      [Math.max(0, Math.ceil((min - from[axis]!) / CELL - 0.5)), Math.min(N - 1, Math.floor((max - from[axis]!) / CELL - 0.5))];
    const [y0, y1] = range(1, feet[1], feet[1] + heightM), [x0, x1] = range(0, feet[0] - PLAYER_R, feet[0] + PLAYER_R), [z0, z1] = range(2, feet[2] - PLAYER_R, feet[2] + PLAYER_R);
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (Math.hypot(from[0] + (x + 0.5) * CELL - feet[0], from[2] + (z + 0.5) * CELL - feet[2]) > PLAYER_R) continue;
      const bit = x + N * (z + N * y), mask = 1 << (bit & 7);
      if (!(grid[bit >> 3]! & mask) || open[bit >> 3]! & mask) continue;
      open[bit >> 3]! |= mask;
      waiting.add(key);
    }
    return open;
  };

  /** Where wet rock hangs over open space. Worked out again when the rock or the player has moved. */
  let dripsAt: Vec3[] = [], dripsFor = '';
  const drips = (): Vec3[] => {
    const now = [mass.version(), ...world.player.at.map((v) => Math.floor(v / 2))].join();
    if (now === dripsFor) return dripsAt;
    dripsFor = now;
    dripsAt = [];
    for (const key of nearChunks()) for (const cell of mass.shown(key)) {
      if (cell.wet01 < 0.3 || dripsAt.length >= DRIPS_AT_MOST) continue;
      for (const block of mass.blocks(cell)) {
        const at = underside(mass, block);
        if (at && near(at)) dripsAt.push(at);
      }
    }
    return dripsAt;
  };

  const magnets = mass.hill.magnets;
  const needle = (): number => {
    // North is where yaw 0 looks. Black ore within a few metres pulls it round.
    let x = 0, z = -1;
    for (const { at, pull } of magnets) {
      const to = sub(at, add(world.player.at, [0, 1.2, 0])), far = Math.max(0.8, length(to));
      if (far > 7) continue;
      const by = (pull * 3) / far ** 3 * Math.min(1, 7 - far);
      x += (to[0] / far) * by;
      z += (to[2] / far) * by;
    }
    return Math.atan2(-x, -z);
  };

  const core: ReturnType<CreateRockCore> = {
    hello: () => ({
      layers: LAYERS.map((layer) => layer.id),
      mouth: { x: SITE.adit.line[0][0] - 0.8, y: 0, z: SITE.adit.line[0][1], yaw: Math.PI / 2 },
      bend: { x: SITE.bendX, y: 0, z: 6.1, yaw: -Math.PI / 2 },
    }),
    handle(command, seq) {
      handled++;
      switch (command.type) {
        case 'player':
          world.player = { at: command.at, heightM: command.heightM, lampLit: command.lampLit };
          for (const key of waiting) shuffled.add(key);
          break;
        case 'blow': blow(world, command, seq); break;
        case 'drill': drill(world, command, seq); break;
        case 'clearHole': clearHole(world, command.hole, seq); break;
        case 'setWedge': setWedge(world, command, seq); break;
        case 'tapWedge': tapWedge(world, command, seq); break;
        case 'pullWedge': pullWedge(world, command.hole, seq); break;
        case 'pry': pry(world, command, ROCK.dt, seq); break;
        case 'tap': {
          const hit = struck(world, command.at, command.dir);
          if (!hit) {
            world.tell({ type: 'refused', why: 'There is no rock there.', ...bySeq(seq) });
            break;
          }
          const heard = hit.body ? { kind: 'rattle' as const, pitchHz: 130, lastsS: 0.08, gain: 0.8 } : sound(mass, hit.block, command.at, unit(command.dir), roof.hanging.has(hit.block.id));
          world.tell(heard ? { type: 'heard', at: command.at, ...heard, ...bySeq(seq) } : { type: 'refused', why: 'Soft ground swallows the tap.', ...bySeq(seq) });
          break;
        }
        case 'take': {
          const body = bodies.all.get(command.body), kg = body ? kgOfBody(body) : 0;
          if (!body) world.tell({ type: 'refused', why: 'There is nothing there any more.', ...bySeq(seq) });
          else if (body.block && kg > Math.min(command.maxKg, HAND_KG + 1e-6)) world.tell({ type: 'refused', why: 'It is too heavy to lift. Break it first.', ...bySeq(seq) });
          else {
            const share = Math.min(1, command.maxKg / kg);
            const taken = Object.fromEntries(Object.entries(body.kg).map(([stuff, one]) => [stuff, one * share]));
            if (share < 1) body.kg = Object.fromEntries(Object.entries(body.kg).map(([stuff, one]) => [stuff, one - taken[stuff]!]));
            else {
              if (body.block) loseHoles(world, holesIn(world, body.block, body), body.at, seq);
              bodies.all.delete(body.id);
              if (body.block) bodies.disturb(...boxOf(body));
            }
            world.tell({ type: 'taken', body: body.id, kg: taken, ...bySeq(seq) });
          }
          break;
        }
        case 'put':
          bodies.pour({ [command.stuff]: command.massKg }, add(command.at, [0, 0.05, 0]));
          break;
        case 'setProp': roof.setProp(command.prop, seq); break;
        case 'knockProp': roof.knock(command.id, seq); break;
        case 'fire': lightFire(world, air, fires, command, seq); break;
        case 'advance': {
          // `burn` makes the fires older: the air asks how they were.
          const lit = fires.map((fire) => ({ ...fire }));
          fires = burn(world, fires, command.hours * BURNS_S, seq);
          roof.advance(command.hours);
          air.advance(command.hours, (laterS) => burning(lit, laterS));
          break;
        }
      }
    },
    step() {
      tick++;
      tryUnsure(world, UNSURE_PER_TICK);
      fires = burn(world, fires, ROCK.dt);
      roof.step();
      if (tick % ROCK.hz === 0) air.second();
      if (hillside) air.breathe();
      for (const { body, speedMps } of bodies.step(ROCK.dt)) world.tell({ type: 'landed', body: body.id, at: body.at, massKg: kgOfBody(body), speedMps });
    },
    events() {
      const out = events;
      events = [];
      return out;
    },
    snapshot() {
      for (const key of mass.dirty()) stale.add(key);
      tendGround();
      const close = nearChunks(), closeSet = new Set(close);
      const chunks: RockChunk[] = [], opens: RockSnapshot['opens'][number][] = [], dropped: Vec3[] = [];
      for (const key of close) {
        const had = sent.get(key), rock = had === undefined || stale.has(key);
        if (!rock && !shuffled.has(key)) continue;
        stale.delete(key);
        shuffled.delete(key);
        const parts = rock ? partsOf(mass, key) : had?.parts;
        if (!parts) {
          sent.set(key, null);
          continue;
        }
        // The rock is sent again only if it looks another way, and the open space only if somebody could walk another way.
        const open = openOf(key) ?? new Uint8Array(N ** 3 / 8), same = had && sameParts(had.parts, parts);
        if (same && open.every((bits, i) => bits === had.open[i])) continue;
        if (same) opens.push({ key: chunkAt(key), open });
        else chunks.push({ ...meshOf(key, parts), open });
        sent.set(key, { parts, open: open.slice() });
      }
      for (const [key, had] of sent) if (!closeSet.has(key)) {
        sent.delete(key);
        if (had) dropped.push(chunkAt(key));
      }
      const told: RockBody[] = [];
      for (const body of bodies.all.values()) {
        if (!near(body.at)) {
          shapes.delete(body.id);
          continue;
        }
        const fresh = body.block && shapes.get(body.id) !== body.block;
        if (body.block) shapes.set(body.id, body.block);
        told.push({ ...reportBody(body), ...(fresh ? { mesh: meshBlock(body.block!) } : {}) });
      }
      for (const id of shapes.keys()) if (!bodies.all.has(id)) shapes.delete(id);
      return {
        tick, handled, chunks, opens, dropped, bodies: told,
        holes: [...world.holes.values()].map((hole) => ({
          id: hole.id, ...holeInWorld(world, hole), depthM: hole.depthM, radiusM: hole.radiusM, wedge: hole.wedge && { load01: hole.wedge.load01, bentRad: hole.wedge.bentRad },
        })).filter((hole) => near(hole.at)),
        props: [...roof.props.values()].filter((prop) => near(prop.at)).map(({ strainedS: _s, ...prop }) => prop),
        fires: burning(fires).filter((fire) => near(fire.at)),
        dust: roof.dust(DUST_AT_MOST, NEAR_M).map((one) => ({ at: one.at, amount01: clamp01((TRICKLES - one.safety) / (TRICKLES - 0.9)) })),
        drips: drips(), air: air.report(), needleYaw: needle(),
      } satisfies RockSnapshot;
    },
    save: () => structuredClone({
      version: VERSION,
      data: {
        blocks: [...mass.touched()].map(([key, blocks]): [number, SavedBlock[]] => [key, blocks.map(saveBlock)]), nextId: mass.nextId(),
        bodies: [...bodies.all.values()].map((body) => ({ ...body, block: body.block && saveBlock(body.block) })), holes: [...world.holes.values()],
        unsure: [...world.unsure], opened: world.opened, lots: world.lots, tick, player: world.player, fires, roof: roof.save(), air: air.save(),
      } satisfies Saved,
    }),
  };
  return core;
};
