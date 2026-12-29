/** Work at the bare face, said in commands: for tests that go through the core's contract. */
import type { RockCommand, RockCore, RockEvent, Vec3 } from '../../src/contracts/rock';
import { EDGES } from './rockBench';

export const HILL = { scene: 'hill', drillGain: 8 } as const;
export const AT_FACE: Vec3 = [19, 0, 5.2];
export const stand = (core: RockCore, at: Vec3) => core.handle({ type: 'player', at, heightM: 1.75, lampLit: true });
export const swing = (at: Vec3, dir: Vec3 = [1, 0, 0]): RockCommand => ({ type: 'blow', at, dir, energyJ: 90, edge: EDGES.steelPick });
export const push = (at: Vec3): RockCommand => ({ type: 'pry', at, dir: [1, 0, 0], torqueNm: 300, edge: EDGES.bar });
/** A spread of places on the bare face. */
export const place = (i: number): Vec3 => [20.2, 0.15 + 1.6 * ((i * 0.618) % 1), 4.5 + 1.4 * ((i * 0.414) % 1)];
export const tick = (core: RockCore, n: number, heard: RockEvent[] = []) => {
  for (let t = 0; t < n; t++) core.step();
  heard.push(...core.events());
  return heard;
};
