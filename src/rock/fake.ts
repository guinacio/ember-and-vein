/**
 * A stand-in hill, so that the mine can be built and played before the real rock exists (docs/19, wave 0).
 *
 * The rock is cut into cubes of 20 cm, low enough to climb, that take a number of joules and then come loose whole. That
 * is not how rock breaks. But every command and event of the contract happens here in a plausible order, and
 * `tests/helpers/rockRules.ts` holds this core and the real one to the same promises. R deletes this file when `src/rock/index.ts` has the real core.
 */
import {
  PLANES, ROCK, type CreateRockCore, type RockBody, type RockChunk, type RockEvent, type RockHole, type RockSnapshot, type Vec3,
} from '../contracts/rock';
import { SITE } from '../contracts/site';
import type { ToolWear } from '../contracts/tool';

const CELL = 0.2;
const PER_CHUNK = ROCK.chunkM / CELL;
const NEAR_M = 14;
const LAYERS = ['bog', 'shale', 'limestone', 'ironstone', 'hardRock'] as const;
type Layer = (typeof LAYERS)[number];
/** Joules a cube takes, what it leaves, and how a tap on it sounds. */
const ROCKS: Readonly<Record<Layer, { holdsJ: number; kg: Readonly<Record<string, number>>; pitchHz: number }>> = {
  bog: { holdsJ: 60, kg: { bogIron: 5, clay: 7 }, pitchHz: 140 },
  shale: { holdsJ: 120, kg: { rubble: 20 }, pitchHz: 420 },
  limestone: { holdsJ: 500, kg: { limestone: 20 }, pitchHz: 760 },
  ironstone: { holdsJ: 600, kg: { hematite: 8, rubble: 13 }, pitchHz: 240 },
  hardRock: { holdsJ: 4000, kg: { rubble: 16, magnetite: 7 }, pitchHz: 900 },
};
const SIDES: readonly { step: readonly [number, number, number]; plane: (typeof PLANES)[number] }[] = [
  { step: [1, 0, 0], plane: 'jointA' }, { step: [-1, 0, 0], plane: 'jointA' },
  { step: [0, 1, 0], plane: 'bed' }, { step: [0, -1, 0], plane: 'bed' },
  { step: [0, 0, 1], plane: 'jointB' }, { step: [0, 0, -1], plane: 'jointB' },
];
/** Seconds after a roof is left without support: grit, cracking, the crack before it falls, and the fall. */
const ROOF_S = [0, 10, 18, 21] as const;

const NO_WEAR: ToolWear = { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 };
const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;
const cellsOf = (key: string) => key.split(',').map(Number) as [number, number, number];
const cellAt = (v: number) => Math.floor(v / CELL + 1e-6);
const middle = (i: number) => (i + 0.5) * CELL;
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sum = (kg: Readonly<Record<string, number>>) => Object.values(kg).reduce((a, b) => a + b, 0);
const within = (v: number, min: number, max: number) => v >= min && v < max;

function inAdit(x: number, y: number, z: number): boolean {
  const { line, widthM, heightM, floorY } = SITE.adit;
  if (!within(y, floorY, floorY + heightM)) return false;
  return line.slice(1).some(([bx, bz], i) => {
    const [ax, az] = line[i]!;
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < widthM / 2;
  });
}

interface Saved {
  dug: string[];
  worked: [string, number][];
  bodies: Omit<RockBody, 'mesh'>[];
  holes: RockHole[];
  props: RockSnapshot['props'];
  nextId: number;
  tick: number;
}

export const createFakeRock: CreateRockCore = (options, saved) => {
  const old = saved?.data as Saved | undefined;
  if (saved && (saved.version !== 0 || !Array.isArray(old?.dug))) throw new Error('This hill was saved by another rock');
  const dug = new Set(old?.dug);
  const worked = new Map(old?.worked);
  const bodies = new Map<number, RockBody>(old?.bodies.map((b) => [b.id, b]));
  const holes = new Map<number, RockHole>(old?.holes.map((h) => [h.id, h]));
  let props = old?.props ?? [];
  let nextId = old?.nextId ?? 1;
  let tick = old?.tick ?? 0;
  let handled = 0;
  let player: { at: Vec3; heightM: number; lampLit: boolean } = { at: [SITE.adit.line[0][0], 0, SITE.adit.line[0][1]], heightM: 1.75, lampLit: true };
  let events: RockEvent[] = [];
  let fires: { at: Vec3; heat01: number }[] = [];
  /** Roofs left hanging: the cube that will fall, the seconds it has hung and the warnings given. */
  const hanging = new Map<string, { s: number; told: number }>();
  const dirty = new Set<string>();
  const sent = new Set<string>();
  const hill = options.scene === 'hill';

  const layerAt = (x: number, y: number, z: number): Layer | null => {
    const [px, py, pz] = [middle(x), middle(y), middle(z)];
    if (!hill) return null;
    const { hill: h, bog } = SITE;
    if (within(px, bog.minX, bog.maxX) && within(pz, bog.minZ, bog.maxZ) && within(py, bog.floorY, 0)) return 'bog';
    if (!within(px, h.minX, h.maxX) || !within(py, h.minY, h.maxY) || !within(pz, h.minZ, h.maxZ)) return null;
    if (px > 28) return 'hardRock';
    if (py > 2) return 'shale';
    return Math.hypot(px - 23, py - 1, pz - 5) < 1.6 ? 'ironstone' : px > 14 ? 'limestone' : 'shale';
  };
  const isOpen = (x: number, y: number, z: number): boolean => {
    if (dug.has(keyOf(x, y, z))) return true;
    const [px, py, pz] = [middle(x), middle(y), middle(z)];
    const { bog } = SITE;
    return hill && (inAdit(px, py, pz) || (py > 0 && py < 2.5 && within(px, bog.minX, bog.maxX) && within(pz, bog.minZ, bog.maxZ)));
  };
  const isRock = (x: number, y: number, z: number) => !isOpen(x, y, z) && layerAt(x, y, z) !== null;
  /** Over the yard there is air too, though nothing is dug there and it has no faces. */
  const isAir = (x: number, y: number, z: number) => isOpen(x, y, z) || (y >= 0 && layerAt(x, y, z) === null);
  /** Whether a chunk can hold any open space, so that solid rock costs nothing. */
  const touched = new Set<string>();
  const mayBeOpen = (cx: number, cy: number, cz: number): boolean => {
    if (touched.has(keyOf(cx, cy, cz))) return true;
    const from = [cx, cy, cz].map((c) => c * ROCK.chunkM) as [number, number, number];
    const meets = (min: Vec3, max: Vec3) => from.every((v, i) => v < max[i]! && v + ROCK.chunkM > min[i]!);
    const { bog, adit } = SITE;
    return meets([bog.minX - 1, bog.floorY - CELL, bog.minZ - 1], [bog.maxX + 1, 2.5, bog.maxZ + 1])
      || adit.line.slice(1).some(([bx, bz], i) => {
        const [ax, az] = adit.line[i]!;
        return meets([Math.min(ax, bx) - 1, -CELL, Math.min(az, bz) - 1], [Math.max(ax, bx) + 1, adit.heightM + CELL, Math.max(az, bz) + 1]);
      });
  };
  const chunkOf = (x: number, y: number, z: number) => keyOf(...([x, y, z].map((i) => Math.floor(i / PER_CHUNK)) as [number, number, number]));

  const tell = (event: RockEvent extends infer E ? (E extends RockEvent ? Omit<E, 'tick'> : never) : never) =>
    void events.push({ ...event, tick } as RockEvent);

  const addBody = (kind: RockBody['kind'], kg: Readonly<Record<string, number>>, at: Vec3): RockBody => {
    const body: RockBody = { id: nextId++, kind, massKg: sum(kg), kg, position: at, rotation: [0, 0, 0, 1], resting: true };
    bodies.set(body.id, body);
    return body;
  };
  /** The first floor under a cube, for what falls out of it. */
  const floorUnder = (x: number, y: number, z: number) => {
    let at = y;
    while (at > y - 40 && isOpen(x, at - 1, z)) at--;
    return at * CELL;
  };
  const comeLoose = (x: number, y: number, z: number, seq?: number) => {
    const key = keyOf(x, y, z);
    const layer = layerAt(x, y, z);
    if (!layer || isOpen(x, y, z)) return;
    dug.add(key);
    worked.delete(key);
    hanging.delete(key);
    for (const { step: [dx, dy, dz] } of [{ step: [0, 0, 0] as const }, ...SIDES]) {
      dirty.add(chunkOf(x + dx, y + dy, z + dz));
      touched.add(chunkOf(x + dx, y + dy, z + dz));
    }
    const from: Vec3 = [middle(x), middle(y), middle(z)];
    const body = addBody(layer === 'limestone' ? 'block' : 'heap', ROCKS[layer].kg, [from[0], floorUnder(x, y, z), from[2]]);
    const by = seq === undefined ? {} : { seq };
    tell({ type: 'freed', body: body.id, at: from, massKg: body.massKg, ...by });
    tell({ type: 'landed', body: body.id, at: body.position, massKg: body.massKg, speedMps: Math.sqrt(2 * 9.81 * Math.max(0, from[1] - body.position[1])), ...by });
    // Shale does not hang over an opening for long.
    if (isRock(x, y + 1, z) && layerAt(x, y + 1, z) === 'shale' && !hanging.has(keyOf(x, y + 1, z))) hanging.set(keyOf(x, y + 1, z), { s: 0, told: 0 });
  };
  /** The cube a tool works on: just inside the face it points at. */
  const struck = (at: Vec3, dir: Vec3) => at.map((v, i) => cellAt(v + dir[i]! * 0.06)) as [number, number, number];
  const propped = (at: Vec3) => props.some((p) => Math.hypot(p.at[0] - at[0], p.at[2] - at[2]) < 1.5);

  const buildChunk = (key: string): RockChunk | null => {
    const [cx, cy, cz] = cellsOf(key);
    if (!mayBeOpen(cx, cy, cz)) return null;
    const positions: number[] = [], normals: number[] = [], ground: number[] = [], planes: number[] = [], blocks: number[] = [];
    const cells = ROCK.openCells, fine = CELL / ROCK.openCellM;
    const open = new Uint8Array(cells ** 3 / 8);
    let anyOpen = false;
    for (let j = 0; j < PER_CHUNK; j++) for (let k = 0; k < PER_CHUNK; k++) for (let i = 0; i < PER_CHUNK; i++) {
      const [x, y, z] = [cx * PER_CHUNK + i, cy * PER_CHUNK + j, cz * PER_CHUNK + k];
      if (isAir(x, y, z)) {
        anyOpen = true;
        for (let b = 0; b < fine; b++) for (let c = 0; c < fine; c++) for (let a = 0; a < fine; a++) {
          const bit = i * fine + a + cells * (k * fine + c + cells * (j * fine + b));
          open[bit >> 3]! |= 1 << (bit & 7);
        }
        continue;
      }
      const layer = layerAt(x, y, z);
      if (!layer) continue;
      for (const { step, plane } of SIDES) {
        const beside: Vec3 = [x + step[0], y + step[1], z + step[2]];
        if (!isOpen(...beside)) continue;
        // The old lining stands before these.
        if (middle(beside[0]) < SITE.adit.linedToX && inAdit(...(beside.map(middle) as [number, number, number]))) continue;
        const axis = step.findIndex((v) => v !== 0), side = step[axis]! > 0 ? 1 : 0;
        const [u, v] = side ? [(axis + 1) % 3, (axis + 2) % 3] : [(axis + 2) % 3, (axis + 1) % 3];
        for (const [du, dv] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
          const corner = [x, y, z];
          corner[axis]! += side;
          corner[u]! += du;
          corner[v]! += dv;
          positions.push(...corner.map((n) => n * CELL));
          normals.push(...step);
          ground.push(LAYERS.indexOf(layer), layer === 'ironstone' || layer === 'bog' ? 90 : 0, 0, 0);
        }
        planes.push(PLANES.indexOf(plane), PLANES.indexOf(plane));
        const block = ((x & 1023) << 20) | ((y & 1023) << 10) | (z & 1023);
        blocks.push(block, block);
      }
    }
    if (!anyOpen && positions.length === 0) return null;
    return {
      key: [cx, cy, cz], positions: new Float32Array(positions), normals: new Float32Array(normals), ground: new Uint8Array(ground),
      planes: new Uint8Array(planes), blocks: new Uint32Array(blocks), open,
    };
  };
  const nearChunks = (): Set<string> => {
    const near = new Set<string>();
    if (!hill) return near;
    const reach = Math.ceil(NEAR_M / ROCK.chunkM);
    const [cx, cy, cz] = player.at.map((v) => Math.floor(v / ROCK.chunkM)) as [number, number, number];
    for (let x = cx - reach; x <= cx + reach; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - reach; z <= cz + reach; z++) {
      const nearest = [x, y, z].map((c, i) => Math.max(c * ROCK.chunkM - player.at[i]!, 0, player.at[i]! - (c + 1) * ROCK.chunkM));
      if (Math.hypot(...nearest) < NEAR_M) near.add(keyOf(x, y, z));
    }
    return near;
  };

  for (const key of dug) for (const { step } of SIDES) {
    const [x, y, z] = cellsOf(key);
    touched.add(chunkOf(x, y, z)).add(chunkOf(x + step[0], y + step[1], z + step[2]));
  }

  if (!hill && !old) addBody('block', { limestone: 140 }, [0, 0, 0]);

  const core: ReturnType<CreateRockCore> = {
    hello: () => ({
      layers: LAYERS,
      mouth: { x: SITE.adit.line[0][0] - 0.8, y: 0, z: SITE.adit.line[0][1], yaw: Math.PI / 2 },
      bend: { x: SITE.bendX, y: 0, z: 6.1, yaw: -Math.PI / 2 },
    }),
    handle(command, seq) {
      handled++;
      const by = seq === undefined ? {} : { seq };
      switch (command.type) {
        case 'player':
          player = { at: command.at, heightM: command.heightM, lampLit: command.lampLit };
          break;
        case 'blow': {
          const [x, y, z] = struck(command.at, command.dir);
          const layer = isRock(x, y, z) ? layerAt(x, y, z)! : null;
          if (!layer) {
            const near = [...bodies.values()].find((b) => b.kind === 'block' && distance(b.position, command.at) < 0.7);
            if (!near) return tell({ type: 'refused', why: 'There is no rock there.', ...by });
            // A few blows of the sledge make building stones of it.
            const key = `body ${near.id}`;
            worked.set(key, (worked.get(key) ?? 0) + command.energyJ);
            tell({ type: 'chipped', at: command.at, kg: {}, wear: NO_WEAR, bounced: false, sparks01: 0.1, ...by });
            if (worked.get(key)! > 400) {
              bodies.set(near.id, { ...near, kind: 'heap', kg: { buildingStone: near.massKg } });
              worked.delete(key);
            }
            return;
          }
          const key = keyOf(x, y, z);
          const rock = ROCKS[layer];
          // A pick bounces off hard rock and only blunts.
          const bounced = command.energyJ < rock.holdsJ / 40;
          if (!bounced) worked.set(key, (worked.get(key) ?? 0) + command.energyJ);
          tell({
            type: 'chipped', at: command.at, kg: {}, bounced, sparks01: bounced ? 0.8 : 0.1, ...by,
            wear: { ...NO_WEAR, dullM: bounced ? 2e-5 : 2e-6 },
          });
          if ((worked.get(key) ?? 0) >= rock.holdsJ) comeLoose(x, y, z, seq);
          break;
        }
        case 'drill': {
          let hole = command.hole === null ? undefined : holes.get(command.hole);
          if (!hole) {
            const [x, y, z] = struck(command.at, command.dir);
            if (!isRock(x, y, z) && hill) return tell({ type: 'refused', why: 'There is no rock there.', ...by });
            hole = { id: nextId++, at: command.at, dir: command.dir, depthM: 0, radiusM: command.edge.widthM / 2, wedge: null };
          }
          const jammed = Math.abs(command.turnRad) < 0.02 && hole.depthM > 0.02;
          const stepM = jammed ? 0 : (command.energyJ * 2.5e-6 * options.drillGain) / (command.wet ? 0.8 : 1);
          holes.set(hole.id, { ...hole, depthM: Math.min(0.4, hole.depthM + stepM) });
          tell({
            type: 'drilled', hole: hole.id, at: hole.at, dir: hole.dir, depthM: holes.get(hole.id)!.depthM, stepM,
            dust01: command.wet ? 0.1 : 0.6, jammed, noteHz: 900 - 900 * hole.depthM, wear: { ...NO_WEAR, dullM: 1e-6 }, ...by,
          });
          break;
        }
        case 'clearHole':
          break;
        case 'setWedge': {
          const hole = holes.get(command.hole);
          if (!hole || hole.depthM < 0.08) return tell({ type: 'refused', why: 'The hole is not deep enough for a wedge.', ...by });
          holes.set(hole.id, { ...hole, wedge: { load01: 0, bentRad: 0 } });
          break;
        }
        case 'tapWedge': {
          const hole = holes.get(command.hole);
          if (!hole?.wedge) return tell({ type: 'refused', why: 'There is no wedge in it.', ...by });
          const load01 = Math.min(1, hole.wedge.load01 + command.energyJ / 400);
          holes.set(hole.id, { ...hole, wedge: { ...hole.wedge, load01 } });
          tell({ type: 'wedged', hole: hole.id, load01, noteHz: 500 + 700 * load01, wear: NO_WEAR, stuck: false, ...by });
          if (load01 < 1) return;
          tell({ type: 'split', at: hole.at, normal: [0, 1, 0], plane: 'bed', holes: [hole.id], clean: true, ...by });
          holes.delete(hole.id);
          if (hill) comeLoose(...struck(hole.at, hole.dir), seq);
          break;
        }
        case 'pullWedge': {
          const hole = holes.get(command.hole);
          if (hole) holes.set(hole.id, { ...hole, wedge: null });
          break;
        }
        case 'pry': {
          const [x, y, z] = struck(command.at, command.dir);
          const key = keyOf(x, y, z);
          if (!isRock(x, y, z)) return tell({ type: 'refused', why: 'The bar finds nothing to push on.', ...by });
          const moved = (worked.get(key) ?? 0) + command.torqueNm * 0.05;
          worked.set(key, moved);
          const { holdsJ } = ROCKS[layerAt(x, y, z)!];
          tell({ type: 'pried', at: command.at, moved01: Math.min(1, moved / holdsJ), wear: NO_WEAR, ...by });
          if (moved >= holdsJ) comeLoose(x, y, z, seq);
          break;
        }
        case 'tap': {
          const [x, y, z] = struck(command.at, command.dir);
          const layer = layerAt(x, y, z);
          if (!layer) return tell({ type: 'refused', why: 'There is no rock there.', ...by });
          const behind = [1, 2, 3].some((n) => isOpen(...struck(command.at.map((v, i) => v + command.dir[i]! * n * CELL) as unknown as Vec3, command.dir)));
          const loose = hanging.has(keyOf(x, y, z));
          const kind = loose ? 'rattle' : behind ? 'drum' : layer === 'ironstone' || layer === 'bog' ? 'knock' : 'ring';
          tell({ type: 'heard', at: command.at, kind, pitchHz: kind === 'drum' ? 120 : ROCKS[layer].pitchHz, lastsS: kind === 'drum' ? 0.45 : 0.2, gain: 0.7, ...by });
          break;
        }
        case 'setProp':
          props = [...props.filter((p) => p.id !== command.prop.id), { ...command.prop, load01: 0.3 }];
          for (const key of hanging.keys()) if (propped(cellsOf(key).map(middle) as unknown as Vec3)) hanging.delete(key);
          break;
        case 'knockProp':
          props = props.filter((p) => p.id !== command.id);
          break;
        case 'fire':
          fires = [...fires, { at: command.at, heat01: 1 }];
          break;
        case 'take': {
          const body = bodies.get(command.body);
          if (!body || (body.kind === 'block' && body.massKg > command.maxKg)) return tell({ type: 'refused', why: 'It is too heavy to lift.', ...by });
          const share = Math.min(1, command.maxKg / body.massKg);
          const kg = Object.fromEntries(Object.entries(body.kg).map(([stuff, mass]) => [stuff, mass * share]));
          if (share === 1) bodies.delete(body.id);
          else bodies.set(body.id, { ...body, massKg: body.massKg * (1 - share), kg: Object.fromEntries(Object.entries(body.kg).map(([stuff, mass]) => [stuff, mass * (1 - share)])) });
          tell({ type: 'taken', body: body.id, kg, ...by });
          break;
        }
        case 'put':
          addBody('heap', { [command.stuff]: command.massKg }, command.at);
          break;
        case 'advance':
          for (const { at } of fires) {
            const [x, y, z] = at.map(cellAt) as [number, number, number];
            for (const { step } of SIDES) if (isRock(x + step[0], y + step[1], z + step[2])) comeLoose(x + step[0], y + step[1], z + step[2], seq);
            tell({ type: 'fireOut', at, ...by });
          }
          fires = [];
          break;
      }
    },
    step() {
      tick++;
      for (const [key, roof] of hanging) {
        const [x, y, z] = cellsOf(key);
        const at: Vec3 = [middle(x), y * CELL, middle(z)];
        while (roof.told < 4 && roof.s >= ROOF_S[roof.told]!) {
          roof.told++;
          if (roof.told < 4) tell({ type: 'roof', at, level: roof.told as 1 | 2 | 3, safety: 1.6 - 0.2 * roof.told });
        }
        roof.s += ROCK.dt;
        if (roof.told < 4) continue;
        const hitPlayer = Math.hypot(player.at[0] - at[0], player.at[2] - at[2]) < 0.6;
        comeLoose(x, y, z);
        tell({ type: 'fell', at, massKg: sum(ROCKS.shale.kg), hitPlayer });
      }
    },
    events() {
      const out = events;
      events = [];
      return out;
    },
    snapshot() {
      const near = nearChunks();
      const chunks: RockChunk[] = [];
      const dropped: (readonly [number, number, number])[] = [];
      for (const key of near) {
        if (sent.has(key) && !dirty.has(key)) continue;
        const chunk = buildChunk(key);
        sent.add(key);
        if (chunk) chunks.push(chunk);
      }
      for (const key of sent) {
        if (near.has(key)) continue;
        sent.delete(key);
        dropped.push(cellsOf(key));
      }
      dirty.clear();
      const close = <T>(list: Iterable<T>, at: (one: T) => Vec3) => [...list].filter((one) => distance(at(one), player.at) < NEAR_M);
      const depth = Math.max(0, player.at[0] - SITE.adit.line[0][0]);
      return {
        tick, handled, chunks, dropped,
        bodies: close(bodies.values(), (b) => b.position), holes: close(holes.values(), (h) => h.at), props: close(props, (p) => p.at),
        fires, drips: [],
        dust: [...hanging].map(([key, roof]) => ({ at: cellsOf(key).map(middle) as unknown as Vec3, amount01: roof.told / 3 })),
        air: { oxygen: 20.9 - Math.max(0, depth - 20) * 0.2, smoke01: fires.length ? 0.6 : 0, draught: [0, 0, 0] },
        needleYaw: 0,
      };
    },
    save: () => ({
      version: 0,
      data: {
        dug: [...dug], worked: [...worked], bodies: [...bodies.values()].map(({ mesh: _mesh, ...body }) => body), holes: [...holes.values()],
        props, nextId, tick,
      } satisfies Saved,
    }),
  };
  return core;
};
