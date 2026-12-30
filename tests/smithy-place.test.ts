/** The smithy as a place, with its real world and stations, and a loop, page and worker that are fakes. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Scene } from 'three';
import { WORLD } from '../src/contracts/constants';
import type { Stance } from '../src/contracts/place';
import type { SaveGame } from '../src/contracts/save';
import type { SimSnapshot, WorkerMessage } from '../src/contracts/sim';
import type { SmithyWorld } from '../src/contracts/world';
import { createCameraRig } from '../src/core/cameraRig';
import { standAtStation } from '../src/core/debugHook';
import type { Host, PlaceFrame } from '../src/core/place';
import { createMemorySaves } from '../src/core/save';
import { createSettings } from '../src/core/settings';
import { createSmithyPlace } from '../src/core/smithy';
import { createTeacher } from '../src/core/teacher';
import { parseSave } from '../src/game/save';
import { createSimCore } from '../src/sim/simCore';
import { createSmithy } from '../src/world';
import { PLATE } from '../src/world/layout';
import { PLATE_VIEW } from '../src/world/quench';

let world: SmithyWorld;
beforeAll(() => {
  world = createSmithy();
}, 60_000);

/** Everything the smithy says to one part of the host, by method: the last value given. */
function recorder() {
  const last: Record<string, unknown> = {};
  return { last, api: new Proxy({}, { get: (_t, key: string) => (value: unknown) => void (last[key] = value) }) };
}

let sent: WorkerMessage[], reply: () => void;
beforeEach(() => {
  sent = [];
  vi.stubGlobal('Worker', class {
    onmessage: (event: { data: SimSnapshot }) => void = () => {};
    onerror = null;
    /** Only its own: a page that opens a save has a worker of its own. */
    heard: WorkerMessage[] = [];
    constructor() {
      const core = createSimCore();
      let handled = 0;
      reply = () => {
        for (const message of this.heard.slice(handled)) if (message.type !== 'pause') core.handle(message);
        handled = this.heard.length;
        this.onmessage({ data: core.snapshot() });
      };
    }
    postMessage(message: WorkerMessage) {
      sent.push(message);
      this.heard.push(message);
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

function open(saved: SaveGame | null = null) {
  const hud = recorder(), audio = recorder(), saves = createMemorySaves();
  const pressed = new Set<string>(), heldDown = new Set<string>();
  const player: Stance = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const host: Host = {
    remark() {},
    input: {
      active: () => true, pressed: (code: string) => pressed.has(code), held: (code: string) => heldDown.has(code), down: () => false,
      leftHeld: () => false, leftPressed: () => false, leftReleased: () => false, rightPressed: () => false, rightHeld: () => false,
      wheel: () => 0, wheelDelta: () => 0, look: () => ({ dx: 0, dy: 0 }), endFrame() {}, forceActive() {},
    },
    hud: hud.api as Host['hud'], audio: audio.api as Host['audio'],
    settings: createSettings({ setSettings() {} }), cameraRig: createCameraRig(world.anvilCamera, 16 / 9), player,
    renderer: { info: { render: { calls: 0, triangles: 0 } } } as never,
    timeS: () => 0, fps: () => 60, quality: () => 'Balanced', go() {},
    prompt: (prompt) => void (hud.last.setPrompt = teacher.words(prompt)),
  };
  const teacher = createTeacher(host.input, { mode: 'forge', fresh: true, storage: undefined });
  const place = createSmithyPlace(host, { world, saves, saved, canSave: () => true });
  const frame = (patch: Partial<PlaceFrame> = {}) => {
    const now = { dtS: 1 / 60, timeS: 0, active: true, showDebug: false, ...patch };
    if (now.active) teacher.practise(now.dtS);
    place.step(now);
    place.update(now);
  };
  return { place, host, hud: hud.last, audio: audio.last, saves, pressed, heldDown, frame };
}

describe('the smithy as a place', () => {
  it('waits paused, and hears the settings before its bar', () => {
    const { place } = open();
    expect(sent.map((m) => m.type)).toEqual(['settings', 'pause', 'reset']);
    expect(place.start).toEqual({ x: world.spawn.x, y: 0, z: world.spawn.z, yaw: world.spawn.yaw, pitch: -0.12 });
    expect((place.scene as Scene).name).toBe('smithy');
  });

  it('puts the player where they enter, and the eye at its old height', () => {
    const { place, host, frame } = open();
    expect(host.player.x, 'building it moves nobody').toBe(0);
    place.enter(place.start);
    frame();
    expect(host.player).toEqual(place.start);
    expect(host.cameraRig.camera.position.y).toBe(WORLD.eyeHeightM);
  });

  it('stops the clock and saves when the player steps out, without the floor height, and resumes from that save', async () => {
    const { place, saves } = open();
    place.enter({ x: 1, y: 0, z: 1.2, yaw: 0.3, pitch: 0.1 });
    reply();
    place.presence(true);
    expect(sent.at(-1)).toEqual({ type: 'pause', paused: false });
    place.presence(false);
    expect(sent.at(-1)).toEqual({ type: 'pause', paused: true });
    const saved = await saves.load();
    expect(saved!.player).toEqual({ x: 1, z: 1.2, yaw: 0.3, pitch: 0.1 });
    expect(open(saved).place.start).toEqual({ x: 1, y: 0, z: 1.2, yaw: 0.3, pitch: 0.1 });
  });

  it('leaves the HUD clear and the fire silent for the next place', () => {
    const { place, hud, audio, pressed, frame } = open();
    place.enter(place.start);
    pressed.add('Backspace');
    frame();
    expect(hud.setPrompt, 'the scrap prompt is up').not.toBeNull();
    place.leave();
    expect(hud).toMatchObject({ setResult: null, setAnvil: null, setHeat: null, setPrompt: null, setCharge: null });
    expect(audio).toMatchObject({ setHearth: { fire01: 0, airflow01: 0 }, setQuench: 0, setFlare: 0, setBench: null });
  });

  // F2's words are the loop's now. Said past the effects, the next move would take them down as if they were old advice.
  it('keeps the loop\'s remark on screen when the bar moves, as it clears its own', () => {
    for (const loopSpeaks of [true, false]) {
      const { place, host, hud, pressed, frame } = open();
      const useAt = (at: Partial<Stance>) => {
        place.enter({ ...host.player, ...at });
        frame();
        pressed.add('KeyE');
        frame();
        pressed.clear();
      };
      useAt({ x: -1, z: -1, yaw: 0, pitch: -0.6 });
      expect(hud.remark).toBe('The kindling catches.');
      if (loopSpeaks) place.remark('Graphics · High');
      useAt({ x: 1.45, z: -1.3, yaw: 0, pitch: -0.75 });
      expect(place.state().location).toBe('held');
      expect(hud.remark).toBe(loopSpeaks ? 'Graphics · High' : '');
    }
  });
});

/** What the page writes as it goes away, read back as the next one does. */
async function savedBy({ place, saves }: ReturnType<typeof open>): Promise<SaveGame> {
  reply();
  place.presence(true);
  place.presence(false);
  return parseSave(await saves.load())!;
}
/** A smithy opened on a save with the bar at `location`. */
const openWith = async (location: SaveGame['location']) => open({ ...await savedBy(open()), location });

describe('a reload in a bath (round 6 F1, F4)', () => {
  const placement = () => sent.flatMap((m) => (m.type === 'placement' ? [m.placement] : [])).at(-1)!;

  it.each(['tub', 'oil'] as const)('a bar laid in flat after an edge dip is still whole under the %s', async (bath) => {
    const before = await openWith('held');
    const press = (code: string) => { before.pressed.add(code); before.frame(); before.pressed.clear(); };
    before.place.presence(true);
    expect(standAtStation(before.host, before.place.internals, bath)).toBe(true);
    before.frame();
    // An edge dip set in hand, then the bar laid in flat.
    press('KeyQ');
    expect(before.hud.setPrompt).toMatch(/3 cm under/);
    before.heldDown.add('ShiftLeft');
    press('KeyE');
    before.heldDown.clear();
    before.frame();
    const under = placement(), prompt = before.hud.setPrompt;
    expect(under).toMatchObject({ from01: 0, to01: 1, plunge: 'flat' });
    expect(prompt).not.toMatch(/under/);
    const saved = await savedBy(before);
    // Before, the bar came back tip first with 3 cm under, and the other 27 cooled soft in the air.
    const after = open(saved);
    after.place.enter(after.place.start);
    after.place.presence(true);
    after.frame();
    after.frame();
    expect(placement()).toEqual(under);
    expect(after.hud.setPrompt).toBe(prompt);
    // The hand holds no depth of its own then: the next dip is a full one.
    expect(saved.hold!.quenchDepthM).toBeCloseTo(0.3, 6);
    after.pressed.add('KeyE');
    after.frame();
    after.frame();
    expect(after.hud.setPrompt).not.toMatch(/ 3 cm under/);
  });
});

describe('a reload with the bar in hand (round 6 F1)', () => {
  it('keeps the depth set before the bar goes in', async () => {
    const before = await openWith('held');
    before.place.presence(true);
    expect(standAtStation(before.host, before.place.internals, 'tub')).toBe(true);
    before.frame();
    before.pressed.add('KeyQ');
    before.frame();
    before.pressed.clear();
    expect(before.hud.setPrompt).toMatch(/ 3 cm under when it goes in/);
    const after = open(await savedBy(before));
    after.place.enter(after.place.start);
    after.place.presence(true);
    after.frame();
    after.frame();
    // Whoever pressed Q has learnt it, and is on to the wheel. The depth is what must come back.
    expect(after.hud.setPrompt).toMatch(/ 3 cm under when it goes in/);
  });
});

describe('leaning over the temper plate (round 6 F3)', () => {
  /** Standing at (x, z), looking at the middle of the plate. */
  const facing = (x: number, z: number): Stance => {
    const dx = (PLATE.minX + PLATE.maxX) / 2 - x, dy = PLATE.baseY + PLATE.thickness - WORLD.eyeHeightM, dz = (PLATE.minZ + PLATE.maxZ) / 2 - z;
    return { x, y: 0, z, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  };

  // The lean needed the plate under the reticle, which is cast from the eye it moves: from these spots the view swung up
  // to 20 cm on every frame, the prompt came and went, and most presses of E did nothing.
  it.each([[-1.9, 0], [-1.45, -0.1], [-1.2, -0.2], [-2.1, -0.7]])('from (%f, %f) the eye goes to the plate and stays, and E takes the bar', async (x, z) => {
    const { place, host, hud, pressed, frame } = await openWith('plate');
    reply();
    place.presence(true);
    const eye = host.cameraRig.camera.position;
    place.enter(facing(x, z));
    for (let n = 0; n < 120; n++) frame();
    expect(eye.distanceTo(PLATE_VIEW.position)).toBeLessThan(0.02);
    const prompt = hud.setPrompt;
    expect(prompt).toMatch(/^E — /);
    for (let n = 0; n < 60; n++) {
      const was = eye.clone();
      frame();
      expect(eye.distanceTo(was)).toBeLessThan(0.002);
      expect(hud.setPrompt).toBe(prompt);
    }
    pressed.add('KeyE');
    frame();
    pressed.clear();
    expect(place.state().location).toBe('held');
    // The bar taken, the smith stands up again.
    for (let n = 0; n < 120; n++) frame();
    expect(eye.distanceTo(PLATE_VIEW.position)).toBeGreaterThan(0.5);
  });

  it('turned to the bellows the smith stands up, and leans again only when they look at the plate', async () => {
    const { place, host, frame } = await openWith('plate');
    reply();
    place.presence(true);
    const eye = host.cameraRig.camera.position;
    const at = facing(-1.45, -0.1);
    const look = (turn: number) => {
      Object.assign(host.player, { yaw: at.yaw + turn });
      for (let n = 0; n < 120; n++) frame();
      return eye.distanceTo(PLATE_VIEW.position);
    };
    place.enter(at);
    expect(look(0)).toBeLessThan(0.02);
    expect(look(0.7)).toBeGreaterThan(0.5);
    // Inside the angle of the lean, but not at the plate.
    expect(look(0.45)).toBeGreaterThan(0.5);
    expect(look(0)).toBeLessThan(0.02);
  });
});
