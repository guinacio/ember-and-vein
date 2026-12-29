/** Where the workshop and the smelter meet (docs/19): one builds the works, the other draws, blocks and works them from then on. */
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SmeltUnit } from '../src/contracts/building';
import type { Item, TimberItem } from '../src/contracts/item';
import type { FloorBox } from '../src/contracts/world';
import type { Area } from '../src/core/areas/area';
import { volumeOf } from '../src/core/building/supply';
import { at } from '../src/core/smelting/bench';
import { YARD_SPOTS } from '../src/game/building/builds';
import { overlap } from '../src/game/building/placing';
import { log } from '../src/game/building/timber';
import type { SmeltState } from '../src/smelt/types';
import { FURNACE } from '../src/world/smelting/units';
import { balance, bring, heap, items, kgOf, nights, open, provides, raise, rig, toYard, workOn } from './helpers/workshop';

vi.setConfig({ testTimeout: 120_000 });
type Side = 'workshop' | 'smelter';
const areas = vi.hoisted(() => ({}) as Record<Side, Area>);
vi.mock('../src/core/building', async (load) => {
  const real = await load<typeof import('../src/core/building')>();
  return { createBuilding: (...given: Parameters<typeof real.createBuilding>) => (areas.workshop = real.createBuilding(...given)) };
});
vi.mock('../src/core/smelting', async (load) => {
  const real = await load<typeof import('../src/core/smelting')>();
  return { createSmelting: (...given: Parameters<typeof real.createSmelting>) => (areas.smelter = real.createSmelting(...given)) };
});
afterEach(() => rig.close());

const smelting = () => rig.state().smelting as SmeltState;
const prompt = () => String(rig.hud.setPrompt ?? '');
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
/** Over the floor round a spot. */
const over = ({ x, y = 0, z }: { x: number; y?: number; z: number }, r = 0.3, heightM = 1.2) => box(x - r, y + 0.04, z - r, x + r, y + heightM, z + r);
/** Middles of the triangles each side draws in a part of the world. Folded away, a triangle is a point and is not drawn. */
const drawnIn = (where: THREE.Box3): Record<Side, THREE.Vector3[]> => {
  const drawn: Record<Side, THREE.Vector3[]> = { workshop: [], smelter: [] };
  const { scene } = rig.place(), workshop = scene.getObjectByName('workshop')!;
  const ofWorkshop = new Set<THREE.Object3D>();
  workshop.traverse((one) => void ofWorkshop.add(one));
  const triangle = new THREE.Triangle();
  scene.traverseVisible((one) => {
    if (!(one instanceof THREE.Mesh) || one instanceof THREE.InstancedMesh) return;
    const material = one.material as THREE.Material, side = ofWorkshop.has(one) ? 'workshop' : material.customProgramCacheKey() === 'smelt:matt' ? 'smelter' : null;
    // The shade on the ground is the yard's.
    if (!side || !material.visible || one.name === 'static:blob' || !where.intersectsBox(new THREE.Box3().setFromObject(one))) return;
    const { index, drawRange } = one.geometry as THREE.BufferGeometry, position = one.geometry.getAttribute('position');
    const count = Math.min(index?.count ?? position.count, drawRange.start + drawRange.count);
    for (let i = drawRange.start; i < count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k)) as [number, number, number];
      triangle.setFromAttributeAndIndices(position, a, b, c);
      for (const corner of [triangle.a, triangle.b, triangle.c]) one.localToWorld(corner);
      const middle = triangle.getMidpoint(new THREE.Vector3());
      if (where.containsPoint(middle) && triangle.getArea() > 1e-9) drawn[side].push(middle);
    }
  });
  return drawn;
};
const sides = (has: (side: Side) => boolean) => (['workshop', 'smelter'] as const).filter(has);
const draws = (where: THREE.Box3) => {
  const drawn = drawnIn(where);
  return sides((side) => drawn[side].length > 0);
};
const blocks = ({ x, z }: { x: number; z: number }) => sides((side) => areas[side].colliders!().some((one) => x > one.minX && x < one.maxX && z > one.minZ && z < one.maxZ));
const unit = (kind: string) => provides().units.find((one) => one.kind === kind);

describe('who draws a work and keeps its floor', () => {
  it('the stump and the dressing stone are the smelter\'s from the start', () => {
    open();
    for (const spot of [YARD_SPOTS.stump, YARD_SPOTS.dressingStone]) {
      expect(draws(over(spot))).toEqual(['smelter']);
      expect(blocks(spot)).toEqual(['smelter']);
    }
  });

  it('a furnace is the workshop\'s until its clay has set and the smelter\'s from then on, who dries it with a small fire', () => {
    open();
    toYard();
    const spot = YARD_SPOTS.bloomery, whose = () => [draws(over(spot, 0.45)), blocks(spot)];
    raise('bloomery');
    expect(whose()).toEqual([['workshop'], ['workshop']]);
    rig.standAt('cot');
    rig.press('KeyE');
    // Never both of them and never nobody, not for one frame.
    let handed = 0;
    for (let i = 0; i < 60 && handed < 3; i++) {
      rig.frame();
      const now = whose();
      expect(now[0], `frame ${i}`).toHaveLength(1);
      expect(now[1], `frame ${i}`).toEqual(now[0]);
      handed = now[0]![0] === 'smelter' ? handed + 1 : 0;
    }
    expect(handed).toBe(3);
    expect(rig.said.some((line) => line.startsWith('Bloomery:') && line.includes('set'))).toBe(true);

    toYard();
    bring({ stuff: 'charcoal', kg: 12 }, 1.4, 10.9);
    rig.use('smelt:bloomery');
    expect(rig.state().work).toBe('furnace');
    const shaft = () => smelting().shafts.bloomery!;
    for (let i = 0; i < 2; i++) rig.right(true);
    rig.right(false);
    rig.frame(3);
    rig.press('KeyF');
    rig.frame(3);
    expect(shaft()).toMatchObject({ lit: true });
    expect(shaft().wet01).toBeGreaterThan(0.9);
    for (let i = 0; i < 1600 && shaft().wet01 > 0.2; i++) {
      rig.left(i % 88 < 7);
      rig.frame();
      if (i % 100 === 99 && shaft().cells.coal[0]! < 0.8) rig.right(true);
      rig.right(false);
    }
    expect(shaft().wet01).toBeLessThanOrEqual(0.2);
    expect(shaft().cracked01).toBe(0);
    expect(whose()).toEqual([['smelter'], ['smelter']]);

    // From where they stand, nothing hides the fire: neither the lean-to nor what is sawn and built by the trestles.
    const eye = rig.host.cameraRig.camera.getWorldPosition(new THREE.Vector3()), [right, up, back] = FURNACE.eye;
    const hole = at(unit('bloomery')!, right, up, -back + 0.1);
    const ray = new THREE.Raycaster(eye, new THREE.Vector3(hole.x, hole.y, hole.z).sub(eye).normalize(), 0, eye.distanceTo(new THREE.Vector3(hole.x, hole.y, hole.z)) - 0.05);
    const between = ray.intersectObject(rig.place().scene, true).filter(({ object }) => object instanceof THREE.Mesh && (object.material as THREE.Material).visible && object.visible);
    expect(between.map(({ object }) => object.name)).toEqual([]);
  });

  it('works the furnace with bellows of its own, under the lean-to and in place of those that lay there', () => {
    open();
    toYard();
    const { x, z } = YARD_SPOTS.bloomery, inside = box(x - 1.3, 0.2, z - 0.25, x - 0.75, 0.6, z + 0.25);
    expect(draws(inside)).toEqual(['workshop']);
    raise('bloomery');
    expect(draws(inside)).toEqual(['workshop']);
    nights(1);
    expect(draws(inside)).toEqual(['smelter']);
    // As wide open as they go, the roof is over them.
    const under = drawnIn(box(x - 1.6, 0.04, z - 1, x - 0.7, 2, z + 1));
    const roofY = (atX: number) => Math.min(...under.workshop.filter((one) => one.y > 1 && Math.abs(one.x - atX) < 0.5).map((one) => one.y));
    expect(under.smelter.length).toBeGreaterThan(20);
    for (const one of under.smelter) expect(one.y).toBeLessThan(roofY(one.x));
  });

  it('a clamp is built, burnt, and its ground free again once what it gave is carried off', () => {
    open();
    toYard();
    const spot = YARD_SPOTS.clamps[0];
    raise('clamp', 'clamp1');
    rig.frame(2);
    expect([draws(over(spot)), blocks(spot)]).toEqual([['smelter'], ['smelter']]);
    rig.use('smelt:clamp1');
    for (let night = 0; night < 2; night++) {
      nights(1);
      rig.seconds(1);
      for (const { id } of rig.journey.fixtures('smithy').filter((one) => one.id.includes('crack') && one.prompt())) rig.use(id);
    }
    rig.use('smelt:clamp1');
    nights(1);
    const had = kgOf('charcoal');
    rig.use('smelt:clamp1');
    rig.frame(3);
    expect(kgOf('charcoal')).toBeGreaterThan(had + 20);
    expect(unit('clamp')).toBeUndefined();
    expect(blocks(spot)).toEqual([]);

    // It lies where the clamp stood, and can be picked up from there.
    const there = heap('charcoal').find(({ where }) => where.at === 'floor' && Math.hypot(where.pose.x - spot.x, where.pose.z - spot.z) < 0.5)!;
    Object.assign(rig.player, { x: spot.x + 1.4, z: spot.z });
    rig.frame();
    rig.lookAt(spot.x + 0.8, 0, spot.z);
    rig.frame();
    expect(prompt()).toContain('something lies in its place');
    rig.press('KeyE');
    expect(rig.state().work).toBeNull();
    rig.use(`item:${there.id}`);
    expect(items().inHands()).toMatchObject({ stuff: 'charcoal' });
    for (const item of items().all()) if (item.kind === 'heap' && ['charcoal', 'brands'].includes(item.stuff)) items().move(item.id, { at: 'away', why: 'carried off' });
    raise('clamp', 'clamp1');
    rig.frame(2);
    expect(unit('clamp')).toBeDefined();
    expect(smelting().clamps.clamp1 ?? { phase: 'laid' }).toMatchObject({ phase: 'laid' });
    expect(balance().held).toBeCloseTo(balance().owed, 4);
  });

  it('the steeling box faces the room', () => {
    open();
    raise('clearHearth');
    raise('steelBox');
    nights(1);
    const steelBox = unit('steelBox')!;
    expect(at(steelBox, 0, 0, 1).z).toBeCloseTo(steelBox.pose.z + 1, 6);
    expect(draws(over(steelBox.pose, 0.2, 0.3)).includes('smelter')).toBe(true);
    // The workshop draws the hearth under it, and no box of clay on that.
    expect(drawnIn(over(steelBox.pose, 0.12, 0.3)).workshop).toHaveLength(0);
    rig.standAt('smelt:steelBox');
    expect(prompt()).toContain('clay box');
  });
});

describe('the ground before the furnace', () => {
  const groundOf = (item: Readonly<Item>): FloorBox => {
    if (item.where.at !== 'floor') throw new Error('not on the floor');
    const { x, z } = item.where.pose;
    const [w, d] = item.kind === 'timber' ? [item.lengthM / 2, item.widthM / 2] : [1, 1].map(() => (item.kind === 'heap' ? Math.cbrt((3 * volumeOf(item)) / (Math.PI * 0.7)) : 0.1)) as [number, number];
    return { minX: x - w, maxX: x + w, minZ: z - d, maxZ: z + d };
  };
  const worksAt = (bloomery: SmeltUnit, front: number) => at(bloomery, 0, 0, front);

  it('is the smelter\'s: what is sawn, mixed and built beside it lies clear of its heaps and of whoever stands there', () => {
    open();
    toYard();
    raise('bloomery');
    nights(1);
    toYard();
    const fed: number[] = [];
    for (const [stuff, massKg] of [['charcoal', 25], ['hematite', 20], ['limestone', 15], ['clay', 6]] as const) {
      const [id] = bring({ stuff, kg: massKg }, 1.4, 6.8);
      items().move(id!, { at: 'hands' });
      rig.use('smelt:bloomery');
      expect(items().inHands(), stuff).toBeNull();
      fed.push(id!);
    }
    const before = new Set(items().all().map(({ id }) => id));
    bring({ thing: 'woodSaw' }, -1.4, 13.2);
    for (let i = 0; i < 4; i++) items().add({ kind: 'timber', ...log('larch'), where: { at: 'floor', place: 'smithy', pose: { x: -2.35, y: 0.2 * i, z: 13.05, yaw: 0 } } }, 'wood');
    const wheel = vi.spyOn(rig.host.input, 'wheelDelta');
    for (const cut of ['a post', 'three planks', 'a beam', 'six billets']) {
      rig.use('trestles');
      wheel.mockReturnValue(1);
      for (let i = 0; i < 6 && !prompt().includes(cut); i++) rig.frame();
      wheel.mockReturnValue(0);
      workOn(4);
      if (rig.state().work) rig.press('KeyE');
    }
    bring({ stuff: 'quicklime', kg: 5 }, 2.9, 12.2);
    bring({ stuff: 'sand', kg: 15 }, 2.9, 12.6);
    rig.use('trough');
    workOn();
    const laid = items().all().filter((item) => !before.has(item.id) && item.where.at === 'floor' && !(item.kind === 'timber' && item.form === 'log') && item.kind !== 'thing');
    expect(new Set(laid.map((item) => (item.kind === 'timber' ? (item as TimberItem).form : item.kind === 'heap' ? item.stuff : item.kind)))).toEqual(new Set(['post', 'plank', 'beam', 'billet', 'cordwood', 'mortar']));
    for (const item of laid) for (const id of fed) expect(overlap(groundOf(item), groundOf(items().get(id)!)), `${JSON.stringify(item)} in ${JSON.stringify(items().get(id))}`).toBe(false);

    raise('barrow');
    const walk = rig.journey.walk('smithy');
    for (const front of [0.9, 1.3, 1.7]) {
      const { x, z } = worksAt(unit('bloomery')!, front);
      expect(walk.blocked(x, z, 0, 1.7), `${front} m before the furnace`).toBe(false);
    }
  });
});

describe('bricks from the pressing stone', () => {
  it('are no firebricks yet: a build that wants those says what is the matter with them', () => {
    open();
    raise('clearHearth');
    const [raw] = bring({ stuff: 'rawBrick', kg: 40 }, -0.2, -0.4);
    bring({ stuff: 'clay', kg: 20 }, 0.2, -0.4);
    items().change(raw!, { dryAtH: rig.journey.hoursNow() + 8 });
    const refused = (words: string) => {
      rig.standAt('site:firepot14');
      expect(prompt()).toContain('18 kg of firebrick');
      expect(prompt()).toContain(words);
      rig.press('KeyE');
      rig.frame();
      expect(rig.said.at(-1)).toContain(words);
      expect(rig.state().work).toBeNull();
    };
    refused('damp still');
    nights(1);
    refused('not fired yet');
    bring({ stuff: 'firebrick', kg: 18 }, 0, -0.2);
    rig.use('site:firepot14');
    expect(rig.state().work).toBe('build');
    expect(kgOf('rawBrick')).toBe(40);
  });
});
