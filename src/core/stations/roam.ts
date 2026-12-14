/** Roam controller: keyboard and mouse into walking intents, the smithy's colliders, and targeting. */
import { burnPointK, STEELS } from '../../contracts/constants';
import type { HeatReadout } from '../../contracts/presentation';
import type { StationEffect } from '../../contracts/station';
import type { PieceLocation } from '../../contracts/workpiece';
import type { SmithyWorld } from '../../contracts/world';
import type { PlayerPose } from '../../game/stations/roam';
import { canSwapStock, freeEndPull, STEEL_NAMES, stepRoam } from '../../game/stations/roam';
import { buryInHearth, hearthDrawFor, lengthInFireM, maxHearthDrawM, slideInHearth } from '../../game/hands';
import { alongLength, drawRemark, hearthPrompt, heatLabel, type HearthHold } from '../../game/heat';
import {
  newQuenchWatch, quenchEntry, quenchHeatTail, quenchNow, stationSpan, stepQuench, type QuenchWatch,
} from '../../game/quench';
import { placementFor, promptFor, QUENCHES } from '../../game/session';
import { plateReading, plateTail, SCALED_BELOW01, type PlateReading } from '../../game/temper';
import { forge } from '../../forge';
import { criticalK } from '../../sim/phases';
import type { createBilletRig } from '../billetRig';
import type { createTargeting } from '../targeting';
import type { Hands } from './hands';
import type { StationController, StationFrame } from './station';

/** Wheel toward you (down) draws the bar back out of the coals; away from you (up) pushes it deeper. */
const HEARTH_M_PER_NOTCH = 0.01;

export interface RoamDeps {
  world: SmithyWorld;
  /** The player's pose, shared with the camera, saves and dev tooling. Roam is the only station that moves it. */
  player: PlayerPose;
  billet: Pick<ReturnType<typeof createBilletRig>, 'place'>;
  hands: Hands;
  findTarget: ReturnType<typeof createTargeting>;
}

export function createRoam({ world, player, billet, hands, findTarget }: RoamDeps): StationController {
  let pumping = false;
  /** Q1: the quench the piece is in, what it was like going in, what has been said and the hardness of late. */
  let quench: { at: PieceLocation; watch: QuenchWatch } | null = null;

  /** The temper plate under the piece this frame, or undefined away from the plate or before a snapshot. */
  const plateOf = (frame: StationFrame): PlateReading | undefined => frame.location === 'plate' && frame.snapshot
    ? plateReading(frame.piece.shape, frame.piece.surface, frame.piece.grip, frame.snapshot.oxide01, frame.snapshot.plateK)
    : undefined;
  const shift = (frame: { input: { held(code: string): boolean } }) =>
    frame.input.held('ShiftLeft') || frame.input.held('ShiftRight');
  const lengthOf = (frame: StationFrame) => forge.lengthM(frame.piece.shape);

  const magnetFacts = (frame: StationFrame) => {
    if (!frame.snapshot) return {};
    const { tip01, body01 } = freeEndPull(frame.snapshot.magnetic01, frame.piece.shape.ds, frame.piece.grip);
    const drawnBack = hearthDrawFor(hands.state.hearthDrawM, lengthOf(frame), frame.piece.grip.fromEndM) > 0;
    return { magnetPull01: tip01, magnetBodyPull01: body01, drawnBack };
  };

  /** H1: where the hand can move the bar in the coals. */
  const hold = (frame: StationFrame): HearthHold => {
    const lengthM = lengthOf(frame), bite = frame.piece.grip.fromEndM, draw = hands.state.hearthDrawM;
    return {
      inFireM: lengthInFireM(draw, lengthM, bite),
      canDeeper: hearthDrawFor(draw, lengthM, bite) > 0,
      canDrawBack: draw < maxHearthDrawM(lengthM, bite),
    };
  };

  /** M1: at the hearth the tongs hand pushes the bar deeper or draws it back, a centimetre a notch; H1 says so. */
  const wheelInHearth = (frame: StationFrame): StationEffect[] => {
    const notches = frame.input.wheelDelta();
    if (notches === 0) return [];
    const lengthM = lengthOf(frame), bite = frame.piece.grip.fromEndM, was = hands.state.hearthDrawM;
    const deltaM = notches * HEARTH_M_PER_NOTCH;
    hands.state = slideInHearth(hands.state, deltaM, lengthM, bite);
    const text = drawRemark(deltaM, hands.state.hearthDrawM - was, lengthInFireM(hands.state.hearthDrawM, lengthM, bite),
      maxHearthDrawM(lengthM, bite));
    return text ? [{ type: 'remark', text }] : [];
  };

  /** Q1: the stations under the water or the oil, by the same placement the heat solver gets. */
  const spanUnder = (frame: StationFrame) => {
    const { from01, to01 } = placementFor(frame.location, 0, frame.piece.grip, lengthOf(frame));
    return stationSpan(frame.piece.shape.ds, from01, to01);
  };

  /**
   * Q1: remember the piece as it goes into a quench, then say why it came out hard or soft, and finish a worked piece
   * with the last word (C8). Taken out before then, the quench is forgotten: no verdict and no finish.
   */
  const watchQuench = (frame: StationFrame): StationEffect[] => {
    const { location, snapshot, piece } = frame;
    if (!QUENCHES.includes(location)) quench = null;
    if (!QUENCHES.includes(location) || !snapshot) return [];
    const span = spanUnder(frame);
    const { ac1, ms } = criticalK(STEELS[piece.steel].carbonPct);
    const steel = { ac1K: ac1, msK: ms };
    if (quench?.at !== location) {
      const stations = { surfaceK: snapshot.surfaceK, ...snapshot.phases };
      quench = { at: location, watch: newQuenchWatch(quenchEntry(stations, forge.summarize(piece.shape).area, span, steel)) };
    }
    const now = quenchNow({ ...snapshot.phases, surfaceK: snapshot.surfaceK, hardnessHRC: snapshot.hardnessHRC }, piece.shape.ds, span,
      quench.watch.entry);
    let maxSurfaceK = -Infinity;
    for (const k of snapshot.surfaceK) maxSurfaceK = Math.max(maxSurfaceK, k);
    const out = stepQuench(quench.watch, now, { tick: snapshot.tick, maxSurfaceK, status: piece.status }, steel);
    quench.watch = out.watch;
    return out.effects;
  };

  /** H1: the bar's heat while it lies in the hearth, from the tongs to the free end, evenly along its length. */
  const hearthHeat = (frame: StationFrame): HeatReadout | null => {
    const { snapshot, piece } = frame;
    if (frame.location !== 'hearth' || !snapshot) return null;
    const fromTang = piece.grip.end === 'tang';
    const strip = alongLength(snapshot.surfaceK, piece.shape.ds, fromTang, new Float32Array(snapshot.surfaceK.length));
    return {
      strip,
      inFire01: Math.min(1, hold(frame).inFireM / lengthOf(frame)),
      label: heatLabel(strip, burnPointK(STEELS[piece.steel].carbonPct), fromTang ? 'tip' : 'tang'),
    };
  };

  /** Q1: at the tub and the oil pot, the hottest heat: under the quench once in it, the whole bar before. */
  const quenchTail = (frame: StationFrame): string | null => {
    const { location, target, snapshot } = frame;
    if (!snapshot || (target !== 'tub' && target !== 'oil') || (location !== target && location !== 'held')) return null;
    const { first, last } = location === target ? spanUnder(frame) : { first: 0, last: snapshot.surfaceK.length - 1 };
    return quenchHeatTail(Math.max(...snapshot.surfaceK.subarray(first, last + 1)));
  };

  return {
    id: 'roam',
    enter() {},
    exit() {
      pumping = false;
    },
    release() {
      pumping = false;
    },
    step(frame) {
      if (!frame.active) {
        pumping = false;
        return { effects: [], pumping, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } };
      }
      const { input } = frame;
      const { dx, dy } = input.look();
      const out = stepRoam(
        { player: { ...player }, pumping },
        {
          inspect: input.pressed('KeyI'),
          use: input.pressed('KeyE'),
          lookDx: dx,
          lookDy: dy,
          forward: Number(input.held('KeyW')) - Number(input.held('KeyS')),
          strafe: Number(input.held('KeyD')) - Number(input.held('KeyA')),
          pumpHeld: input.leftHeld(),
          pumpPressed: input.leftPressed(),
          lookCloser: shift(frame),
          swapStock: input.pressed('KeyQ'),
        },
        {
          dtS: frame.dtS,
          location: frame.location,
          lit: frame.lit,
          target: frame.target,
          colliders: world.colliders,
          walkBounds: world.walkBounds,
          steel: frame.piece.steel,
          worked: frame.piece.status.worked,
          ...magnetFacts(frame),
          temper: plateOf(frame),
        },
      );
      Object.assign(player, out.state.player);
      const effects = [...out.effects];
      // H1: a bar buried in the coals goes in at full depth, before this frame's placement reads the draw.
      if (effects.some((e) => e.type === 'move' && e.to === 'hearth')) hands.state = buryInHearth(hands.state);
      if (frame.location === 'hearth' && frame.target === 'hearth') effects.push(...wheelInHearth(frame));
      // C9: not on the frame the piece leaves: `frame.location` is still the quench, and "leave it in" would follow it out.
      if (!effects.some((e) => e.type === 'move')) effects.push(...watchQuench(frame));
      pumping = out.state.pumping;
      return { effects, pumping, walkSpeed: out.walkSpeed, camera: out.camera };
    },
    pose(frame) {
      const { status, shape, grip } = frame.piece;
      billet.place(frame.location, frame.camera, hands.state.rollRad, status.finished, null, status.decorativeGrip,
        { hearthDrawM: hearthDrawFor(hands.state.hearthDrawM, forge.lengthM(shape), grip.fromEndM) });
      return findTarget(frame.camera, frame.location);
    },
    hud(frame) {
      const { location, target, active } = frame;
      const { finished } = frame.piece.status;
      let prompt = active ? promptFor({ location, lit: frame.lit }, target, finished) : null;
      if (active && location === 'held') {
        prompt = ['I — inspect', prompt].filter(Boolean).join('   ·   ');
      } else if (active && finished && location === target && (target === 'rack' || target === 'tub' || target === 'oil')) {
        prompt = 'E — pick up finished piece';
      } else if (active && location === 'hearth' && target === 'hearth') {
        prompt = hearthPrompt(hold(frame));
      }
      if (active && canSwapStock({ location, target, worked: frame.piece.status.worked })) {
        const other = frame.piece.steel === 'mild' ? 'highCarbon' : 'mild';
        prompt = `${prompt ?? ''}   ·   Q — ${STEEL_NAMES[other]} instead`;
      }
      // On the plate: the colour of the strip and the plate's heat, once there is a bare strip to show one.
      const plate = active && target === 'plate' ? plateOf(frame) : undefined;
      if (prompt && plate && plate.bright01 >= SCALED_BELOW01) prompt = `${prompt}   ·   ${plateTail(plate)}`;
      const tail = active && prompt ? quenchTail(frame) : null;
      if (tail) prompt = `${prompt}   ·   ${tail}`;
      return {
        prompt,
        reticle: !active ? 'hidden' : target && prompt ? 'active' : 'idle',
        charge01: null,
        anvil: null,
        heat: active ? hearthHeat(frame) : null,
      };
    },
    // Fresh stock leaves the hand on the bellows lever, as it always has; a quench in progress is forgotten.
    reset() {
      quench = null;
    },
    debugState: () => ({}),
  };
}
