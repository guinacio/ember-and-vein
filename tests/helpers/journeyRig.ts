/**
 * A whole Journey without a browser: the real places, areas, item store, clock, rock core and heat core, with the page,
 * the HUD and the two threads replaced. Time passes only in `frame`, and both workers answer a frame later, as they do in
 * the game. A track tests its area with this before it opens a browser.
 */
import type * as THREE from 'three';
import { vi } from 'vitest';
import type { JourneySave } from '../../src/contracts/journey';
import type { PlaceId, Stance } from '../../src/contracts/place';
import type { AudioApi, Hud } from '../../src/contracts/presentation';
import { SIM } from '../../src/contracts/constants';
import type { SimSnapshot, WorkerMessage } from '../../src/contracts/sim';
import type { InteractableId, SmithyWorld } from '../../src/contracts/world';
import { createJourney, type Journey } from '../../src/core/areas/journey';
import { createCameraRig } from '../../src/core/cameraRig';
import { standAtFixture, standAtStation } from '../../src/core/debugHook';
import { createMinePlace } from '../../src/core/minePlace';
import type { Host, Place, PlaceFrame } from '../../src/core/place';
import { createSettings } from '../../src/core/settings';
import { createSmithyPlace } from '../../src/core/smithy';
import { createTeacher } from '../../src/core/teacher';
import { createRockCore } from '../../src/rock';
import { serveRock } from '../../src/rock/serve';
import { createSimCore } from '../../src/sim/simCore';
import { serveSmelt } from '../../src/smelt/serve';
import { createSmithy } from '../../src/world';
import { createMineScene } from '../../src/world/mine';

export const FRAME_S = 0.05;
let world: SmithyWorld | null = null;

/** A worker's end of the game, run in this thread. `reply` is its `postMessage`. */
interface Served {
  receive(message: never): void;
  elapse(seconds: number): void;
}
function serveSim(reply: (snapshot: SimSnapshot) => void): Served {
  const core = createSimCore();
  let paused = false, owedS = 0;
  return {
    receive(message: WorkerMessage) {
      if (message.type === 'pause') paused = message.paused;
      else core.handle(message);
      reply(core.snapshot());
    },
    elapse(s) {
      if (paused) return;
      for (owedS += s; owedS >= SIM.dt; owedS -= SIM.dt) core.step();
      reply(core.snapshot());
    },
  };
}
/** By the worker's file. A track with a worker of its own adds a line here (docs/19). */
const WORKERS: Readonly<Record<string, (reply: (data: unknown) => void) => Served>> = {
  'sim.worker': serveSim,
  'rock.worker': (reply) => serveRock(createRockCore, reply),
  'smelt.worker': serveSmelt,
};

/** All the workers in this thread. Call `vi.unstubAllGlobals()` after the test. */
function threads() {
  const running: { elapse(s: number): void; deliver(): void }[] = [];
  vi.stubGlobal('Worker', class {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror = null;
    server: Served;
    constructor(url: URL) {
      const file = Object.keys(WORKERS).find((name) => String(url).includes(name));
      if (!file) throw new Error(`journeyRig.ts does not know the worker ${String(url)}`);
      const replies: unknown[] = [];
      this.server = WORKERS[file]!((data) => void replies.push(structuredClone(data)));
      running.push({
        elapse: this.server.elapse,
        deliver: () => {
          for (const data of replies.splice(0)) this.onmessage?.({ data });
        },
      });
    }
    postMessage(message: unknown) {
      this.server.receive(structuredClone(message) as never);
    }
  });
  return {
    elapse: (s: number) => running.forEach((one) => one.elapse(s)),
    deliver: () => running.forEach((one) => one.deliver()),
  };
}

/** What a rig needs to be watched (`tools/film`). Without it nothing is drawn or heard, and a step is one frame. */
export interface Watched {
  hud: Partial<Hud>;
  audio: Partial<AudioApi>;
  /** Frames of the game in one step. */
  frames: number;
  /** So much time passes. Before each frame. */
  elapse(s: number): void;
  before(rig: Pick<JourneyRig, 'player' | 'hands'>, active: boolean): void;
  after(rig: JourneyRig): void;
}
/** The player's hands, as `host.input` gives them in the next frame. */
export interface Hands {
  pressed: Set<string>;
  held: Set<string>;
  left: { held: boolean; pressed: boolean; released: boolean };
  right: { held: boolean; pressed: boolean };
  mouse: { dx: number; dy: number; notches: number };
}

/** The last value given to each method of a part of the host, and every line said. `real` is told as well. */
function recorder(real: object = {}) {
  const last: Record<string, unknown> = {};
  const said: string[] = [];
  const api = new Proxy({}, {
    get: (_t, key: string) => (...given: unknown[]) => {
      const [value] = given;
      last[key] = value;
      if ((key === 'remark' || key === 'caption') && value) said.push(value as string);
      return (real as Record<string, (...given: unknown[]) => unknown>)[key]?.(...given) ?? (key === 'stage' ? null : undefined);
    },
  });
  return { last, said, api };
}

export interface JourneyRig {
  journey: Journey;
  rock: Journey['rock'];
  host: Host;
  world: SmithyWorld;
  player: Stance;
  scenes: Record<'smithy' | 'mine', THREE.Scene>;
  /** The last value the HUD was given, by method. */
  hud: Record<string, unknown>;
  /** Remarks and captions, in order. */
  said: string[];
  /** The save as it was last written. */
  saves: { written: JourneySave | null; count: number };
  place(): Place;
  state(): Record<string, unknown>;
  hands: Hands;
  /** One step of the script, `FRAME_S` long. It stops after every frame of the game in it. */
  step(active: boolean): Generator<void>;
  /** Runs steps. `active` false: the player is on the title card. */
  frame(count?: number, active?: boolean): void;
  seconds(s: number): void;
  /** A key goes down, stays down for so many frames, which are run, and is up from the next one on. */
  press(code: string, frames?: number): void;
  hold(...codes: string[]): void;
  /** The left button goes down or up, for the next frame on. */
  left(held: boolean): void;
  /** Holds the left button this long and lets go. */
  swing(heldS?: number): void;
  right(held: boolean): void;
  /** Moves the mouse this far (px) and turns the wheel this many notches, + toward the user, in one frame. */
  mouse(dx: number, dy?: number, notches?: number): void;
  /** Turns to a point and walks there. False when something is in the way. */
  walkTo(x: number, z: number): boolean;
  lookAt(x: number, y: number, z: number): void;
  /** Stands before a fixture, or a thing of the smithy's own, with the reticle on it. */
  standAt(id: string): void;
  /** Stands there and presses `E`. */
  use(id: string): void;
  /** Lifts the fallen hood off the fire bed, if it still lies there. No fire can be lit before that. */
  clearHearth(): void;
  /** The hearth cleared and a fire in it. What the hands hold stays in them. */
  lightHearth(): void;
  /** What the hands hold is in the tongs: it went into the lit hearth, and straight out again. */
  takeInTongs(): void;
  /** Leaves the world, waits for the save and gives it. */
  leaveAndSave(): Promise<JourneySave>;
  close(): void;
}

export function openJourney({ saved = null, canSave = true, watched }: { saved?: JourneySave | null; canSave?: boolean; watched?: Watched } = {}): JourneyRig {
  const smithyWorld = world ??= createSmithy();
  const before = new Set(smithyWorld.scene.children);
  const workers = threads();
  const hud = recorder(watched?.hud), audio = recorder(watched?.audio);
  const pressed = new Set<string>(), held = new Set<string>();
  const left = { held: false, pressed: false, released: false }, right = { held: false, pressed: false };
  const mouse = { dx: 0, dy: 0, notches: 0 };
  const hands: Hands = { pressed, held, left, right, mouse };
  const saves: JourneyRig['saves'] = { written: null, count: 0 };
  let timeS = 0;
  let wasActive = false;
  let next: { id: PlaceId; at: Stance } | null = null;

  const host: Host = {
    input: {
      active: () => true, forceActive() {}, endFrame() {},
      held: (code) => held.has(code), pressed: (code) => pressed.has(code), down: (code) => held.has(code) || pressed.has(code),
      leftHeld: () => left.held, leftPressed: () => left.pressed, leftReleased: () => left.released,
      rightHeld: () => right.held, rightPressed: () => right.pressed,
      wheel: () => Math.sign(mouse.notches) as -1 | 0 | 1, wheelDelta: () => mouse.notches, look: () => ({ dx: mouse.dx, dy: mouse.dy }),
    },
    hud: hud.api as Host['hud'], audio: audio.api as Host['audio'],
    settings: createSettings({ setSettings() {} }), cameraRig: createCameraRig(smithyWorld.anvilCamera, 16 / 9),
    player: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 },
    renderer: { info: { render: { calls: 0, triangles: 0 } } } as never,
    timeS: () => timeS, fps: () => 60, quality: () => 'Balanced',
    go: (id, at) => void (next = { id, at }),
    prompt: (prompt) => (hud.api as Hud).setPrompt(teacher.words(prompt)),
    remark: (text) => current.remark(text),
  };
  const teacher = createTeacher(host.input, { mode: 'journey', fresh: !saved, storage: undefined });
  const { player } = host;
  const mineScene = createMineScene();
  const journey = createJourney(host, {
    scenes: { smithy: smithyWorld.scene, mine: mineScene },
    room: { bounds: smithyWorld.walkBounds, colliders: smithyWorld.colliders },
    saves: { save: async (game) => void Object.assign(saves, { written: structuredClone(game), count: saves.count + 1 }) },
    saved: structuredClone(saved), canSave: () => canSave,
  });
  const smithy = createSmithyPlace(host, { world: smithyWorld, journey });
  const places: Record<PlaceId, Place> = { smithy, mine: createMinePlace(host, mineScene, journey) };
  let current = places[journey.start?.place ?? 'smithy'];
  current.enter(journey.start?.at ?? smithy.start);

  /** Every frame of it in the engine's order. */
  function* step(active: boolean): Generator<void> {
    // As `core/input.ts`: losing the pointer lets go of everything, and no button counts as released.
    if (!active && wasActive) {
      held.clear();
      left.held = left.pressed = right.held = right.pressed = false;
    }
    const frames = watched?.frames ?? 1, dtS = FRAME_S / frames, { dx, dy } = mouse;
    for (let i = 0; i < frames; i++) {
      Object.assign(mouse, { dx: dx / frames, dy: dy / frames });
      workers.elapse(dtS);
      workers.deliver();
      timeS += dtS;
      watched?.elapse(dtS);
      if (active) teacher.practise(dtS);
      const now: PlaceFrame = { dtS, timeS, active, showDebug: false };
      current.step(now);
      if (active !== wasActive) current.presence(active);
      wasActive = active;
      current.update(now);
      for (const scene of [smithyWorld.scene, mineScene]) scene.updateMatrixWorld();
      pressed.clear();
      left.pressed = left.released = right.pressed = false;
      mouse.dx = mouse.dy = mouse.notches = 0;
      yield;
    }
    if (!next) return;
    const to = next;
    next = null;
    if (active) current.presence(false);
    current.leave();
    current = places[to.id];
    current.enter(to.at);
    if (active) current.presence(true);
  }
  const run = (active: boolean) => {
    watched?.before(rig, active);
    for (const _ of step(active));
    watched?.after(rig);
  };
  const frame = (count = 1, active = true) => {
    for (let i = 0; i < count; i++) run(active);
  };
  const lookAt = (x: number, y: number, z: number) => {
    const eye = host.cameraRig.camera.position;
    player.yaw = Math.atan2(-(x - player.x), -(z - player.z));
    player.pitch = Math.atan2(y - eye.y, Math.hypot(x - player.x, z - player.z));
    frame();
  };

  const rig: JourneyRig = {
    journey, rock: journey.rock, host, world: smithyWorld, player, scenes: { smithy: smithyWorld.scene, mine: mineScene }, hud: hud.last, said: hud.said, saves, hands, step, frame, lookAt,
    place: () => current,
    state: () => ({ place: current.id, ...current.state() }),
    seconds: (s) => frame(Math.round(s / FRAME_S)),
    press(code, frames = 1) {
      // As `core/input.ts`: a key that was just pressed is also held.
      const was = held.has(code);
      pressed.add(code);
      held.add(code);
      frame(frames);
      if (!was) held.delete(code);
    },
    hold(...codes) {
      held.clear();
      for (const code of codes) held.add(code);
    },
    left: (on) => void Object.assign(left, { held: on, pressed: on, released: !on && left.held }),
    swing(heldS = 0.8) {
      rig.left(true);
      rig.seconds(heldS);
      rig.left(false);
      frame();
    },
    right(on) {
      Object.assign(right, { held: on, pressed: on });
      frame();
    },
    mouse(dx, dy = 0, notches = 0) {
      Object.assign(mouse, { dx, dy, notches });
      frame();
    },
    walkTo(x, z) {
      let still = 0;
      rig.hold('KeyW');
      while (Math.hypot(x - player.x, z - player.z) > 0.12 && still < 5) {
        const from = { ...player };
        player.yaw = Math.atan2(-(x - player.x), -(z - player.z));
        frame();
        still = Math.hypot(player.x - from.x, player.z - from.z) < 0.01 ? still + 1 : 0;
      }
      rig.hold();
      return still < 5;
    },
    standAt(id) {
      frame();
      const station = smithyWorld.interactables.some((one) => one.id === id);
      const there = station ? standAtStation(host, smithy.internals, id as InteractableId) : standAtFixture(host, journey, current.id, id);
      if (!there) throw new Error(`Nowhere to use ${id} from. There is: ${journey.fixtures(current.id).map((one) => one.id).join(', ')}`);
      frame();
    },
    use(id) {
      rig.standAt(id);
      rig.press('KeyE');
      frame(2);
    },
    clearHearth() {
      if (journey.provides().stations.has('hearth')) return;
      rig.use('site:clearHearth');
      for (let i = 0; i < 6; i++) rig.swing(0.4);
      frame(2);
    },
    lightHearth() {
      rig.clearHearth();
      if (!rig.state().lit) rig.use('hearth');
    },
    takeInTongs() {
      rig.lightHearth();
      for (let i = 0; i < 2 && rig.state().location !== 'held'; i++) rig.use('hearth');
    },
    async leaveAndSave() {
      // One asked for earlier may be written first. The clock stands still out here, so the one made now has this hour.
      const { count } = saves;
      const done = () => saves.count > count && saves.written?.atH === journey.hoursNow();
      for (let i = 0; i < 40 && !done(); i++) {
        frame(1, false);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      if (!done()) throw new Error('The Journey was not saved');
      return structuredClone(saves.written!);
    },
    close() {
      journey.runner.leave();
      for (const child of [...smithyWorld.scene.children]) if (!before.has(child)) child.removeFromParent();
      vi.unstubAllGlobals();
    },
  };
  // The workers start.
  frame(3, false);
  frame(3);
  return rig;
}
