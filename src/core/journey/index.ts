/** The Journey (track J, docs/06): the day, the tools, the ledger, the letters. So far a cot to rest on. */
import * as THREE from 'three';
import type { Item } from '../../contracts/item';
import type { Happening } from '../../contracts/journey';
import type { MiningTool } from '../../contracts/mining';
import { THINGS } from '../../contracts/stuff';
import type { ToolEdge } from '../../contracts/tool';
import { untilMorning } from '../../game/journey/clock';
import type { AreaHost, Fixture, JourneyArea } from '../areas/area';

const COT = { minX: -2.95, maxX: -2.2, minZ: 0, maxZ: 1.6, topY: 0.42 } as const;
/** Every forged tool digs like a fair old pick until the piece itself is read. */
const FAIR_EDGE: ToolEdge = { hardnessHV: 250, toughness01: 0.8, radiusM: 0.001, angleRad: 0.7, widthM: 0.02, massKg: 2 };
const MINING_THINGS: Readonly<Record<string, MiningTool>> = { sledge: 'sledge', hammer: 'hammer', pryBar: 'bar' };
const MINING_NAMES: Readonly<Record<string, MiningTool>> = { Pick: 'pick', Drill: 'drill', Wedge: 'wedge' };

export function createJourneyArea(host: AreaHost): JourneyArea {
  const cot = new THREE.Mesh(
    new THREE.BoxGeometry(COT.maxX - COT.minX, COT.topY, COT.maxZ - COT.minZ),
    new THREE.MeshStandardMaterial({ color: 0x5a4a38, roughness: 0.95 }),
  );
  cot.position.set((COT.minX + COT.maxX) / 2, COT.topY / 2, (COT.minZ + COT.maxZ) / 2);
  cot.receiveShadow = true;
  host.scenes.smithy.add(cot);

  const fixtures: Fixture[] = [{
    id: 'cot', place: 'smithy', object: cot,
    prompt: () => 'E — rest until morning',
    use() {
      host.rest(untilMorning(host.clock));
      host.say(`Morning, day ${host.clock.day}.`);
    },
  }];
  const happened: Happening[] = [];

  return {
    id: 'journey',
    fixtures: () => fixtures,
    colliders: () => [COT],
    tools: {
      miningTool: (item: Readonly<Item>) => item.kind === 'thing' ? MINING_THINGS[item.thing] ?? null
        : item.kind === 'piece' ? MINING_NAMES[item.name ?? ''] ?? null
          : item.kind === 'part' && item.part === 'wedge' ? 'wedge' : null,
      edgeOf: (item) => (item.kind === 'thing' ? THINGS[item.thing]?.edge ?? { ...FAIR_EDGE, radiusM: 0.02, widthM: 0.05 } : FAIR_EDGE),
      wear() {},
    },
    happened(what) {
      happened.push(what);
      if (happened.length > 50) happened.shift();
    },
    update() {},
    debugState: () => ({ happened: happened.map((what) => what.type) }),
  };
}
