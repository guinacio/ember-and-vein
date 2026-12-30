/** The frame loop against a place that only writes down what it is told: the order `core/place.ts` promises. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import type { Stance } from '../src/contracts/place';
import { createEngine } from '../src/core/engine';
import type { Host, Place, PlaceFrame } from '../src/core/place';

const seen = vi.hoisted(() => ({
  log: [] as string[],
  frame: null as ((ms: number) => void) | null,
  host: null as Host | null,
  frames: [] as PlaceFrame[],
}));
const START: Stance = { x: 1, y: 0, z: 2, yaw: 0.5, pitch: 0 };

vi.mock('../src/render', async (original) => ({
  ...await original<typeof import('../src/render')>(),
  createRenderPipeline: () => ({
    renderer: { setAnimationLoop: (fn: (ms: number) => void) => void (seen.frame = fn) },
    setSize: (_w: number, _h: number, quality: string) => void seen.log.push(`size ${quality}`),
    render: (scene: unknown) => void seen.log.push(`render ${scene as string}`),
  }),
}));
vi.mock('../src/world', () => ({ createSmithy: () => ({ anvilCamera: { position: new Vector3(0, 1, 1), target: new Vector3() } }) }));
vi.mock('../src/audio', () => ({ createAudio: () => ({ unlock() {} }) }));
vi.mock('../src/ui', () => ({
  createHud: () => ({
    setSettings() {},
    setModes() {},
    setKeys: (at: string | null) => void (at !== null && seen.log.push(`keys ${at}`)),
    setPrompt() {},
    setTitleVisible: (on: boolean) => void seen.log.push(`title ${on}`),
    setDebug: (text: string | null) => void (text !== null && seen.log.push(`debug ${text}`)),
  }),
}));
vi.mock('../src/core/smithy', () => ({
  createSmithyPlace(host: Host): Place & { start: Stance; internals: object } {
    seen.host = host;
    const say = (line: string) => void seen.log.push(line);
    return {
      id: 'smithy', scene: 'the smithy' as never, start: START, internals: {},
      step(frame) {
        seen.frames.push(frame);
        // The input frame ends after drawing, so a key pressed since the last frame is still there in both halves.
        say(`step${host.input.pressed('KeyE') ? ' E' : ''}`);
      },
      update: (frame) => say(`update${frame === seen.frames.at(-1) ? '' : ' with another frame'}${host.input.pressed('KeyE') ? ' E' : ''}`),
      presence: (on) => say(`presence ${on}`),
      remark: (text) => say(`remark ${text}`),
      enter: (at) => { Object.assign(host.player, at); say(`enter ${at.x}`); },
      leave: () => say('leave'),
      at: () => 'anvil',
      debugText: () => 'text',
      state: () => ({ location: 'rack' }),
      flush: () => say('flush'),
    };
  },
}));

/** A page that keeps its listeners, so a test can fire events at them. */
function page(extra: object = {}) {
  const listeners = new Map<string, ((event: never) => void)[]>();
  return {
    ...extra,
    addEventListener: (type: string, fn: (event: never) => void) => void listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    fire: (type: string, event: object = {}) => listeners.get(type)?.forEach((fn) => fn({ preventDefault() {}, ...event } as never)),
  };
}

let win: ReturnType<typeof page>, doc: ReturnType<typeof page> & { hidden?: boolean };
let engine: ReturnType<typeof createEngine>;
let ms = 0;
/** Runs one frame and returns what happened in it. */
const frame = (): string[] => {
  seen.log.length = 0;
  seen.frame!(ms += 16);
  return [...seen.log];
};
const press = (code: string) => {
  win.fire('keydown', { code, repeat: false });
  win.fire('keyup', { code });
};

beforeEach(() => {
  seen.log.length = seen.frames.length = 0;
  ms = 1000;
  win = page({ innerWidth: 1600, innerHeight: 900 });
  doc = page({ hidden: false, pointerLockElement: null });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  engine = createEngine(page() as never, {} as never, {
    game: { mode: 'forge', from: { saves: {} as never, saved: null, canSave: () => true } },
    choose() {}, storage: undefined,
  });
  engine.start();
});
afterEach(() => vi.unstubAllGlobals());

describe('the frame loop', () => {
  it('enters the first place where it starts, with the player out and the title up', () => {
    expect(seen.log).toEqual(['enter 1', 'size Balanced', 'title true']);
    expect(engine.internals.player).toEqual(START);
    expect(frame()).toEqual(['step', 'update', 'render the smithy']);
    expect(seen.frames[0]).toEqual({ dtS: 0, timeS: 0, active: false, showDebug: false });
  });

  it('tells presence between the two halves of a frame, once each way', () => {
    engine.internals.input.forceActive(true);
    expect(frame()).toEqual(['step', 'title false', 'presence true', 'update', 'render the smithy']);
    expect(frame()).toEqual(['step', 'update', 'render the smithy']);
    engine.internals.input.forceActive(false);
    expect(frame()).toEqual(['step', 'title true', 'presence false', 'update', 'render the smithy']);
  });

  it('gives both halves the same input, and ends it after drawing', () => {
    press('KeyE');
    expect(frame()).toEqual(['step E', 'update E', 'render the smithy']);
    expect(frame()).toEqual(['step', 'update', 'render the smithy']);
  });

  it('keeps F2 and F3 to itself, before the place reads its keys, and only while the player is in', () => {
    press('F2');
    press('F3');
    expect(frame()).toEqual(['step', 'update', 'render the smithy']);
    engine.internals.input.forceActive(true);
    frame();
    press('F2');
    press('F3');
    expect(frame()).toEqual(['size High', 'remark Graphics · High', 'step', 'update', 'debug text', 'render the smithy']);
    expect(seen.frames.at(-1)!.showDebug).toBe(true);
  });

  it('shows the keys of where the player is while K has them out, and only in the world', () => {
    press('KeyK');
    expect(frame()).toEqual(['step', 'update', 'render the smithy']);
    engine.internals.input.forceActive(true);
    frame();
    press('KeyK');
    expect(frame()).toEqual(['step', 'update', 'keys anvil', 'render the smithy']);
    expect(frame()).toContain('keys anvil');
    engine.internals.input.forceActive(false);
    expect(frame()).not.toContain('keys anvil');
    engine.internals.input.forceActive(true);
    expect(frame()).toContain('keys anvil');
    press('KeyK');
    expect(frame()).not.toContain('keys anvil');
  });

  it('hears a hidden tab and a closing page between frames', () => {
    engine.internals.input.forceActive(true);
    frame();
    seen.log.length = 0;
    doc.hidden = true;
    doc.fire('visibilitychange');
    win.fire('pagehide');
    expect(seen.log).toEqual(['title true', 'presence false', 'flush']);
  });

  it('caps a long frame and counts play time', () => {
    frame();
    ms += 5000;
    frame();
    expect(seen.frames.at(-1)).toMatchObject({ dtS: 0.05, timeS: 0.05 });
    expect(seen.host!.timeS()).toBe(0.05);
  });

  it('adds the place to the state tooling reads', () => {
    expect(engine.internals.state()).toEqual({ place: 'smithy', location: 'rack' });
  });
});

describe('changing place', () => {
  const at = (x: number): Stance => ({ x, y: 0, z: 0, yaw: 0, pitch: 0 });

  it('waits until the frame is drawn, takes the player out of the old place and into the new one, once', () => {
    engine.internals.input.forceActive(true);
    frame();
    seen.host!.go('smithy', at(5));
    seen.host!.go('smithy', at(7));
    expect(engine.internals.player.x).toBe(1);
    expect(frame()).toEqual(['step', 'update', 'render the smithy', 'presence false', 'leave', 'enter 7', 'presence true']);
    expect(engine.internals.player.x).toBe(7);
    expect(frame()).toEqual(['step', 'update', 'render the smithy']);
  });

  it('says nothing of presence while the player is out', () => {
    seen.host!.go('smithy', at(5));
    expect(frame()).toEqual(['step', 'update', 'render the smithy', 'leave', 'enter 5']);
  });

  it('refuses a place the game does not have', () => {
    expect(() => seen.host!.go('mine', at(0))).toThrow('no place called mine');
  });
});
