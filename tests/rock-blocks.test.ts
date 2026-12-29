/** The physical claims of docs/03 §11 about blocks: what holds them, what frees them, and what it costs. Numbers are the claims'. */
import { describe, expect, it } from 'vitest';
import type { RockCommand, RockCore, RockEvent, Vec3 } from '../src/contracts/rock';
import type { ToolEdge } from '../src/contracts/tool';
import { THE_HILL } from '../src/rock/hill';
import { comes, wayOut } from '../src/rock/hold';
import { kgOf, massOf, sumKg, type Block } from '../src/rock/mass';
import { createRock } from '../src/rock/rockCore';
import { middleOf, reach } from '../src/rock/solid';
import { add, dot, scale, unit } from '../src/rock/vec';
import { blow, drill, lineOf, setWedge, tapWedge } from '../src/rock/work';
import { free } from '../src/rock/world';
import { drive, noWork, traces, wedgeOff, winBlock, type Kit } from './helpers/miner';
import { balanceOf, EDGES, lookAt, openBench, worn, type Bench } from './helpers/rockBench';

const HILL = { scene: 'hill', drillGain: 8 } as const;
/** The hill with a chamber in the hard ground, and one before the ironstone, so that both can be stood in front of. */
const OPENED = { ...THE_HILL, openings: [...THE_HILL.openings, { min: [28.6, -0.6, 4] as Vec3, max: [30.2, 1.4, 6] as Vec3 }, { min: [21.4, 0, 3.8] as Vec3, max: [22.8, 2, 5.4] as Vec3 }] };

/** A block of the bare face big enough to have beds and joints of its own round it. */
const atFace = (bench: Bench): Block => {
  for (const y of [1.2, 0.9, 0.6]) for (const z of [5.2, 5, 5.4, 4.8]) {
    const seen = lookAt(bench, [19, y, z], [1, 0, 0]);
    if (seen && massOf(seen.block) > 60) return seen.block;
  }
  throw new Error('The face has no such block');
};
/** Opens every crack of a block, all but those the test keeps. */
const loosen = (bench: Bench, block: Block, keep: (n: Vec3) => boolean = () => false) =>
  bench.mass.touch(block).contacts.forEach((one) => void (one.other && !keep(one.face.n) && bench.mass.open(block, one.face.plane, 1)));

/** Takes away whatever a block stands on. */
const undercut = ({ mass }: Bench, block: Block) => {
  for (const { other } of mass.touch(block).contacts.filter((one) => one.face.n[1] < -0.5)) if (other && mass.blocks(other.cell).includes(other)) mass.replace(other, []);
};
/** Blows, a hole and a wedge, and the bar, at one spot after another all over the bare face: whatever comes of them. */
function wreck(core: RockCore, spots = 24): void {
  core.handle({ type: 'player', at: [19, 0, 5.2], heightM: 1.75, lampLit: true });
  const dir: Vec3 = [1, 0, 0];
  for (let i = 0; i < spots; i++) {
    const at: Vec3 = [20.2, 0.2 + 1.5 * ((i * 0.37) % 1), 4.6 + 1.2 * ((i * 0.61) % 1)];
    const times = (n: number, command: RockCommand) => {
      for (let k = 0; k < n; k++) core.handle(command, i);
      for (let t = 0; t < 4; t++) core.step();
    };
    times(4, { type: 'blow', at, dir, energyJ: 90, edge: EDGES.salvagedPick });
    times(1, { type: 'drill', hole: null, at, dir, energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
    const hole = core.snapshot().holes.at(-1)?.id;
    if (hole !== undefined) {
      times(24, { type: 'drill', hole, at, dir, energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
      times(1, { type: 'setWedge', hole, edge: EDGES.steelWedge });
      times(12, { type: 'tapWedge', hole, energyJ: 40 });
    }
    times(60, { type: 'pry', at, dir, torqueNm: 260, edge: EDGES.bar });
  }
  for (let t = 0; t < 140; t++) core.step();
}

describe('the hill', () => {
  it('has beds and blocks of the sizes and weights a miner would find', () => {
    const { mass } = openBench();
    const whole = (id: string) => {
      const kg = mass.near([18, -2, 2], [32, 4, 9]).filter((block) => block.cell.layer.id === id && !block.planes.slice(6).some((_, i) => block.solid.faces.some((face) => face.plane === 6 + i))).map(massOf);
      return kg.reduce((a, b) => a + b, 0) / kg.length;
    };
    expect(whole('limestone')).toBeGreaterThan(90);
    expect(whole('limestone')).toBeLessThan(180);
    expect(whole('ironstone')).toBeGreaterThan(90);
    expect(whole('ironstone')).toBeLessThan(150);
    expect(whole('shale')).toBeLessThan(50);
    expect(whole('hardRock')).toBeGreaterThan(400);
  });

  it('is filled by its blocks, with no gaps and no two in one place', () => {
    const { mass } = openBench();
    const min: Vec3 = [21, -1, 7], max: Vec3 = [23, 1, 9];
    let empty = 0, twice = 0;
    const blocks = mass.near(min, max);
    for (let i = 0; i < 3000; i++) {
      const p = min.map((v, k) => v + (max[k]! - v) * ((i * [0.7548, 0.5698, 0.3247][k]! + 0.5) % 1)) as unknown as Vec3;
      const holding = blocks.filter(({ solid }) => solid.faces.every(({ n, loop }) => dot(n, p) < dot(n, loop[0]!))).length;
      if (holding === 0) empty++;
      if (holding > 1) twice++;
    }
    expect({ empty, twice }).toEqual({ empty: 0, twice: 0 });
  });
});

describe('claim 1: the same blows on the same hill', () => {
  it('give the same result, block for block', () => {
    const run = () => {
      const core = createRock(HILL);
      wreck(core, 12);
      return { heard: core.events(), save: core.save() };
    };
    expect(run()).toEqual(run());
  });
});

describe('claim 2: no rock appears or vanishes', () => {
  it('whatever is gone from the hill lies loose or was taken', () => {
    const core = createRock(HILL);
    wreck(core);
    let { gone, loose } = balanceOf(core);
    expect(gone, 'enough came loose to be worth weighing').toBeGreaterThan(100);
    expect(loose).toBeCloseTo(gone, 4);
    for (const { id, position, massKg, kind } of core.snapshot().bodies) {
      if (kind === 'block' && massKg > 25) for (let i = 0; i < 12; i++) core.handle({ type: 'blow', at: position, dir: [0, -1, 0], energyJ: 180, edge: EDGES.sledge });
      else core.handle({ type: 'take', body: id, maxKg: 25 });
    }
    const taken = core.events().reduce((sum, event) => (event.type === 'taken' ? sum + Object.values(event.kg).reduce((a, b) => a + b, 0) : sum), 0);
    expect(taken).toBeGreaterThan(5);
    ({ gone, loose } = balanceOf(core));
    expect(loose + taken).toBeCloseTo(gone, 4);
  });

  it('a hill with some hundred worked blocks saves in under 200 KB for five hundred', () => {
    const core = createRock(HILL);
    wreck(core, 60);
    const save = core.save(), blocks = (save.data as { blocks: unknown[] }).blocks.length;
    expect(blocks).toBeGreaterThan(20);
    expect((JSON.stringify((save.data as { blocks: unknown[] }).blocks).length / blocks) * 500).toBeLessThan(200_000);
  });
});

describe('claim 3: support', () => {
  it('a block whose bonds are broken stays while something is under it, and comes down when that is taken away, unless its shape keys it in', () => {
    const { mass } = openBench();
    let stood = 0, came = 0;
    for (const { id } of mass.near([20.3, 0.4, 4.6], [20.4, 1.6, 5.8]).filter((block) => massOf(block) > 60)) {
      const bench = openBench();
      const block = bench.mass.near([20.3, 0.4, 4.6], [20.4, 1.6, 5.8]).find((one) => one.id === id)!;
      loosen(bench, block);
      const still = wayOut(bench.mass, block);
      expect(still !== null && comes(still)).toBe(false);
      stood++;
      undercut(bench, block);
      const way = wayOut(bench.mass, block);
      if (!way) continue;
      expect(comes(way)).toBe(true);
      expect(way.dir[1]).toBeLessThan(-0.5);
      came++;
    }
    expect(stood).toBeGreaterThan(8);
    expect(came).toBeGreaterThan(stood / 3);
    expect(came, 'and some are wider above than below').toBeLessThan(stood);
  });

  it('an undercut block hangs on while its bonds hold', () => {
    const bench = openBench();
    const block = atFace(bench);
    undercut(bench, block);
    const way = wayOut(bench.mass, block);
    expect(way === null || !comes(way)).toBe(true);
  });

  it('a loose block falls to the floor and lies still on it', () => {
    const core = createRock({ scene: 'block', drillGain: 8 });
    const [body] = core.snapshot().bodies;
    for (let i = 0; i < 40 && core.snapshot().bodies.length === 1; i++) core.handle({ type: 'blow', at: body!.position, dir: [0, -1, 0], energyJ: 180, edge: EDGES.sledge });
    for (let t = 0; t < 140; t++) core.step();
    const { bodies } = core.snapshot();
    expect(bodies.length).toBe(2);
    for (const { resting, position } of bodies) {
      expect(resting).toBe(true);
      expect(position[1]).toBeGreaterThan(0.08);
      expect(position[1]).toBeLessThan(0.25);
    }
  });

  it('a limestone block is broken by hand into eight building stones of about 17 kg', () => {
    const core = createRock({ scene: 'block', drillGain: 8 });
    let blows = 0;
    for (; blows < 40; blows++) {
      const big = core.snapshot().bodies.find((one) => one.massKg > 25);
      if (!big) break;
      core.handle({ type: 'blow', at: big.position, dir: [0, -1, 0], energyJ: 180, edge: EDGES.sledge });
      for (let t = 0; t < 30; t++) core.step();
    }
    const { bodies } = core.snapshot();
    expect(bodies.map((one) => Object.keys(one.kg))).toEqual(Array(8).fill(['buildingStone']));
    for (const { massKg } of bodies) expect(massKg).toBeCloseTo(17.5, 0);
    expect(blows).toBeLessThan(20);
  });
});

/** Newtons that part a block with two holes drilled from its face, in a row along `row` and `off` metres up from the middle. */
function needFor(bench: Bench, normal: Vec3, row: Vec3, through: Vec3): number {
  const into = unit(scale(normal, -1));
  const ids = [-0.07, 0.07].map((at) => {
    const p = add(through, unit(row), at);
    drill(bench, { type: 'drill', hole: null, at: p, dir: into, energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
    const said = bench.heard.at(-1)!;
    if (said.type !== 'drilled') throw new Error(JSON.stringify(said));
    const hole = bench.holes.get(said.hole)!;
    hole.depthM = 0.1;
    setWedge(bench, { type: 'setWedge', hole: hole.id, edge: EDGES.steelWedge });
    return hole.id;
  });
  const { needN, holes } = lineOf(bench, bench.holes.get(ids[0]!)!)!;
  for (const id of ids) bench.holes.delete(id);
  if (holes.length < 2) throw new Error('One of them is beside another crack');
  return needN;
}

describe('claim 4: splitting', () => {
  it('along a bed needs less than parallel to it, and that less than across it', () => {
    const bench = openBench({ ...THE_HILL, trial: { layer: 'limestone', size: [0.45, 0.4, 0.3] } });
    let tried = 0;
    for (let y = 0.3; y < 1.7; y += 0.1) for (let z = 4.7; z < 5.8; z += 0.1) {
      const seen = lookAt(bench, [19, y, z], [1, 0, 0]);
      if (!seen || massOf(seen.block) < 90 || Math.abs(reach(seen.block.solid, seen.block.cell.frame.w)[0] - reach(seen.block.solid, seen.block.cell.frame.w)[1]) < 0.25) continue;
      const { block } = seen, { w } = block.cell.frame, normal: Vec3 = [-1, 0, 0];
      const [low, high] = reach(block.solid, w), middle: Vec3 = [20.2, block.solid.centre[1], block.solid.centre[2]];
      const alongBed = unit([0, -w[2], w[1]]);
      const up = (share: number) => add(middle, [0, 1, 0], (low + (high - low) * share - dot(w, middle)) / w[1]);
      let needs: number[];
      try {
        needs = [needFor(bench, normal, alongBed, up(0.92)), needFor(bench, normal, alongBed, up(0.5)), needFor(bench, normal, [0, 1, 1], up(0.5))];
      } catch {
        // A cut block may leave no room for a row of holes here.
        continue;
      }
      tried++;
      expect(needs[0]).toBeLessThan(needs[1]!);
      expect(needs[1]).toBeLessThan(needs[2]!);
    }
    expect(tried).toBeGreaterThan(3);
  });

  it('goes the way that is still tight: a crack that is open all through does not part again', () => {
    const bench = openBench(), block = atFace(bench);
    let tried = 0;
    for (const { at, normal, plane } of traces(bench, block, 0.025)) {
      const { n } = block.planes[plane]!;
      drill(bench, { type: 'drill', hole: null, at, dir: unit(add(scale(normal, -1), n, dot(normal, n))), energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
      const said = bench.heard.at(-1)!;
      if (said.type !== 'drilled') continue;
      const hole = bench.holes.get(said.hole)!;
      hole.depthM = 0.08;
      setWedge(bench, { type: 'setWedge', hole: hole.id, edge: EDGES.steelWedge });
      expect(lineOf(bench, hole)!.plane).toBe(block.planes[plane]);
      bench.mass.open(block, plane, 1);
      expect(lineOf(bench, hole)?.plane).not.toBe(block.planes[plane]);
      bench.holes.clear();
      tried++;
    }
    expect(tried).toBeGreaterThan(1);
  });

  it('one wedge driven far ahead of its fellows binds instead of splitting', () => {
    const bench = openBench();
    const seen = lookAt(bench, [19, 0.9, 5.2], [1, 0, 0])!;
    const { w } = seen.block.cell.frame, along = unit([0, -w[2], w[1]]);
    const middle: Vec3 = [20.2, seen.block.solid.centre[1], seen.block.solid.centre[2]];
    const ids = [-0.1, 0.1].map((off) => {
      drill(bench, { type: 'drill', hole: null, at: add(middle, along, off), dir: [1, 0, 0], energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
      const said = bench.heard.at(-1)!;
      if (said.type !== 'drilled') throw new Error(JSON.stringify(said));
      bench.holes.get(said.hole)!.depthM = 0.1;
      setWedge(bench, { type: 'setWedge', hole: said.hole, edge: EDGES.bogWedge });
      return said.hole;
    });
    for (let i = 0; i < 12; i++) tapWedge(bench, { type: 'tapWedge', hole: ids[0]!, energyJ: 40 });
    const taps = bench.heard.filter((event) => event.type === 'wedged');
    expect(taps.some((tap) => tap.stuck && tap.wear.bendRad > 0)).toBe(true);
    // Up to there its note rose with the load.
    const notes = taps.filter((tap) => !tap.stuck).map((tap) => tap.noteHz);
    expect(notes).toEqual([...notes].sort((a, b) => a - b));
  });
});

const drillFor = (tool: ToolEdge, blows: number, from: Vec3, turnRad = 0.7) => {
  const bench = openBench(OPENED);
  const { at } = lookAt(bench, from, [1, 0, 0])!;
  let edge = tool, hole: number | null = null, depthM = 0, jams = 0;
  for (let i = 0; i < blows; i++) {
    drill(bench, { type: 'drill', hole, at, dir: [1, 0, 0], energyJ: 45, turnRad, edge, wet: true });
    const said = bench.heard.at(-1)!;
    if (said.type !== 'drilled') throw new Error(JSON.stringify(said));
    ({ hole, depthM } = said);
    jams += Number(said.jammed);
    edge = worn(edge, said.wear);
  }
  return { depthM, edge, jams };
};
const IN_LIMESTONE: Vec3 = [19, 1.05, 5.2], IN_HARD: Vec3 = [29, 0.5, 5];

describe('claim 5: drills', () => {
  it('a well-tempered one goes deeper in 50 blows than a soft one or a brittle one, and the more so the harder the rock', () => {
    for (const from of [IN_LIMESTONE, IN_HARD]) {
      const good = drillFor(EDGES.steelDrill, 50, from).depthM;
      expect(good).toBeGreaterThan(drillFor(EDGES.softDrill, 50, from).depthM * 1.1);
      expect(good).toBeGreaterThan(drillFor(EDGES.brittleDrill, 50, from).depthM * 1.1);
    }
    const ratio = (from: Vec3) => drillFor(EDGES.steelDrill, 50, from).depthM / drillFor(EDGES.softDrill, 50, from).depthM;
    expect(ratio(IN_HARD)).toBeGreaterThan(ratio(IN_LIMESTONE) * 1.3);
  });

  it('at Workshop pace a sound one goes about 4 mm a blow in limestone and under 2 mm in hard rock', () => {
    expect(drillFor(EDGES.steelDrill, 20, IN_LIMESTONE).depthM / 20).toBeCloseTo(0.0038, 3);
    expect(drillFor(EDGES.steelDrill, 20, IN_HARD).depthM / 20).toBeLessThan(0.002);
  });

  it('one that is not turned cuts a slot and jams', () => {
    const turned = drillFor(EDGES.steelDrill, 20, IN_LIMESTONE), still = drillFor(EDGES.steelDrill, 20, IN_LIMESTONE, 0);
    expect(turned.jams).toBe(0);
    expect(still.jams).toBeGreaterThan(10);
    expect(still.depthM).toBeLessThan(turned.depthM / 3);
  });
});

describe('claim 10: what opens which ground', () => {
  const SHARP: ToolEdge = { ...EDGES.salvagedPick, radiusM: 0.0004 };
  const picks = [['as it was found', EDGES.salvagedPick], ['kept sharp at the grindstone', SHARP]] as const;
  const ironIn = (bench: Bench) => [...bench.bodies.all.values()].filter((body) => body.block?.cell.layer.id === 'ironstone').length;
  /** Before each new block the pick is made as sharp as it was at the start, if it is one that is kept so. */
  const keep = (kit: Kit, pick: ToolEdge) => () => {
    if (pick === SHARP) kit.pick = pick;
  };
  it.each(picks)('the first lens can be reached with the salvaged pick %s, the bar and a drill and wedges of bog iron, and the drill earns its place', (_, pick) => {
    const bench = openBench();
    const kit: Kit = { pick, drill: EDGES.bogDrill, wedge: EDGES.bogWedge, keen: EDGES.bogDrill.radiusM };
    const { blows, drillBlows, taps } = drive(bench, [20.2, 0.1, 4.5], [22, 1.5, 5.8], kit, keep(kit, pick));
    expect(ironIn(bench)).toBeGreaterThan(0);
    expect(drillBlows).toBeGreaterThanOrEqual(200);
    expect(blows + drillBlows + taps).toBeLessThan(1200);
  });
  it.each(picks)('the pick %s and the bar alone win limestone, and never reach it, however wide and far they work', (_, pick) => {
    const bench = openBench();
    const kit: Kit = { pick };
    drive(bench, [20.2, 0.1, 4.4], [24.6, 1.8, 5.9], kit, keep(kit, pick));
    expect([...bench.bodies.all.values()].filter((body) => body.block).length).toBeGreaterThan(10);
    expect(ironIn(bench)).toBe(0);
  });
  it('blows on the middle of a sound face of ironstone only chip it; its cracks, the drill and the wedges bring it out', () => {
    let tried = 0, won = 0;
    for (const y of [0.5, 0.8, 1.1, 1.4]) for (const z of [4.2, 4.5, 4.8, 5.1]) {
      const bench = openBench(OPENED);
      const seen = lookAt(bench, [22, y, z], [1, 0, 0]);
      if (!seen || seen.block.cell.layer.id !== 'ironstone' || massOf(seen.block) < 60) continue;
      const { block } = seen, face = block.solid.faces[seen.face]!, middle = middleOf(face.loop);
      // Farther from every crack than the pick reaches.
      if (block.solid.faces.some((one) => one !== face && dot(one.n, one.loop[0]!) - dot(one.n, middle) < 0.1)) continue;
      const still = () => bench.mass.blocks(block.cell).find(({ id }) => id === block.id);
      const opened = (one: Block) => Math.max(...bench.mass.touch(one).contacts.map((contact) => bench.mass.opened(one, contact)));
      if (opened(block) > 0) continue;
      let pick: ToolEdge = SHARP;
      for (let i = 0; i < 400; i++) {
        blow(bench, { type: 'blow', at: middle, dir: scale(face.n, -1), energyJ: 90, edge: pick });
        const said = bench.heard.at(-1);
        if (said?.type === 'chipped') pick = worn(pick, said.wear);
        bench.heard.length = 0;
      }
      tried++;
      expect(still(), `${y}, ${z}`).toBeDefined();
      expect(opened(still()!), 'no crack has begun to open').toBe(0);
      won += Number(winBlock(bench, still()!, { pick: SHARP, drill: EDGES.bogDrill, wedge: EDGES.bogWedge, keen: EDGES.bogDrill.radiusM }, noWork()));
    }
    expect(tried).toBeGreaterThan(2);
    expect(won).toBeGreaterThan(0);
  });

  it('hard rock gives nothing to the salvaged pick and the bar, nor to a drill of bog iron', () => {
    const bench = openBench(OPENED);
    const kit = { pick: EDGES.salvagedPick as ToolEdge, drill: EDGES.bogDrill as ToolEdge, wedge: EDGES.bogWedge as ToolEdge };
    drive(bench, [30.2, -0.5, 4.2], [30.9, 1.2, 5.8], kit);
    expect([...bench.bodies.all.values()].filter((body) => body.block)).toEqual([]);
    expect(kit.drill.radiusM, 'and the drill is ruined').toBeGreaterThan(0.002);
  });

  it('and it parts for a drill and wedges of steel', () => {
    const bench = openBench(OPENED);
    const drills: number[] = [];
    for (const block of bench.mass.near([30.2, -0.4, 4.2], [30.4, 1.2, 5.8])) {
      const kit = { pick: EDGES.steelPick as ToolEdge, drill: EDGES.steelDrill as ToolEdge, wedge: EDGES.steelWedge as ToolEdge };
      if (massOf(block) > 200 && wedgeOff(bench, block, kit, noWork(), 3, 60, 0.12)) drills.push(kit.drill.radiusM);
    }
    expect(drills.length).toBeGreaterThan(2);
    expect(Math.min(...drills), 'and the drill still cuts').toBeLessThan(0.0015);
  });
});

describe('claim 11: bog iron at 0.25 % phosphorus', () => {
  const splitBed = (tapJ: number) => {
    const bench = openBench(OPENED);
    const kit = { pick: EDGES.salvagedPick as ToolEdge, drill: EDGES.bogDrill as ToolEdge, wedge: EDGES.bogWedge as ToolEdge };
    const iron = bench.mass.near([22.8, 0.1, 3.8], [22.9, 1.9, 5.4]).filter((block) => block.cell.layer.id === 'ironstone' && massOf(block) > 60);
    for (const block of iron) {
      bench.heard.length = 0;
      if (wedgeOff(bench, block, kit, noWork(), 3, tapJ) && bench.heard.some((event) => event.type === 'split' && event.plane === 'bed' && event.holes.length === 3)) break;
    }
    const split = bench.heard.find((event) => event.type === 'split');
    const broke = bench.heard.filter((event) => 'wear' in event && event.wear.broke).length;
    return { split, broke, kit };
  };
  it('a drill and three wedges of it survive one whole split along a bed of ironstone with light and medium blows', () => {
    for (const tapJ of [12, 35]) {
      const { split, broke, kit } = splitBed(tapJ);
      expect(split).toMatchObject({ plane: 'bed', clean: true });
      expect(broke).toBe(0);
      expect(kit.drill.radiusM, 'the drill still cuts').toBeLessThan(0.003);
    }
  });
  it('with full blows a wedge can break, and one of plain soft iron does not', () => {
    const breaks = (edge: ToolEdge, energyJ: number) => {
      const bench = openBench();
      const { at } = lookAt(bench, IN_LIMESTONE, [1, 0, 0])!;
      let broken = 0;
      for (let i = 0; i < 30; i++) {
        drill(bench, { type: 'drill', hole: null, at, dir: [1, 0, 0], energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
        const { id } = [...bench.holes.values()].at(-1)!;
        bench.holes.get(id)!.depthM = 0.1;
        setWedge(bench, { type: 'setWedge', hole: id, edge });
        tapWedge(bench, { type: 'tapWedge', hole: id, energyJ });
        broken += Number(bench.heard.some((event) => event.type === 'wedged' && event.wear.broke === 'body'));
        bench.heard.length = 0;
        bench.holes.clear();
      }
      return broken;
    };
    expect(breaks(EDGES.bogWedge, 60)).toBeGreaterThan(3);
    expect(breaks(EDGES.bogWedge, 35)).toBe(0);
    expect(breaks({ ...EDGES.bogWedge, hardnessHV: 110, toughness01: 0.95 }, 60)).toBe(0);
  });
  it('a wedge of clean iron never snaps, however hard and often it is struck: it bends, and holds less for it', () => {
    /** Sixty wedges, five blows on each or until the rock parts. */
    const struck = (edge: ToolEdge, energyJ: number) => {
      const bench = openBench(), said = { blows: 0, broke: 0, bentRad: 0 };
      const { at } = lookAt(bench, IN_LIMESTONE, [1, 0, 0])!;
      for (let i = 0; i < 60; i++) {
        drill(bench, { type: 'drill', hole: null, at, dir: [1, 0, 0], energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
        const hole = [...bench.holes.values()].at(-1);
        if (!hole) break;
        hole.depthM = 0.1;
        setWedge(bench, { type: 'setWedge', hole: hole.id, edge });
        for (let blow = 0; blow < 5 && hole.wedge && bench.holes.has(hole.id); blow++) {
          bench.heard.length = 0;
          // In turn with others that hold as much, so that none is ahead.
          hole.wedge.forceN = 10_000;
          tapWedge(bench, { type: 'tapWedge', hole: hole.id, energyJ });
          for (const event of bench.heard) if (event.type === 'wedged') {
            said.blows++;
            said.broke += Number(event.wear.broke !== undefined);
            said.bentRad += event.wear.bendRad;
          }
        }
        bench.holes.clear();
      }
      return said;
    };
    const clean = { ...EDGES.bogWedge, hardnessHV: 110, toughness01: 0.95 };
    // The sledge on a wedge gives 110 J; twice that is more than anybody can.
    for (const energyJ of [110, 220]) {
      const { blows, broke, bentRad } = struck(clean, energyJ);
      expect(broke, `${energyJ} J`).toBe(0);
      expect(blows).toBeGreaterThan(250);
      expect(bentRad / blows, `${energyJ} J: a bend to be seen after ten blows`).toBeGreaterThan(0.005);
    }
    expect(struck(clean, 60).bentRad, 'and what it can bear leaves it straight').toBe(0);
    expect(struck(EDGES.bogWedge, 110).broke, 'bog iron snaps as it did').toBeGreaterThan(30);
  });
});

describe('the wedge trial', () => {
  /** Two holes in a loose block and a wedge in each, struck in turn: how many blows it took, and whether one broke. */
  const trial = (edge: ToolEdge, energyJ: number) => {
    const core = createRock({ scene: 'block', drillGain: 8 });
    const holes: number[] = [];
    for (const x of [-0.09, 0.09]) {
      let hole: number | null = null;
      for (let i = 0; i < 40; i++) {
        core.handle({ type: 'drill', hole, at: [x, 0.3, 0], dir: [0, -1, 0], energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
        for (const event of core.events()) if (event.type === 'drilled') ({ hole } = event);
      }
      holes.push(hole!);
      core.handle({ type: 'setWedge', hole: hole!, edge });
    }
    const said = { taps: 0, broke: 0, split: false };
    for (; said.taps < 60 && !said.split; said.taps++) {
      core.handle({ type: 'tapWedge', hole: holes[said.taps % 2]!, energyJ });
      for (const event of core.events()) {
        if (event.type === 'split') said.split = true;
        if (event.type === 'wedged' && event.wear.broke) {
          said.broke++;
          core.handle({ type: 'setWedge', hole: event.hole, edge });
        }
      }
    }
    for (let t = 0; t < 140; t++) core.step();
    return { ...said, bodies: core.snapshot().bodies };
  };
  it('a sound wedge splits the loose block in two; a cold-short one breaks under the same full blows', () => {
    const sound = trial(EDGES.steelWedge, 60), short = trial({ ...EDGES.bogWedge, toughness01: 0.2 }, 60);
    expect(sound).toMatchObject({ split: true, broke: 0 });
    expect(sound.bodies).toHaveLength(2);
    expect(sound.bodies.reduce((sum, body) => sum + body.massKg, 0)).toBeCloseTo(140.4, 1);
    expect(short.broke).toBeGreaterThan(0);
  });
});

describe('holes and what stands in them', () => {
  const lostIn = (events: readonly RockEvent[]) => events.flatMap((event) => (event.type === 'holesLost' ? event.holes : []));
  /** The block of the wedge trial with two holes in it and a wedge in each. */
  const wedged = () => {
    const core = createRock({ scene: 'block', drillGain: 8 }), holes: number[] = [];
    for (const x of [-0.09, 0.09]) {
      let hole: number | null = null;
      for (let i = 0; i < 30; i++) {
        core.handle({ type: 'drill', hole, at: [x, 0.3, 0], dir: [0, -1, 0], energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
        for (const event of core.events()) if (event.type === 'drilled') ({ hole } = event);
      }
      holes.push(hole!);
      core.handle({ type: 'setWedge', hole: hole!, edge: EDGES.steelWedge });
    }
    return { core, holes };
  };
  it('are named when the sledge breaks the loose block they are in, and lie where it was', () => {
    for (const at of [[0.02, 0.3, 0.12], [0.15, 0.3, -0.1], [-0.2, 0.3, 0.05]] as Vec3[]) {
      const { core, holes } = wedged(), heard: RockEvent[] = [];
      for (let i = 0; i < 12 && !heard.some((event) => event.type === 'split'); i++) {
        core.handle({ type: 'blow', at, dir: [0, -1, 0], energyJ: 180, edge: EDGES.sledge });
        heard.push(...core.events());
      }
      expect(heard.find((event) => event.type === 'split')).toMatchObject({ holes: [] });
      expect(lostIn(heard).sort()).toEqual([...holes].sort());
      const { at: lie } = heard.find((event) => event.type === 'holesLost')!;
      expect(Math.hypot(lie[0], lie[1] - 0.3, lie[2])).toBeLessThan(0.4);
      expect(core.snapshot().holes).toEqual([]);
    }
  });

  it('stay with their own block when it stands and the one beside it is chipped or comes away', () => {
    let stood = 0, moved = 0;
    for (const inM of [0.001, 0.002, 0.003]) {
      const bench = openBench();
      const { mass } = bench;
      // Holes along the cracks of the face, each this far inside one of the two blocks that meet there.
      const pairs = mass.near([20.2, 0.2, 4.5], [20.22, 1.7, 5.9]).flatMap((own) => mass.touch(own).contacts.flatMap(({ other, face: { n }, at }) => {
        if (!other || Math.abs(n[0]) > 0.35) return [];
        const dir = unit([1 - n[0] * n[0], -n[0] * n[1], -n[0] * n[2]]), mouth = add(add(at, dir, (20.2 - at[0]) / dir[0]), n, -inM);
        return mass.isOpen(add(mouth, [-0.05, 0, 0])) && mass.blockAt(add(mouth, dir, 0.012)) === own ? [{ own, other, dir, mouth, n }] : [];
      })).slice(0, 24);
      for (const { own, other, dir, mouth, n } of pairs) {
        if (!mass.blocks(own.cell).includes(own) || !mass.blocks(other.cell).includes(other)) continue;
        const hole = { id: mass.newId(), body: null, at: mouth, dir, depthM: 0.1, radiusM: 0.014, dust01: 0, jammed: false, wedge: { forceN: 0, load01: 0, bentRad: 0, edge: EDGES.bogWedge } };
        bench.holes.set(hole.id, hole);
        const from = bench.heard.length, seen = add(mouth, n, 0.12);
        for (let i = 0; i < 40 && mass.blocks(other.cell).includes(other); i++) blow(bench, { type: 'blow', at: seen, dir: [1, 0, 0], energyJ: 90, edge: EDGES.steelPick });
        const now = bench.holes.get(hole.id);
        if (mass.blocks(own.cell).includes(own)) {
          expect(now, 'its block stands').toMatchObject({ body: null, at: mouth, depthM: 0.1 });
          stood++;
        } else {
          expect(now !== undefined || lostIn(bench.heard.slice(from)).includes(hole.id), 'it is somewhere, or named').toBe(true);
          moved++;
        }
        bench.holes.clear();
      }
    }
    expect(stood).toBeGreaterThan(25);
    expect(moved).toBeLessThan(stood);
  });

  it('no wedge vanishes without a word, whatever is done to the rock round it', () => {
    const core = createRock({ scene: 'hill', drillGain: 8 }), standing = new Set<number>(), told: string[] = [];
    core.handle({ type: 'player', at: [19, 0, 5.2], heightM: 1.75, lampLit: true });
    const hear = () => {
      for (const event of core.events()) {
        if (event.type === 'split' || event.type === 'holesLost') for (const hole of event.holes) if (standing.delete(hole)) told.push(event.type);
        if (event.type === 'wedged' && event.wear.broke) standing.delete(event.hole);
      }
    };
    const face = (i: number): Vec3 => [20.2, 0.25 + 1.4 * ((i * 0.618) % 1), 4.6 + 1.2 * ((i * 0.414) % 1)];
    const wedge = (from: number, to: number) => {
      for (let i = from; i < to; i++) {
        let hole: number | null = null;
        for (let n = 0; n < 24; n++) {
          core.handle({ type: 'drill', hole, at: face(i), dir: [1, 0, 0], energyJ: 45, turnRad: 0.7, edge: EDGES.steelDrill, wet: true });
          for (const event of core.events()) if (event.type === 'drilled') ({ hole } = event);
        }
        if (hole === null) continue;
        core.handle({ type: 'setWedge', hole, edge: EDGES.steelWedge });
        if (core.events().every((event) => event.type !== 'refused')) standing.add(hole);
      }
    };
    const inRock = () => core.snapshot().holes.filter((hole) => hole.wedge).map((hole) => hole.id).sort((a, b) => a - b);
    wedge(0, 16);
    const set = standing.size;
    expect(set).toBeGreaterThan(8);
    const work = () => {
      for (let i = 0; i < 260; i++) {
        core.handle(i % 4 === 3 ? { type: 'pry', at: face(i + 7), dir: [1, 0, 0], torqueNm: 300, edge: EDGES.bar } : { type: 'blow', at: face(i + 7), dir: [1, 0, 0], energyJ: 90, edge: EDGES.steelPick });
        core.step();
        hear();
      }
      expect(inRock()).toEqual([...standing].sort((a, b) => a - b));
    };
    work();
    core.handle({ type: 'fire', at: [19.9, 0, 5.2], woodKg: 80 });
    core.handle({ type: 'advance', hours: 2 });
    hear();
    expect(inRock()).toEqual([...standing].sort((a, b) => a - b));
    // Hot rock gives where it did not before.
    work();
    // What lies loose is beaten small and carried away, wedges and all.
    for (let i = 0; i < 400; i++) {
      const loose = core.snapshot().bodies.filter((body) => body.kind === 'block');
      if (!loose.length) break;
      const body = loose[i % loose.length]!;
      if (i % 3) core.handle({ type: 'blow', at: body.position, dir: [0, -1, 0], energyJ: 180, edge: EDGES.sledge });
      else core.handle({ type: 'take', body: body.id, maxKg: 25 });
      hear();
    }
    expect(inRock()).toEqual([...standing].sort((a, b) => a - b));
    expect(told.length + standing.size).toBe(set);
    expect(told).toContain('holesLost');
  });
});

describe('ore', () => {
  it('that comes out whole is worth about three times as much as ore that was pounded to rubble, and its dust is not limestone', () => {
    const bench = openBench(OPENED);
    const block = bench.mass.near([22.8, 0.1, 3.8], [22.9, 1.9, 5.4]).find((one) => one.cell.layer.id === 'ironstone' && massOf(one) > 60)!;
    const whole = kgOf(block.solid.volume, block.cell);
    // A block of it holds enough for about two smelts, and a third of it or less is ore.
    expect(block.cell.ore01).toBeLessThan(0.34);
    free(bench, block, { dir: [-1, 0, 0] });
    for (let i = 0; i < 400; i++) {
      const lump = [...bench.bodies.all.values()].find((body) => body.block);
      if (!lump) break;
      blow(bench, { type: 'blow', at: lump.at, dir: [0, -1, 0], energyJ: 180, edge: EDGES.sledge });
    }
    const beaten: Record<string, number> = {};
    for (const body of bench.bodies.all.values()) {
      expect(body.block).toBeNull();
      for (const [stuff, kg] of Object.entries(body.kg)) beaten[stuff] = (beaten[stuff] ?? 0) + kg;
    }
    expect(whole.hematite! / beaten.hematite!).toBeCloseTo(3, 0);
    expect(beaten.limestone).toBeCloseTo(whole.limestone!, 6);
    expect(sumKg(beaten)).toBeCloseTo(sumKg(whole), 6);
  });
});
