/** The hands in a Journey, against an area that only writes down what it is told. */
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Item } from '../src/contracts/item';
import type { Activity, Area, Fixture } from '../src/core/areas/area';
import { createRunner, type Runner } from '../src/core/areas/runner';

const FRAME = { dtS: 0.016, timeS: 0, active: true };
const VIEW = { position: new THREE.Vector3(), target: new THREE.Vector3(0, 0, -1) } as unknown as NonNullable<Activity['view']>;
const pick = { id: 1, kind: 'thing', thing: 'sledge', where: { at: 'hands' } } as Readonly<Item>;

let log: string[], pressed: Set<string>, inHands: Readonly<Item> | null, tongsFull: boolean;
let wall: THREE.Object3D | null;
let fixtures: Fixture[], runner: Runner, tool: Activity, scenes: Record<'smithy' | 'mine', THREE.Scene>, held: THREE.Object3D;
let ground: { prompt(): string | null; use(): void } | null;

const work = (id: string, more: Partial<Activity> = {}): Activity => ({
  id, view: null, rooted: () => false,
  begin: () => void log.push(`${id} begins`), end: () => void log.push(`${id} ends`), release: () => void log.push(`${id} lets go`),
  step: () => void log.push(`${id} steps`), pose: () => void log.push(`${id} poses`),
  hud: () => ({ prompt: id, reticle: 'hidden', charge01: null }), ...more,
});
/** Something a metre and a half ahead, this far to the side. */
const thing = (id: string, x = 0, z = -1.5, prompt: string | null = `E — ${id}`): Fixture => {
  const object = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2));
  object.position.set(x, 0, z);
  return { id, place: 'smithy', object, prompt: () => prompt, use: () => void log.push(`uses ${id}`) };
};
const frame = (taken = false) => {
  const used = runner.step(FRAME, 'smithy', taken);
  runner.pose(FRAME, 'smithy');
  pressed.clear();
  return used;
};

beforeEach(() => {
  log = [];
  pressed = new Set();
  inHands = null;
  tongsFull = false;
  fixtures = [];
  ground = null;
  wall = null;
  tool = work('tool');
  held = new THREE.Object3D();
  scenes = { smithy: new THREE.Scene(), mine: new THREE.Scene() };
  const area: Area = {
    id: 'test', fixtures: () => fixtures, update() {}, inHand: (item) => (item === pick ? tool : null), elsewhere: () => ground, solid: () => wall,
  };
  runner = createRunner({
    areas: [area], input: { pressed: (code) => pressed.has(code) }, camera: new THREE.PerspectiveCamera(), scenes,
    inHands: () => inHands, tongsFull: () => tongsFull, look: () => held, say: (text) => void log.push(text),
  });
});

describe('what the reticle rests on', () => {
  it('is the nearest fixture in reach that can be used now, in this place', () => {
    fixtures = [thing('far', 0, -1.9), thing('near'), thing('useless', 0, -1, null), thing('beside', 1), { ...thing('elsewhere', 0, -0.5), place: 'mine' }];
    frame();
    expect(runner.aimed()?.id).toBe('near');
    expect(runner.aimM()).toBeCloseTo(1.4, 5);
    fixtures = [{ ...thing('long', 0, -3), reachM: 3.5 }, thing('out of reach', 0, -2.5)];
    frame();
    expect(runner.aimed()?.id).toBe('long');
    fixtures = [];
    frame();
    expect(runner.aimM()).toBe(Infinity);
  });

  it('is used by E, once', () => {
    fixtures = [thing('door')];
    frame();
    pressed.add('KeyE');
    expect(frame()).toBe(true);
    expect(frame()).toBe(false);
    expect(log).toEqual(['uses door']);
  });

  it('is not what stands behind a wall', () => {
    fixtures = [thing('door')];
    wall = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.1)));
    wall.position.z = -1;
    frame();
    expect(runner.aimed()).toBeNull();
    pressed.add('KeyE');
    expect(frame()).toBe(false);
    wall.position.z = -1.8;
    frame();
    expect(runner.aimed()?.id, 'before it').toBe('door');
  });

  it('is left alone by the E that a nearer station takes', () => {
    fixtures = [thing('pick behind the tub')];
    frame();
    pressed.add('KeyE');
    expect(frame(true)).toBe(false);
    expect(log).toEqual([]);
    expect(runner.hud('smithy', true)).toBeNull();
    expect(runner.hud('smithy', false)).toMatchObject({ prompt: 'E — pick behind the tub', reticle: 'active' });
  });

  it('gives way to what the place itself has there, and E on nothing goes to the ground', () => {
    ground = { prompt: () => 'E — set it down', use: () => void log.push('set down') };
    pressed.add('KeyE');
    expect(frame(true)).toBe(false);
    expect(runner.hud('smithy', true)).toBeNull();
    pressed.add('KeyE');
    expect(frame(false)).toBe(true);
    expect(log).toEqual(['set down']);
    expect(runner.hud('smithy', false)?.prompt).toBe('E — set it down');
  });
});

describe('work', () => {
  it('has the hands from begin to end, and nothing else acts meanwhile', () => {
    fixtures = [thing('door')];
    inHands = pick;
    frame();
    log.length = 0;
    expect(runner.begin(work('stacking', { view: VIEW }))).toBe(true);
    expect(runner.rooted(), 'a view of its own holds the feet').toBe(true);
    pressed.add('KeyE');
    frame();
    expect(log).toEqual(['tool ends', 'stacking begins', 'stacking steps', 'stacking poses']);
    expect(runner.aimed()).toBeNull();
    expect(runner.hud('smithy', false)?.prompt).toBe('stacking');
    expect(runner.begin(work('other'))).toBe(false);
    expect(log.at(-1)).toBe('You are in the middle of something.');
    log.length = 0;
    runner.end();
    runner.end();
    frame();
    expect(log).toEqual(['stacking ends', 'tool begins', 'tool steps', 'tool poses']);
  });

  it('cannot begin while a bar is in the tongs', () => {
    tongsFull = true;
    expect(runner.begin(work('stacking'))).toBe(false);
    expect(log).toEqual(['Put the bar down first.']);
  });

  it('may end itself in its own step', () => {
    const quick: Activity = work('quick', { step: () => runner.end() });
    runner.begin(quick);
    frame();
    expect(runner.work()).toBeNull();
    expect(log).toEqual(['quick begins', 'quick ends']);
  });

  it('lets go when focus is lost, and ends when the player leaves the place', () => {
    inHands = pick;
    frame();
    log.length = 0;
    runner.release();
    runner.leave();
    expect(log).toEqual(['tool lets go', 'tool ends']);
  });

  it('does nothing on the title card', () => {
    inHands = pick;
    pressed.add('KeyE');
    expect(runner.step({ ...FRAME, active: false }, 'smithy', false)).toBe(false);
    expect(log).toEqual([]);
  });
});

describe('what the hands hold', () => {
  it('is before the camera in the place the player is in, until it is put down', () => {
    tool = work('tool', { posesHands: false });
    inHands = pick;
    frame();
    expect(held.parent).toBe(scenes.smithy);
    expect(held.position.z).toBeLessThan(0);
    runner.pose(FRAME, 'mine');
    expect(held.parent).toBe(scenes.mine);
    inHands = null;
    frame();
    expect(held.parent).toBeNull();
  });

  it('is not posed again once it has left them, by whatever way', () => {
    // As a pick's own activity does: it puts the look before the camera itself.
    tool = work('tool', { posesHands: true, pose: () => void scenes.smithy.add(held) });
    inHands = pick;
    frame();
    expect(held.parent).toBe(scenes.smithy);
    runner.step(FRAME, 'smithy', false);
    // To the belt, or into the tongs, after the tool's step.
    inHands = null;
    runner.pose(FRAME, 'smithy');
    expect(held.parent).toBeNull();
    expect(log.at(-1)).toBe('tool ends');
  });

  it('is left to the work that poses it, and to whoever has it afterwards', () => {
    tool = work('tool', { posesHands: true });
    inHands = pick;
    frame();
    expect(held.parent).toBeNull();
    const shelf = new THREE.Group().add(held);
    inHands = null;
    frame();
    expect(held.parent).toBe(shelf);
  });
});
