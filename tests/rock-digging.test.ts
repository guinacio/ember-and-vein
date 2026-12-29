/** The digging rules alone, and with the real rock behind them: hands in, blocks out (docs/03 §4 and §10). */
import { describe, expect, it } from 'vitest';
import type { MiningIntent, MiningStep, MiningTool, RockHit } from '../src/contracts/mining';
import type { RockCommand, RockEvent, Vec3 } from '../src/contracts/rock';
import type { ToolEdge } from '../src/contracts/tool';
import { NOTHING_LEARNT, practised, told } from '../src/game/lessons';
import { mining } from '../src/game/mining';
import { createRock } from '../src/rock/rockCore';
import { blow as strike } from '../src/rock/work';
import { EDGES, lookAt, openBench } from './helpers/rockBench';

const FRAME_S = 1 / 60;
const EDGE: Record<MiningTool, ToolEdge> = { pick: EDGES.salvagedPick, sledge: EDGES.sledge, hammer: EDGES.sledge, drill: EDGES.steelDrill, wedge: EDGES.steelWedge, bar: EDGES.bar };
const wall = (at: Vec3, on: RockHit['on'] = { is: 'rock' }): RockHit => ({ at, normal: [-1, 0, 0], dir: [1, 0, 0], distanceM: 1, layer: 'limestone', plane: 'cut', ore01: 0, wet01: 0, on });

/** Hands for one tool at one place. `say` hears everything the rules give back. */
function hands(tool: MiningTool, look: () => RockHit | null, send: (command: RockCommand) => void = () => {}) {
  let state = mining.start();
  let last: MiningStep<unknown> | null = null;
  const sent: RockCommand[] = [], remarks: string[] = [];
  const frame = (more: Partial<MiningIntent> = {}, seconds = FRAME_S) => {
    last = mining.step(state, { dtS: seconds, work: false, workReleased: false, lean: false, wheel: 0, fine: false, tool: { is: tool, edge: EDGE[tool] }, wet: false, hit: look(), ...more });
    state = last.state;
    if (last.remark) remarks.push(last.remark.key);
    for (const command of last.commands) {
      sent.push(command);
      send(command);
    }
    return last;
  };
  return {
    sent, remarks, frame, last: () => last!,
    hear: (event: RockEvent) => void (state = mining.heard(state, event)),
    release: () => void (state = mining.release(state)),
    swing(heldS: number, more: Partial<MiningIntent> = {}) {
      for (let t = 0; t < heldS - 1e-9; t += FRAME_S) frame({ work: true, ...more });
      frame({ workReleased: true, ...more });
    },
  };
}

describe('the hands', () => {
  it('teaches the swing, then listening, and no more of either once they are known', () => {
    const { prompt } = hands('pick', () => wall([20.2, 1, 5])).frame();
    let learnt = NOTHING_LEARNT;
    const said: (string | null)[] = [];
    for (let press = 0; press < 12; press++) {
      const words = told(prompt, learnt);
      if (words !== said.at(-1)) said.push(words);
      learnt = practised(prompt, learnt, (key) => key === 'left', 1);
    }
    expect(said).toEqual([expect.stringMatching(/^Hold left mouse, then let go — swing/), expect.stringMatching(/^Quick tap — listen to the rock/), null]);
  });

  it('a quick tap listens and a held swing strikes, harder the longer it was held', () => {
    for (const tool of ['pick', 'hammer', 'sledge'] as const) {
      const one = hands(tool, () => wall([20.2, 1, 5]));
      one.swing(0.1);
      one.swing(0.4);
      one.swing(1.2);
      expect(one.sent.map((command) => command.type), tool).toEqual(['tap', 'blow', 'blow']);
      const [, half, full] = one.sent as { energyJ: number }[];
      expect(half!.energyJ).toBeLessThan(full!.energyJ);
    }
  });

  it('a swing lands once, not at all in the air, and not after the hands let go of it', () => {
    const one = hands('pick', () => wall([20.2, 1, 5]));
    one.swing(0.8);
    one.frame({ workReleased: true });
    expect(one.sent).toHaveLength(1);
    for (let i = 0; i < 40; i++) one.frame({ work: true });
    one.release();
    one.frame({ workReleased: true });
    expect(one.sent).toHaveLength(1);
    const air = hands('pick', () => null);
    air.swing(0.8);
    expect(air.sent).toEqual([]);
    expect(air.last().prompt).toBeNull();
  });

  it('shift keeps the swing short', () => {
    const one = hands('wedge', () => wall([20.2, 1, 5], { is: 'hole', hole: 3, wedged: true }));
    one.swing(2, { fine: true });
    one.swing(2);
    const [soft, hard] = one.sent as { energyJ: number }[];
    expect(soft!.energyJ).toBeLessThan(0.5 * hard!.energyJ);
  });

  it('a push is counted by the rock\'s ticks, whatever the frame rate', () => {
    const count = (frameS: number) => {
      const one = hands('bar', () => wall([20.2, 1, 5], { is: 'crack' }));
      for (let t = 0; t < Math.round(2 / frameS); t++) expect(one.frame({ lean: true }, frameS).rooted).toBe(true);
      return one.sent.length;
    };
    expect(count(1 / 144)).toBeCloseTo(40, -0.5);
    expect(count(1 / 20)).toBeCloseTo(40, -0.5);
  });

  it('a push the rock refuses stops until the hands try again', () => {
    const one = hands('bar', () => wall([20.2, 1, 5]));
    for (let i = 0; i < 6; i++) one.frame({ lean: true });
    const before = one.sent.length;
    one.hear({ tick: 1, type: 'refused', why: 'There is no crack there for the bar.' });
    for (let i = 0; i < 30; i++) expect(one.frame({ lean: true }).rooted).toBe(false);
    expect(one.sent.length).toBe(before);
    one.frame();
    for (let i = 0; i < 6; i++) one.frame({ lean: true });
    expect(one.sent.length).toBeGreaterThan(before);
  });

  it('the drill says what it would run along, and names a wedge that is far ahead', () => {
    expect(hands('drill', () => wall([20.2, 1, 5])).frame().prompt).toContain('along the bed');
    expect(hands('drill', () => ({ ...wall([20.2, 1, 5]), plane: 'bed' as const, normal: [0, 1, 0] as Vec3 })).frame().prompt).toContain('across the grain');
    const wedge = hands('wedge', () => wall([20.2, 1, 5], { is: 'hole', hole: 1, wedged: true }));
    wedge.hear({ tick: 1, type: 'wedged', hole: 1, load01: 0.4, noteHz: 300, wear: { dullM: 0, chipM: 0, bendRad: 0.01, mushroomM: 0 }, stuck: true });
    wedge.frame();
    expect(wedge.remarks).toEqual(['mining:stuck']);
  });
});

describe('a pick that has lost its point', () => {
  const blow = (radiusM: number, kg: Record<string, number>, on?: RockHit['on'], bounced = false) => {
    const one = hands('pick', () => wall([5.5, 0, 12], on));
    one.swing(1, { tool: { is: 'pick', edge: { ...EDGES.salvagedPick, radiusM } } });
    one.hear({ tick: 1, type: 'chipped', at: [5.5, 0, 12], kg, wear: { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 }, bounced, sparks01: 0 });
    one.frame();
    return one.remarks;
  };
  it('says what it wants when a blow brings nothing, and only then', () => {
    expect(blow(0.0057, {})).toEqual(['mining:blunt']);
    expect(blow(0.0057, { peat: 0.4 })).toEqual([]);
    expect(blow(0.0034, {}), 'drawn out').toEqual([]);
    expect(blow(0.0057, {}, { is: 'body', body: 3, massKg: 9 }), 'a round face breaks a loose block better').toEqual([]);
  });
  it('is sent on to the wheel when it was only drawn out and bounces off the rock', () => {
    expect(blow(0.0034, {}, undefined, true)).toEqual(['mining:unground']);
    expect(blow(0.0057, {}, undefined, true), 'the anvil comes first').toEqual(['mining:blunt']);
    expect(blow(0.0007, {}, undefined, true), 'ground: it struck away from the cracks').toEqual([]);
  });

  /** Forty blows about the edge of the bog. */
  const dig = (radiusM: number) => {
    const bench = openBench();
    let kg = 0, nothing = 0;
    for (let i = 0; i < 40; i++) {
      const turn = (i % 8) * Math.PI / 4, dir: Vec3 = [0.12 * Math.cos(turn), -1, 0.45 + 0.12 * Math.sin(turn)];
      strike(bench, { type: 'blow', at: lookAt(bench, [5.5, 1.62, 11], dir, 4)!.at, dir, energyJ: 90, edge: { ...EDGES.salvagedPick, radiusM } });
      const won = bench.heard.reduce((sum, event) => (event.type === 'chipped' ? sum + Object.values(event.kg).reduce((a, b) => a + b, 0) : sum), 0);
      kg += won;
      nothing += Number(won === 0);
      bench.heard.length = 0;
    }
    return { kg, nothing };
  };
  it('is worth drawing out for the bog: as it lies in the ruin, against what a first forging gives it', () => {
    const found = dig(0.0057), drawn = dig(0.0034);
    expect(found.nothing).toBeGreaterThan(8);
    expect(drawn.nothing).toBeLessThan(3);
    expect(drawn.kg).toBeGreaterThan(1.4 * found.kg);
  });
});

it('a drill without an edge says so at its first blows, and a thin one or a jammed one does not', () => {
  const blow = (radiusM: number, jammed = false) => {
    const one = hands('drill', () => wall([20.2, 1, 5]));
    one.swing(1, { tool: { is: 'drill', edge: { ...EDGE.drill, radiusM } } });
    one.hear({ tick: 1, type: 'drilled', hole: 1, at: [20.2, 1, 5], dir: [1, 0, 0], depthM: 0.02, stepM: 0.0004, dust01: 0.1, jammed, noteHz: 300, wear: { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 } });
    one.frame();
    return one.remarks;
  };
  expect(blow(0.005)).toEqual(['mining:thick']);
  expect(blow(0.0004)).toEqual([]);
  expect(blow(0.005, true)).toEqual(['mining:jam']);
});

describe('at a prop', () => {
  const post = () => wall([18.6, 1, 4.5], { is: 'prop', prop: -2 });
  it('a hammer or a sledge knocks it out with a swing, and nothing else is done to it', () => {
    const prompts = new Set<string>();
    for (const tool of ['hammer', 'sledge', 'pick', 'drill', 'wedge', 'bar'] as const) {
      const one = hands(tool, post);
      one.swing(0.1);
      expect(one.sent, `a quick tap with the ${tool}`).toEqual([]);
      one.frame({ lean: true });
      for (let i = 0; i < 20; i++) expect(one.frame({ lean: true }).rooted).toBe(false);
      one.swing(1);
      const knocks = tool === 'hammer' || tool === 'sledge';
      expect(one.sent, tool).toEqual(knocks ? [{ type: 'knockProp', id: -2 }] : []);
      expect(one.frame({ work: true }).charge01 !== null, `the ${tool} swings`).toBe(knocks);
      expect(one.last().prompt).toMatch(/prop/i);
      prompts.add(String(one.last().prompt));
    }
    expect(prompts.size).toBe(5);
  });
  it('the old set in the drift goes at one swing of the sledge', () => {
    const core = createRock({ scene: 'hill', drillGain: 8 });
    core.handle({ type: 'player', at: [17.6, 0, 5.2], heightM: 1.75, lampLit: true });
    const standing = core.snapshot().props.length;
    const one = hands('sledge', post, (command) => core.handle(command, 1));
    one.swing(1);
    expect(core.snapshot().props.length).toBe(standing - 1);
  });
});

describe('at a hole', () => {
  const drilled = (hole: number, dust01: number, z: number): RockEvent => ({ tick: 1, type: 'drilled', hole, at: [20.2, 1, z], dir: [1, 0, 0], depthM: 0.1, stepM: 0.003, dust01, jammed: false, noteHz: 800, wear: { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 } });
  it('drilled before, the drill goes on with it and the right button draws its dust', () => {
    let at = 1;
    const one = hands('drill', () => wall([20.2, 1, 5 + at / 5], { is: 'hole', hole: at, wedged: false }));
    one.hear(drilled(1, 0.9, 5.2));
    one.hear(drilled(2, 0.3, 5.4));
    expect(one.frame().prompt).toContain('turn it a little');
    one.frame({ lean: true });
    one.swing(0.6);
    expect(one.sent).toMatchObject([{ type: 'clearHole', hole: 1 }, { type: 'drill', hole: 1 }]);
    at = 2;
    expect(one.frame().prompt).toContain('turn it a little');
    one.frame({ lean: true });
    expect(one.sent.at(-1)).toEqual({ type: 'clearHole', hole: 2 });
  });
  it('with a wedge in it, a click of the bar draws the wedge, and the drill leaves it be', () => {
    const wedged = () => wall([20.2, 1, 5], { is: 'hole', hole: 4, wedged: true });
    const bar = hands('bar', wedged);
    expect(bar.frame().prompt).toContain('draw the wedge');
    bar.swing(0.05);
    expect(bar.sent).toEqual([{ type: 'pullWedge', hole: 4 }]);
    const drill = hands('drill', wedged);
    drill.frame({ lean: true });
    expect(drill.sent).toEqual([]);
  });
  it('that went with its rock is forgotten', () => {
    const one = hands('drill', () => wall([20.2, 1, 5.2]));
    one.frame();
    one.hear(drilled(1, 0.3, 5.2));
    expect(one.frame().prompt).toContain('turn it a little');
    one.hear({ tick: 2, type: 'holesLost', holes: [1], at: [20, 0, 5.2] });
    expect(one.frame().prompt).toContain('start a hole');
  });
});

it('every command that a tool can cause can be reached', () => {
  const places: RockHit['on'][] = [{ is: 'rock' }, { is: 'crack' }, { is: 'body', body: 5, massKg: 30 }, { is: 'hole', hole: 3, wedged: false }, { is: 'hole', hole: 3, wedged: true }, { is: 'prop', prop: 1 }];
  const sent = new Set<string>();
  for (const tool of Object.keys(EDGE) as MiningTool[]) for (const on of places) {
    const one = hands(tool, () => wall([20.2, 1, 5], on));
    one.swing(0.05);
    one.swing(1);
    one.frame({ lean: true }, 0.1);
    for (const { type } of one.sent) sent.add(type);
  }
  expect([...sent].sort()).toEqual(['blow', 'clearHole', 'drill', 'knockProp', 'pry', 'pullWedge', 'setWedge', 'tap', 'tapWedge']);
});

it('what a blow does to an edge is said by the tools and not here', () => {
  const one = hands('pick', () => wall([20.2, 1, 5]));
  for (const wear of [{ dullM: 0, chipM: 0.001, bendRad: 0, mushroomM: 0 }, { dullM: 0, chipM: 0, bendRad: 0.03, mushroomM: 0 }, { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0, broke: 'edge' as const }]) {
    one.hear({ tick: 1, type: 'chipped', at: [20.2, 1, 5], kg: {}, wear, bounced: false, sparks01: 0.5 });
    one.hear({ tick: 1, type: 'wedged', hole: 1, load01: 0, noteHz: 180, wear, stuck: false });
    one.frame();
  }
  expect(one.remarks).toEqual([]);
  one.hear({ tick: 1, type: 'chipped', at: [20.2, 1, 5], kg: {}, wear: { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 }, bounced: true, sparks01: 0.5 });
  one.frame();
  expect(one.remarks).toEqual(['mining:bounce']);
});

describe('with the real rock', () => {
  /** A miner at the bare face, whose reticle rests where `aim` says. The rock runs along with the frames. */
  const atFace = (tool: MiningTool, aim: { at: Vec3; on?: RockHit['on'] }, core = createRock({ scene: 'hill', drillGain: 8 })) => {
    const events: RockEvent[] = [];
    const one = hands(tool, () => wall(aim.at, aim.on), (command) => {
      core.handle(command, 1);
      core.step();
      for (const event of core.events()) {
        events.push(event);
        one.hear(event);
      }
    });
    return { ...one, core, events, aim };
  };

  it('a hole goes down only while the drill is turned between blows, and dust is drawn out with the right button', () => {
    const drill = (turned: boolean) => {
      const one = atFace('drill', { at: [20.2, 1, 5.2] });
      for (let i = 0; i < 24; i++) {
        if (turned) one.frame({ wheel: 2 });
        if (turned && i % 8 === 7) one.frame({ lean: true });
        one.swing(0.5);
      }
      const drilled = one.events.filter((event) => event.type === 'drilled');
      expect(new Set(drilled.map((event) => event.hole)).size, 'one hole').toBe(1);
      return { depthM: drilled.at(-1)!.depthM, one };
    };
    const good = drill(true), bad = drill(false);
    expect(good.depthM).toBeGreaterThan(0.06);
    expect(bad.depthM).toBeLessThan(good.depthM / 2);
    expect(bad.one.remarks).toContain('mining:jam');
    expect(bad.one.last().prompt).toContain('turn it');
    expect(good.one.sent.some((command) => command.type === 'clearHole')).toBe(true);
  });

  it('drill, set, drive in turn: the note climbs, and the rock parts', () => {
    const core = createRock({ scene: 'hill', drillGain: 8 });
    const holes: number[] = [];
    for (const z of [5.1, 5.24]) {
      const one = atFace('drill', { at: [20.2, 0.9, z] }, core);
      for (let i = 0; i < 40; i++) {
        one.frame({ wheel: 2 });
        if (i % 8 === 7) one.frame({ lean: true });
        one.swing(0.5);
      }
      const last = one.events.filter((event) => event.type === 'drilled').at(-1)!;
      expect(last.depthM).toBeGreaterThan(0.09);
      holes.push(last.hole);
    }
    const events: RockEvent[] = [];
    for (const hole of holes) {
      const set = atFace('wedge', { at: [20.2, 0.9, 5.1], on: { is: 'hole', hole, wedged: false } }, core);
      set.swing(0.05);
      expect(set.sent).toMatchObject([{ type: 'setWedge', hole }]);
    }
    for (let i = 0; i < 80 && !events.some((event) => event.type === 'split'); i++) {
      const one = atFace('hammer', { at: [20.2, 0.9, 5.1], on: { is: 'hole', hole: holes[i % 2]!, wedged: true } }, core);
      one.swing(0.4);
      events.push(...one.events);
    }
    const notes = events.flatMap((event) => (event.type === 'wedged' ? [event.noteHz] : []));
    expect(notes.length).toBeGreaterThan(2);
    expect(notes.at(-1)).toBeGreaterThan(notes[0]!);
    expect(events.some((event) => event.type === 'split')).toBe(true);
  });

  it('every event a person can hear has words for it', () => {
    const wear = { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 }, at: Vec3 = [0, 0, 0];
    expect(mining.caption({ tick: 0, type: 'heard', at, kind: 'drum', pitchHz: 100, lastsS: 0.4, gain: 1 })).toBe('Hollow behind');
    expect(mining.caption({ tick: 0, type: 'roof', at, level: 3, safety: 0.9 })).toBe('A sharp crack overhead');
    expect(mining.caption({ tick: 0, type: 'propBroke', id: 1 })).not.toBeNull();
    expect(mining.caption({ tick: 0, type: 'chipped', at, kg: {}, wear, bounced: false, sparks01: 0 })).toBeNull();
  });
});
