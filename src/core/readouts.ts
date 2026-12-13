/** Developer readouts: `__ev.state()` for tooling and the F3 debug text. They only read. */
import type * as THREE from 'three';
import { IMMERSION_FROM, STRIKE_ENERGY_J } from '../contracts/constants';
import type { SimSnapshot } from '../contracts/sim';
import type { StationId } from '../contracts/station';
import type { InteractableId } from '../contracts/world';
import { forge } from '../forge';
import { dimensions } from '../forge/patterns';
import type { BellowsState } from '../game/bellows';
import { finishCounts } from '../game/finish';
import type { PlayerPose } from '../game/stations/roam';
import { quarterTurnsOf } from '../game/hands';
import { promptFor } from '../game/session';
import { freeEndPull } from '../game/stations/roam';
import { freeSpan } from '../game/grip';
import type { createBilletRig } from './billetRig';
import type { Hands } from './stations/hands';
import type { StationController } from './stations/station';
import type { SimClient } from './simClient';
import type { WorkpieceStore } from './workpiece';

export interface ReadoutSources {
  store: WorkpieceStore;
  sim: SimClient;
  stations: Record<StationId, StationController>;
  hands: Hands;
  billet: ReturnType<typeof createBilletRig>;
  player: PlayerPose;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  lit(): boolean;
  /** M6: the station with the smith's hands. */
  station?(): StationId;
  target(): InteractableId | null;
  bellows(): BellowsState;
  /**
   * Playtest F6: the span of the bar the anvil draws heat from, as fractions from the tang: where it touches. Null
   * while it touches nowhere, undefined while the bar is not on the anvil.
   */
  anvilSpan?(): { from01: number; to01: number } | null | undefined;
  fps(): number;
  quality(): string;
}

/**
 * M5: the steel, read over the free end (the outer 30 %, where the magnet touches and the heat treatment
 * matters): hardness and phases as maxima or means there.
 */
function steelReadout(snapshot: SimSnapshot | null, piece: ReturnType<WorkpieceStore['piece']>) {
  const n = snapshot?.hardnessHRC.length ?? 0;
  const { from01, to01 } = freeSpan(piece.grip, 0.7);
  const span = (values: Float32Array) => Array.from(values.subarray(Math.floor(from01 * n), Math.ceil(to01 * n)));
  const mean = (values: Float32Array) => { const v = span(values); return v.reduce((a, b) => a + b, 0) / v.length; };
  const magnet = snapshot ? freeEndPull(snapshot.magnetic01, piece.shape.ds, piece.grip) : null;
  return {
    steel: piece.steel,
    surfaceHRC: snapshot ? Math.max(...span(snapshot.hardnessHRC)) : 0,
    austenite01: snapshot ? mean(snapshot.phases.austenite) : 0,
    martensite01: snapshot ? mean(snapshot.phases.martensite) : 0,
    grain: snapshot ? Math.max(...snapshot.phases.grain) : 1,
    oxide01: snapshot ? mean(snapshot.oxide01) : 0,
    magnetPull01: magnet?.tip01 ?? 1,
    magnetBodyPull01: magnet?.body01 ?? 1,
    plateK: snapshot?.plateK ?? 0,
    flare01: snapshot?.flare01 ?? 0,
    maxCrack: snapshot ? Math.max(...snapshot.crack) : 0,
  };
}

export function createReadouts(src: ReadoutSources) {
  const { store, sim, stations, hands, billet, player, camera, renderer } = src;

  /** Keys and meanings are fixed: the e2e suite and dev tooling read them. New keys may be added. */
  const state = () => {
    const snapshot = sim.latest();
    const piece = store.piece();
    const { status, shape } = piece;
    const location = store.location();
    const lit = src.lit();
    const target = src.target();
    const anvil = stations.anvil.debugState() as { aimM: number; kind: string };
    const anvilSpan = src.anvilSpan?.();
    return {
      location, lit, target,
      prompt: promptFor({ location, lit }, target, status.finished),
      bedK: snapshot?.bedK ?? 0,
      fire01: snapshot?.fire01 ?? 0,
      airflow01: src.bellows().flow01,
      tipK: snapshot?.surfaceK.at(-1) ?? 0,
      maxK: snapshot ? Math.max(...snapshot.surfaceK) : 0,
      tangK: snapshot?.surfaceK[0] ?? 0,
      lengthM: forge.lengthM(shape),
      volumeM3: forge.volumeM3(shape),
      tipAreaM2: forge.summarize(shape).area.at(-1)!,
      ...anvil,
      aimSection: dimensions(shape, billet.stationAt(anvil.aimM)),
      quarterTurns: quarterTurnsOf(hands.state),
      rollRad: hands.state.rollRad,
      hearthDrawM: hands.state.hearthDrawM,
      ...stations.roam.debugState(),
      ...stations.inspect.debugState(),
      pattern: piece.guide ?? undefined,
      pose: { ...player },
      fov: camera.fov,
      worked: status.worked, grip: status.finished && status.decorativeGrip,
      finished: status.finished,
      fps: src.fps(),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      maxEnergyJ: STRIKE_ENERGY_J.heavy,
      // Where the anvil's contact starts and ends along the bar, from the tang. On the anvil it is the span that
      // touches (F6; both 0 when nothing touches); elsewhere the span a bar laid flat at home would have.
      anvilFrom01: anvilSpan === undefined ? IMMERSION_FROM.anvil : anvilSpan?.from01 ?? 0,
      anvilTo01: anvilSpan === undefined ? 1 : anvilSpan?.to01 ?? 0,
      ...steelReadout(snapshot, piece),
      // M6: bench work.
      station: src.station?.(),
      ...stations.vise.debugState(),
      ...stations.grindstone.debugState(),
      finish: finishCounts(piece.surface.finish),
      holes: (piece.holes ?? []).map((hole) => ({ ...hole })),
      surfaceK: snapshot ? Array.from(snapshot.surfaceK) : [],
      hardnessHRC: snapshot ? Math.max(...snapshot.hardnessHRC) : 0,
    };
  };

  const debugText = (snapshot: SimSnapshot | null) => {
    if (!snapshot) return 'waiting for the simulation…';
    const s = state();
    const kelvin = (values: Float32Array) => Math.round(Math.max(...values));
    return [
      `${src.quality()}   fps ${s.fps.toFixed(0)}   draws ${s.drawCalls}`,
      `bed ${Math.round(snapshot.bedK)} K   fire ${snapshot.fire01.toFixed(2)}   air ${s.airflow01.toFixed(2)}`,
      `bar ${s.location}   max ${kelvin(snapshot.surfaceK)} K   tip ${Math.round(snapshot.surfaceK.at(-1)!)} K`,
      `aim ${(s.aimM * 100).toFixed(1)} cm = ${Math.round(snapshot.surfaceK[billet.stationAt(s.aimM)]!)} K   ${s.kind}`,
      `length ${(s.lengthM * 100).toFixed(1)} cm   volume ${(s.volumeM3 * 1e6).toFixed(1)} cm³`,
      `crack ${Math.max(...snapshot.crack).toFixed(2)}   burn ${Math.max(...snapshot.burn).toFixed(2)}`,
      `${s.steel}   ${s.surfaceHRC.toFixed(0)} HRC   γ ${s.austenite01.toFixed(2)}   M ${s.martensite01.toFixed(2)}   grain ${s.grain.toFixed(1)}   plate ${Math.round(snapshot.plateK)} K`,
    ].join('\n');
  };

  return { state, debugText };
}
