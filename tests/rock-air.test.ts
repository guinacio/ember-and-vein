/** The physical claims of docs/03 §11 about air, smoke and fire: claim 8, the table of §6, and fire-setting (§4.5). */
import { describe, expect, it } from 'vitest';
import { ROCK, type RockEvent, type Vec3 } from '../src/contracts/rock';
import type { ToolEdge } from '../src/contracts/tool';
import { createAir, FAINTS_S, FLAME_OUT } from '../src/rock/air';
import { BURNS_S, burn, lightFire, type Fire } from '../src/rock/fire';
import { THE_HILL, type Box, type Hill } from '../src/rock/hill';
import { massOf } from '../src/rock/mass';
import { sound } from '../src/rock/sound';
import { EDGES, openBench } from './helpers/rockBench';
import { winBlock } from './helpers/miner';

/** On from the old face to the hard ground, as a player would drive it. */
const HEADING: Box = { min: [20.1, 0, 4.5], max: [31, 1.9, 5.9] };
const shut: Hill = { ...THE_HILL, openings: [THE_HILL.openings[0]!, HEADING] };
/** The same with the old shaft cleared. */
const cleared: Hill = { ...THE_HILL, openings: [...shut.openings, { min: [25.6, 1.8, 4.9], max: [26.6, 8, 5.9] }] };
const END: Vec3 = [30.2, 0, 5.2], LENS: Vec3 = [22.6, 0, 5.2];

function open(hill: Hill, feet: Vec3) {
  const bench = openBench(hill);
  bench.player.at = feet;
  let fires: Fire[] = [];
  const air = createAir(bench, () => fires.map((fire) => ({ at: fire.at, heat01: 1 })));
  const events: RockEvent[] = bench.heard;
  return {
    bench, air, events, fires: () => fires,
    light: (at: Vec3, woodKg = 60) => lightFire(bench, air, fires, { type: 'fire', at, woodKg }),
    run(seconds: number) {
      for (let s = 0; s < seconds; s++) {
        fires = burn(bench, fires, 1);
        air.second();
        for (let t = 0; t < ROCK.hz; t++) air.breathe();
      }
    },
  };
}

describe('one opening', () => {
  it('keeps the first lens in air that a lamp burns tall in, however long the player works there', () => {
    const { air, run, events } = open(shut, LENS);
    run(900);
    expect(air.report().oxygen).toBeGreaterThan(19.5);
    expect(events).toEqual([]);
  });
  it('does not reach the hard ground: the flame sinks, goes out, and 25 s later the player falls', () => {
    const { air, run, events } = open(shut, END);
    run(20);
    expect(air.report().oxygen).toBeGreaterThan(19.5);
    let seconds = 20;
    for (; seconds < 1800 && !events.length; seconds++) run(1);
    expect(events).toMatchObject([{ type: 'air', what: 'lampOut' }]);
    expect(seconds, 'there is time to work and to notice').toBeGreaterThan(120);
    run(FAINTS_S - 2);
    expect(events).toHaveLength(1);
    run(4);
    expect(events.at(-1)).toMatchObject({ type: 'air', what: 'fainted' });
  });
});

describe('claim 8: two openings clear smoke; one does not', () => {
  const smokeAfter = (hill: Hill, seconds: number) => {
    const at = open(hill, [9.5, 0, 7]);
    at.light(END);
    at.run(BURNS_S + 1);
    const thick = at.air.at([30, 1.5, 5.2]).smoke01;
    at.run(seconds);
    return { thick, left: at.air.at([30, 1.5, 5.2]).smoke01 };
  };
  it('at the end of the heading, ten minutes after a fire', () => {
    const one = smokeAfter(shut, 600);
    expect(one.thick).toBeGreaterThan(0.8);
    expect(one.left).toBeGreaterThan(0.7);
  });
  it('and with the old shaft cleared a draught carries it out, once the way lies through the end', () => {
    const through: Hill = { ...shut, openings: [...shut.openings, { min: [30, 1.8, 4.7], max: [31, 8, 5.7] }], mouths: [...THE_HILL.mouths, { min: [30, 7, 4.7], max: [31, 8, 5.7] }] };
    expect(smokeAfter(through, 120).left).toBeLessThan(0.05);
  });
  it('and the cleared shaft brings good air to the hard ground beside it, where one opening left it dead', () => {
    const at: Vec3 = [28.6, 0, 5.2];
    const dead = open(shut, at), good = open(cleared, at);
    dead.run(700);
    good.run(700);
    expect(dead.air.report().oxygen).toBeLessThan(FLAME_OUT);
    expect(good.air.report().oxygen).toBeGreaterThan(19.5);
    expect(Math.hypot(...open(cleared, [22, 0, 5.2]).air.report().draught)).toBeGreaterThan(0.1);
  });
});

describe('the old air shaft', () => {
  /** A way driven past the lens to the hard ground, through the old working at the foot of the shaft. */
  const driven: Hill = { ...THE_HILL, openings: [...THE_HILL.openings, HEADING] };
  it('is choked just over the old working: a tap on the choke sounds hollow, and only clearing it brings air', () => {
    const at: Vec3 = [28.6, 0, 5.2];
    const { bench, air, run } = open(driven, at);
    run(700);
    expect(air.report().oxygen).toBeLessThan(FLAME_OUT);
    const choke = bench.mass.near([25.7, 3.15, 5], [26.5, 3.65, 5.8]);
    const low = choke.find((block) => block.solid.min[1] < 3.11 && Math.abs(block.solid.centre[0] - 26.1) < 0.3 && Math.abs(block.solid.centre[2] - 5.4) < 0.3)!;
    expect(sound(bench.mass, low, [low.solid.centre[0], 3.1, low.solid.centre[2]], [0, 1, 0]).kind).toBe('drum');
    for (const block of choke) bench.mass.replace(block, []);
    run(600);
    expect(air.report().oxygen).toBeGreaterThan(19.5);
  });
});

describe('a fire against the face', () => {
  it('uses up the air of a dead end, and whoever stays by it falls', () => {
    const { light, run, events } = open(shut, [28, 0, 5.2]);
    light(END);
    run(200);
    expect(events.map((event) => event.type === 'air' && event.what)).toEqual(['lampOut', 'fainted']);
  });
  it('burns for an hour of the day, and lets the salvaged pick win hard rock that it could not touch before', () => {
    const { bench, light, run } = open(cleared, [9.5, 0, 7]);
    const kit = { pick: EDGES.salvagedPick as ToolEdge }, none = () => ({ blows: 0, drillBlows: 0, taps: 0, prySeconds: 0 });
    const face = () => bench.mass.near([31, 0.3, 4.8], [31.05, 1.4, 5.6]).filter((block) => massOf(block) > 20 && bench.mass.touch(block).bare.some((area) => area > 0.02));
    expect(face().some((block) => winBlock(bench, block, kit, none()))).toBe(false);
    light([30.7, 0, 5.2]);
    run(BURNS_S - 2);
    expect(bench.heard.some((event) => event.type === 'fireOut')).toBe(false);
    run(3);
    expect(bench.heard.some((event) => event.type === 'fireOut')).toBe(true);
    const hot = face().filter((block) => block.heat01 > 0.8);
    expect(hot.length).toBeGreaterThan(1);
    kit.pick = EDGES.salvagedPick;
    const won = hot.filter((block) => winBlock(bench, block, kit, none()));
    expect(won.length).toBeGreaterThan(0);
  });
  it('is refused with too little wood, away from the rock, or in dead air', () => {
    const at = open(shut, END);
    at.light(END, 5);
    expect(at.events.at(-1)).toMatchObject({ type: 'refused' });
    at.run(700);
    at.events.length = 0;
    at.light(END);
    expect(at.events).toMatchObject([{ type: 'refused' }]);
    expect(at.fires()).toEqual([]);
  });
});
