/**
 * The smithy, as a place (`place.ts`): the bar, its simulation, the hearth, the forge's stations and their save.
 * Station rules live in `game/stations`, their wiring in `core/stations`, and every effect is applied in
 * `core/stations/effects.ts`. What happens inside `step` and `update` is documented in `core/stations/station.ts`.
 */
import * as THREE from 'three';
import { burnPointK, TEMP_K } from '../contracts/constants';
import type { Stance } from '../contracts/place';
import type { SaveGame, SaveStore } from '../contracts/save';
import type { SimSnapshot } from '../contracts/sim';
import type { StationEffect, StationId } from '../contracts/station';
import type { InteractableId, SmithyWorld } from '../contracts/world';
import { forge } from '../forge';
import { BELLOWS_NOTE, restingBellows, stepBellows } from '../game/bellows';
import { discardPrompt, stepDiscard, type DiscardState } from '../game/discard';
import { scaleOver } from '../game/finish';
import { guideAwayRemark } from '../game/guidance';
import { holdDip } from '../game/hands';
import { followRise, narrate, resultLine, type HeatFacts, type HeatRise } from '../game/narration';
import { hardnessReading, resultRange } from '../game/quench';
import { toSave } from '../game/save';
import { FOCUS_STATION, placementFor } from '../game/session';
import { freeEndPull } from '../game/stations/roam';
import { grainTargetAt } from '../sim/phases';
import { createBilletRig } from './billetRig';
import type { FocusView } from './cameraRig';
import { createHammerRig } from './hammerRig';
import type { Host, Place, PlaceFrame } from './place';
import { createReadouts } from './readouts';
import { createAutosave, savesFast } from './save';
import { createSimClient } from './simClient';
import { createAnvil } from './stations/anvil';
import { createEffects } from './stations/effects';
import { createGrindstone } from './stations/grindstone';
import { createHands } from './stations/hands';
import { createInspect } from './stations/inspect';
import { createRoam, quenchedStations, steelPoints } from './stations/roam';
import type { StationController, StationFrame, StationStep } from './stations/station';
import { createVise } from './stations/vise';
import { createTargeting } from './targeting';
import { createWorkpieceStore } from './workpiece';

export interface SmithyOptions {
  world: SmithyWorld;
  saves: SaveStore;
  /** A save to resume, already checked by `parseSave`. */
  saved: SaveGame | null;
  /** Whether autosave may write (`LoadResult.writable`): never over a save the game could not read. */
  canSave(): boolean;
}

export interface SmithyPlace extends Place {
  /** Where a game that begins here puts the player: where the save left them, or by the door. */
  readonly start: Stance;
  /** For the dev tooling in debugHook.ts only. */
  readonly internals: {
    world: SmithyWorld;
    /** What the reticle would rest on, seen from `camera` with the bar where it is now. */
    targetFrom(camera: THREE.Camera): InteractableId | null;
    probeBar: ReturnType<typeof createAnvil>['probe'];
  };
}

const NO_FRAME: PlaceFrame = { dtS: 0, timeS: 0, active: false, showDebug: false };
const NO_STEP: StationStep = { effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } };

export function createSmithyPlace(host: Host, { world, saves, saved, canSave }: SmithyOptions): SmithyPlace {
  const { input, hud, audio, settings, cameraRig, player } = host;
  const { camera } = cameraRig;
  const sim = createSimClient();
  settings.follow(sim);

  const store = createWorkpieceStore();
  const billet = createBilletRig(world, store);
  const hammerRig = createHammerRig(world);
  const findTarget = createTargeting(world, billet.mesh);
  const hands = createHands();
  if (saved) store.load(saved.piece, saved.location);

  const anvil = createAnvil({ world, billet, hammerRig, hands, realDamage: () => settings.current().realDamage });
  const grindstone = createGrindstone({ world, billet, sound: (s) => audio.setBench(s) });
  const stations: Record<StationId, StationController> = {
    roam: createRoam({ world, player, billet, hands, findTarget, restoredAt: saved?.location }),
    anvil,
    inspect: createInspect({ billet, hands }),
    vise: createVise({ world, billet, sound: (s) => audio.setBench(s) }),
    grindstone,
  };
  const focusCameras: Partial<Record<StationId, FocusView>> = {
    vise: world.bench.viseCamera, grindstone: world.bench.grindCamera,
  };
  for (const station of Object.values(stations)) station.reset(store.piece());
  // docs/18 review: a piece left in a shallow dip comes back at that depth, before the first placement reads it.
  if (saved) hands.state = holdDip(hands.state, saved.hold);

  /** This frame, and what the active station did in its first half: `update` goes on from both. */
  let now = NO_FRAME;
  let stepped = NO_STEP;
  let bellows = restingBellows;
  let target: InteractableId | null = null;
  let sentAirflow = 0;
  let sentPlacement = '';
  /** Playtest F6: where the bar touches the anvil (fractions from the tang), null when nowhere; undefined off the anvil. */
  let anvilSpan: { from01: number; to01: number } | null | undefined;
  let greeted = false;
  let magnetPull01 = 0;
  /** How fast the bar's hottest surface is rising, for the sparks warning (B1). */
  let heatRise: HeatRise | null = null;
  let discard: DiscardState = null;
  const point = new THREE.Vector3();

  const effects = createEffects({
    store,
    sim,
    timeS: host.timeS,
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
    dtS: now.dtS, timeS: now.timeS, active: now.active, input, camera, target,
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
  // M1: a trim or a new bite can leave the hearth draw out of reach.
  store.subscribe((change) => {
    if (change === 'shape' || change === 'grip') hands.fit(forge.lengthM(store.piece().shape), store.piece().grip.fromEndM);
  });

  /** The smithy's keys that work at every station. */
  const placeKeys = () => {
    const out: StationEffect[] = [];
    // Dev (F3 on): F8 drops the last 30 % of the bar as an offcut, to see the prop without the break flow.
    if (now.showDebug && input.pressed('F8')) {
      const length = forge.lengthM(store.piece().shape);
      out.push({ type: 'offcut', atM: length * 0.7, end: 'tip', lengthM: length * 0.3, areaM2: 0.024 * 0.024, tempK: 1300 });
    }
    // P picks a guide at the anvil, the only place one is drawn; anywhere else it says so rather than do nothing.
    const away = input.pressed('KeyP') ? guideAwayRemark(store.location(), effects.active().id === 'inspect') : null;
    if (away) out.push({ type: 'remark', text: away });
    // M1: Backspace, twice, scraps the piece (R is the hammer face at the anvil).
    const scrap = stepDiscard(discard, input.pressed('Backspace'), now.timeS);
    discard = scrap.state;
    out.push(...scrap.effects);
    effects.apply(out, frameNow);
  };

  const pumpBellows = () => {
    bellows = stepBellows(bellows, stepped.pumping, now.dtS);
    if (Math.abs(bellows.flow01 - sentAirflow) > 0.01 || (bellows.flow01 === 0 && sentAirflow !== 0)) {
      sentAirflow = bellows.flow01;
      sim.send({ type: 'airflow', flow01: sentAirflow });
    }
  };

  /** Tells the worker what the bar lies in. After `pose`, which rests the bar on the anvil. */
  const sendPlacement = () => {
    // The anvil draws heat only from the span that touches (F6).
    anvilSpan = store.location() === 'anvil' && effects.active().id === 'anvil' ? anvil.restSpan() : undefined;
    const piece = store.piece();
    const placement = placementFor(
      store.location(), Math.round(stepped.walkSpeed * 2) / 2, piece.grip, forge.lengthM(piece.shape),
      hands.state.hearthDrawM, store.plunge(), anvilSpan, hands.state.quenchDepthM,
    );
    const placementKey = JSON.stringify(placement);
    if (placementKey !== sentPlacement) {
      sentPlacement = placementKey;
      sim.send({ type: 'placement', placement });
    }
  };

  /** The magnet swings to a held bar the reticle rests on, and clicks as it snaps on. */
  const pullMagnet = (snapshot: SimSnapshot | null) => {
    const piece = store.piece();
    const pull = now.active && store.location() === 'held' && target === 'magnet' && snapshot
      ? freeEndPull(snapshot.magnetic01, piece.shape.ds, piece.grip).tip01 : 0;
    if (pull >= 0.6 && magnetPull01 < 0.6) audio.magnet();
    magnetPull01 = pull;
  };

  const showHeat = (snapshot: SimSnapshot) => {
    billet.showHeat(snapshot);
    const heat = heatFacts(snapshot, burnPointK(store.carbonPct()), heatRise);
    heatRise = heat.rise;
    effects.apply(narrate(heat.facts, store.location()), frameNow);
    // Bright metal scales over in the fire.
    const scaled = scaleOver(store.piece().surface.finish, snapshot.surfaceK);
    if (scaled) effects.apply([{ type: 'surface', finish: scaled }], frameNow);
  };

  const showWorld = (snapshot: SimSnapshot | null) => {
    const { active } = now;
    world.update(now.dtS, {
      timeS: now.timeS,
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
  };

  const showHud = (snapshot: SimSnapshot | null) => {
    const { active, timeS } = now;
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
      ? resultLine(store.location(), held.status, forge.lengthM(held.shape), hardness?.hardestHRC, hardness?.softestHRC)
      : null);
    hud.setAnvil(view.anvil);
    hud.setHeat(view.heat ?? null);
    // A scrap is asked for: the prompt says only what the second Backspace does, not the station's hints.
    hud.setPrompt(active ? discardPrompt(discard, timeS) ?? view.prompt : view.prompt);
    hud.setReticle(view.reticle);
    hud.setCharge(view.charge01);
  };

  const { state, debugText } = createReadouts({
    store, sim, stations, hands, billet, player, camera, renderer: host.renderer,
    lit: () => effects.lit(), target: () => target, station: () => effects.active().id, bellows: () => bellows, fps: host.fps, quality: host.quality,
    anvilSpan: () => anvilSpan,
  });

  // The loop starts with the player out, so the clock waits for `presence`.
  sim.setPaused(true);
  const geometry = forge.summarize(store.piece().shape);
  // A save's geometry and carbon are derived from its piece, so they are rebuilt rather than trusted.
  sim.send(saved
    ? { type: 'restore', state: { ...saved.sim, geometry, carbonPct: store.carbonPct() } }
    : { type: 'reset', geometry, carbonPct: store.carbonPct() });

  return {
    id: 'smithy',
    scene: world.scene,
    // The floor is at 0, and a save does not carry it.
    start: saved ? { ...saved.player, y: 0 } : { x: world.spawn.x, y: 0, z: world.spawn.z, yaw: world.spawn.yaw, pitch: -0.12 },
    step(frame) {
      now = frame;
      if (now.active) placeKeys();
      stepped = effects.active().step(frameNow());
      effects.apply(stepped.effects, frameNow);
      // The grindstone wheel runs down in play time while the smith works elsewhere.
      if (now.active && effects.active().id !== 'grindstone') grindstone.idle(now.dtS);
    },
    update(frame) {
      now = frame;
      autosave.tick(now.active, savesFast(store.location(), sim.latest()?.surfaceK ?? null));
      // Read after the input: a fresh bar discards the old bar's snapshot.
      const snapshot = sim.latest();
      pumpBellows();
      cameraRig.update(now.dtS, player, stepped.camera.anvilFocus, now.active && stepped.camera.watchHearth,
        focusCameras[effects.active().id] ?? world.anvilCamera);
      hands.settle(now.dtS);
      target = effects.active().pose(frameNow());
      sendPlacement();
      pullMagnet(snapshot);
      if (snapshot) showHeat(snapshot);
      showWorld(snapshot);
      showHud(snapshot);
    },
    presence(on) {
      sim.setPaused(!on);
      if (!on) {
        // A wind-up cut off by Esc must not become a blow on the next click.
        effects.active().release();
        autosave.flush();
      } else if (!greeted) {
        greeted = true;
        effects.apply([{ type: 'remark', text: BELLOWS_NOTE }], frameNow);
      }
    },
    // Through the effects, which keep track of whose advice is on screen and when to take it down.
    remark: (text) => effects.apply([{ type: 'remark', text }], frameNow),
    enter: (at) => void Object.assign(player, at),
    leave() {
      audio.setHearth({ fire01: 0, airflow01: 0 });
      audio.setQuench(0);
      audio.setFlare(0);
      audio.setBench(null);
      hud.setResult(null);
      hud.setAnvil(null);
      hud.setHeat(null);
      hud.setPrompt(null);
      hud.setCharge(null);
    },
    debugText: () => debugText(sim.latest()),
    state,
    // docs/18 Q2: a reload or a closed tab, as well as a hidden one.
    flush: () => autosave.flush(),
    internals: { world, targetFrom: (from) => findTarget(from, store.location()), probeBar: () => anvil.probe() },
  };
}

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
