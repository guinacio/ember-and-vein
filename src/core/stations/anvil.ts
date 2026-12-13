/** Anvil controller: input into intents, cut plans from forge, and drawing the hammer and the readout. */
import * as THREE from 'three';
import { STRIKE_ENERGY_J, TEMP_K } from '../../contracts/constants';
import type { AnvilReadout } from '../../contracts/presentation';
import type { SimSnapshot } from '../../contracts/sim';
import type { StationEffect } from '../../contracts/station';
import type { SmithyWorld } from '../../contracts/world';
import type { Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { planCut, type CutPlan } from '../../forge/cut';
import { fit, guideBounds, patterns, sectionStatus } from '../../forge/patterns';
import { crossSection, sectionScale } from '../../forge/shape';
import { newHammer, swingAngle } from '../../game/hammering';
import { promptFor } from '../../game/session';
import { newAnvil, releaseAnvil, stepAnvil, type AnvilIntents, type AnvilState } from '../../game/stations/anvil';
import type { createBilletRig } from '../billetRig';
import type { createHammerRig } from '../hammerRig';
import type { Input } from '../input';
import type { Hands } from './hands';
import type { StationController, StationFrame } from './station';

export interface AnvilDeps {
  world: SmithyWorld;
  billet: ReturnType<typeof createBilletRig>;
  hammerRig: ReturnType<typeof createHammerRig>;
  hands: Hands;
}

const IDLE_CAMERA = { anvilFocus: true, watchHearth: false };

export function createAnvil({ world, billet, hammerRig, hands }: AnvilDeps): StationController {
  // `reset(piece)` runs before the first frame and sizes the hammer's aim to the bar.
  let state: Omit<AnvilState, 'hands'> = newAnvil(newHammer(0), hands.state);
  let plan: CutPlan | null = null;
  const point = new THREE.Vector3();
  /** The rule sees the shared roll as part of its state; it goes back to the hand afterwards. */
  const full = (): AnvilState => ({ ...state, hands: hands.state });
  const keep = ({ hands: held, ...rest }: AnvilState) => {
    hands.state = held;
    state = rest;
  };

  const settle = () => {
    keep(releaseAnvil(full()));
    plan = null;
    billet.previewCut(null);
    hammerRig.hide();
  };

  const intents = (input: Input, camera: THREE.PerspectiveCamera): AnvilIntents => {
    const { dx, dy } = input.look();
    // Mouse movement along the bar, as the smith sees it from the anvil.
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(world.billetAnchors.anvil.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
    const alongPx = right.multiplyScalar(dx).addScaledVector(ahead, -dy).dot(axis);
    const digit = input.pressed('Digit3') ? 3 : input.pressed('Digit2') ? 2 : input.pressed('Digit1') ? 1 : null;
    return {
      take: input.pressed('KeyE'),
      cut: input.pressed('KeyC'),
      secondary: input.rightPressed(),
      digit,
      fine: input.held('ShiftLeft') || input.held('ShiftRight'),
      dx,
      dy,
      alongPx,
      turn: input.pressed('KeyX') ? 2 : input.pressed('KeyQ') ? 1 : input.wheel(),
      finish: input.pressed('KeyF'),
      grip: input.pressed('KeyH'),
      guide: input.pressed('KeyP'),
      press: input.leftPressed(),
      release: input.leftReleased(),
    };
  };

  const readout = (frame: StationFrame, snapshot: SimSnapshot): AnvilReadout => {
    const { piece } = frame;
    const { shape, guide: pattern } = piece;
    const { finished } = piece.status;
    const { hammer, lastHit } = state;
    const { rollRad, quarterTurns } = hands.state;
    const cut = plan;
    const length = forge.lengthM(shape);
    const i = billet.stationAt(hammer.aimM);
    const temp = snapshot.surfaceK[i]!;
    const energy = (fraction: number) => Math.round(STRIKE_ENERGY_J.light +
      fraction * (STRIKE_ENERGY_J.heavy - STRIKE_ENERGY_J.light));
    const limit = energy(hammer.limit01);
    const current = hammer.phase === 'ready' ? Math.round(lastHit) : energy(hammer.charge01);
    const match = pattern && Math.floor(100 * fit(shape, pattern));
    const mode = pattern ? `${pattern} · ${match}% fit   /   Outline only` : 'Freehand';
    const local = temp < TEMP_K.plasticFloor ? 'Too cold'
      : pattern ? sectionStatus(shape, pattern, i) : 'Workable';
    const status = !finished ? local : local === 'Too cold' ? 'Finished' : `Finished   ·   ${local}`;
    const edges = [0];
    const top: number[] = [];
    const bottom: number[] = [];
    const guideTop: number[] = [], guideBottom: number[] = [];
    const cos = Math.cos(rollRad), sin = Math.sin(rollRad);
    const side = quarterTurns % 2 ? 'width' : 'height';
    for (let j = 0; j < shape.ds.length; j++) {
      edges.push(edges[j]! + shape.ds[j]! / length);
      const { min, max } = billet.extent(j, rollRad);
      top.push(max);
      bottom.push(min);
      if (pattern) {
        const guide = guideBounds(pattern, j, sin, cos);
        guideTop.push(guide.max);
        guideBottom.push(guide.min);
      }
    }
    const trim = cut?.mode === 'Trim';
    const sample = cut && !trim ? shape.ds.length - 1 : i;
    const scale = sectionScale(shape, cut && !trim ? 0 : length - hammer.aimM);
    const forecast = cut && !cut.blocked && pattern
      ? `   ·   fit ${match}% → ${Math.floor(100 * fit(cut.shape, pattern))}%` : '';
    const cutStats = cut && (cut.blocked ??
      `${trim ? (cut.start*100).toFixed(1)+' cm left' : Math.round(cut.depth*100)+'% depth'}   ·   ${(cut.removed*1e6).toFixed(2)} cm³ removed${forecast}`);
    return {
      name: cut ? `Cut   /   ${cut.mode}    ·    1 Bevel   2 Slope   3 Trim`
        : `${side === 'width' ? 'Width' : 'Side view'}   /   P  ·  ${mode}     /     ${hammer.kind === 'face' ? 'Flat face' : 'Cross-peen'}`,
      stats: cutStats ?? `[1–3] ${current} / ${limit} J   ·   ${Math.round(temp - 273.15)}°C   ·   ${status}`,
      section: crossSection(shape, sample, rollRad, scale),
      cut: cut ? {
        after: trim ? [] : crossSection(cut.shape, sample, rollRad, scale),
        start: cut.start / length, trim, blocked: !!cut.blocked,
        slope: cut.mode === 'Slope' ? cut.depth : 0,
      } : undefined,
      aim: hammer.aimM / length, edges, top, bottom, guideTop, guideBottom, heat: snapshot.surfaceK,
      cap: shape.endScale === undefined ? undefined : billet.extent(shape.ds.length - 1, rollRad, shape.endScale),
      power: hammer.phase === 'ready' ? 0 : hammer.charge01 / hammer.limit01,
    };
  };

  return {
    id: 'anvil',
    enter() {},
    exit: settle,
    release: settle,
    step(frame) {
      if (!frame.active) return { effects: [], pumping: false, walkSpeed: 0, camera: IDLE_CAMERA };
      const { piece } = frame;
      const out = stepAnvil(full(), intents(frame.input, frame.camera), {
        dtS: frame.dtS,
        lengthM: forge.lengthM(piece.shape),
        grip: piece.grip,
        status: piece.status,
        guide: piece.guide,
        guides: patterns,
        hasSnapshot: frame.snapshot !== null,
        plan: plan && { blocked: plan.blocked, removed: plan.removed, lengthAfterM: forge.lengthM(plan.shape) },
      });
      keep(out.state);
      const effects: StationEffect[] = out.effects;
      if (out.cut === 'apply' && plan) {
        effects.unshift({ type: 'remove', shape: plan.shape, source: plan.source, slots: plan.slots });
      }
      if (out.cut === 'plan' && state.cut) {
        plan = planCut(piece.shape, state.cut.mode, state.hammer.aimM, hands.state.quarterTurns, state.cut.depth);
      } else if (!state.cut) plan = null;
      return { effects, pumping: false, walkSpeed: 0, camera: out.camera };
    },
    pose(frame) {
      const { status } = frame.piece;
      const { rollRad } = hands.state;
      billet.place(frame.location, frame.camera, rollRad, status.finished, null, status.decorativeGrip);
      billet.previewCut(plan?.planes ?? null);
      // Leave the completed silhouette clear while the player reviews the layout.
      if (!plan && !(status.finished && state.hammer.phase === 'ready')) {
        billet.surfacePoint(state.hammer.aimM, rollRad, point);
        hammerRig.pose(point, swingAngle(state.hammer), state.hammer.kind);
      } else hammerRig.hide();
      return 'anvil';
    },
    hud(frame) {
      const { active, snapshot } = frame;
      let prompt: string | null = null;
      if (active && plan) {
        const control = plan.mode === 'Trim' ? 'Mouse ↔ length' : 'Mouse ↔ start   ·   ↕ depth   ·   Q turn';
        prompt = control + '   ·   LMB apply   ·   RMB cancel';
      } else if (active) {
        prompt = promptFor({ location: frame.location, lit: frame.lit }, frame.target, frame.piece.status.finished);
      }
      return {
        prompt,
        reticle: 'hidden',
        charge01: state.hammer.phase === 'windup' ? state.hammer.charge01 : null,
        anvil: active && snapshot ? readout(frame, snapshot) : null,
      };
    },
    reset(piece: Readonly<Workpiece>) {
      keep(newAnvil(newHammer(forge.lengthM(piece.shape)), hands.state));
      plan = null;
    },
    debugState: () => ({
      aimM: state.hammer.aimM,
      kind: state.hammer.kind,
      swing: state.hammer.phase,
      charge01: state.hammer.charge01,
      lastHit: state.lastHit,
      cutMode: plan?.mode, cutVolumeM3: plan?.removed, cutBlocked: plan?.blocked,
    }),
  };
}
