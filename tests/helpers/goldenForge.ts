/**
 * What Free forge does, as numbers: scripted blows, cuts, a drill, whole heat treatments, a quench saved and taken up
 * again, and a bar forged by the advice line, each boiled down to a hash of every bit of the result.
 * `tests/anvil-golden.test.ts` holds them to the values Free forge had before a Journey's anvil (docs/04 §9.7, docs/19
 * gate 4). Nothing here may use what only a Journey has.
 */
import type { BilletMaterialState, StrikeInput, StrikeRest } from '../../src/contracts/billet';
import { BILLET, STEELS, STOCK } from '../../src/contracts/constants';
import { createWorkpieceStore } from '../../src/core/workpiece';
import { forge } from '../../src/forge';
import { abrade } from '../../src/forge/bench';
import { planCut } from '../../src/forge/cut';
import { fit } from '../../src/forge/patterns';
import { sever } from '../../src/forge/sever';
import { solveContact, strikeRest, strikeMovesMetal, strikeSupport } from '../../src/game/contact';
import { materialRoll, stationAt } from '../../src/game/stations/anvil';
import { holdDip, restingHands, savedDipM, savedFlat } from '../../src/game/hands';
import { parseSave, toSave } from '../../src/game/save';
import { placementFor } from '../../src/game/session';
import { SimEngine } from '../../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../../src/world/layout';
import { followAdvice } from './adviceSmith';

const N = BILLET.stations;

/** FNV-1a over the bytes of every array and number, so one changed bit changes it. */
export function hash(...parts: (ArrayBufferView | number | undefined)[]): string {
  let h = 0x811c9dc5;
  const eat = (bytes: Uint8Array) => {
    for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  };
  for (const part of parts) {
    if (part === undefined) continue;
    eat(typeof part === 'number' ? new Uint8Array(Float64Array.of(part).buffer) : new Uint8Array(part.buffer, part.byteOffset, part.byteLength));
  }
  return h.toString(16).padStart(8, '0');
}

/** Lehmer's generator: the same blows on every machine. */
const dice = (seed: number) => {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
};

const material = (tempK: number, random: () => number): BilletMaterialState => {
  const fill = (f: () => number) => Float32Array.from({ length: N }, f);
  return {
    surfaceK: fill(() => tempK + 60 * random()), coreK: fill(() => tempK + 40 * random()), workHardening: fill(() => 0.2 * random()),
    crack: fill(() => 0.2 * random()), burn: fill(() => 0), grain: fill(() => 1 + random()), martensite: fill(() => 0),
  };
};

/** Blows as the anvil sends them: any die, roll, pose and grip, on what the bar then rests on. */
function blows(carbonPct: number, tempK: number, seed: number): string {
  const random = dice(seed);
  const shape = forge.createStock(STOCK);
  const out: (ArrayBufferView | number | undefined)[] = [];
  const grip = { end: 'tang' as 'tang' | 'tip', fromEndM: 0 };
  for (let n = 0; n < 60; n++) {
    if (n % 20 === 19) grip.end = grip.end === 'tang' ? 'tip' : 'tang';
    const roll = Math.floor(random() * 4) * (Math.PI / 2) + (random() < 0.2 ? 0.3 : 0);
    const pose = { x: -0.45 + 0.35 * random(), z: 0.03 * (random() - 0.5), tiltRad: random() < 0.3 ? 0.1 * (random() - 0.5) : 0 };
    const length = forge.lengthM(shape);
    const atM = length * (0.15 + 0.8 * random());
    const contact = solveContact(shape, grip, pose, roll, ANVIL_GEOMETRY);
    out.push(contact.heldY, contact.clearanceM.slice(), contact.contact01.slice());
    const support = strikeSupport(shape, grip, pose, contact, stationAt(shape, atM));
    const rest: StrikeRest | undefined = strikeMovesMetal(support) ? strikeRest(contact, grip) : undefined;
    const peen = random() < 0.4;
    const blow: StrikeInput = {
      atM, rollRad: materialRoll(grip, roll), energyJ: rest ? 15 + 75 * random() : 0, hammer: peen ? 'peen' : 'face',
      die: { yawRad: peen && random() < 0.5 ? Math.PI / 2 : 0 }, ...(rest ? { rest } : {}),
    };
    const result = forge.applyStrike(shape, material(tempK, random), blow, carbonPct);
    out.push(result.strain, result.damage, result.peakStrain, result.setDownM, result.bendJ, result.partAt);
  }
  const mesh = forge.createMeshBuffers();
  forge.writeMesh(shape, mesh);
  return hash(...out, shape.ds, shape.section, shape.offset, mesh.positions, mesh.normals, fit(shape, 'Knife'), fit(shape, 'Short sword'));
}

/** The knife as cut and ground: a slope, a bevel, a pass of the file, a saw cut that keeps the tip. */
function bench(): string {
  const store = createWorkpieceStore();
  const slope = planCut(store.piece().shape, 'Slope', 0.2, 0, 0.6);
  store.remove(slope.shape, slope.source, slope.slots);
  const bevel = planCut(store.piece().shape, 'Bevel', 0.15, 1, 0.3);
  store.remove(bevel.shape, bevel.source, bevel.slots);
  const file = abrade(store.piece().shape, { fromM: 0.1, toM: 0.2, nu: 0.6, nv: 0.8, depthM: 0.001, minEdgeM: 0 });
  store.remove(file.shape, file.source, file.slots);
  store.setHoles([{ station: 10, along01: 0.4, axisRad: 0, acrossM: 0, diameterM: 0.005, depthM: 0.01 }]);
  const cut = sever(store.piece().shape, 0.05, 'tip');
  if ('blocked' in cut) throw new Error(cut.blocked);
  store.remove(cut.shape, cut.source);
  const { shape, surface, holes } = store.piece();
  return hash(shape.ds, shape.section, shape.offset, shape.cutEdges, surface.finish, ...holes!.flatMap((h) => [h.station, h.along01, h.acrossM, h.depthM]));
}

/** Fire, anvil, blows, quench, plate and a dip, through the worker's core. */
function heatTreat(steel: keyof typeof STEELS, bath: 'tub' | 'oil'): string {
  const { carbonPct } = STEELS[steel];
  const store = createWorkpieceStore();
  const sim = new SimEngine();
  const { shape, grip } = store.piece();
  const run = (s: number) => { for (let k = Math.round(s * 20); k > 0; k--) sim.step(); };
  const place = (at: Parameters<typeof placementFor>[0]) => sim.handle({ type: 'placement', placement: placementFor(at, 0, grip, forge.lengthM(shape)) });
  sim.handle({ type: 'reset', geometry: forge.summarize(shape), carbonPct });
  sim.handle({ type: 'ignite' });
  sim.handle({ type: 'airflow', flow01: 0.7 });
  run(30);
  const out: (ArrayBufferView | number)[] = [];
  const note = () => {
    const s = sim.snapshot();
    out.push(s.surfaceK, s.coreK, s.scale01, s.workHardening, s.crack, s.burn, s.hardnessHRC, s.oxide01, s.magnetic01, s.bedK, s.plateK, ...Object.values(s.phases));
  };
  for (let heat = 0; heat < 2; heat++) {
    place('hearth');
    run(25);
    place('anvil');
    for (let n = 0; n < 12; n++) {
      const s = sim.snapshot();
      const result = store.strike(s, { atM: 0.2 + 0.008 * n, rollRad: n % 2 ? Math.PI / 2 : 0, energyJ: 90, hammer: n % 3 ? 'face' : 'peen', die: { yawRad: 0 } });
      sim.handle({ type: 'strike', strain: result.strain, energyJ: 90, geometry: forge.summarize(shape), ...(result.damage ? { crackDelta: result.damage } : {}) });
      run(1);
    }
    note();
  }
  sim.handle({ type: 'airflow', flow01: 1.3 });
  place('hearth');
  run(30);
  place(bath);
  run(40);
  note();
  place('plate');
  run(60);
  note();
  place('tub');
  run(10);
  note();
  return hash(...out, shape.section, shape.ds);
}

/** A quench saved part way and taken up again as a reload does: laid in flat, or the tip `dipM` under. */
function reloaded(dipM: 'flat' | number): string {
  const first = createWorkpieceStore();
  first.fresh('highCarbon');
  const { shape, grip } = first.piece(), lengthM = forge.lengthM(shape), geometry = forge.summarize(shape);
  const hands = dipM === 'flat' ? restingHands : { ...restingHands, quenchDepthM: dipM };
  const sim = new SimEngine();
  const run = (on: SimEngine, s: number) => { for (let k = Math.round(s * 20); k > 0; k--) on.step(); };
  sim.handle({ type: 'reset', geometry, carbonPct: STEELS.highCarbon.carbonPct });
  sim.handle({ type: 'ignite' });
  sim.handle({ type: 'airflow', flow01: 0.7 });
  run(sim, 30);
  sim.handle({ type: 'placement', placement: placementFor('hearth', 0, grip, lengthM) });
  run(sim, 40);
  const plunge = dipM === 'flat' ? 'flat' : 'edge';
  sim.handle({ type: 'placement', placement: placementFor('oil', 0, grip, lengthM, 0, plunge, undefined, hands.quenchDepthM) });
  run(sim, 4);
  const saved = parseSave(structuredClone(toSave(first.piece(), 'oil', { x: 0, z: 0, yaw: 0, pitch: 0 }, sim.snapshot(), true, geometry,
    '2026-01-01T00:00:00.000Z', savedDipM(hands, plunge === 'flat', lengthM))))!;

  const flat = savedFlat(saved.hold, forge.lengthM(saved.piece.shape));
  const next = createWorkpieceStore();
  next.load(saved.piece, saved.location, flat ? 'flat' : 'edge');
  const held = flat ? restingHands : holdDip(restingHands, saved.hold);
  const again = new SimEngine();
  again.handle({ type: 'restore', state: { ...saved.sim, geometry, carbonPct: next.carbonPct() } });
  const placement = placementFor('oil', 0, next.piece().grip, lengthM, 0, next.plunge(), undefined, held.quenchDepthM);
  again.handle({ type: 'placement', placement });
  run(again, 40);
  const s = again.snapshot();
  return hash(saved.hold!.quenchDepthM!, Number(flat), placement.from01, placement.to01, s.surfaceK, s.coreK, s.hardnessHRC, s.crack, ...Object.values(s.phases));
}

/** The bar a player made who did what the advice line says for two minutes; its words are free to change. */
function advised(): string {
  const { blows: struck, store } = followAdvice('Knife', { maxMinutes: 2 });
  const { shape } = store.piece();
  return hash(struck, shape.ds, shape.section, shape.offset);
}

export const GOLDEN: Readonly<Record<string, () => string>> = {
  'mild, yellow heat': () => blows(0.2, 1400, 11),
  'mild, dull red': () => blows(0.2, 880, 12),
  'mild, cold': () => blows(0.2, 400, 13),
  'high-carbon, orange': () => blows(0.8, 1250, 14),
  'high-carbon, too cold': () => blows(0.8, 900, 15),
  'cut, filed and sawn': bench,
  'mild in the tub': () => heatTreat('mild', 'tub'),
  'high-carbon in the oil': () => heatTreat('highCarbon', 'oil'),
  'laid flat in the oil, saved and taken up again': () => reloaded('flat'),
  'the tip in the oil, saved and taken up again': () => reloaded(0.08),
  'a knife by the advice line': advised,
};
