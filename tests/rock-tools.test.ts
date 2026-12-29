/** The physical claims of docs/03 §11 about tools: what opens which ground, what it costs, and what bad iron does there. */
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../src/contracts/rock';
import type { ToolEdge } from '../src/contracts/tool';
import { massOf, type Block } from '../src/rock/mass';
import { middleOf } from '../src/rock/solid';
import { dot, scale } from '../src/rock/vec';
import { blow, drill, setWedge, tapWedge } from '../src/rock/work';
import { drive, noWork, wedgeOff, winBlock, type Kit } from './helpers/miner';
import { EDGES, lookAt, openBench, OPENED, worn, type Bench } from './helpers/rockBench';

const IN_LIMESTONE: Vec3 = [19, 1.05, 5.2];

describe('claim 10: what opens which ground', () => {
  const SHARP: ToolEdge = { ...EDGES.salvagedPick, radiusM: 0.0004 };
  /** `most`: strokes of any kind that the way to the first iron may take. */
  const picks = [['as it was found', EDGES.salvagedPick, 2000], ['kept sharp at the grindstone', SHARP, 1200]] as const;
  const ironIn = (bench: Bench) => [...bench.bodies.all.values()].filter((body) => body.block?.cell.layer.id === 'ironstone').length;
  /** Before each new block the pick is made as sharp as it was at the start, if it is one that is kept so. */
  const keep = (kit: Kit, pick: ToolEdge) => () => {
    if (pick === SHARP) kit.pick = pick;
  };
  it.each(picks)('the first lens can be reached with the salvaged pick %s, the bar and a drill and wedges of bog iron, and the drill earns its place', (_, pick, most) => {
    const bench = openBench();
    const kit: Kit = { pick, drill: EDGES.bogDrill, wedge: EDGES.bogWedge, keen: EDGES.bogDrill.radiusM };
    const { blows, drillBlows, taps } = drive(bench, [20.2, 0.1, 4.5], [22, 1.5, 5.8], kit, keep(kit, pick));
    expect(ironIn(bench)).toBeGreaterThan(0);
    expect(drillBlows).toBeGreaterThanOrEqual(200);
    expect(blows + drillBlows + taps).toBeLessThan(most);
  });
  it.each(picks)('the pick %s and the bar alone win limestone, and never reach it, however wide and far they work', (_, pick) => {
    const bench = openBench();
    const kit: Kit = { pick };
    drive(bench, [20.2, 0.1, 4.4], [24.6, 1.8, 5.9], kit, keep(kit, pick));
    expect([...bench.bodies.all.values()].filter((body) => body.block).length).toBeGreaterThan(10);
    expect(ironIn(bench)).toBe(0);
  });
  /** Twenty-four blows close beside the cracks of one block of the old face: whether any of them opened one. */
  it.each([['ground at the wheel', 0.0007, true], ['only just too thick', 0.0017, false], ['only drawn out at the anvil', 0.0034, false]] as const)('a pick %s: what it does to the joints of the old face', (_, radiusM, opens) => {
    const bench = openBench();
    const spots = [[0.78, 5.38], [0.61, 5.32], [0.79, 4.94], [0.93, 5.18], [0.6, 5.09]] as const;
    let started = 0;
    for (let i = 0; i < 24; i++) {
      const [y, z] = spots[i % spots.length]!, seen = lookAt(bench, [19.1, y, z], [1, 0, 0])!;
      const open = () => bench.mass.touch(seen.block).contacts.reduce((sum, one) => sum + (one.other ? bench.mass.opened(seen.block, one) : 0), 0);
      const was = open();
      blow(bench, { type: 'blow', at: seen.at, dir: [1, 0, 0], energyJ: 90, edge: { ...EDGES.salvagedPick, radiusM } });
      started += Number(bench.mass.blocks(seen.block.cell).includes(seen.block) && open() > was + 1e-6);
    }
    expect(started > 0).toBe(opens);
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
