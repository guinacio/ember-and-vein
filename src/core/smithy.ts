/**
 * The smithy, as a place (`place.ts`): the bar, its simulation, the hearth, the forge's stations and their save.
 * Station rules live in `game/stations`, their wiring in `core/stations`, and every effect is applied in
 * `core/stations/effects.ts`. What happens inside `step` and `update` is documented in `core/stations/station.ts`.
 */
import * as THREE from 'three';
import { burnPointK, TEMP_K } from '../contracts/constants';
import { SITE } from '../contracts/site';
import type { Provides } from '../contracts/building';
import type { Stance } from '../contracts/place';
import type { Prompt } from '../contracts/presentation';
import type { SaveGame, SaveStore } from '../contracts/save';
import type { SimSnapshot } from '../contracts/sim';
import type { StationEffect, StationId } from '../contracts/station';
import type { InteractableId, SmithyWorld } from '../contracts/world';
import type { PieceLocation } from '../contracts/workpiece';
import { forge } from '../forge';
import { ironHardness } from '../forge/chemistry';
import { BELLOWS_NOTE, restingBellows, stepBellows } from '../game/bellows';
import { discardPrompt, stepDiscard, type DiscardState } from '../game/discard';
import { scaleOver } from '../game/finish';
import { guideAwayRemark } from '../game/guidance';
import { holdDip, savedDipM, savedFlat } from '../game/hands';
import { kindling01 } from '../game/kindling';
import { itemName } from '../game/items/store';
import { byName, joined, WALK } from '../game/lessons';
import { followRise, narrate, resultLine, type HeatFacts, type HeatRise } from '../game/narration';
import { hardnessReading, resultRange } from '../game/quench';
import { toSave } from '../game/save';
import { actionFor, FOCUS_STATION, placementFor, placementOnBend, promptFor, type SessionAction } from '../game/session';
import { damageIsReal } from '../game/settings';
import { freeEndPull } from '../game/stations/roam';
import { grainTargetAt } from '../sim/phases';
import { createAnvilTools } from '../world/anvilTools';
import { PLATE_VIEW } from '../world/quench';
import type { ActivityHud } from './areas/area';
import type { Journey, SmithySide } from './areas/journey';
import { createSmithySide, readForge, type SavedForge } from './areas/smithySide';
import { createBilletRig } from './billetRig';
import type { FocusView } from './cameraRig';
import { createHammerRig } from './hammerRig';
import { BEND_SLACK_M } from './minePlace';
import type { Host, Place, PlaceFrame } from './place';
import { createReadouts } from './readouts';
import { createAutosave, savesFast } from './save';
import { makeShaders } from './shaders';
import { createSimClient } from './simClient';
import { createAnvil } from './stations/anvil';
import { createEffects, type Effects } from './stations/effects';
import { createGrindstone } from './stations/grindstone';
import { createHistory } from './stations/history';
import { createHands } from './stations/hands';
import { createInspect } from './stations/inspect';
import { createRoam, quenchedStations, steelPoints } from './stations/roam';
import { createRunBack } from './stations/runBack';
import type { StationController, StationFrame, StationHud, StationStep } from './stations/station';
import { createVise } from './stations/vise';
import { createTargeting } from './targeting';
import { createWorkpieceStore } from './workpiece';

/** Free forge's own save. */
export interface ForgeSaves {
  saves: SaveStore;
  /** A save to resume, already checked by `parseSave`. */
  saved: SaveGame | null;
  /** Whether autosave may write (`LoadResult.writable`): never over a save the game could not read. */
  canSave(): boolean;
}

/** Free forge keeps itself. In a Journey, the smithy is one part of it and has whatever bar the player brings. */
export type SmithyOptions = { world: SmithyWorld } & ((ForgeSaves & { journey?: undefined }) | { journey: Journey });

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

export function createSmithyPlace(host: Host, options: SmithyOptions): SmithyPlace {
  const { world, journey } = options;
  const resumed = journey && resume(journey, options.world.spawn);
  const saved = options.journey ? resumed?.game ?? null : options.saved;
  const { input, hud, audio, settings, cameraRig, player } = host;
  const { camera } = cameraRig;
  const sim = createSimClient();
  settings.follow(sim, journey ? 'journey' : 'forge');
  const realDamage = () => damageIsReal(settings.current(), journey ? 'journey' : 'forge');

  const store = createWorkpieceStore();
  const billet = createBilletRig(world, store);
  const hammerRig = createHammerRig(world);
  const tools = journey && createAnvilTools(world.anvil);
  if (tools) world.scene.add(tools.group);
  const findTarget = createTargeting(world, billet.mesh, journey && {
    // In a Journey the rack is a holder like any other, and `rack` only means that no bar is live.
    usable: (id) => id !== 'rack' && journey.provides().stations.has(id),
    withinM: () => journey.runner.aimM(),
  });
  const hands = createHands();
  const laidFlat = !!saved && savedFlat(saved.hold, forge.lengthM(saved.piece.shape));
  if (saved) store.load(saved.piece, saved.location, laidFlat ? 'flat' : 'edge');

  const anvil = createAnvil({ world, billet, hammerRig, hands, realDamage, ...(tools ? { tools, named: () => pieceName() } : {}) });
  const grindstone = createGrindstone({ world, billet, sound: (s) => audio.setBench(s) });
  const back = journey && createRunBack(() => pieceName());
  const stations: Record<StationId, StationController> = {
    roam: createRoam({
      world, player, billet, hands, findTarget, plunge: store.plunge, restoredAt: saved?.location,
      ...(journey && back ? { journey: { walk: journey.walk('smithy'), rooted: () => journey.runner.rooted(), handsFull: () => journey.runner.work() !== null || barAt(journey, store.location()) === null, back } } : {}),
    }),
    anvil,
    inspect: createInspect({ billet, hands, ...(back ? { back } : {}) }),
    vise: createVise({ world, billet, sound: (s) => audio.setBench(s), keepsEnds: !!journey }),
    grindstone,
  };
  const focusCameras: Partial<Record<StationId, FocusView>> = {
    vise: world.bench.viseCamera, grindstone: world.bench.grindCamera,
  };
  for (const station of Object.values(stations)) station.reset(store.piece());
  // docs/18 review: a piece left in a shallow dip comes back at that depth, before the first placement reads it.
  if (saved && !laidFlat) hands.state = holdDip(hands.state, saved.hold);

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
  /** Play time (s) since the flint was last struck. */
  let kindledS = Infinity;
  /** How fast the bar's hottest surface is rising, for the sparks warning (B1). */
  let heatRise: HeatRise | null = null;
  let discard: DiscardState = null;
  const point = new THREE.Vector3();

  const history = journey && createHistory({
    items: journey.items, live: () => journey.live()?.id ?? null, piece: store.piece, location: store.location,
    snapshot: () => sim.latest(), hoursNow: journey.hoursNow, lit: () => effects.lit(), happen: journey.happen,
    floor() {
      const { x, z, yaw } = player;
      const at = { x: x + 0.45 * Math.cos(yaw), z: z - 0.45 * Math.sin(yaw) };
      return { ...(journey.walk('smithy').blocked(at.x, at.z, 0, 0.1) ? { x, z } : at), y: 0, yaw };
    },
  });
  /** The Journey's piece the stations speak of, by its name: they know it as the bar, which it is in Free forge. */
  const pieceName = (): string | null => {
    const live = journey?.live(), item = live ? journey!.items.get(live.id) : journey?.items.inHands();
    return item?.kind === 'piece' ? itemName(item) : null;
  };
  const effects: Effects = createEffects({
    store,
    sim,
    timeS: host.timeS,
    remark: (text) => hud.remark(byName(text, pieceName())),
    flint() {
      kindledS = 0;
      audio.flint();
    },
    landed(blow, energy01, result) {
      // A cracked bar rings dead: the crack at the struck station, from the latest snapshot (before this blow's damage).
      const crack01 = sim.latest()?.crack[billet.stationAt(blow.atM)] ?? 0;
      audio.strike({ tempK: result.tempAtHitK, energy01, cold: result.cold, crack01 });
      if (!journey || !host.settings.current().steadyView) cameraRig.kick(energy01);
      if (result.tempAtHitK > TEMP_K.cherry - 100) {
        billet.surfacePoint(blow.atM, hands.state.rollRad, point);
        world.burstSparks(point, Math.round(6 + 26 * energy01), result.tempAtHitK);
      }
    },
    newPiece: () => hands.reset(),
    // A piece fell off the bar, which still shows whole: drop it from where it parted, snap now, clatter on landing.
    offcut(o) {
      if (history) {
        // In a Journey it is iron like any other: it lands beside the smith and stays.
        history.keep(o);
        return audio.offcut({ tempK: o.tempK, lengthM: o.lengthM, fallS: 0.4 });
      }
      billet.mesh.updateWorldMatrix(true, false);
      const { fallS } = world.dropOffcut(o, billet.mesh.matrixWorld);
      audio.offcut({ tempK: o.tempK, lengthM: o.lengthM, fallS });
    },
    realDamage,
    ...(history ? { history } : {}),
  }, stations, { station: FOCUS_STATION[store.location()] ?? 'roam', lit: saved?.sim.hearth.lit ?? false });

  const frameNow = (): StationFrame => ({
    dtS: now.dtS, timeS: now.timeS, active: now.active, input, camera, target,
    piece: store.piece(), location: store.location(), lit: effects.lit(), snapshot: sim.latest(),
  });

  const collect = (): SaveGame | null => {
    // Only a snapshot that has seen every command sent: never a new shape with the old bar's heat.
    const snapshot = sim.settled();
    if (!snapshot) return null;
    const piece = store.piece();
    return toSave(piece, store.location(), player, snapshot, effects.lit(), forge.summarize(piece.shape), new Date().toISOString(),
      savedDipM(hands.state, store.plunge() === 'flat', forge.lengthM(piece.shape)));
  };
  const autosave = options.journey ? options.journey.autosave : createAutosave({
    saves: options.saves,
    writable: options.canSave,
    now: () => performance.now() / 1000,
    collect,
  });
  store.subscribe(() => autosave.changed());
  // M1: a trim or a new bite can leave the hearth draw out of reach.
  store.subscribe((change) => {
    if (change === 'shape' || change === 'grip') hands.fit(forge.lengthM(store.piece().shape), store.piece().grip.fromEndM);
  });

  const side = journey && createSmithySide({
    items: journey.items, hoursNow: journey.hoursNow, store, sim, live: resumed?.live ?? null, collect, atWork: () => !roaming(),
    taken() {
      hands.reset();
      for (const station of Object.values(stations)) station.reset(store.piece());
      history?.reset();
    },
    gone: () => effects.apply([{ type: 'freshStock' }], frameNow),
  });
  if (journey && side) journey.attach(side);
  history?.reset();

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
    // In a Journey nothing is scrapped by a key: a bar is iron the player dug.
    const scrap = stepDiscard(discard, !journey && input.pressed('Backspace'), now.timeS);
    discard = scrap.state;
    out.push(...scrap.effects);
    effects.apply(out, frameNow);
  };

  const roaming = () => effects.active().id === 'roam';

  /** What `E` does at the station under the reticle, with what the hands hold. */
  const stationAct = (journey: Journey): SessionAction | null => {
    const location = barAt(journey, store.location());
    return target !== null && location !== null ? actionFor({ location, lit: effects.lit() }, target) : null;
  };
  /** A Journey's half of `step`, before the station's: fixtures, work and the thing in the hands. */
  const stepJourney = (journey: Journey, side: SmithySide) => {
    if (!roaming()) return;
    const carried = journey.items.inHands();
    const act = stationAct(journey);
    // A bar carried by hand goes into the tongs when it is brought to a station. A fire can be lit with it in the hand.
    if (now.active && !journey.runner.work() && carried && act && act.type !== 'ignite' && input.pressed('KeyE')) {
      const taken = side.forge.take(carried.id);
      if (taken.ok) journey.runner.leave();
      else effects.apply([{ type: 'remark', text: taken.why }], frameNow);
      return;
    }
    journey.runner.step(now, 'smithy', act !== null);
  };

  /** Round the bend in the adit the mine begins. Tongs and a live bar stay on this side of it. `from`: before this step. */
  const passBend = (side: SmithySide, from: Readonly<Stance>) => {
    const past = SITE.bendX + BEND_SLACK_M;
    if (player.x < past) return;
    if (side.forge.live()?.location !== 'held') return host.go('mine', { ...player });
    Object.assign(player, { x: Math.min(from.x, past), y: from.y, z: from.z });
    effects.apply([{ type: 'remark', text: 'The tongs are no use in there. Lay the bar down first.', key: 'bend' }], frameNow);
  };

  let provided: Provides | null = null;
  /** The masonry and the roof set the fire and the draught. */
  const followProvides = (journey: Journey) => {
    const next = journey.provides();
    if (next === provided) return;
    provided = next;
    sim.send({ type: 'hearth', curve: next.hearth });
    sim.send({ type: 'draught', gain: next.draught });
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
    const placement = placementOnBend(placementFor(
      store.location(), Math.round(stepped.walkSpeed * 2) / 2, piece.grip, forge.lengthM(piece.shape),
      hands.state.hearthDrawM, store.plunge(), anvilSpan, hands.state.quenchDepthM,
    ), piece.shape, piece.grip, forge.lengthM(piece.shape));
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
    if (active) kindledS += now.dtS;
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
      kindling01: kindling01(kindledS),
    });
    audio.setHearth({ fire01: snapshot?.fire01 ?? 0, airflow01: bellows.flow01 });
    audio.setQuench(active ? (snapshot?.boil01 ?? 0) : 0);
    audio.setFlare(active ? (snapshot?.flare01 ?? 0) : 0);
  };

  const showHud = (snapshot: SimSnapshot | null) => {
    const { active, timeS } = now;
    const view = effects.active().hud(frameNow());
    const own = (prompt: Prompt) => byName(prompt, pieceName());
    // Round 3: the result line carries the piece's hardness, where the quench's verdict can be found again. Round 3b:
    // the verdict's own reading of it, over the whole bar, and only once settled (never a hot piece's austenite).
    // docs/18 Q3: with the softest of its hardened stations, so a temper shows as a range.
    const held = store.piece();
    const hardness = active && snapshot && held.status.finished
      ? resultRange(hardnessReading(quenchedStations(snapshot, store.carbonPct(), store.location()),
        { first: 0, last: snapshot.surfaceK.length - 1 }, steelPoints(store.carbonPct())))
      : null;
    hud.setResult(active
      ? resultLine(store.location(), held.status, forge.lengthM(held.shape), hardness?.hardestHRC, hardness?.softestHRC)
      : null);
    hud.setAnvil(view.anvil);
    hud.setHeat(view.heat ?? null);
    // A scrap is asked for: the prompt says only what the second Backspace does, not the station's hints.
    const { prompt, reticle, charge01 } = (active && journey && roaming() ? withJourney(journey, view, stationAct(journey) !== null, target, effects.lit(), own) : null) ?? { ...view, prompt: own(view.prompt) };
    const idle = roaming() && !journey?.runner.work();
    host.prompt(active ? discardPrompt(discard, timeS) ?? prompt ?? (idle ? WALK : null) : prompt);
    hud.setReticle(reticle);
    hud.setCharge(charge01);
  };

  const readouts = createReadouts({
    store, sim, stations, hands, billet, player, camera, renderer: host.renderer,
    lit: () => effects.lit(), target: () => target, station: () => effects.active().id, bellows: () => bellows, fps: host.fps, quality: host.quality,
    anvilSpan: () => anvilSpan,
  });

  // The loop starts with the player out, so the clock waits for `presence`.
  sim.setPaused(true);
  const geometry = forge.summarize(store.piece().shape);
  // A save's geometry and carbon are derived from its piece, so they are rebuilt rather than trusted.
  sim.send(saved
    ? { type: 'restore', state: { ...saved.sim, geometry, carbonPct: store.carbonPct(), ...ironHardness(store.piece().composition) } }
    : { type: 'reset', geometry, carbonPct: store.carbonPct() });

  const flush = () => autosave.flush();
  // A Journey has far more to see than what is before the player at the start.
  if (journey) makeShaders(host, world.scene);

  return {
    id: 'smithy',
    scene: world.scene,
    // The floor is at 0, and a save does not carry it.
    start: journey?.start?.place === 'smithy' ? journey.start.at : saved ? { ...saved.player, y: 0 } : { x: world.spawn.x, y: 0, z: world.spawn.z, yaw: world.spawn.yaw, pitch: -0.12 },
    step(frame) {
      now = frame;
      const from = { ...player };
      if (now.active) placeKeys();
      if (journey && side) stepJourney(journey, side);
      // Work with a view of its own has the eyes too: the smith neither looks round nor walks.
      stepped = roaming() && journey?.runner.work()?.view ? NO_STEP : effects.active().step(frameNow());
      effects.apply(stepped.toolBlow ? [stepped.toolBlow, ...stepped.effects] : stepped.effects, frameNow);
      if (side && now.active) passBend(side, from);
      // The grindstone wheel runs down in play time while the smith works elsewhere.
      if (now.active && effects.active().id !== 'grindstone') grindstone.idle(now.dtS);
    },
    update(frame) {
      now = frame;
      const fast = savesFast(store.location(), sim.latest()?.surfaceK ?? null);
      if (!journey) autosave.tick(now.active, fast);
      else followProvides(journey);
      // Read after the input: a fresh bar discards the old bar's snapshot.
      const snapshot = sim.latest();
      pumpBellows();
      const view = roaming() ? journey?.runner.work()?.view ?? null : null;
      const lean = view ?? (roaming() && stepped.camera.overPlate ? PLATE_VIEW : null);
      cameraRig.update(now.dtS, player, lean !== null || stepped.camera.anvilFocus, now.active && stepped.camera.watchHearth,
        lean ?? focusCameras[effects.active().id] ?? world.anvilCamera);
      hands.settle(now.dtS);
      if (roaming()) journey?.runner.pose(now, 'smithy');
      target = effects.active().pose(frameNow());
      if (journey?.runner.work()) target = null;
      if (side) billet.mesh.visible = side.forge.live() !== null;
      sendPlacement();
      pullMagnet(snapshot);
      if (snapshot) showHeat(snapshot);
      history?.watch();
      showWorld(snapshot);
      journey?.update(now, fast);
      showHud(snapshot);
    },
    presence(on) {
      // A wind-up cut off by Esc must not become a blow on the next click.
      if (!on) effects.active().release();
      if (journey) return journey.presence(on);
      sim.setPaused(!on);
      if (!on) flush(); else if (!greeted) {
        greeted = true;
        effects.apply([{ type: 'remark', text: BELLOWS_NOTE }], frameNow);
      }
    },
    at: () => (roaming() ? journey?.runner.work()?.id : undefined) ?? effects.active().id,
    // Through the effects, which keep track of whose advice is on screen and when to take it down.
    remark: (text) => effects.apply([{ type: 'remark', text }], frameNow),
    enter(at) {
      Object.assign(player, at);
      journey?.enter('smithy');
    },
    leave() {
      journey?.leave();
      kindledS = Infinity;
      // Nobody is at the bellows now. In a Journey the fire burns on without the smith.
      bellows = restingBellows;
      sentAirflow = 0;
      sim.send({ type: 'airflow', flow01: 0 });
      audio.setHearth({ fire01: 0, airflow01: 0 });
      audio.setQuench(0);
      audio.setFlare(0);
      audio.setBench(null);
      hud.setResult(null);
      hud.setAnvil(null);
      hud.setHeat(null);
      host.prompt(null);
      hud.setCharge(null);
    },
    debugText: () => readouts.debugText(sim.latest()),
    state: () => ({ ...readouts.state(), ...(journey ? { live: side?.forge.live()?.id ?? null, ...journey.state() } : {}) }),
    // docs/18 Q2: a reload or a closed tab, as well as a hidden one.
    flush,
    internals: { world, targetFrom: (from) => findTarget(from, store.location()), probeBar: () => anvil.probe() },
  };
}

/**
 * The smithy's part of a Journey's save, or null: none yet, or not readable (the Journey is then told). When either the
 * forge or the items could not be read, the two may not agree on which bar is live. Then the fire starts cold and empty,
 * and a bar that was in it lies by the door.
 */
function resume({ smithySaved, items, unreadable }: Journey, door: SmithyWorld['spawn']): SavedForge | null {
  let saved: SavedForge | null = null;
  try {
    saved = smithySaved ? readForge(smithySaved) : null;
  } catch (why) {
    unreadable('smithy', why);
  }
  const bar = items.all().find((item) => item.where.at === 'live');
  if (saved && saved.live === (bar?.id ?? null)) return saved;
  if (bar) items.move(bar.id, { at: 'floor', place: 'smithy', pose: { x: door.x, y: 0, z: door.z, yaw: door.yaw } });
  return null;
}

/**
 * Where the bar is, for a station: one in the hands is as good as one in the tongs, unless another is in the forge. Null:
 * the hands hold something the stations have no use for.
 */
function barAt(journey: Journey, location: PieceLocation): PieceLocation | null {
  const carried = journey.items.inHands();
  if (!carried) return location;
  return carried.kind === 'piece' && journey.live() === null ? 'held' : null;
}

/**
 * While walking in a Journey: what the runner shows, with what the smithy's own station under the reticle does. `named`: the
 * stations' words for the piece. The runner's things have their names already, and may well be other bars.
 */
function withJourney(
  journey: Journey, own: StationHud, acts: boolean, target: InteractableId | null, lit: boolean, named: (prompt: Prompt) => Prompt,
): ActivityHud {
  const shown = journey.runner.hud('smithy', acts);
  if (shown && journey.runner.work()) return shown;
  const prompt = !target || !journey.items.inHands() ? own.prompt
    : barAt(journey, 'held') ? promptFor({ location: 'held', lit }, target) : null;
  return {
    prompt: joined(shown?.prompt, named(prompt)),
    reticle: shown?.reticle === 'active' ? 'active' : own.reticle,
    charge01: shown?.charge01 ?? own.charge01,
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
