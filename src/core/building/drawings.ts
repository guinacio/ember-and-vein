/** Looking through the old smith's drawings by the door, and choosing one. They go when the Journey's ledger opens the plans (`world/workshop/drawings.ts`). */
import * as THREE from 'three';
import type { Plan } from '../../contracts/building';
import { DRAWINGS } from '../../world/workshop/drawings';
import type { Activity, AreaHost, Fixture } from '../areas/area';
import { createNotchCounter } from '../wheel';
import { unseenBox } from './carry';

export function createDrawings(host: AreaHost, { plans, startPlan }: { plans(): readonly Plan[]; startPlan(id: string): void }): Fixture {
  const { input } = host;
  const choosing = (): Activity => {
    let at = 0;
    const notches = createNotchCounter();
    // Nothing changes hands while one reads.
    const all = plans().filter((plan) => plan.state !== 'done');
    return {
      id: 'drawings', view: null, rooted: () => true,
      begin() {},
      end() {},
      release() {},
      step() {
        at = THREE.MathUtils.euclideanModulo(at + notches.take(input.wheelDelta()), all.length);
        if (input.rightPressed()) return host.end();
        if (!input.pressed('KeyE')) return;
        host.end();
        startPlan(all[at]!.id);
      },
      pose() {},
      hud() {
        const plan = all[at]!;
        const needs = plan.needs.map(({ what, unit, want, have: got }) => `${unit === 'kg' ? `${want} kg ${what}` : `${want} ${what}`}${got < want ? ` (you have ${got})` : ''}`).join(', ');
        return { prompt: `${plan.name}${needs ? `: ${needs}` : ''}   ·   Wheel — turn the sheets   ·   E — this one   ·   Right mouse — leave it`, reticle: 'active', charge01: null };
      },
    };
  };
  const { x, y, z } = DRAWINGS;
  const board = unseenBox(new THREE.Box3(new THREE.Vector3(x - 0.24, y - 0.3, z - 0.08), new THREE.Vector3(x + 0.24, y + 0.3, z)));
  host.scenes.smithy.add(board);
  return {
    id: 'drawings', place: 'smithy', object: board,
    prompt: () => (host.forge.live()?.location === 'held' ? null : 'E — look through the old smith\'s drawings'),
    use: () => void host.begin(choosing()),
  };
}
