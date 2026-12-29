/**
 * The frame loop. It routes: global keys, the active station, effects, sim, camera and HUD. Station rules live
 * in `game/stations`, their wiring in `core/stations`, and every effect is applied in `core/stations/effects.ts`.
 * The frame order is documented in `core/stations/station.ts`.
 */
import * as THREE from 'three';
import { burnPointK, TEMP_K } from '../contracts/constants';
import type { SimSnapshot } from '../contracts/sim';
import type { SaveGame, SaveStore } from '../contracts/save';
import type { StationEffect, StationId } from '../contracts/station';
import type { GraphicsQuality, InteractableId } from '../contracts/world';
import { createAudio } from '../audio';
import { forge } from '../forge';
import { BELLOWS_NOTE, restingBellows, stepBellows } from '../game/bellows';
import { followRise, narrate, resultLine, type HeatFacts, type HeatRise } from '../game/narration';
import { hardnessReading, resultRange } from '../game/quench';
import { discardPrompt, stepDiscard, type DiscardState } from '../game/discard';
import { holdDip } from '../game/hands';
import { guideAwayRemark } from '../game/guidance';
import { toSave } from '../game/save';
import { scaleOver } from '../game/finish';
import { FOCUS_STATION, placementFor } from '../game/session';
import { freeEndPull } from '../game/stations/roam';
import { createRenderPipeline } from '../render';
import { grainTargetAt } from '../sim/phases';
import { createHud } from '../ui';
import { createSmithy } from '../world';
import { createBilletRig } from './billetRig';
import { createCameraRig } from './cameraRig';
import { createHammerRig } from './hammerRig';
import { createInput } from './input';
import { createPresence } from './presence';
import { createReadouts } from './readouts';
import { createAutosave, savesFast } from './save';
import { createSettings } from './settings';
import { createSimClient } from './simClient';
import { createAnvil } from './stations/anvil';
import { createEffects } from './stations/effects';
import { createHands } from './stations/hands';
import { createGrindstone } from './stations/grindstone';
import { createInspect } from './stations/inspect';
import { createRoam, quenchedStations, steelPoints } from './stations/roam';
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
  const settings = createSettings(hud, sim);

  const store = createWorkpieceStore();
  const billet = createBilletRig(world, store);
  const hammerRig = createHammerRig(world);
  const cameraRig = createCameraRig(world.anvilCamera, window.innerWidth / window.innerHeight);
  const { camera } = cameraRig;
  const findTarget = createTargeting(world, billet.mesh);
  const hands = createHands();
  const player = { x: world.spawn.x, y: 0, z: world.spawn.z, yaw: world.spawn.yaw, pitch: -0.12 };
  if (saved) {
    store.load(saved.piece, saved.location);
    Object.assign(player, saved.player);
  }

  const anvil = createAnvil({ world, billet, hammerRig, hands, realDamage: () => settings.current().realDamage });
  const grindstone = createGrindstone({ world, billet, sound: (s) => audio.setBench(s) });
  const stations: Record<StationId, StationController> = {
    roam: createRoam({ world, player, billet, hands, findTarget, restoredAt: saved?.location }),
    anvil,
    inspect: createInspect({ billet, hands }),
    vise: createVise({ world, billet, sound: (s) => audio.setBench(s) }),
    grindstone,
  };
  const focusCameras: Partial<Record<StationId, { position: THREE.Vector3; target: THREE.Vector3 }>> = {
    vise: world.bench.viseCamera, grindstone: world.bench.grindCamera,
  };
  for (const station of Object.values(stations)) station.reset(store.piece());
  // docs/18 review: a piece left in a shallow dip comes back at that depth, before the first placement reads it.
  if (saved) hands.state = holdDip(hands.state, saved.hold);

  let bellows = restingBellows;
  let target: InteractableId | null = null;
  let dtS = 0;
  let timeS = 0;
  let active = false;
  let lastMs: number | null = null;
  let sentAirflow = 0;
  let sentPlacement = '';
  /** Playtest F6: where the bar touches the anvil (fractions from the tang), null when nowhere; undefined off the anvil. */
  let anvilSpan: { from01: number; to01: number } | null | undefined;
  let quality: GraphicsQuality = 'Balanced';
  let showDebug = false;
  let fps = 60;
  let greeted = false;
  let magnetPull01 = 0;
  /** How fast the bar's hottest surface is rising, for the sparks warning (B1). */
  let heatRise: HeatRise | null = null;
  let discard: DiscardState = null;
  const point = new THREE.Vector3();

  const effects = createEffects({
    store,
    sim,
    timeS: () => timeS,
    remark: (text) => hud.remark(text),
    flint: () => audio.flint(),
    landed(blow, energy01, result) {
      // A cracked bar rings dead: the crack at the struck station, from the latest snapshot (before this blow's damage).
      const crack01 = sim.latest()?.crack[billet.stationAt(blow.atM)] ?? 0;
      audio.strike({ tempK: result.tempAtHitK, energy01, cold: result.cold, crack01 });
      cameraRig.kick(energy01);
      if (result.tempAtHitK > TEMP_K.cherry - 100) {
        billet.surfacePoint(blow.atM, hands.state.rollRad, point);
        world.burstSparks(point, Math.round(6 + 26 * energy01), result.tempAtHitK);
      }
    },
    newPiece: () => hands.reset(),
    // A piece fell off the bar, which still shows whole: drop it from where it parted, snap now, clatter on landing.
    offcut(o) {
      billet.mesh.updateWorldMatrix(true, false);
      const { fallS } = world.dropOffcut(o, billet.mesh.matrixWorld);
      audio.offcut({ tempK: o.tempK, lengthM: o.lengthM, fallS });
    },
    realDamage: () => settings.current().realDamage,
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
      return toSave(piece, store.location(), player, snapshot, effects.lit(), forge.summarize(piece.shape), new Date().toISOString(),
        hands.state.quenchDepthM ?? null);
    },
  });
  store.subscribe(() => autosave.changed());
  // docs/18 Q2: a reload or a closed tab, as well as a hidden one.
  window.addEventListener('pagehide', () => autosave.flush());
  // M1: a trim or a new bite can leave the hearth draw out of reach.
  store.subscribe((change) => {
    if (change === 'shape' || change === 'grip') hands.fit(forge.lengthM(store.piece().shape), store.piece().grip.fromEndM);
  });

  const globalKeys = () => {
    const out: StationEffect[] = [];
    if (input.pressed('F2')) {
      quality = quality === 'Balanced' ? 'High' : quality === 'High' ? 'Performance' : 'Balanced';
      resize();
      out.push({ type: 'remark', text: `Graphics · ${quality}` });
    }
    if (input.pressed('F3')) showDebug = !showDebug;
    // Dev (F3 on): F8 drops the last 30 % of the bar as an offcut, to see the prop without the break flow.
    if (showDebug && input.pressed('F8')) {
      const length = forge.lengthM(store.piece().shape);
      out.push({ type: 'offcut', atM: length * 0.7, end: 'tip', lengthM: length * 0.3, areaM2: 0.024 * 0.024, tempK: 1300 });
    }
    // P picks a guide at the anvil, the only place one is drawn; anywhere else it says so rather than do nothing.
    const away = input.pressed('KeyP') ? guideAwayRemark(store.location(), effects.active().id === 'inspect') : null;
    if (away) out.push({ type: 'remark', text: away });
    // M1: Backspace, twice, scraps the piece (R is the hammer face at the anvil).
    const scrap = stepDiscard(discard, input.pressed('Backspace'), timeS);
    discard = scrap.state;
    out.push(...scrap.effects);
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
      effects.apply([{ type: 'remark', text: BELLOWS_NOTE }], frameNow);
    }
  });

  const { state, debugText } = createReadouts({
    store, sim, stations, hands, billet, player, camera, renderer: pipeline.renderer,
    lit: () => effects.lit(), target: () => target, station: () => effects.active().id, bellows: () => bellows, fps: () => fps, quality: () => quality,
    anvilSpan: () => anvilSpan,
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
    autosave.tick(active, savesFast(store.location(), sim.latest()?.surfaceK ?? null));
    // Read after the input: a fresh bar discards the old bar's snapshot.
    const snapshot = sim.latest();

    bellows = stepBellows(bellows, step.pumping, dtS);
    if (Math.abs(bellows.flow01 - sentAirflow) > 0.01 || (bellows.flow01 === 0 && sentAirflow !== 0)) {
      sentAirflow = bellows.flow01;
      sim.send({ type: 'airflow', flow01: sentAirflow });
    }
    const piece = store.piece();

    cameraRig.update(dtS, player, step.camera.anvilFocus, active && step.camera.watchHearth,
      focusCameras[effects.active().id] ?? world.anvilCamera);
    hands.settle(dtS);
    target = effects.active().pose(frameNow());

    // After `pose`, which rests the bar on the anvil: the anvil draws heat only from the span that touches (F6).
    anvilSpan = store.location() === 'anvil' && effects.active().id === 'anvil' ? anvil.restSpan() : undefined;
    const placement = placementFor(
      store.location(), Math.round(step.walkSpeed * 2) / 2, piece.grip, forge.lengthM(piece.shape),
      hands.state.hearthDrawM, store.plunge(), anvilSpan, hands.state.quenchDepthM,
    );
    const placementKey = JSON.stringify(placement);
    if (placementKey !== sentPlacement) {
      sentPlacement = placementKey;
      sim.send({ type: 'placement', placement });
    }

    // The magnet swings to a held bar the reticle rests on, and clicks as it snaps on.
    const pull = active && store.location() === 'held' && target === 'magnet' && snapshot
      ? freeEndPull(snapshot.magnetic01, piece.shape.ds, piece.grip).tip01 : 0;
    if (pull >= 0.6 && magnetPull01 < 0.6) audio.magnet();
    magnetPull01 = pull;
    if (snapshot) {
      billet.showHeat(snapshot);
      const heat = heatFacts(snapshot, burnPointK(store.carbonPct()), heatRise);
      heatRise = heat.rise;
      effects.apply(narrate(heat.facts, store.location()), frameNow);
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
      magnetPull01,
      flare01: active ? (snapshot?.flare01 ?? 0) : 0,
      plateK: snapshot?.plateK ?? TEMP_K.ambient,
    });
    audio.setHearth({ fire01: snapshot?.fire01 ?? 0, airflow01: bellows.flow01 });
    audio.setQuench(active ? (snapshot?.boil01 ?? 0) : 0);
    audio.setFlare(active ? (snapshot?.flare01 ?? 0) : 0);

    const view = effects.active().hud(frameNow());
    // Round 3: the result line carries the piece's hardness, where the quench's verdict can be found again. Round 3b:
    // the verdict's own reading of it, over the whole bar, and only once settled (never a hot piece's austenite).
    // docs/18 Q3: with the softest of its hardened stations, so a temper shows as a range.
    const held = store.piece();
    const hardness = active && snapshot && held.status.finished
      ? resultRange(hardnessReading(quenchedStations(snapshot, held.steel, store.location()),
        { first: 0, last: snapshot.surfaceK.length - 1 }, steelPoints(held.steel)))
      : null;
    hud.setResult(active
      ? resultLine(store.location(), held.status, forge.lengthM(piece.shape), hardness?.hardestHRC, hardness?.softestHRC)
      : null);
    hud.setAnvil(view.anvil);
    hud.setHeat(view.heat ?? null);
    // A scrap is asked for: the prompt says only what the second Backspace does, not the station's hints.
    hud.setPrompt(active ? discardPrompt(discard, timeS) ?? view.prompt : view.prompt);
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
    internals: { world, camera, input, player, cameraRig, findTarget, state, clearSave: () => saves.clear(), probeBar: () => anvil.probe() },
  };
}

export type Engine = ReturnType<typeof createEngine>;

/**
 * What the narration reads of the bar's heat: burning, the hottest surface, how near it is to the burn point and
 * how fast it is heading there (`rise`, carried from the last call), the bed against the burn point, and the
 * coarsest grain still growing (B1).
 */
function heatFacts(snapshot: SimSnapshot, burnK: number, rise: HeatRise | null): { facts: HeatFacts; rise: HeatRise } {
  const { surfaceK, phases: { grain } } = snapshot;
  let maxSurfaceK = -Infinity, growingGrain = 1;
  for (let i = 0; i < surfaceK.length; i++) {
    maxSurfaceK = Math.max(maxSurfaceK, surfaceK[i]!);
    if (grainTargetAt(surfaceK[i]!) > grain[i]!) growingGrain = Math.max(growingGrain, grain[i]!);
  }
  const next = followRise(rise, snapshot.generation, snapshot.tick, maxSurfaceK);
  return {
    facts: {
      burning: snapshot.burning,
      maxSurfaceK,
      growingGrain,
      marginK: maxSurfaceK - burnK,
      riseKps: next.riseKps,
      bedMarginK: snapshot.bedK - burnK,
    },
    rise: next,
  };
}
