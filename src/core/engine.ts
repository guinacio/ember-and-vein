/**
 * The frame loop: time, input, presence, the HUD, sound, the camera and drawing, for one place at a time. Everything
 * a place does is behind `Place`; the frame's order is documented in `place.ts`.
 */
import type { JourneySave } from '../contracts/journey';
import type { PlaceId, Stance } from '../contracts/place';
import type { GameMode } from '../contracts/presentation';
import type { GraphicsQuality } from '../contracts/world';
import { createAudio } from '../audio';
import { createRenderPipeline } from '../render';
import { createHud } from '../ui';
import { createSmithy } from '../world';
import { createMineScene } from '../world/mine';
import { createJourney, type JourneyOptions } from './areas/journey';
import { createCameraRig } from './cameraRig';
import { createInput } from './input';
import { createMinePlace } from './minePlace';
import type { Host, Place, PlaceFrame } from './place';
import { createPresence } from './presence';
import type { Saves } from './save';
import { createSettings } from './settings';
import { createSmithyPlace, type ForgeSaves } from './smithy';
import { createTeacher } from './teacher';

export type JourneyStart = Pick<JourneyOptions, 'saved' | 'canSave'> & { saves: Pick<Saves<JourneySave>, 'save' | 'clear'> };

export interface EngineOptions {
  /** The game to play, with its save. */
  game: { mode: 'forge'; from: ForgeSaves } | { mode: 'journey'; from: JourneyStart };
  /** The other game was chosen on the title card. */
  choose(mode: GameMode): void;
  /** Where the player's own things are kept between visits. Undefined where the browser blocks it. */
  storage: Storage | undefined;
}

const NEXT_QUALITY: Record<GraphicsQuality, GraphicsQuality> = { Balanced: 'High', High: 'Performance', Performance: 'Balanced' };

export function createEngine(canvas: HTMLCanvasElement, hudRoot: HTMLElement, options: EngineOptions) {
  const pipeline = createRenderPipeline(canvas);
  const smithyWorld = createSmithy();
  const hud = createHud(hudRoot);
  const audio = createAudio();
  const input = createInput(canvas, () => audio.unlock());
  const settings = createSettings(hud);
  const cameraRig = createCameraRig(smithyWorld.anvilCamera, window.innerWidth / window.innerHeight);
  const player: Stance = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };

  let timeS = 0;
  let lastMs: number | null = null;
  let fps = 60;
  let quality: GraphicsQuality = 'Balanced';
  let showDebug = false;
  let showKeys = false;
  /** Where `go` takes the player at the end of this frame. */
  let next: { place: Place; at: Stance } | null = null;

  const host: Host = {
    input, hud, audio, settings, cameraRig, player, renderer: pipeline.renderer,
    timeS: () => timeS, fps: () => fps, quality: () => quality,
    go(id, at) {
      const place = places[id];
      if (!place) throw new Error(`There is no place called ${id}`);
      next = { place, at };
    },
    prompt: (prompt) => hud.setPrompt(teacher.words(prompt)),
    remark: (text) => current.remark(text),
  };
  const { game } = options;
  hud.setModes(game.mode, options.choose);
  const teacher = createTeacher(input, { mode: game.mode, fresh: game.from.saved === null, storage: options.storage });

  // The places are built here. The loop below does not know which there are.
  const places: Partial<Record<PlaceId, Place>> = {};
  const openForge = (from: ForgeSaves) => (places.smithy = createSmithyPlace(host, { world: smithyWorld, ...from }));
  const openJourney = (from: JourneyStart) => {
    const mineScene = createMineScene();
    const journey = createJourney(host, {
      scenes: { smithy: smithyWorld.scene, mine: mineScene },
      room: { bounds: smithyWorld.walkBounds, colliders: smithyWorld.colliders },
      ...from,
    });
    const smithy = createSmithyPlace(host, { world: smithyWorld, journey });
    Object.assign(places, { smithy, mine: createMinePlace(host, mineScene, journey) });
    return { smithy, journey };
  };
  const { smithy, journey } = game.mode === 'journey' ? openJourney(game.from) : { smithy: openForge(game.from), journey: null };
  const first = journey?.start ?? { place: 'smithy' as const, at: smithy.start };
  let current: Place = places[first.place] ?? smithy;
  current.enter(first.at);

  const loopKeys = () => {
    if (input.pressed('F2')) {
      quality = NEXT_QUALITY[quality];
      resize();
      current.remark(`Graphics · ${quality}`);
    }
    if (input.pressed('F3')) showDebug = !showDebug;
    if (input.pressed('KeyK')) showKeys = !showKeys;
  };

  const presence = createPresence(document, (on) => {
    hud.setTitleVisible(!on);
    current.presence(on);
  });
  window.addEventListener('pagehide', () => current.flush());

  const changePlace = (to: { place: Place; at: Stance }, active: boolean) => {
    if (active) current.presence(false);
    current.leave();
    current = to.place;
    current.enter(to.at);
    if (active) current.presence(true);
  };

  const frame = (nowMs: number) => {
    const dtS = lastMs === null ? 0 : Math.min(0.05, (nowMs - lastMs) / 1000);
    lastMs = nowMs;
    timeS += dtS;
    if (dtS > 0) fps += (1 / dtS - fps) * 0.05;

    const active = input.active();
    if (active) {
      loopKeys();
      teacher.practise(dtS);
    }
    const now: PlaceFrame = { dtS, timeS, active, showDebug };
    current.step(now);
    presence.set(active);
    current.update(now);
    hud.setDebug(showDebug ? current.debugText() : null);
    hud.setKeys(active && showKeys ? current.at() : null);

    pipeline.render(current.scene, cameraRig.camera);
    input.endFrame();
    if (next) {
      const to = next;
      next = null;
      changePlace(to, active);
    }
  };

  const resize = () => {
    pipeline.setSize(window.innerWidth, window.innerHeight, quality);
    cameraRig.resize(window.innerWidth / window.innerHeight);
  };
  window.addEventListener('resize', resize);
  resize();
  hud.setTitleVisible(true);

  return {
    start: () => pipeline.renderer.setAnimationLoop(frame),
    /** For the dev tooling in debugHook.ts only. */
    internals: {
      input, player, cameraRig,
      state: () => ({ ...current.state(), place: current.id }),
      clearSave: () => (game.mode === 'journey' ? game.from.saves : game.from.saves).clear(),
      journey,
      ...smithy.internals,
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
