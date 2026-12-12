/** The frame loop: reads input, applies the game rules, and feeds sim, scene, sound and HUD. */
import * as THREE from 'three';
import { IMMERSION_FROM, STOCK, STRIKE_ENERGY_J, TEMP_K } from '../contracts/constants';
import type { SimSnapshot } from '../contracts/sim';
import type { InteractableId } from '../contracts/world';
import { fit, patterns, profile } from '../forge/patterns';
import type { Pattern } from '../contracts/billet';
import { createAudio } from '../audio';
import { restingBellows, stepBellows } from '../game/bellows';
import {
  lowerHammer,
  moveAim,
  newHammer,
  release,
  startWindUp,
  swapFace,
  swingAngle,
  tickHammer,
  turnBar,
} from '../game/hammering';
import { stepPlayer } from '../game/movement';
import { newSession, placementFor, promptFor, use } from '../game/session';
import { createRenderPipeline } from '../render';
import { createHud } from '../ui';
import { createSmithy } from '../world';
import { createBilletRig } from './billetRig';
import { createCameraRig } from './cameraRig';
import { createHammerRig } from './hammerRig';
import { createInput } from './input';
import { createPresence } from './presence';
import { createSimClient } from './simClient';
import { createTargeting } from './targeting';

const LOOK_RAD_PER_PX = 0.0022;
const AIM_M_PER_PX = 0.0005;
const MAX_PITCH = 1.45;
/** The tip is "drawn" once its section is under this share of the stock's. */
const TAPER_AREA_RATIO = 0.55;

export function createEngine(canvas: HTMLCanvasElement, hudRoot: HTMLElement) {
  const pipeline = createRenderPipeline(canvas);
  const world = createSmithy();
  const hud = createHud(hudRoot);
  const audio = createAudio();
  const sim = createSimClient();
  const input = createInput(canvas, () => audio.unlock());

  const billet = createBilletRig(world);
  const hammerRig = createHammerRig(world);
  const cameraRig = createCameraRig(world, window.innerWidth / window.innerHeight);
  const { camera } = cameraRig;
  const findTarget = createTargeting(world, billet.mesh);

  let session = newSession;
  let hammer = newHammer(billet.lengthM());
  let bellows = restingBellows;
  let pumping = false;
  const player = { x: world.spawn.x, z: world.spawn.z, yaw: world.spawn.yaw, pitch: -0.12 };
  let target: InteractableId | null = null;
  let walkSpeed = 0;
  let rollRad = 0;
  let timeS = 0;
  let lastMs: number | null = null;
  let sentAirflow = 0;
  let sentPlacement = '';
  let showDebug = false;
  let fps = 60;
  let pattern: Pattern | undefined;
  let lastHit = 0;
  let drawn = false;
  let finished = false;
  let greeted = false;
  const cooldowns = new Map<string, number>();
  const point = new THREE.Vector3();

  const remark = (key: string, text: string, everyS = 20) => {
    if ((cooldowns.get(key) ?? 0) > timeS) return;
    cooldowns.set(key, timeS + everyS);
    hud.remark(text);
  };

  const freshBar = () => {
    billet.reset();
    session = { ...session, location: 'rack' };
    hammer = newHammer(billet.lengthM());
    rollRad = 0;
    drawn = finished = false;
    pattern = undefined;
    lastHit = 0;
    sim.send({ type: 'reset', geometry: billet.summary(), carbonPct: STOCK.carbonPct });
  };

  const interact = () => {
    const outcome = use(session, target);
    if (!outcome.action) return;
    session = outcome.state;
    if (outcome.action.type === 'ignite') {
      audio.flint();
      sim.send({ type: 'ignite' });
      remark('lit', 'The kindling catches.');
    }
  };

  const land = (energyJ: number, energy01: number, snapshot: SimSnapshot) => {
    lastHit = energyJ;
    const station = billet.stationAt(hammer.aimM);
    const ds = billet.shape().ds;
    const start = ds.subarray(0, station).reduce((a, b) => a + b, 0);
    const fraction = (hammer.aimM - start) / ds[station]!;
    const result = billet.strike(snapshot, {
      atM: hammer.aimM,
      rollRad: (hammer.quarterTurns * Math.PI) / 2,
      energyJ,
      hammer: hammer.kind,
      pattern,
    });
    sim.send({ type: 'strike', strain: result.strain, energyJ, geometry: billet.summary() });
    audio.strike({ tempK: result.tempAtHitK, energy01, cold: result.cold });
    cameraRig.kick(energy01);
    if (result.tempAtHitK > TEMP_K.cherry - 100) {
      billet.surfacePoint(hammer.aimM, rollRad, point);
      world.burstSparks(point, Math.round(6 + 26 * energy01), result.tempAtHitK);
    }
    if (result.cold) remark('cold', 'A dead clink. Too cold to move — back to the coals.', 8);

    if (pattern) {
      // Follow the same piece of material as the die stretches or shortens it.
      hammer.aimM = ds.subarray(0, station).reduce((a, b) => a + b, 0) + fraction * ds[station]!;
      const complete = fit(billet.shape(), pattern) >= .94;
      if (complete && !drawn) hud.remark(`${pattern} takes shape. Quench to finish.`);
      drawn = complete;
      return;
    }
    const { area } = billet.summary();
    if (!drawn && Math.min(...area.slice(-8)) < area[0]! * TAPER_AREA_RATIO) {
      drawn = true;
      remark('drawn', 'The point is coming along. Quench it while it still glows.');
    }
  };

  const handleInput = (dtS: number) => {
    if (input.pressed('F3')) showDebug = !showDebug;
    if (input.pressed('KeyR')) freshBar();
    if (input.pressed('KeyE')) interact();

    const { dx, dy } = input.look();
    walkSpeed = 0;

    if (session.location === 'anvil') {
      pumping = false;
      const anchor = world.billetAnchors.anvil;
      const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(anchor.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
      const along = right.multiplyScalar(dx).addScaledVector(ahead, -dy).dot(axis);
      const precision = input.held('ShiftLeft') || input.held('ShiftRight');
      if (hammer.phase !== 'down') {
        hammer = moveAim(hammer, along * AIM_M_PER_PX * (precision ? .25 : 1), billet.lengthM());
        if (input.pressed('KeyP')) {
          pattern = patterns[pattern ? patterns.indexOf(pattern) + 1 : 0];
          drawn = pattern ? fit(billet.shape(), pattern) >= .94 : false;
          finished = false;
          hud.remark(pattern ? 'Match the brass outline. Work the hot sections.' : 'Freehand shaping.');
        }
        if (input.pressed('Digit1')) hammer.limit01 = .2;
        if (input.pressed('Digit2')) hammer.limit01 = .6;
        if (input.pressed('Digit3')) hammer.limit01 = 1;
        if (input.pressed('KeyQ') || input.wheel() > 0) hammer = turnBar(hammer, 1);
        else if (input.wheel() < 0) hammer = turnBar(hammer, -1);
        if (input.rightPressed()) {
          hammer = swapFace(hammer);
          hud.remark(hammer.kind === 'face' ? 'The flat face.' : 'The cross-peen.');
        }
        if (input.leftPressed()) hammer = startWindUp(hammer);
        if (input.leftReleased()) hammer = release(hammer);
      }
    } else {
      player.yaw -= dx * LOOK_RAD_PER_PX;
      player.pitch = THREE.MathUtils.clamp(player.pitch - dy * LOOK_RAD_PER_PX, -MAX_PITCH, MAX_PITCH);
      const moved = stepPlayer(
        player,
        player.yaw,
        {
          forward: Number(input.held('KeyW')) - Number(input.held('KeyS')),
          strafe: Number(input.held('KeyD')) - Number(input.held('KeyA')),
        },
        dtS,
        world.colliders,
        world.walkBounds,
      );
      player.x = moved.x;
      player.z = moved.z;
      walkSpeed = moved.speed;
      if (input.leftPressed() && target === 'bellows') pumping = true;
      if (!input.leftHeld()) pumping = false;
    }

    const swung = tickHammer(hammer, dtS, session.location === 'anvil');
    hammer = swung.state;
    const snapshot = sim.latest();
    if (swung.impact && snapshot) land(swung.impact.energyJ, swung.impact.energy01, snapshot);
  };

  const narrate = (snapshot: SimSnapshot) => {
    if (snapshot.burning) remark('burning', 'White sparks leap from the coals — the iron is burning!', 12);
    const quenched = session.location === 'tub' && Math.max(...snapshot.surfaceK) < TEMP_K.ambient + 200;
    if (drawn && !finished && quenched) {
      finished = true;
      hud.remark(pattern ? `${pattern} quenched. The shape holds.` : 'A fair taper, drawn and quenched. The first work of this hearth in many years.');
    }
  };

  const debugText = (snapshot: SimSnapshot | null) => {
    if (!snapshot) return 'waiting for the simulation…';
    const kelvin = (values: Float32Array) => Math.round(Math.max(...values));
    const aimed = billet.stationAt(hammer.aimM);
    return [
      `fps ${fps.toFixed(0)}   draws ${pipeline.renderer.info.render.calls}`,
      `bed ${Math.round(snapshot.bedK)} K   fire ${snapshot.fire01.toFixed(2)}   air ${bellows.flow01.toFixed(2)}`,
      `bar ${session.location}   max ${kelvin(snapshot.surfaceK)} K   tip ${Math.round(snapshot.surfaceK.at(-1)!)} K`,
      `aim ${(hammer.aimM * 100).toFixed(1)} cm = ${Math.round(snapshot.surfaceK[aimed]!)} K   ${hammer.kind}`,
      `length ${(billet.lengthM() * 100).toFixed(1)} cm   volume ${(billet.volumeM3() * 1e6).toFixed(1)} cm³`,
      `crack ${Math.max(...snapshot.crack).toFixed(2)}   burn ${Math.max(...snapshot.burn).toFixed(2)}`,
    ].join('\n');
  };

  const anvilReadout = (snapshot: SimSnapshot) => {
    const shape = billet.shape();
    const length = billet.lengthM();
    const i = billet.stationAt(hammer.aimM);
    const temp = snapshot.surfaceK[i]!;
    const energy = (fraction: number) => Math.round(STRIKE_ENERGY_J.light +
      fraction * (STRIKE_ENERGY_J.heavy - STRIKE_ENERGY_J.light));
    const limit = energy(hammer.limit01);
    const current = hammer.phase === 'ready' ? Math.round(lastHit) : energy(hammer.charge01);
    const mode = pattern ? `${pattern} · ${Math.floor(100 * fit(shape, pattern))}% fit` : 'Freehand';
    const edges = [0];
    const top: number[] = [];
    const bottom: number[] = [];
    const target: number[] = [];
    const side = hammer.quarterTurns % 2 ? 'width' : 'height';
    for (let j = 0; j < shape.ds.length; j++) {
      edges.push(edges[j]! + shape.ds[j]! / length);
      const { min, max } = billet.extent(j, rollRad);
      top.push(max);
      bottom.push(min);
      if (pattern) target.push(min + profile(pattern, j)[side]);
    }
    return {
      name: `Side view   /   P  ·  ${mode}     /     ${hammer.kind === 'face' ? 'Flat face' : 'Cross-peen'}`,
      stats: `[1–3] ${current} / ${limit} J   ·   ${Math.round(temp - 273.15)}°C   ·   ${temp < TEMP_K.plasticFloor ? 'Too cold' : drawn ? 'Quench' : 'Workable'}`,
      aim: hammer.aimM / length, edges, top, bottom, target, heat: snapshot.surfaceK,
      power: hammer.phase === 'ready' ? 0 : hammer.charge01 / hammer.limit01,
    };
  };

  const presence = createPresence(document, (active) => {
    sim.setPaused(!active);
    hud.setTitleVisible(!active);
    if (!active) {
      pumping = false;
      // A wind-up cut off by Esc must not become a blow on the next click.
      hammer = lowerHammer(hammer);
    } else if (!greeted) {
      greeted = true;
      hud.remark('A note on the bellows post: “Pump slow and steady till the heart turns white-gold.”');
    }
  });

  const frame = (nowMs: number) => {
    const dtS = lastMs === null ? 0 : Math.min(0.05, (nowMs - lastMs) / 1000);
    lastMs = nowMs;
    timeS += dtS;
    if (dtS > 0) fps += (1 / dtS - fps) * 0.05;

    const active = input.active();
    if (active) handleInput(dtS);
    else {
      pumping = false;
      walkSpeed = 0;
    }
    presence.set(active);
    // Read after the input: a fresh bar discards the old bar's snapshot.
    const snapshot = sim.latest();

    bellows = stepBellows(bellows, pumping, dtS);
    if (Math.abs(bellows.flow01 - sentAirflow) > 0.01 || (bellows.flow01 === 0 && sentAirflow !== 0)) {
      sentAirflow = bellows.flow01;
      sim.send({ type: 'airflow', flow01: sentAirflow });
    }
    const placement = placementFor(session.location, Math.round(walkSpeed * 2) / 2);
    // The tongs stay at a fixed distance from the rim even as the bar grows.
    if (placement.medium === 'hearth' || placement.medium === 'water') {
      placement.from01 *= STOCK.lengthM / billet.lengthM();
    }
    const placementKey = JSON.stringify(placement);
    if (placementKey !== sentPlacement) {
      sentPlacement = placementKey;
      sim.send({ type: 'placement', placement });
    }

    cameraRig.update(dtS, player, session.location === 'anvil');
    rollRad += ((hammer.quarterTurns * Math.PI) / 2 - rollRad) * (1 - Math.exp(-dtS * 18));
    billet.place(session.location, camera, rollRad);
    if (session.location === 'anvil') {
      billet.surfacePoint(hammer.aimM, rollRad, point);
      hammerRig.pose(point, swingAngle(hammer), hammer.kind);
    } else hammerRig.hide();
    target = session.location === 'anvil' ? 'anvil' : findTarget(camera, session.location);

    if (snapshot) {
      billet.showHeat(snapshot);
      narrate(snapshot);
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

    const prompt = active ? promptFor(session, target) : null;
    hud.setAnvil(active && session.location === 'anvil' && snapshot ? anvilReadout(snapshot) : null);
    hud.setPrompt(prompt);
    hud.setReticle(!active || session.location === 'anvil' ? 'hidden' : prompt ? 'active' : 'idle');
    hud.setCharge(hammer.phase === 'windup' ? hammer.charge01 : null);
    hud.setDebug(showDebug ? debugText(snapshot) : null);

    pipeline.render(world.scene, camera);
    input.endFrame();
  };

  const resize = () => {
    pipeline.setSize(window.innerWidth, window.innerHeight);
    cameraRig.resize(window.innerWidth / window.innerHeight);
  };
  window.addEventListener('resize', resize);
  resize();
  hud.setTitleVisible(true);
  sim.setPaused(true);
  sim.send({ type: 'reset', geometry: billet.summary(), carbonPct: STOCK.carbonPct });

  return {
    start: () => pipeline.renderer.setAnimationLoop(frame),
    /** For the dev tooling in debugHook.ts only. */
    internals: {
      world,
      camera,
      input,
      player,
      cameraRig,
      findTarget,
      state: () => {
        const snapshot = sim.latest();
        return {
          location: session.location,
          lit: session.lit,
          target,
          prompt: promptFor(session, target),
          bedK: snapshot?.bedK ?? 0,
          fire01: snapshot?.fire01 ?? 0,
          airflow01: bellows.flow01,
          tipK: snapshot?.surfaceK.at(-1) ?? 0,
          maxK: snapshot ? Math.max(...snapshot.surfaceK) : 0,
          tangK: snapshot?.surfaceK[0] ?? 0,
          lengthM: billet.lengthM(),
          volumeM3: billet.volumeM3(),
          tipAreaM2: billet.summary().area.at(-1)!,
          aimM: hammer.aimM,
          quarterTurns: hammer.quarterTurns,
          kind: hammer.kind,
          swing: hammer.phase,
          charge01: hammer.charge01,
          pattern, lastHit,
          drawn,
          finished,
          fps,
          drawCalls: pipeline.renderer.info.render.calls,
          triangles: pipeline.renderer.info.render.triangles,
          maxEnergyJ: STRIKE_ENERGY_J.heavy,
          anvilFrom01: IMMERSION_FROM.anvil,
        };
      },
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
