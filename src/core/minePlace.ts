/** The mine, as a place (`place.ts`): walking, and a Journey's areas. All that is in it belongs to them. */
import { HalfFloatType, WebGLRenderTarget, type Object3D, type Scene } from 'three';
import { BODY } from '../contracts/place';
import { SITE } from '../contracts/site';
import { lookAndWalk } from '../game/stations/roam';
import type { Journey } from './areas/journey';
import type { Host, Place } from './place';

/** The scenes change this far past the bend (m), so that a step back does not change them again. */
export const BEND_SLACK_M = 0.15;
const CROUCH_PER_S = 8;

/**
 * Has the shaders of the scene made while the player is still in the smithy, so that the way round the bend has no halt.
 * They depend on what is drawn into, so it is done with a target like the pipeline's. Drawn and not only compiled, since
 * `compile` leaves out the shadows', and with all that is in the scene, hidden or off screen.
 */
function makeShaders({ renderer, cameraRig }: Host, scene: Scene): void {
  if (!('render' in renderer)) return;
  const were: [part: Object3D, visible: boolean, culled: boolean][] = [];
  scene.traverse((part) => {
    were.push([part, part.visible, part.frustumCulled]);
    part.visible = true;
    part.frustumCulled = false;
  });
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  // Twice: a shadow's shader depends on how many lights there are, and three counts them after the first one's shadows.
  for (let i = 0; i < 2; i++) renderer.render(scene, cameraRig.camera);
  renderer.setRenderTarget(was);
  target.dispose();
  for (const [part, visible, culled] of were) Object.assign(part, { visible, frustumCulled: culled });
}

export function createMinePlace(host: Host, scene: Scene, journey: Journey): Place {
  const { input, hud, cameraRig, player } = host;
  const { runner } = journey;
  const walk = journey.walk('mine');
  let crouchM = 0;
  let crouching = false;
  makeShaders(host, scene);

  return {
    id: 'mine',
    scene,
    step(frame) {
      runner.step(frame, 'mine', false);
      if (!frame.active || runner.work()?.view) return;
      const { dx, dy } = input.look();
      const may = runner.rooted() ? 0 : 1;
      const moved = lookAndWalk(player, {
        lookDx: dx, lookDy: dy,
        forward: may * (Number(input.held('KeyW')) - Number(input.held('KeyS'))),
        strafe: may * (Number(input.held('KeyD')) - Number(input.held('KeyA'))),
      }, frame.dtS, walk);
      Object.assign(player, moved.player);
      crouching = moved.crouching;
      if (player.x < SITE.bendX - BEND_SLACK_M) host.go('smithy', { ...player });
    },
    update(frame) {
      crouchM += ((crouching ? BODY.standingM - BODY.crouchedM : 0) - crouchM) * (1 - Math.exp(-frame.dtS * CROUCH_PER_S));
      const view = runner.work()?.view ?? null;
      cameraRig.update(frame.dtS, player, view !== null, false, view ?? undefined, crouchM);
      runner.pose(frame, 'mine');
      journey.update(frame, false);
      const shown = frame.active ? runner.hud('mine', false) : null;
      hud.setPrompt(shown?.prompt ?? null);
      hud.setReticle(frame.active ? shown?.reticle ?? 'idle' : 'hidden');
      hud.setCharge(shown?.charge01 ?? null);
    },
    presence: journey.presence,
    remark: hud.remark,
    enter(at) {
      Object.assign(player, at);
      journey.enter('mine');
    },
    leave() {
      journey.leave();
      hud.setPrompt(null);
      hud.setCharge(null);
    },
    debugText: () => JSON.stringify(journey.state()),
    state: () => {
      const { calls, triangles } = host.renderer.info.render;
      return { pose: { ...player }, drawCalls: calls, triangles, ...journey.state() };
    },
    flush: () => journey.autosave.flush(),
  };
}
