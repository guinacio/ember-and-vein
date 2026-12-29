/** What a fire shows is a true consequence of its state, and is told apart from every other state (docs/02 §8, docs/04). */
import { Box3, Mesh, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { breathOf, createSmeltSound, lumpBlow } from '../src/audio/smelting';
import { createSmeltClient, type SmeltPort } from '../src/core/smelting/client';
import { createPress } from '../src/core/smelting/yard';
import { dropWork, startWork, stepWork } from '../src/game/smelting/stump';
import { CLAMP, newClamp } from '../src/smelt/clamp';
import { serveSmelt, type SmeltReply } from '../src/smelt/serve';
import { newShaft, noSlag, SHAFT } from '../src/smelt/shaft';
import { newPit } from '../src/smelt/roast';
import { clampSmoke, pitSigns, shaftSigns } from '../src/smelt/signs';
import { heapLook } from '../src/world/smelting/parts';
import { BOX_SIZE, clampView, furnaceView, pitView, steelBoxView, stoneView, stumpView } from '../src/world/smelting/units';
import { SMELT, type Shaft, type SmeltEvent } from '../src/smelt/types';

const shaft = (over: Partial<Shaft> = {}, hearthK = 1450, ratio = 1.35): Shaft => {
  const one = newShaft();
  one.tempK.fill(hearthK);
  one.cells.coal.fill(1.4);
  one.cells.ore.fill(0.8);
  one.cells.mate.fill(0.8 * ratio);
  return { ...one, lit: true, wet01: 0, blow01: 0.7, ...over };
};

describe('the signs of the furnace', () => {
  it('a flame of its own for each way a burn can go', () => {
    expect(shaftSigns(shaft()).flame).toBe('yellow');
    expect(shaftSigns(shaft({}, 1450, 1.65)).flame, 'rich').toBe('blue');
    expect(shaftSigns(shaft({}, 1280)).flame, 'cold').toBe('dull');
    expect(shaftSigns(shaft({}, 1590)).flame, 'the iron will run').toBe('white');
    expect(shaftSigns(shaft({}, 700)).flame).toBe('none');
    expect(new Set([shaft(), shaft({}, 1450, 1.65), shaft({}, 1280), shaft({}, 1590), shaft({}, 700)].map((one) => shaftSigns(one).words)).size).toBe(5);
  });
  it('the slag gurgles before it does harm', () => {
    const slag = (kg: number) => shaftSigns(shaft({ slag: { ...noSlag(), kg } }));
    expect(slag(SHAFT.gurgleKg - 0.1).gurgle01).toBe(0);
    expect(slag(SHAFT.gurgleKg + 0.5).gurgle01).toBeGreaterThan(0);
    expect(slag(SHAFT.gurgleKg + 0.5).words).toContain('slag gurgles');
    expect(slag(SHAFT.drownKg).words).toContain('boils');
  });
  it('wet clay is seen to be wet', () => {
    expect(shaftSigns(shaft({ wet01: 0.8 })).words).toContain('damp');
    expect(shaftSigns(shaft()).words).not.toContain('damp');
  });
  it('gives no number away', () => {
    for (const k of [700, 1280, 1450, 1590]) expect(shaftSigns(shaft({}, k)).words).not.toMatch(/\d/);
  });
});

describe('what is seen of a cold hearth and of the pit', () => {
  it('a cold furnace with something in it is not called empty', () => {
    const cold = (over: Partial<Shaft>) => shaftSigns({ ...newShaft(), wet01: 0, ...over }).words;
    const coal = (kg: number) => ({ ...newShaft().cells, coal: newShaft().cells.coal.map((_, i) => (i > 5 ? kg : 0)) });
    expect(cold({})).toBe('Empty and cold');
    expect(cold({ ore: { stuff: 'hematite', kg: 20 } })).toContain('something in the hearth');
    expect(cold({ cells: coal(1.4) })).toContain('No charcoal lies at the tuyere');
  });
  it('raw bricks that would burst are seen to be damp, until the fire has been at them', () => {
    const pit = { ...newPit(), load: { stuff: 'rawBrick', massKg: 20, dryInH: 4 } };
    expect(pitSigns(pit).words).toContain('damp');
    expect(pitSigns({ ...pit, woodKg: 20, woodLaidKg: 20 }).words).toMatch(/Wood laid on.*damp/);
    expect(pitSigns({ ...pit, load: { ...pit.load, dryInH: 0 } }).words).not.toContain('damp');
    expect(pitSigns({ ...pit, woodLaidKg: 20, burst01: 0.7 }).words).not.toContain('damp');
  });
});

describe('the smoke of the clamp', () => {
  it('goes from white to yellow to blue to none, in that order and never back', () => {
    const seen = [
      newClamp(), { ...newClamp(), waterKg: 0, woodKg: 200 }, { ...newClamp(), waterKg: 0, woodKg: 0, doneH: 1 }, { ...newClamp(), waterKg: 0, woodKg: 0, doneH: CLAMP.blueH + 1 },
    ].map((clamp) => clampSmoke({ ...clamp, phase: 'burning' }));
    expect(seen.map((one) => one.smoke)).toEqual(['white', 'yellow', 'blue', 'none']);
    expect(seen.map((one) => one.glow01 > 0)).toEqual([false, false, false, true]);
  });
});

describe('sound', () => {
  it('the furnace breathes deeper as it heats, and louder with the blast', () => {
    expect(breathOf(1, 0.7).hz).toBeLessThan(breathOf(0.3, 0.7).hz);
    expect(breathOf(1, 0.7).gain).toBeGreaterThan(breathOf(1, 0.1).gain);
    expect(breathOf(0, 0).gain).toBe(0);
  });
  it('a lump sounds like gravel, then dough, then metal', () => {
    const [loose, closing, solid] = [0.5, 0.7, 0.95].map((solid01) => lumpBlow(solid01, 0.6, 1300));
    expect(loose!.grit.count).toBeGreaterThan(closing!.grit.count);
    expect(solid!.grit.gain).toBe(0);
    expect(loose!.ring.gain).toBe(0);
    expect(solid!.ring.gain).toBeGreaterThan(closing!.ring.gain);
    expect(lumpBlow(0.95, 0.6, 1100).ring.gain, 'cooler iron rings more').toBeGreaterThan(solid!.ring.gain);
  });
  it('every voice can be played', () => {
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime(to: number) { expect(to).toBeGreaterThan(0); }, setTargetAtTime() {} });
    let started = 0;
    const node = () => ({ connect() {}, disconnect() {}, start: () => void started++, stop() {}, gain: param(), frequency: param(), Q: param(), onended: null });
    const ctx = { currentTime: 1, createGain: node, createBiquadFilter: node, createBufferSource: node, createOscillator: node };
    const noise = { duration: 2 };
    const sound = createSmeltSound({ ctx, out: node(), white: noise, brown: noise, random: () => 0.5 } as never);
    started = 0;
    sound.furnace(1, 0.7, 0.5);
    sound.wash(0.5);
    sound.lump(0.5, 0.6, 1400);
    sound.weld(true);
    sound.weld(false);
    sound.stone(0.5, false);
    sound.scoop(true);
    sound.run(false);
    sound.split(1);
    sound.pat();
    sound.hiss();
    expect(started).toBeGreaterThan(20);
  });
});

describe('the hands at the stump', () => {
  const none = { dtS: 0.05, strike: false, held: false, shift: 0 };
  it('strike once for each press, as hard as it was held', () => {
    let hands = startWork(5);
    const blows: number[] = [];
    const step = (over: Partial<typeof none>) => {
      const next = stepWork(hands, { ...none, ...over }, 5);
      hands = next.hands;
      if (next.blow01 !== null) blows.push(next.blow01);
    };
    for (const s of [0.15, 0.6]) {
      step({ strike: true, held: true });
      for (let t = 0; t < s; t += 0.05) step({ held: true });
      for (let i = 0; i < 12; i++) step({});
    }
    expect(blows).toHaveLength(2);
    expect(blows[1]).toBeGreaterThan(2 * blows[0]!);
  });
  it('never strike after focus was lost, and stay on the work', () => {
    let hands = dropWork(stepWork(startWork(5), { ...none, strike: true, held: true }, 5).hands);
    for (let i = 0; i < 20; i++) {
      const next = stepWork(hands, { ...none, shift: 1 }, 5);
      hands = next.hands;
      expect(next.blow01).toBeNull();
    }
    expect(hands.zone).toBe(0);
  });
});

describe('the smelting client', () => {
  function connect() {
    const replies: SmeltReply[] = [], heard: SmeltEvent[] = [];
    const server = serveSmelt((reply) => void replies.push(structuredClone(reply)));
    const port: SmeltPort = { onmessage: null, postMessage: (request) => server.receive(structuredClone(request)) };
    const client = createSmeltClient(port, undefined, (event) => void heard.push(event));
    return { client, server, heard, deliver: () => replies.splice(0).forEach((data) => port.onmessage?.({ data })) };
  }
  it('is settled only when every command has been answered, awake or asleep', () => {
    const { client, deliver, heard } = connect();
    expect(client.settled()).toBe(false);
    deliver();
    expect(client.settled()).toBe(true);
    client.send({ type: 'lightClamp', unit: 'c' });
    client.send({ type: 'openClamp', unit: 'c' });
    expect(client.settled()).toBe(false);
    deliver();
    expect(client.settled()).toBe(true);
    expect(heard.map((event) => event.type)).toEqual(['clampOpened']);
  });
  it('burns only while awake, and drops what it cannot catch up with', () => {
    const { client, server, deliver } = connect();
    for (const command of [{ type: 'charge', unit: 'f', stuff: 'charcoal', massKg: 10 }, { type: 'lightShaft', unit: 'f' }] as const) client.send(command);
    const coal = () => { deliver(); return client.state()!.shafts.f!.cells.coal.reduce((a, b) => a + b); };
    const full = coal();
    server.elapse(5);
    expect(coal()).toBe(full);
    client.setAwake(true);
    server.elapse(SMELT.dt);
    const step = full - coal();
    expect(step).toBeGreaterThan(0);
    server.elapse(60);
    expect(full - coal()).toBeLessThan(12 * step);
  });
  it('says when the core breaks, and is never settled again', () => {
    const { client, deliver } = connect();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    client.send(null as never);
    deliver();
    expect(client.failed()).toBe(true);
    expect(client.settled()).toBe(false);
    error.mockRestore();
  });
});

describe('a press of E while the core has a command still to hear', () => {
  function open(settled = false) {
    const now = { settled, words: 'light it', done: [] as string[] };
    const presses = createPress(() => now.settled);
    const offer = () => { const { words } = now; return { words, act: () => void now.done.push(words) }; };
    return { now, press: () => presses.press(offer), frames: (count: number, active = true) => { for (let i = 0; i < count; i++) presses.update({ dtS: 0.05, active } as never); } };
  }
  it('is done at once when nothing is waited for', () => {
    const { now, press, frames } = open(true);
    press();
    expect(now.done).toEqual(['light it']);
    frames(5);
    expect(now.done).toHaveLength(1);
  });
  it('is kept until the core is ready, and done once', () => {
    const { now, press, frames } = open();
    press();
    frames(3);
    expect(now.done).toEqual([]);
    now.settled = true;
    frames(5);
    expect(now.done).toEqual(['light it']);
  });
  it('is not turned into something else: what E does may have changed meanwhile', () => {
    const { now, press, frames } = open();
    press();
    Object.assign(now, { settled: true, words: 'close the vents' });
    frames(5);
    expect(now.done).toEqual([]);
  });
  it('is forgotten after half a second, and when the game stops', () => {
    for (const wait of [(frames: (count: number, active?: boolean) => void) => frames(12), (frames: (count: number, active?: boolean) => void) => frames(1, false)]) {
      const { now, press, frames } = open();
      press();
      wait(frames);
      now.settled = true;
      frames(5);
      expect(now.done).toEqual([]);
    }
  });
});

describe('what the works cost to draw (docs/07 §11)', () => {
  const meshes = (root: Object3D) => {
    const list: Mesh[] = [];
    root.traverse((part) => {
      if (part instanceof Mesh && part.material.visible) list.push(part);
    });
    return list;
  };
  it('a heap a little smaller is the same shape, scaled, and frees nothing that others are drawn with', () => {
    const [full, less] = [heapLook('charcoal', 28 / 220)!, heapLook('charcoal', 26 / 220)!];
    expect(meshes(less)[0]!.geometry).toBe(meshes(full)[0]!.geometry);
    const wide = (look: Object3D) => new Box3().setFromObject(look).max.x;
    expect(wide(less)).toBeLessThan(wide(full));
    let freed = 0;
    meshes(full)[0]!.geometry.addEventListener('dispose', () => void freed++);
    meshes(full)[0]!.geometry.dispose();
    expect(freed).toBe(0);
  });
  it('the steeling box, heaped with coals, fits the shoulder of the hearth', () => {
    const view = steelBoxView();
    view.update({ bars: 4, packed: true, seams: 4, lit: true, coalK: 1200 }, 0.05);
    const seen = new Box3();
    for (const part of meshes(view.group)) if (part.visible) seen.expandByObject(part);
    expect(Math.max(seen.max.x, -seen.min.x)).toBeLessThanOrEqual(0.31 / 2 + 1e-6);
    expect(Math.max(seen.max.z, -seen.min.z)).toBeLessThanOrEqual(0.43 / 2 + 1e-6);
    expect(seen.max.y).toBeGreaterThan(BOX_SIZE.topM);
  });
  it('every work and three heaps: under 14 000 triangles, two thirds of them casting shadows, in under 24 meshes', () => {
    let triangles = 0, shadows = 0, count = 0;
    for (const root of [clampView().group, pitView().group, furnaceView().group, stumpView().group, stoneView().group, steelBoxView().group, heapLook('charcoal', 0.27)!, heapLook('hematite', 0.01)!, heapLook('slag', 0.005)!]) {
      for (const part of meshes(root)) {
        const own = (part.geometry.index?.count ?? part.geometry.getAttribute('position').count) / 3;
        triangles += own;
        if (part.castShadow) shadows += own;
        count++;
      }
    }
    expect(triangles).toBeLessThan(14_000);
    expect(shadows).toBeLessThan(10_000);
    expect(count).toBeLessThan(24);
  });
});
