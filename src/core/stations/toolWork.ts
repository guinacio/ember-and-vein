/**
 * What the anvil's tools do in a Journey: a blow through the hardy, the eye punch or the drift, how the bar lies on the
 * hardy, which eye the punch finds, and what the panel says of it. The controller (`anvil.ts`) calls these with the piece
 * and its rule state; nothing is kept here.
 */
import type { BarContact } from '../../contracts/handling';
import { SUPPORT_KINDS } from '../../contracts/handling';
import type { AnvilReadout } from '../../contracts/presentation';
import type { SimSnapshot } from '../../contracts/sim';
import type { StationEffect } from '../../contracts/station';
import type { Workpiece } from '../../contracts/workpiece';
import { forge } from '../../forge';
import { cheekM, cutOnHardy, driftEye, EYE, eyeAtM, eyeNear, punchEye } from '../../forge/hotWork';
import { sever } from '../../forge/sever';
import { eyeBlowRemark, hardyRemark, toolLine } from '../../game/anvilTools';
import { fromHeld } from '../../game/grip';
import { type AnvilState, type AnvilTool, kerfUnder, type ToolStroke } from '../../game/stations/anvil';
import { HARDY_EDGE_M } from '../../world/anvilTools';
import { carbonOf, ironMaterial } from '../workpiece';
import { minHeldM } from './breaks';
import type { ToolBlowEffect } from './station';

const HARDY_KIND = SUPPORT_KINDS.indexOf('hardy');

/** The bar lies on the hardy's edge alone, at station `at`, and sinks onto it as the cut deepens. */
export function restOnHardy(contact: BarContact, at: number, cutM: number): void {
  const lift = HARDY_EDGE_M - cutM - contact.bottomY[at]!;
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
}

export interface ToolWork {
  /** The cut on the hardy as this blow leaves it. */
  kerf: AnvilState['kerf'];
  blow?: ToolBlowEffect;
  effects: StationEffect[];
}

/** Works out a blow through a tool: what it does to the bar and to the cut begun in it (`kerf`), and what is said of it. */
export function throughTool(stroke: ToolStroke, piece: Readonly<Workpiece>, snapshot: SimSnapshot, kerf: AnvilState['kerf']): ToolWork {
  const { shape, grip } = piece;
  const material = ironMaterial(piece, snapshot), carbonPct = carbonOf(piece);
  const { atM, energyJ, energy01 } = stroke;
  if (stroke.tool === 'hardy') {
    const from = kerfUnder(kerf, atM);
    const cut = cutOnHardy(shape, material, stroke, from?.depthM ?? 0, carbonPct);
    const blow: ToolBlowEffect = { type: 'toolBlow', atM, energyJ, energy01, result: cut };
    if (cut.cold) return { kerf, blow, effects: [{ type: 'remark', ...hardyRemark('cold') }] };
    if (!cut.parts) return { kerf: { atM, depthM: cut.depthM }, blow, effects: from ? [] : [{ type: 'remark', ...hardyRemark('begun') }] };
    const out = sever(shape, atM, grip.end);
    if ('blocked' in out || out.keptM < minHeldM(grip.fromEndM)) {
      return { kerf: { atM, depthM: from?.depthM ?? 0 }, blow, effects: [{ type: 'remark', ...hardyRemark('short') }] };
    }
    const lengthM = forge.lengthM(shape) - out.keptM;
    return {
      kerf: null,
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
  if ('blocked' in out) return { kerf, effects: [{ type: 'remark', text: out.blocked }] };
  const said = eyeBlowRemark(out.said, out.cold);
  return {
    kerf,
    blow: { type: 'toolBlow', atM, energyJ, energy01, result: out, eyes: out.eyes },
    effects: said ? [{ type: 'remark', ...said }] : [],
  };
}

/**
 * How far the bar has to come toward the smith's hand (m) to lie with an eye under the punch or the drift: the smith feels
 * for the hole when it is near. The drift finds one wherever it is. 0 when there is none to find.
 */
export function toEyeM(tool: AnvilTool, piece: Readonly<Workpiece>, aimM: number): number {
  if (tool !== 'punch' && tool !== 'drift') return 0;
  const { shape, grip } = piece;
  const eyes = piece.eyes ?? [];
  const offM = (k: number) => Math.abs(eyeAtM(shape, eyes[k]!) - aimM);
  let near = eyeNear(shape, eyes, aimM);
  if (tool === 'drift' && near < 0 && eyes.length > 0) near = eyes.reduce((best, _, k) => (offM(k) < offM(best) ? k : best), 0);
  const eye = eyes[near];
  if (!eye) return 0;
  const lengthM = forge.lengthM(shape);
  return fromHeld(grip, lengthM, eyeAtM(shape, eye)) - fromHeld(grip, lengthM, aimM);
}

export interface ToolView {
  tool: Exclude<AnvilTool, 'hammer'>;
  aimM: number;
  kerf: AnvilState['kerf'];
  /** The blow's roll in the bar's own frame, and the bar's thickness along the blow at the aim (m). */
  rollRad: number;
  throughM: number;
  cold: boolean;
}

/** The panel's line while a tool is in use, and the cut on the hardy as the strip draws it. */
export function toolReadout(piece: Readonly<Workpiece>, view: ToolView): Pick<AnvilReadout, 'advice' | 'kerf'> {
  const { shape, grip, eyes = [] } = piece;
  const { tool, aimM, rollRad, cold } = view;
  const length = forge.lengthM(shape);
  const kerf01 = (kerfUnder(view.kerf, aimM)?.depthM ?? 0) / Math.max(1e-6, view.throughM);
  const eye = eyes[eyeNear(shape, eyes, aimM)];
  const facing = eye ? Math.cos(eye.axisRad) * Math.sin(rollRad) - Math.sin(eye.axisRad) * Math.cos(rollRad) : 0;
  const advice = toolLine({
    tool, cold, kerf01, fallsM: length - fromHeld(grip, length, aimM),
    throughEye: eyes.some((one) => Math.abs(eyeAtM(shape, one) - aimM) < one.lengthM / 2),
    eye: eye ? {
      depth01: eye.depth01, widthM: eye.widthM, cheekM: cheekM(shape, eye), full: eye.widthM >= EYE.drift.widthM - 1e-6,
      faceUp: Math.abs(facing) < 0.7 ? 'side' : facing > 0 ? 'first' : 'other',
    } : null,
  });
  return { advice, ...(kerf01 > 0 ? { kerf: { at: aimM / length, depth01: Math.min(1, kerf01) } } : {}) };
}
