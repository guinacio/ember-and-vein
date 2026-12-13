/** Roam controller: keyboard and mouse into walking intents, the smithy's colliders, and targeting. */
import type { SmithyWorld } from '../../contracts/world';
import type { PlayerPose } from '../../game/stations/roam';
import { canSwapStock, freeEndPull, STEEL_NAMES, stepRoam } from '../../game/stations/roam';
import { hearthDrawFor, slideInHearth } from '../../game/hands';
import { promptFor } from '../../game/session';
import { forge } from '../../forge';
import type { createBilletRig } from '../billetRig';
import type { createTargeting } from '../targeting';
import type { Hands } from './hands';
import type { StationController } from './station';

/** Wheel toward you draws the bar back out of the coals. */
const HEARTH_M_PER_NOTCH = 0.01;

export interface RoamDeps {
  world: SmithyWorld;
  /** The player's pose, shared with the camera, saves and dev tooling. Roam is the only station that moves it. */
  player: PlayerPose;
  billet: ReturnType<typeof createBilletRig>;
  hands: Hands;
  findTarget: ReturnType<typeof createTargeting>;
}

export function createRoam({ world, player, billet, hands, findTarget }: RoamDeps): StationController {
  let pumping = false;
  const shift = (frame: { input: { held(code: string): boolean } }) =>
    frame.input.held('ShiftLeft') || frame.input.held('ShiftRight');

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
          magnetPull01: frame.snapshot ? freeEndPull(frame.snapshot.magnetic01, frame.piece.grip) : 1,
        },
      );
      Object.assign(player, out.state.player);
      // M1: at the hearth the tongs hand pushes the bar deeper or draws it back, a centimetre a notch.
      if (frame.location === 'hearth' && frame.target === 'hearth') {
        const notches = input.wheelDelta();
        if (notches !== 0) {
          const { shape, grip } = frame.piece;
          hands.state = slideInHearth(hands.state, notches * HEARTH_M_PER_NOTCH, forge.lengthM(shape), grip.fromEndM);
        }
      }
      pumping = out.state.pumping;
      return { effects: out.effects, pumping, walkSpeed: out.walkSpeed, camera: out.camera };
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
      }
      if (active && canSwapStock({ location, target, worked: frame.piece.status.worked })) {
        const other = frame.piece.steel === 'mild' ? 'highCarbon' : 'mild';
        prompt = `${prompt ?? ''}   ·   Q — ${STEEL_NAMES[other]} instead`;
      }
      return { prompt, reticle: !active ? 'hidden' : target && prompt ? 'active' : 'idle', charge01: null, anvil: null };
    },
    // Fresh stock leaves the hand on the bellows lever, as it always has.
    reset() {},
    debugState: () => ({}),
  };
}
