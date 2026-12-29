/**
 * Anvil controller: input into intents, cut plans from forge, the bar's pose and contact, and drawing the hammer
 * and the readout. The contact is solved once per frame in `pose`, after the roll eased, and the HUD reuses it, so
 * the 3D view and the diagram come from the same numbers.
 */
import * as THREE from 'three';
import { BILLET, burnPointK, STRIKE_ENERGY_J } from '../../contracts/constants';
import type { BarContact, BarPose } from '../../contracts/handling';
import type { AnvilReadout, SectionSupport } from '../../contracts/presentation';
import type { SimSnapshot } from '../../contracts/sim';
import type { StationEffect } from '../../contracts/station';
import type { SmithyWorld } from '../../contracts/world';
import type { Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { planCut, type CutPlan } from '../../forge/cut';
import { dieOf } from '../../forge/dies';
import { surfaceAtM } from '../../forge/strike';
import { compareStation, fit, guideBounds, journeyPatterns, patterns } from '../../forge/patterns';
import { sectionCentre, sectionScale } from '../../forge/shape';
import type { BilletShape } from '../../contracts/billet';
import {
  boundaryAt, newContact, newRolledSection, patchAcross, pointOnBar, rollStation, solveContact, strikeMovesMetal,
  strikeSupport, supportKind, type StrikeSupport, surfaceAcross, surfaceUnder, touchSpan, type RolledSection,
} from '../../game/contact';
import { fromHeld } from '../../game/grip';
import {
  FACE_HALF_WIDTH_M, hammerDie, newHammer, powerKeyOf, rebaseAim, swingAngle, type HammerDie,
} from '../../game/hammering';
import { quarterTurnsOf } from '../../game/hands';
import { lieOf, type Lie } from '../../game/lie';
import { NEAR_BURN_K } from '../../game/narration';
import { PROP_AT_END_M, propOf, wayOut, type Prop } from '../../game/prop';
import {
  adviceFor, fitText, freehandAdvice, heatTier, markIndex, markOf, moveAdvice, stationStatus, type Coaching, type HeatTier,
} from '../../game/guidance';
import { promptFor } from '../../game/session';
import {
  deadAimWords, holdsRoll, hungRemark, lastRestToHand, materialRoll, newAnvil, releaseAnvil, stationAt, stepAnvil, type ToolStroke, type AnvilIntents, type AnvilState,
} from '../../game/stations/anvil';
import type { createBilletRig } from '../billetRig';
import type { createHammerRig } from '../hammerRig';
import type { Input } from '../input';
import { carbonOf, ironMaterial } from '../workpiece';
import { HARDY_EDGE_M, type AnvilTools } from '../../world/anvilTools';
import { cheekM, cutOnHardy, driftEye, EYE, eyeAtM, eyeNear, punchEye } from '../../forge/hotWork';
import { sever } from '../../forge/sever';
import { SUPPORT_KINDS } from '../../contracts/handling';
import { eyeBlowRemark, hardyRemark, nextStep, toolLine } from '../../game/anvilTools';
import type { Hands } from './hands';
import { createCoach } from './coach';
import { createDeadAim, createNextBlow } from './nextBlow';
import { minHeldM } from './breaks';
import type { StationController, StationFrame, ToolBlowEffect } from './station';

export interface AnvilDeps {
  world: SmithyWorld;
  billet: ReturnType<typeof createBilletRig>;
  hammerRig: ReturnType<typeof createHammerRig>;
  hands: Hands;
  /** The Real damage setting, for the label over a burnt station (docs/18 H1). Off when omitted. */
  realDamage?(): boolean;
  /** Base game: a Journey's anvil has its own tools, and a bar there bends. */
  tools?: AnvilTools;
}

/** Dev tooling (M1 exit check): the solver's view of the bar beside the mesh's. */
export interface BarProbe {
  solver: {
    bottomY: number[]; clearanceM: number[]; contact01: number[]; support: string[]; heldY: number; floating: boolean;
    /** Each station's middle, metres from the held end. */
    midM: number[];
    /** The rig's raise onto a finished piece's grip: the mesh sits this much above `heldY`. */
    liftM: number;
    tiltRad: number;
  };
  mesh: { x: number[]; y: number[]; z: number[] };
  aim: { station: number; kind: string; clearanceM: number; patch: [number, number] | null } | null;
  /** What the HUD last drew from (the anvil readout), so a check can hold the drawing against the solver and mesh. */
  hud: Pick<AnvilReadout, 'bottom' | 'under' | 'contact' | 'support'> | null;
}

/** Too cold or cooling: the words are about the heat, and no blow is tried. */
const NOT_LOOKED: Coaching = { blow: null, moveM: null, underTongs: false, lay: false };
const IDLE_CAMERA = { anvilFocus: true, watchHearth: false };
/**
 * The die in the panel's title (strike v2 phase B: R cycles three). "Face", not "Flat face": "flat" means only how
 * the bar lies (docs/18 U3).
 */
export const DIE_NAME: Record<HammerDie, string> = { face: 'Face', peenAcross: 'Peen across', peenAlong: 'Peen along' };
/** The anvil's surfaces, qualified so "face" never reads as the bar's broad side (docs/18 U2). */
const SURFACE_NAME: Record<string, string> = {
  face: 'anvil face', nearEdge: "anvil's near edge", farEdge: "anvil's far edge", step: 'step', horn: 'horn',
};

/** What the anvil label knows of overheating at the aim (docs/18 H1). */
export interface BurnFacts {
  /** The station's burn, 0..1 (`SimSnapshot.burn`). */
  burn01: number;
  /** The steel's burn point (K, `burnPointK`). */
  burnK: number;
  /** The Real damage setting: a burnt section then crumbles under the hammer. */
  realDamage: boolean;
}

/**
 * The render draws a burn from the first of it (`render/damageLook.ts` `drawnDamage`), so a bar can look burnt while
 * the label reads "Workable". From this much the label says so too (docs/18 H1).
 */
export const BURNT_SHOWN = 0.1;

/**
 * The anvil label for steel of `carbonPct` at `tempK` under the aim point. A station burnt as far as the render shows
 * reads "Burnt", whatever the heat or the guide says (docs/18 H1): with Real damage on it crumbles under the hammer,
 * off it is only brittle. Within `NEAR_BURN_K` of the burn point it reads "Too hot", as the hearth's `heatName` does.
 * Below the steel's working floor (`forgeFloorK`) it is exactly "Too cold" (the e2e reads it); in the cooling band
 * above it (`coolingBandK`) the guide status stays and "Cooling, strike now" leads it. The advice line reads the same
 * tiers (`heatTier`).
 */
export function workability(
  tempK: number, guideStatus: string | null, carbonPct: number, burn?: Readonly<BurnFacts>, tier = heatTier(tempK, carbonPct),
): string {
  if (burn && burn.burn01 >= BURNT_SHOWN) return burn.realDamage ? 'Burnt — it will crumble' : 'Burnt — brittle here';
  if (burn && tempK > burn.burnK - NEAR_BURN_K) return 'Too hot';
  if (tier === 'cold') return 'Too cold';
  const status = guideStatus ?? 'Workable';
  if (tier === 'ok') return status;
  return guideStatus && guideStatus !== 'Workable' ? `Cooling, strike now   ·   ${status}` : 'Cooling, strike now';
}

const LIE_WORDS: Record<Lie, string> = { flat: 'bar flat', edge: 'bar on edge' };
/** The same, with the bar's other side up (docs/18 U10). */
const TURNED_WORDS: Record<Lie, string> = { flat: 'bar flat, turned over', edge: 'bar on its other edge' };

/**
 * The strip's title: the side of the bar it shows, and which face is up at the aim when the section makes it plain
 * (round 3: the chisel player struck nine blows on the wrong face, and "Width" alone did not say). `lie` is null for
 * a section near square, the stock's, so a fresh bar reads as before. `turnedOver`: the bar's other side is up, as
 * `turnedOver()` judges it; Q Q used to leave the title just as it was (docs/18 U10).
 */
export const stripTitle = (side: 'width' | 'height', lie: Lie | null, turnedOver = false): string => {
  const words = lie ? (turnedOver ? TURNED_WORDS : LIE_WORDS)[lie] : turnedOver ? 'turned over' : '';
  return `${side === 'width' ? 'Width' : 'Side view'}${words ? `  ·  ${words}` : ''}`;
};

/**
 * Whether the bar's own other side is up: its material roll, held by `grip` at the roll asked for, is two or three
 * quarters round. Counted on the material, not the hand: held by the tip, one Q shows the bar's other edge (docs/18
 * U10).
 */
export function turnedOver(grip: Readonly<Workpiece['grip']>, rollTargetRad: number): boolean {
  const quarters = Math.round(materialRoll(grip, rollTargetRad) / (Math.PI / 2));
  return ((quarters % 4) + 4) % 4 >= 2;
}

/**
 * Words for the cross-section caption. `prop`, for a `lifted` station, is the rest toward the free end that holds
 * the bar up (docs/16 A1): the caption names it rather than blame the tongs.
 */
export function supportLabel(kind: string, clearanceM: number, support: StrikeSupport, prop: Readonly<Prop> | null = null): string {
  if (support === 'none') return 'Nothing under the bar';
  if (kind === 'hardy') return 'On the hardy';
  if (kind === 'pritchel') return 'Over the pritchel hole';
  const name = SURFACE_NAME[kind];
  if (!name || !Number.isFinite(clearanceM)) return 'Nothing under it here';
  if (support === 'touching') return `On the ${name}`;
  const mm = Math.round(clearanceM * 1000);
  if (support === 'bridged') return `Bridging ${mm} mm over the ${name}`;
  if (support === 'overhung' || support === 'hung') return `Hanging ${mm} mm over the ${name}`;
  // S1: the blow bends these down onto the anvil before it forges them, so the caption must not say "lifted",
  // which is the word for a blow that moves nothing.
  if (support === 'proud' || support === 'spanning') return `${mm} mm above the ${name}: a blow sets it down`;
  if (support === 'lifted' && prop) return `Lifted ${mm} mm: ${prop.fromFreeEndM <= PROP_AT_END_M ? 'the end' : 'a high spot'} holds it up`;
  return `Lifted ${mm} mm off the ${name}`;
}

/**
 * The prop the caption names: only for a station lifted over the face with the tong end not raised. Raised, the
 * tongs do hold it up and the old words stand (the e2e `tilted` placement); over the step or the horn it is the
 * face itself that holds the bar up.
 */
export function captionProp(
  piece: Readonly<Pick<Workpiece, 'shape' | 'grip'>>, pose: Readonly<BarPose>, contact: Readonly<BarContact>, i: number, kind: string,
  support: StrikeSupport,
): Prop | null {
  if (support !== 'lifted' || pose.tiltRad > 0) return null;
  if (kind !== 'face' && kind !== 'nearEdge' && kind !== 'farEdge') return null;
  return propOf(piece.shape, piece.grip, contact, i);
}

/** Station `n`'s middle, metres from the held end. */
function fromHeldMid(piece: Readonly<Workpiece>, n: number): number {
  let s = 0;
  for (let i = 0; i < n; i++) s += piece.shape.ds[i]!;
  return fromHeld(piece.grip, forge.lengthM(piece.shape), s + piece.shape.ds[n]! / 2);
}

/** A shape this near its guide (%) is done with the hammer. */
const DONE_FIT = 78;
const TOOL_NAME = { hardy: 'Hardy', punch: 'Eye punch', drift: 'Drift' } as const;
const HARDY_KIND = SUPPORT_KINDS.indexOf('hardy');

export function createAnvil({ world, billet, hammerRig, hands, realDamage, tools }: AnvilDeps): StationController & {
  probe(): BarProbe | null;
  /** Playtest F6: the span of the bar touching the anvil as `pose` last rested it (fractions from the tang), or null. */
  restSpan(): { from01: number; to01: number } | null;
} {
  // `reset(piece)` runs before the first frame and sizes the hammer's aim to the bar.
  let state: Omit<AnvilState, 'hands'> = newAnvil(newHammer(0), hands.state);
  let plan: CutPlan | null = null;
  const contact: BarContact = newContact();
  /** The last readout handed to the HUD (dev tooling reads it back). */
  let drawn: AnvilReadout | null = null;
  let solvedFor: Readonly<Workpiece> | null = null;
  const rolled: RolledSection = newRolledSection();
  /**
   * The fit last shown (percent, one decimal), null before the first look; and what the last blow did to it, null
   * once something other than a blow has moved it. `struck`: a blow landed since the last look. A step's effects are
   * applied before `hud` runs (core/stations/station.ts), so the look after a blow sees the shape it left.
   */
  let fitSeen: { pattern: string; value: number } | null = null;
  let fitChange: number | null = null;
  let struck = false;
  /** The heat tier last shown and the station it was read at, so it does not flicker at an edge (round 6 F9). */
  let tierSeen: { station: number; tier: HeatTier } | null = null;
  /** The next blow's web and trial blows for the advice line, kept between frames (round 4 follow-up). */
  const nextBlow = createNextBlow();
  /** The way out shown while the aim is dead, kept while nothing it reads changes. */
  const deadAim = createDeadAim();
  const coach = createCoach(world.anvil);
  const point = new THREE.Vector3();
  const origin = new THREE.Vector3(...world.anvil.origin);
  /** The rule sees the shared roll as part of its state; it goes back to the hand afterwards. */
  const full = (): AnvilState => ({ ...state, hands: hands.state });
  const keep = ({ hands: held, ...rest }: AnvilState) => {
    hands.state = held;
    state = rest;
  };

  const settle = () => {
    keep(releaseAnvil(full()));
    tools?.show(null);
    hands.still = false;
    plan = null;
    billet.previewCut(null);
    hammerRig.hide();
  };

  /** Rest the bar for the current pose and roll. */
  const solve = (piece: Readonly<Workpiece>) => {
    solveContact(piece.shape, piece.grip, state.pose, hands.state.rollRad, world.anvil, contact);
    if (state.tool === 'hardy') restOnHardy(piece);
    solvedFor = piece;
    return contact;
  };

  /** The hardy's cut under the bar (m deep) and where: it goes on while the bar stays on it. */
  let kerf: { atM: number; depthM: number } | null = null;
  const kerfHere = () => (kerf && Math.abs(kerf.atM - state.hammer.aimM) < 0.004 ? kerf : null);
  /** The bar lies on the hardy's edge alone, and sinks onto it as the cut deepens. */
  const restOnHardy = (piece: Readonly<Workpiece>) => {
    const at = stationAt(piece.shape, state.hammer.aimM);
    const lift = HARDY_EDGE_M - (kerfHere()?.depthM ?? 0) - (contact.bottomY[at]!);
    contact.heldY += lift;
    for (let i = 0; i < contact.clearanceM.length; i++) {
      contact.bottomY[i]! += lift;
      contact.clearanceM[i]! += lift;
      contact.contact01[i] = 0;
    }
    contact.clearanceM[at] = 0;
    contact.contact01[at] = 0.1;
    contact.support[at] = HARDY_KIND;
    contact.floating = false;
  };

  /** Works out a blow through a tool: what it does to the bar, and what is said of it. */
  const throughTool = (stroke: ToolStroke, piece: Readonly<Workpiece>, snapshot: SimSnapshot): { blow?: ToolBlowEffect; effects: StationEffect[] } => {
    const { shape, grip } = piece;
    const material = ironMaterial(piece, snapshot), carbonPct = carbonOf(piece);
    const { atM, energyJ, energy01 } = stroke;
    if (stroke.tool === 'hardy') {
      const from = kerfHere();
      const cut = cutOnHardy(shape, material, stroke, from?.depthM ?? 0, carbonPct);
      const blow: ToolBlowEffect = { type: 'toolBlow', atM, energyJ, energy01, result: cut };
      if (cut.cold) return { blow, effects: [{ type: 'remark', ...hardyRemark('cold') }] };
      kerf = { atM, depthM: cut.depthM };
      if (!cut.parts) return { blow, effects: from ? [] : [{ type: 'remark', ...hardyRemark('begun') }] };
      const out = sever(shape, atM, grip.end);
      if ('blocked' in out || out.keptM < minHeldM(grip.fromEndM)) {
        kerf = { atM, depthM: from?.depthM ?? 0 };
        return { blow, effects: [{ type: 'remark', ...hardyRemark('short') }] };
      }
      kerf = null;
      const lengthM = forge.lengthM(shape) - out.keptM;
      return {
        blow,
        effects: [
          { type: 'offcut', atM, end: grip.end === 'tang' ? 'tip' : 'tang', lengthM, areaM2: out.removedM3 / lengthM, tempK: cut.tempAtHitK },
          { type: 'remove', shape: out.shape, source: out.source },
          { type: 'remark', text: `It parts. ${(lengthM * 100).toFixed(0)} cm falls beside you.` },
        ],
      };
    }
    const out = stroke.tool === 'punch' ? punchEye(shape, material, piece.eyes ?? [], stroke, carbonPct)
      : driftEye(shape, material, piece.eyes ?? [], stroke, carbonPct);
    if ('blocked' in out) return { effects: [{ type: 'remark', text: out.blocked }] };
    const said = eyeBlowRemark(out.said, out.cold);
    return {
      blow: { type: 'toolBlow', atM, energyJ, energy01, result: out, eyes: out.eyes },
      effects: said ? [{ type: 'remark', ...said }] : [],
    };
  };

  /** An eye near where the punch or the drift comes down draws it in: the smith feels for the hole. */
  const snapToEye = (piece: Readonly<Workpiece>) => {
    if (state.tool !== 'punch' && state.tool !== 'drift') return;
    const eyes = piece.eyes ?? [];
    let near = eyeNear(piece.shape, eyes, state.hammer.aimM);
    if (state.tool === 'drift' && near < 0 && eyes.length > 0) {
      near = eyes.reduce((best, eye, k) => (Math.abs(eyeAtM(piece.shape, eye) - state.hammer.aimM) < Math.abs(eyeAtM(piece.shape, eyes[best]!) - state.hammer.aimM) ? k : best), 0);
    }
    const eye = eyes[near];
    if (!eye) return;
    const off = fromHeld(piece.grip, forge.lengthM(piece.shape), eyeAtM(piece.shape, eye)) - fromHeld(piece.grip, forge.lengthM(piece.shape), state.hammer.aimM);
    state = { ...state, pose: { ...state.pose, x: state.pose.x - off } };
  };

  /** The middle of the bar's width at the aim, from the tong axis, and half that width. */
  const across = (piece: Readonly<Workpiece>) => {
    rollStation(piece.shape, stationAt(piece.shape, state.hammer.aimM), hands.state.rollRad, piece.grip, rolled);
    return { centre: (rolled.minLat + rolled.maxLat) / 2, halfWidth: Math.max(0, (rolled.maxLat - rolled.minLat) / 2 - 0.001) };
  };

  const intents = (input: Input, camera: THREE.PerspectiveCamera): AnvilIntents => {
    const { dx, dy } = input.look();
    // Mouse movement along and across the anvil, as the smith sees it.
    const anchor = world.billetAnchors.anvil.quaternion;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
    const moved = right.multiplyScalar(dx).addScaledVector(ahead, -dy);
    const digit = input.pressed('Digit3') ? 3 : input.pressed('Digit2') ? 2 : input.pressed('Digit1') ? 1 : null;
    const held = (code: string) => (input.held(code) ? 1 : 0);
    return {
      take: input.pressed('KeyE'),
      cut: input.pressed('KeyC'),
      cancel: input.rightPressed(),
      face: input.pressed('KeyR'),
      digit,
      fine: input.held('ShiftLeft') || input.held('ShiftRight'),
      dx,
      dy,
      alongPx: moved.dot(new THREE.Vector3(1, 0, 0).applyQuaternion(anchor)),
      acrossPx: moved.dot(new THREE.Vector3(0, 0, 1).applyQuaternion(anchor)),
      slideX: held('KeyD') - held('KeyA'),
      slideZ: held('KeyS') - held('KeyW'),
      tilting: input.rightHeld(),
      angling: input.down('KeyZ'),
      regrip: input.down('KeyG'),
      sight: input.down('KeyV'),
      rollNotches: input.wheelDelta(),
      quarter: input.pressed('KeyQ'),
      turn: input.wheel(),
      level: input.pressed('KeyX'),
      finish: input.pressed('KeyF'),
      decorate: input.pressed('KeyH'),
      guide: input.pressed('KeyP'),
      tool: input.pressed('KeyT'),
      across: input.pressed('KeyB'),
      press: input.leftPressed(),
      release: input.leftReleased(),
    };
  };

  /**
   * A station's outline as the cross-section draws it: x across (+ toward the smith), y down, metres from the tong
   * axis, as `game/contact.ts` rolls it. `scale` shrinks the taper's last slab toward its cap, as `crossSection` does.
   */
  const outline = (shape: Readonly<BilletShape>, tip: boolean, i: number, scale = 1) => {
    const f = tip ? -1 : 1;
    const c = Math.cos(hands.state.rollRad), s = Math.sin(hands.state.rollRad);
    const ou = sectionCentre(shape as BilletShape, i, 0, scale), ov = sectionCentre(shape as BilletShape, i, 1, scale);
    const out: number[] = [];
    for (let j = 0; j < BILLET.radial; j++) {
      const k = (i * BILLET.radial + j) * 2;
      const u = shape.section[k]! * scale + ou, v = shape.section[k + 1]! * scale + ov;
      out.push(v * s + f * u * c, -(v * c - f * u * s));
    }
    return out;
  };

  const sectionSupport = (piece: Readonly<Workpiece>, i: number): SectionSupport => {
    const { shape, grip } = piece;
    const { rollRad } = hands.state;
    const kind = supportKind(contact.support[i]!);
    const clearanceM = contact.clearanceM[i]!;
    const { centre } = across(piece);
    const x = centre + state.hammer.acrossM;
    rollStation(shape, i, rollRad, grip, rolled);
    const top = boundaryAt(rolled, x, 1);
    const support = strikeSupport(shape, grip, state.pose, contact, i);
    return {
      kind,
      label: supportLabel(kind, clearanceM, support, captionProp(piece, state.pose, contact, i, kind, support)),
      surface: surfaceAcross(shape, grip, state.pose, rollRad, world.anvil, contact, i),
      patch: patchAcross(shape, grip, state.pose, rollRad, world.anvil, contact, i),
      clearanceM,
      hammer: {
        x, y: -(Number.isNaN(top) ? rolled.maxV : top),
        halfWidth: FACE_HALF_WIDTH_M[state.hammer.kind], tiltRad: state.hammer.tiltRad, kind: state.hammer.kind,
        yawRad: state.hammer.yawRad,
      },
    };
  };

  const readout = (frame: StationFrame, snapshot: SimSnapshot): AnvilReadout => {
    const { piece } = frame;
    const { shape, guide: pattern } = piece;
    const { finished } = piece.status;
    const { hammer, lastHit } = state;
    const { rollRad } = hands.state;
    if (solvedFor !== piece) solve(piece);
    const cut = plan;
    const length = forge.lengthM(shape);
    const i = billet.stationAt(hammer.aimM);
    // The temperature a blow here would meet (same interpolation as `applyStrike`), not the nearest station's.
    const temp = surfaceAtM(shape, snapshot.surfaceK, hammer.aimM);
    const energy = (fraction: number) => Math.round(STRIKE_ENERGY_J.light +
      fraction * (STRIKE_ENERGY_J.heavy - STRIKE_ENERGY_J.light));
    const limit = energy(hammer.limit01);
    const current = hammer.phase === 'ready' ? Math.round(lastHit) : energy(hammer.charge01);
    // Floored to a tenth, so a station short of the guide never reads as 100.0.
    const percent = (f: number) => Math.floor(1000 * f) / 10;
    const match = pattern ? percent(fit(shape, pattern)) : null;
    if (pattern && match !== null) {
      // A blow that moved nothing shows no change (fitText hides a zero); a fit moved by anything else (a cut) drops
      // the last blow's change, which no longer leads to the number shown.
      if (fitSeen?.pattern !== pattern) fitChange = null;
      else if (struck) fitChange = match - fitSeen.value;
      else if (match !== fitSeen.value) fitChange = null;
      fitSeen = { pattern, value: match };
    } else fitSeen = fitChange = null;
    struck = false;
    const mode = pattern && match !== null ? `${pattern} · ${fitText(match, fitChange)}   /   Outline only` : 'Freehand';
    // Per station: how it stands against the guide (F1). `none` for the handle and without a guide.
    const compares = pattern ? Array.from(shape.ds, (_, j) => compareStation(shape, pattern, j)) : [];
    const marks = compares.map((c) => markOf(c));
    const carbonPct = carbonOf(piece);
    const tier = heatTier(temp, carbonPct, tierSeen?.station === i ? tierSeen.tier : 'ok');
    tierSeen = { station: i, tier };
    const local = workability(temp, pattern ? stationStatus(marks[i] ?? 'none') : null, carbonPct, {
      burn01: snapshot.burn[i] ?? 0, burnK: burnPointK(carbonPct), realDamage: realDamage?.() ?? false,
    }, tier);
    const status = !finished ? local : local === 'Too cold' ? 'Finished' : `Finished   ·   ${local}`;
    const edges = [0];
    const top: number[] = [];
    const bottom: number[] = [];
    const guideTop: number[] = [], guideBottom: number[] = [];
    const seen = materialRoll(piece.grip, rollRad);
    const cos = Math.cos(seen), sin = Math.sin(seen);
    const side = quarterTurnsOf(hands.state) % 2 ? 'width' : 'height';
    // Which face is up at the aim, for the title and the advice alike, from the roll asked for (round 3).
    const lie = lieOf(shape, piece.grip, i, hands.state.rollTargetRad);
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
      ? `   ·   fit ${match!.toFixed(1)}% → ${percent(fit(cut.shape, pattern)).toFixed(1)}%` : '';
    const cutStats = cut && (cut.blocked ??
      `${trim ? (cut.start*100).toFixed(1)+' cm left' : Math.round(cut.depth*100)+'% depth'}   ·   ${(cut.removed*1e6).toFixed(2)} cm³ removed${forecast}`);
    // F1/F2: the line for the station at the aim; the handle, a cut preview and a finished piece have none. Freehand
    // shows one line, the parting warning (round 4).
    const here = compares[i];
    const die = hammerDie(hammer);
    const power = powerKeyOf(hammer.limit01);
    const blowRoll = materialRoll(piece.grip, rollRad);
    const webM = die === 'face' ? Infinity : nextBlow.web(shape, hammer.aimM, dieOf('peen', hammer.yawRad).alongM, blowRoll);
    let advice: string | undefined;
    let kerfShown: AnvilReadout['kerf'];
    const aimSupport = strikeSupport(shape, piece.grip, state.pose, contact, i);
    const { bend } = shape;
    const turnedRad = bend ? Math.max(Math.abs(bend.reduce((a, b, k) => (k % 2 ? a : a + b), 0)), Math.abs(bend.reduce((a, b, k) => (k % 2 ? a + b : a), 0))) : 0;
    // A shape that is near enough goes on to its eye, its bend or its hardening (docs/05 §6).
    const next = tools && pattern && match !== null && match >= DONE_FIT ? nextStep(pattern, { eye: (piece.eyes?.length ?? 0) > 0, turnedRad }) : null;
    if (!finished && state.tool !== 'hammer') {
      const eye = piece.eyes?.[eyeNear(shape, piece.eyes, hammer.aimM)];
      const facing = eye ? Math.cos(eye.axisRad) * Math.sin(blowRoll) - Math.sin(eye.axisRad) * Math.cos(blowRoll) : 0;
      const kerf01 = kerfHere() ? kerfHere()!.depthM / Math.max(1e-6, billet.extent(i, rollRad).max - billet.extent(i, rollRad).min) : 0;
      if (kerf01 > 0) kerfShown = { at: hammer.aimM / length, depth01: Math.min(1, kerf01) };
      advice = toolLine({
        tool: state.tool, cold: tier === 'cold', kerf01, fallsM: length - fromHeld(piece.grip, length, hammer.aimM),
        throughEye: (piece.eyes ?? []).some((one) => Math.abs(eyeAtM(shape, one) - hammer.aimM) < one.lengthM / 2),
        eye: eye ? { depth01: eye.depth01, widthM: eye.widthM, cheekM: cheekM(shape, eye), full: eye.widthM >= EYE.drift.widthM - 1e-6, faceUp: Math.abs(facing) < 0.7 ? 'side' : facing > 0 ? 'first' : 'other' } : null,
      });
    } else if (!cut && !finished && tools && aimSupport === 'air' && lastRestToHand(contact, piece.grip, i) >= 0) {
      // Hammering toward a guide, a bar that has grown past the anvil wants to come back; otherwise it is there to be bent.
      const place = state.pose.across ? 'horn' : 'edge';
      advice = tier === 'cold' ? 'Too cold to bend, it only springs: reheat it.'
        : pattern && next === null && !state.pose.across ? 'Past the edge here, so a blow bends it. To hammer it flat, hold A until it lies on the anvil.'
          : `Hanging past the ${place}: a blow bends it there.`;
    } else if (next !== null && !cut && !finished) advice = next;
    else if (!cut && !finished && !strikeMovesMetal(aimSupport)) {
      // A blow here would move nothing (lifted, tilted, over nothing): no die or blow is worth naming, only the way
      // out, in the words the dead blow's remark would say (docs/18 U14).
      const { rollTargetRad } = hands.state;
      advice = deadAim.words(shape, { pose: state.pose, rollRad, rollTargetRad, station: i, grip: piece.grip },
        () => deadAimWords(shape, piece.grip, state.pose, rollRad, rollTargetRad, world.anvil, i, contact, aimSupport));
    } else if (pattern && !cut && !finished) {
      const found = tier === 'ok' ? coach.look({
        piece, state: snapshot, pose: state.pose, rollTargetRad: hands.state.rollTargetRad,
        aimM: hammer.aimM, die, power, pattern, carbonPct,
      }, frame.timeS) : NOT_LOOKED;
      if (!here) {
        // The handle, outside the guide: only where the work is.
        if (found.moveM !== null) advice = moveAdvice('Outside the guide', found.moveM, found.underTongs);
      } else if (found.lay) {
        advice = hungRemark(wayOut(shape, piece.grip, state.pose, rollRad, world.anvil, i, hands.state.rollTargetRad), propOf(shape, piece.grip, contact, i));
      } else {
        // The quarter asked for, as the title reads it: the two never disagree while the roll eases (round 3).
        advice = adviceFor({ numbers: here, struck: side === 'width' ? 'width' : 'thickness', lie, hammer: die, heat: tier, power, webM, coaching: found }) ?? undefined;
      }
    } else if (!pattern && !cut && !finished) advice = freehandAdvice({ hammer: die, webM, power }) ?? undefined;
    const tip = piece.grip.end === 'tip';
    const order = piece.grip.end === 'tang' ? (n: number) => n : (n: number) => shape.ds.length - 1 - n;
    return {
      name: cut ? `Cut   /   ${cut.mode}    ·    1 Bevel   2 Slope   3 Trim`
        : `${stripTitle(side, lie, turnedOver(piece.grip, hands.state.rollTargetRad))}   /   P  ·  ${mode}     /     ${state.tool === 'hammer' ? DIE_NAME[hammerDie(hammer)] : TOOL_NAME[state.tool]}`,
      stats: cutStats ?? `[1–3] ${current} / ${limit} J   ·   ${Math.round(temp - 273.15)}°C   ·   ${status}`,
      section: outline(shape, tip, sample, scale),
      cut: cut ? {
        after: trim ? [] : outline(cut.shape, tip, sample, scale),
        start: cut.start / length, trim, blocked: !!cut.blocked,
        slope: cut.mode === 'Slope' ? cut.depth : 0,
      } : undefined,
      aim: hammer.aimM / length, edges, top, bottom, guideTop, guideBottom, heat: snapshot.surfaceK,
      cap: shape.endScale === undefined ? undefined : billet.extent(shape.ds.length - 1, rollRad, shape.endScale),
      power: hammer.phase === 'ready' ? 0 : hammer.charge01 / hammer.limit01,
      under: surfaceUnder(shape, piece.grip, state.pose, rollRad, contact),
      contact: Array.from(contact.contact01),
      support: cut ? undefined : sectionSupport(piece, i),
      sight: state.sighting && !cut ? Array.from({ length: shape.ds.length }, (_, n) => outline(shape, tip, order(n))) : undefined,
      guideMarks: pattern ? marks.map(markIndex) : undefined,
      advice,
      // Round 3: the 3D bar turns end for end held by the tip (billetRig); the strip follows it.
      mirrored: tip,
      ...(kerfShown ? { kerf: kerfShown } : {}),
      ...(piece.eyes?.length ? { holes: piece.eyes.map((eye) => ({ at: eyeAtM(shape, eye) / length, through: eye.depth01 >= 1, depth01: eye.depth01 })) } : {}),
    };
  };

  const debugContact = (piece: Readonly<Workpiece>) => {
    const at = stationAt(piece.shape, state.hammer.aimM);
    return {
      kind: supportKind(contact.support[at]!),
      clearanceM: contact.clearanceM[at]!,
      contact01: contact.contact01[at]!,
      floating: contact.floating,
      overhangM: contact.overhangM,
      restingOn: [...new Set(Array.from(contact.support).filter((_, n) => contact.contact01[n]! > 0).map(supportKind))],
    };
  };

  return {
    id: 'anvil',
    enter() {
      // The bar is laid down where the anvil anchor always put it; the roll is the hand's and carries over.
      state = { ...state, pose: newAnvil(state.hammer, hands.state).pose, tool: 'hammer' };
      // Work elsewhere moved the fit with no blow: the first look back starts afresh.
      fitSeen = fitChange = tierSeen = null;
      struck = false;
    },
    exit: settle,
    release: settle,
    step(frame) {
      if (!frame.active) return { effects: [], pumping: false, walkSpeed: 0, camera: IDLE_CAMERA };
      const { piece } = frame;
      const width = across(piece);
      const out = stepAnvil(full(), intents(frame.input, frame.camera), {
        dtS: frame.dtS,
        lengthM: forge.lengthM(piece.shape),
        shape: piece.shape,
        anvil: world.anvil,
        grip: piece.grip,
        status: piece.status,
        guide: piece.guide,
        guides: tools ? journeyPatterns : patterns,
        journey: tools !== undefined,
        aimHalfWidthM: width.halfWidth,
        hasSnapshot: frame.snapshot !== null,
        plan: plan && { blocked: plan.blocked, removed: plan.removed, lengthAfterM: forge.lengthM(plan.shape) },
      });
      const before = state.tool;
      keep(out.state);
      if (state.tool !== before) snapToEye(piece);
      hands.still = holdsRoll(out.state);
      const effects: StationEffect[] = out.effects;
      if (effects.some((e) => e.type === 'strike')) struck = true;
      let toolBlow: ToolBlowEffect | undefined;
      if (out.stroke && frame.snapshot) {
        const did = throughTool(out.stroke, piece, frame.snapshot);
        toolBlow = did.blow;
        effects.push(...did.effects);
      }
      if (out.cut === 'apply' && plan) {
        effects.unshift({ type: 'remove', shape: plan.shape, source: plan.source, slots: plan.slots });
      }
      if (out.cut === 'plan' && state.cut) {
        const turns = quarterTurnsOf(hands.state);
        // Plan against the grip the rule used. G then C in one frame takes the other end first (U2), and the store
        // hears of it only when this step's effects are applied; on an odd quarter turn the old end mirrors the cut
        // onto the face against the anvil (review C2).
        const regrip = effects.filter((e): e is Extract<StationEffect, { type: 'grip' }> => e.type === 'grip').at(-1);
        const end = (regrip?.grip ?? piece.grip).end;
        plan = planCut(piece.shape, state.cut.mode, state.hammer.aimM, end === 'tip' ? -turns : turns, state.cut.depth);
      } else if (!state.cut) plan = null;
      return { effects, ...(toolBlow ? { toolBlow } : {}), pumping: false, walkSpeed: 0, camera: out.camera };
    },
    pose(frame) {
      const { piece } = frame;
      const { status } = piece;
      const { rollRad } = hands.state;
      solve(piece);
      billet.place(frame.location, frame.camera, rollRad, status.finished, null, status.decorativeGrip,
        { anvil: { pose: state.pose, heldY: contact.heldY } });
      billet.previewCut(plan?.planes ?? null);
      // Leave the completed silhouette clear while the player reviews the layout.
      if (!plan && !(status.finished && state.hammer.phase === 'ready')) {
        const { centre } = across(piece);
        // Where the bar is drawn: the solver's rest, raised onto the wooden grip of a finished piece.
        const heldY = contact.heldY + billet.anvilLiftM();
        const hit = pointOnBar(piece.shape, piece.grip, state.pose, rollRad, heldY, state.hammer.aimM, centre + state.hammer.acrossM)
          ?? pointOnBar(piece.shape, piece.grip, state.pose, rollRad, heldY, state.hammer.aimM, centre);
        if (hit) {
          point.set(hit.x, hit.y, hit.z).add(origin);
          tools?.show(state.tool === 'hammer' ? null : state.tool, point);
          // The hammer falls on the tool's head, and the bar on the hardy.
          if (state.tool === 'punch' || state.tool === 'drift') point.y += state.tool === 'punch' ? 0.14 : 0.12;
          hammerRig.pose(point, swingAngle(state.hammer), state.hammer.kind, state.hammer.tiltRad, state.hammer.yawRad);
        } else hammerRig.hide();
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
        // A Journey has tools where Free forge has a drawn line.
        if (tools) prompt = prompt?.replace('C cut', 'T hardy, punch, drift   ·   B across the horn') ?? null;
      }
      return {
        prompt,
        reticle: 'hidden',
        charge01: state.hammer.phase === 'windup' ? state.hammer.charge01 : null,
        anvil: drawn = active && snapshot ? readout(frame, snapshot) : null,
      };
    },
    reset(piece: Readonly<Workpiece>) {
      keep(newAnvil(newHammer(forge.lengthM(piece.shape)), hands.state));
      plan = null;
      solvedFor = null;
      nextBlow.clear();
      deadAim.clear();
      coach.clear();
      fitSeen = fitChange = tierSeen = null;
      struck = false;
    },
    tangTrimmed(removedM: number, piece: Readonly<Workpiece>) {
      // The aim is the only thing here measured from the tang. A cut plan and the solved contact were for the longer
      // bar; the roll, the queued taps and the regrip's pending travel are not positions along it.
      state = { ...state, hammer: rebaseAim(state.hammer, removedM, forge.lengthM(piece.shape), piece.grip) };
      plan = null;
      solvedFor = null;
    },
    debugState: () => ({
      aimM: state.hammer.aimM,
      kind: state.hammer.kind,
      tool: state.tool,
      across: state.pose.across === true,
      kerfM: kerf?.depthM ?? 0,
      yawRad: state.hammer.yawRad,
      swing: state.hammer.phase,
      charge01: state.hammer.charge01,
      lastHit: state.lastHit,
      cutMode: plan?.mode, cutVolumeM3: plan?.removed, cutBlocked: plan?.blocked,
      bar: {
        ...state.pose,
        heldY: contact.heldY,
        liftM: billet.anvilLiftM(),
        rollRad: hands.state.rollRad,
        hammerTiltRad: state.hammer.tiltRad,
        acrossM: state.hammer.acrossM,
        grip: solvedFor?.grip.end ?? 'tang',
        gripFromEndM: solvedFor?.grip.fromEndM ?? 0,
      },
      contact: solvedFor ? debugContact(solvedFor) : null,
      sighting: state.sighting,
    }),
    restSpan: () => (solvedFor ? touchSpan(solvedFor.shape, contact) : null),
    probe(): BarProbe | null {
      if (!solvedFor) return null;
      const piece = solvedFor;
      const at = stationAt(piece.shape, state.hammer.aimM);
      return {
        solver: {
          bottomY: Array.from(contact.bottomY),
          clearanceM: Array.from(contact.clearanceM, (c) => (Number.isFinite(c) ? c : -1)),
          contact01: Array.from(contact.contact01),
          support: Array.from(contact.support, supportKind),
          heldY: contact.heldY,
          floating: contact.floating,
          midM: Array.from(piece.shape.ds, (_, n) => (fromHeldMid(piece, n))),
          liftM: billet.anvilLiftM(),
          tiltRad: state.pose.tiltRad,
        },
        mesh: billet.probeLowest(),
        aim: {
          station: at,
          kind: supportKind(contact.support[at]!),
          clearanceM: Number.isFinite(contact.clearanceM[at]!) ? contact.clearanceM[at]! : -1,
          patch: patchAcross(piece.shape, piece.grip, state.pose, hands.state.rollRad, world.anvil, contact, at),
        },
        hud: drawn && {
          bottom: drawn.bottom, under: drawn.under, contact: drawn.contact,
          support: drawn.support && { ...drawn.support },
        },
      };
    },
  };
}

