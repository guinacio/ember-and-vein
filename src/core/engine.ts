/**
 * The frame loop. It routes: global keys, the active station, effects, sim, camera and HUD. Station rules live
 * in `game/stations`, their wiring in `core/stations`, and every effect is applied in `core/stations/effects.ts`.
 * The frame order is documented in `core/stations/station.ts`.
 */
import * as THREE from 'three';
import { TEMP_K } from '../contracts/constants';
import type { SaveGame, SaveStore } from '../contracts/save';
import type { StationEffect, StationId } from '../contracts/station';
import type { GraphicsQuality, InteractableId } from '../contracts/world';
import { createAudio } from '../audio';
import { forge } from '../forge';
import { restingBellows, stepBellows } from '../game/bellows';
import { narrate, resultLine } from '../game/narration';
import { toSave } from '../game/save';
import { scaleOver } from '../game/finish';
import { FOCUS_STATION, placementFor } from '../game/session';
import { createRenderPipeline } from '../render';
import { createHud } from '../ui';
import { createSmithy } from '../world';
import { createBilletRig } from './billetRig';
import { createCameraRig } from './cameraRig';
import { createHammerRig } from './hammerRig';
import { createInput } from './input';
import { createPresence } from './presence';
import { createReadouts } from './readouts';
import { createAutosave } from './save';
import { createSimClient } from './simClient';
import { createAnvil } from './stations/anvil';
import { createEffects } from './stations/effects';
import { createHands } from './stations/hands';
import { createGrindstone } from './stations/grindstone';
import { createInspect } from './stations/inspect';
import { createRoam } from './stations/roam';
import type { StationController, StationFrame } from './stations/station';
import { createVise } from './stations/vise';
import { createTargeting } from './targeting';
import { createWorkpieceStore } from './workpiece';

export interface EngineOptions {
  saves: SaveStore;
  /** A save to resume, already checked by `parseSave`. */
  saved: SaveGame | null;
  /** Whether autosave may write (`LoadResult.writable`): never over a save the game could not read. */
  canSave(): boolean;
}

export function createEngine(canvas: HTMLCanvasElement, hudRoot: HTMLElement, { saves, saved, canSave }: EngineOptions) {
  const pipeline = createRenderPipeline(canvas);
  const world = createSmithy();
  const hud = createHud(hudRoot);
  const audio = createAudio();
  const sim = createSimClient();
  const input = createInput(canvas, () => audio.unlock());

  const store = createWorkpieceStore();
  const billet = createBilletRig(world, store);
  const hammerRig = createHammerRig(world);
  const cameraRig = createCameraRig(world, window.innerWidth / window.innerHeight);
  const { camera } = cameraRig;
  const findTarget = createTargeting(world, billet.mesh);
  const hands = createHands();
  const player = { x: world.spawn.x, z: world.spawn.z, yaw: world.spawn.yaw, pitch: -0.12 };
  if (saved) {
    store.load(saved.piece, saved.location);
    Object.assign(player, saved.player);
  }

  const grindstone = createGrindstone({ world, billet, sound: (s) => audio.setBench(s) });
  const stations: Record<StationId, StationController> = {
    roam: createRoam({ world, player, billet, hands, findTarget }),
    anvil: createAnvil({ world, billet, hammerRig, hands }),
    inspect: createInspect({ billet, hands }),
    vise: createVise({ world, billet, sound: (s) => audio.setBench(s) }),
    grindstone,
  };
  const focusCameras: Partial<Record<StationId, { position: THREE.Vector3; target: THREE.Vector3 }>> = {
    vise: world.bench.viseCamera, grindstone: world.bench.grindCamera,
  };
  for (const station of Object.values(stations)) station.reset(store.piece());

  let bellows = restingBellows;
  let target: InteractableId | null = null;
  let dtS = 0;
  let timeS = 0;
  let active = false;
  let lastMs: number | null = null;
  let sentAirflow = 0;
  let sentPlacement = '';
  let quality: GraphicsQuality = 'Balanced';
  let showDebug = false;
  let fps = 60;
  let greeted = false;
  const point = new THREE.Vector3();

  const effects = createEffects({
    store,
    sim,
    timeS: () => timeS,
    remark: (text) => hud.remark(text),
    flint: () => audio.flint(),
    landed(blow, energy01, result) {
      audio.strike({ tempK: result.tempAtHitK, energy01, cold: result.cold });
      cameraRig.kick(energy01);
      if (result.tempAtHitK > TEMP_K.cherry - 100) {
        billet.surfacePoint(blow.atM, hands.state.rollRad, point);
        world.burstSparks(point, Math.round(6 + 26 * energy01), result.tempAtHitK);
      }
    },
    newPiece: () => hands.reset(),
  }, stations, { station: FOCUS_STATION[store.location()] ?? 'roam', lit: saved?.sim.hearth.lit ?? false });

  const frameNow = (): StationFrame => ({
    dtS, timeS, active, input, camera, target,
    piece: store.piece(), location: store.location(), lit: effects.lit(), snapshot: sim.latest(),
  });

  const autosave = createAutosave({
    saves,
    writable: canSave,
    now: () => performance.now() / 1000,
    collect() {
      // Only a snapshot that has seen every command sent: never a new shape with the old bar's heat.
      const snapshot = sim.settled();
      if (!snapshot) return null;
      const piece = store.piece();
      return toSave(piece, store.location(), player, snapshot, effects.lit(), forge.summarize(piece.shape), new Date().toISOString());
    },
  });
  store.subscribe(() => autosave.changed());

  const globalKeys = () => {
    const out: StationEffect[] = [];
    if (input.pressed('F2')) {
      quality = quality === 'Balanced' ? 'High' : quality === 'High' ? 'Performance' : 'Balanced';
      resize();
      out.push({ type: 'remark', text: `Graphics · ${quality}` });
    }
    if (input.pressed('F3')) showDebug = !showDebug;
    if (input.pressed('KeyR')) out.push({ type: 'freshStock' });
    effects.apply(out, frameNow);
  };

  const presence = createPresence(document, (on) => {
    sim.setPaused(!on);
    hud.setTitleVisible(!on);
    if (!on) {
      // A wind-up cut off by Esc must not become a blow on the next click.
      effects.active().release();
      autosave.flush();
    } else if (!greeted) {
      greeted = true;
      effects.apply([{ type: 'remark', text: 'A note on the bellows post: “Pump slow and steady till the heart turns white-gold.”' }], frameNow);
    }
  });

  const { state, debugText } = createReadouts({
    store, sim, stations, hands, billet, player, camera, renderer: pipeline.renderer,
    lit: () => effects.lit(), target: () => target, station: () => effects.active().id, bellows: () => bellows, fps: () => fps, quality: () => quality,
  });

  const frame = (nowMs: number) => {
    dtS = lastMs === null ? 0 : Math.min(0.05, (nowMs - lastMs) / 1000);
    lastMs = nowMs;
    timeS += dtS;
    if (dtS > 0) fps += (1 / dtS - fps) * 0.05;

    active = input.active();
    if (active) globalKeys();
    const step = effects.active().step(frameNow());
    effects.apply(step.effects, frameNow);
    // The grindstone wheel runs down in play time while the smith works elsewhere.
    if (active && effects.active().id !== 'grindstone') grindstone.idle(dtS);
    presence.set(active);
    autosave.tick(active);
    // Read after the input: a fresh bar discards the old bar's snapshot.
    const snapshot = sim.latest();

    bellows = stepBellows(bellows, step.pumping, dtS);
    if (Math.abs(bellows.flow01 - sentAirflow) > 0.01 || (bellows.flow01 === 0 && sentAirflow !== 0)) {
      sentAirflow = bellows.flow01;
      sim.send({ type: 'airflow', flow01: sentAirflow });
    }
    const piece = store.piece();
    const placement = placementFor(store.location(), Math.round(step.walkSpeed * 2) / 2, piece.grip, forge.lengthM(piece.shape));
    const placementKey = JSON.stringify(placement);
    if (placementKey !== sentPlacement) {
      sentPlacement = placementKey;
      sim.send({ type: 'placement', placement });
    }

    cameraRig.update(dtS, player, step.camera.anvilFocus, active && step.camera.watchHearth,
      focusCameras[effects.active().id] ?? world.anvilCamera);
    hands.settle(dtS);
    target = effects.active().pose(frameNow());

    if (snapshot) {
      billet.showHeat(snapshot);
      const heat = { burning: snapshot.burning, maxSurfaceK: Math.max(...snapshot.surfaceK) };
      effects.apply(narrate(heat, store.location(), piece.status), frameNow);
      // Bright metal scales over in the fire.
      const scaled = scaleOver(store.piece().surface.finish, snapshot.surfaceK);
      if (scaled) effects.apply([{ type: 'surface', finish: scaled }], frameNow);
    }
    world.update(dtS, {
      timeS,
      fire01: snapshot?.fire01 ?? 0,
      bedK: snapshot?.bedK ?? TEMP_K.ambient,
      airflow01: bellows.flow01,
      bellows01: bellows.position01,
      boil01: active ? (snapshot?.boil01 ?? 0) : 0,
    });
    audio.setHearth({ fire01: snapshot?.fire01 ?? 0, airflow01: bellows.flow01 });
    audio.setQuench(active ? (snapshot?.boil01 ?? 0) : 0);

    const view = effects.active().hud(frameNow());
    hud.setResult(active ? resultLine(store.location(), store.piece().status, forge.lengthM(piece.shape)) : null);
    hud.setAnvil(view.anvil);
    hud.setPrompt(view.prompt);
    hud.setReticle(view.reticle);
    hud.setCharge(view.charge01);
    hud.setDebug(showDebug ? debugText(snapshot) : null);

    pipeline.render(world.scene, camera);
    input.endFrame();
  };

  const resize = () => {
    pipeline.setSize(window.innerWidth, window.innerHeight, quality);
    cameraRig.resize(window.innerWidth / window.innerHeight);
  };
  window.addEventListener('resize', resize);
  resize();
  hud.setTitleVisible(true);
  sim.setPaused(true);
  const geometry = forge.summarize(store.piece().shape);
  // A save's geometry and carbon are derived from its piece, so they are rebuilt rather than trusted.
  sim.send(saved
    ? { type: 'restore', state: { ...saved.sim, geometry, carbonPct: store.carbonPct() } }
    : { type: 'reset', geometry, carbonPct: store.carbonPct() });

  return {
    start: () => pipeline.renderer.setAnimationLoop(frame),
    /** For the dev tooling in debugHook.ts only. */
    internals: { world, camera, input, player, cameraRig, findTarget, state, clearSave: () => saves.clear() },
  };
}

export type Engine = ReturnType<typeof createEngine>;
