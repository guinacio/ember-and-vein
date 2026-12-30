/**
 * An edge against rock (docs/03 §4.1): how much of a blow it brings in, and what the blow does to it. The rock knows
 * no tools, only these numbers.
 */
import { breaking, type ToolEdge, type ToolWear } from '../contracts/tool';
import type { Layer } from './hill';
import { heated } from './hold';
import { clamp01 } from './vec';

export const NO_WEAR: ToolWear = { dullM: 0, chipM: 0, bendRad: 0, mushroomM: 0 };
/** An edge this round still cuts as it should (m). */
const KEEN_M = 0.0004;
/** Vickers hardness from which an edge no longer turns over on hard rock, and from which a brittle one flakes. */
const FIRM_HV = 300, GLASSY_HV = 640;

/** Share of a blow that goes into cutting: a round edge spreads it over a wide patch and wastes it. */
export const keen = (edge: ToolEdge) => 1.4 / (1 + Math.max(edge.radiusM, 0.0002) / KEEN_M * 0.4);
/** Rock cut by a blow (m³). */
export const biteOf = (edge: ToolEdge, energyJ: number, layer: Layer, heat01 = 0) => (energyJ * Math.min(1, keen(edge))) / (layer.bite * heated(heat01));

/**
 * Wear by one blow. `into01`: how much of the blow the edge met solid rock with. `lot`: a number 0..1 that decides what
 * is a matter of luck, from the rock's own count of blows, so that the same blows give the same flakes.
 */
export function wearOf(edge: ToolEdge, energyJ: number, layer: Layer, into01: number, lot: number, struck = false): ToolWear {
  const load = (energyJ / 45) * into01;
  const harder = layer.grainHV / edge.hardnessHV;
  // A round edge has more metal to lose for the same growth.
  const dullM = 1.6e-6 * load * (harder < 1 ? harder ** 2.5 : 1 + 20 * (harder - 1)) * (1 + layer.quartz01) / (1 + edge.radiusM / 0.0015);
  const soft = clamp01((FIRM_HV - edge.hardnessHV) / 200);
  const bendRad = layer.grainHV > edge.hardnessHV * 1.6 ? 0.012 * load * soft * (0.5 + 0.5 * clamp01(1.2 - edge.angleRad)) : 0;
  const brittle = clamp01((0.35 - edge.toughness01) / 0.35) + 0.5 * clamp01((edge.hardnessHV - GLASSY_HV) / 200);
  const flakes = lot < 0.22 * brittle * Math.min(2.5, load) * clamp01(layer.grainHV / 200);
  const chipM = flakes ? 3e-4 + 9e-4 * brittle * ((lot * 997) % 1) : 0;
  const breaks = energyJ > breakingJ(edge) * 1.6 && lot < 0.03 * brittle;
  // A head left soft spreads; that is what it is left soft for.
  return { dullM, chipM, bendRad, mushroomM: struck ? 2e-6 * load : 0, ...(breaks ? { broke: 'edge' as const } : {}) };
}
/** A blow that iron of toughness 1 takes without a mark when it is jammed in rock (J). */
const TAKES_J = 110;
/** The hardest blow an edge takes when it is jammed in rock (J). Iron that gives does not break, whatever the blow. */
export const breakingJ = (edge: ToolEdge) => TAKES_J * breaking(edge.toughness01);
/** What a jammed edge bends (rad) under this much more than it can take (J). Hard iron springs back. */
export const givesRad = (edge: ToolEdge, moreJ: number) => 0.05 * (Math.max(0, moreJ) / 45) * clamp01((420 - edge.hardnessHV) / 300);
/** By how much a blow is more than an edge takes that will not break under it (J). */
export const pastJ = (edge: ToolEdge, energyJ: number) => (energyJ > breakingJ(edge) ? 0 : Math.max(0, energyJ - TAKES_J * edge.toughness01));
