/** The small parts of a Journey: its clock, a bar cooling on a shelf, how items are drawn, and the save's outside. */
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BILLET, TEMP_K } from '../src/contracts/constants';
import type { HeapItem, Item, PieceAtRest } from '../src/contracts/item';
import { DAY, JOURNEY_SAVE_VERSION, type JourneySave } from '../src/contracts/journey';
import { createJourneySaves, readJourney } from '../src/core/areas/journeySaves';
import { createLooks, plainLook } from '../src/core/areas/looks';
import { rested } from '../src/core/areas/resting';
import { beginLoad, type RawRecord } from '../src/core/save';
import { atRest } from '../src/core/stations/history';
import { forge } from '../src/forge';
import { cooled, hottestK } from '../src/game/items/cooling';
import { createClock, untilMorning } from '../src/game/journey/clock';
import { SimEngine } from '../src/sim/simCore';
import { createSmithy } from '../src/world';
import { COT, createJourneyProps, type TrialId } from '../src/world/journey';
import { roomOf } from '../src/world/workshop/room';
import { place, run } from './helpers/heatTreat';
import { asItem, drawnK, make } from './helpers/madePieces';

describe('the clock', () => {
  it('starts on the first morning, passes ten minutes of the day for each minute of play, and never goes back', () => {
    const clock = createClock();
    expect([clock.day, clock.hour, clock.atH]).toEqual([1, DAY.startH, DAY.startH]);
    clock.run(60);
    expect(clock.atH - DAY.startH).toBeCloseTo(1 / 6, 9);
    clock.run(-100);
    clock.advance(-3);
    expect(clock.atH - DAY.startH).toBeCloseTo(1 / 6, 9);
    clock.advance(20);
    expect([clock.day, Math.floor(clock.hour)]).toEqual([2, 2]);
  });

  it('rests until the next morning, a whole day when it is morning now', () => {
    expect(untilMorning({ hour: 22 })).toBe(8);
    expect(untilMorning({ hour: 3 })).toBe(3);
    expect(untilMorning({ hour: DAY.wakeH })).toBe(24);
  });
});

describe('a piece at rest', () => {
  const all = (value: number) => new Float32Array(4).fill(value);
  const hot: PieceAtRest = { atH: 10, bar: { surfaceK: all(1200), coreK: all(1250), scale01: all(0.2), workHardening: all(0.1), crack: all(0), burn: all(0) } };

  it('cools toward the room and never past it, the same in one stretch as in many', () => {
    const later = cooled(hot, 10.5);
    expect(hottestK(later)).toBeCloseTo(TEMP_K.ambient + (1200 - TEMP_K.ambient) * Math.exp(-3), 2);
    let slowly = hot;
    for (let i = 1; i <= 10; i++) slowly = cooled(slowly, 10 + i * 0.05);
    expect(hottestK(slowly)).toBeCloseTo(hottestK(later), 1);
    expect(hottestK(cooled(hot, 1000))).toBeCloseTo(TEMP_K.ambient, 3);
    expect(cooled(hot, 10), 'no time, no change').toBe(hot);
    expect(later.bar.scale01).toBe(hot.bar.scale01);
    expect(hottestK(hot), 'the one that was put down is not touched').toBe(1200);
  });

  it('laid down red it is soft two minutes later, and no longer the steel it was in the fire', () => {
    const sim = new SimEngine();
    const all = (value: number) => new Float32Array(BILLET.stations).fill(value);
    const { piece } = asItem(make({ lengthM: 0.3, outline: [[0, 0.02, 0.006], [1, 0.02, 0.006]], iron: { c: 0.2, s: 0, p: 0, slag: 1 } }));
    sim.handle({ type: 'reset', geometry: forge.summarize(piece.shape), carbonPct: 0.2 });
    sim.bar.surfaceK.fill(1200);
    sim.bar.coreK.fill(1200);
    place(sim, 'air');
    run(sim, 1);
    const red = { piece, rest: atRest(sim.snapshot(), 10) };
    expect(red.rest.phases!.austenite[20]).toBeGreaterThan(0.9);
    const hours = 120 * DAY.hoursPerRealS;
    const later = rested(red, 10 + hours);
    expect(later.phases!.austenite[20]).toBeLessThan(0.05);
    expect(later.phases!.martensite[20]).toBeLessThan(0.01);
    expect(later.atH).toBe(10 + hours);
    expect(hottestK(later), 'it cools by the law of the hand and the eye').toBeCloseTo(hottestK(cooled(red.rest, 10 + hours)), 0);
    expect(rested({ piece, rest: later }, 40).phases!.softHV[20], 'and stays as soft').toBeCloseTo(later.phases!.softHV[20]!, 0);
    expect(rested(red, 10)).toBe(red.rest);
    const cold = { piece, rest: { atH: 1, bar: { surfaceK: all(293), coreK: all(293), scale01: all(0), workHardening: all(0), crack: all(0), burn: all(0) } } };
    expect(rested(cold, 1000), 'a cold one is as it was').toBe(cold.rest);
  });
});

describe('looks', () => {
  const heap = (massKg: number, x = 0): HeapItem => ({ id: 1, kind: 'heap', stuff: 'charcoal', massKg, where: { at: 'floor', place: 'smithy', pose: { x, y: 0, z: 0, yaw: 0 } } });

  it('are kept while only the place changes, and made again when the thing does', () => {
    const build = vi.fn(plainLook);
    const looks = createLooks(build, () => 0);
    const first = looks.of(heap(10));
    expect(looks.of(heap(10, 4))).toBe(first);
    const scene = new THREE.Scene().add(first);
    const second = looks.of(heap(5));
    expect(second).not.toBe(first);
    expect(scene.children, 'the old one is gone from the scene').toEqual([]);
    looks.forget(1);
    expect(looks.of(heap(5))).not.toBe(second);
    expect(build).toHaveBeenCalledTimes(3);
  });

  it('are freed only when the one that took their place has been drawn', () => {
    const looks = createLooks(plainLook, () => 0);
    const freed = vi.fn();
    const old = looks.of(heap(10));
    (old.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.addEventListener('dispose', freed);
    looks.of(heap(5));
    looks.sweep();
    // Here the frame is drawn: were the old material gone, three would drop its shader and compile it again.
    expect(freed).not.toHaveBeenCalled();
    looks.sweep();
    expect(freed).toHaveBeenCalledOnce();
  });

  it('do not change with the record of a piece', () => {
    const build = vi.fn(() => new THREE.Group());
    const looks = createLooks(build, () => 0);
    const piece = { id: 1, kind: 'piece', record: { blows: 1 }, where: { at: 'hands' } } as unknown as Item;
    const first = looks.of(piece);
    expect(looks.of({ ...piece, record: { blows: 2 } } as Item)).toBe(first);
    expect(build).toHaveBeenCalledOnce();
  });

  it('go dark with the clock where they lie, though nothing about the bar has changed', () => {
    let atH = 10;
    const looks = createLooks(plainLook, () => atH);
    const { rest, ...bar } = asItem(make({ lengthM: 0.3, outline: [[0, 0.02, 0.01], [1, 0.02, 0.01]] }));
    const item = { ...bar, rest: { atH, bar: { ...rest.bar, surfaceK: rest.bar.surfaceK.map(() => 1200), coreK: rest.bar.coreK.map(() => 1200) } } };
    const look = looks.of(item);
    expect(drawnK(look)).toBe(1200);
    atH += 0.2 * DAY.hoursPerRealS;
    looks.sweep();
    expect(drawnK(look), 'not every frame').toBe(1200);
    atH += 60 * DAY.hoursPerRealS;
    looks.sweep();
    expect(drawnK(look)).toBeCloseTo(hottestK(cooled(item.rest, atH)), 0);
    expect(drawnK(look), 'nothing of it shows by then').toBeLessThan(650);
    expect(looks.of(item), 'one look all the while').toBe(look);
  });

  it('show a bar with its bend, its eye and its handle, lying on the ground', () => {
    const box = (item: Item) => new THREE.Box3().setFromObject(plainLook(item));
    const straight = make({ lengthM: 0.3, outline: [[0, 0.03, 0.01], [1, 0.03, 0.01]] }), bent = make({ lengthM: 0.3, outline: [[0, 0.03, 0.01], [1, 0.03, 0.01]], bend: { from: 30, to: 36, rad: 1.4, flat: true } });
    expect(box(asItem(straight)).max.y).toBeCloseTo(0.01, 3);
    expect(box(asItem(bent)).max.y, 'the hook stands up').toBeGreaterThan(0.05);
    for (const made of [straight, bent]) {
      expect(box(asItem(made)).min.y).toBeCloseTo(0, 4);
      expect(box(asItem(made)).getCenter(new THREE.Vector3()).x).toBeCloseTo(0, 4);
    }
    const bores = (item: Item) => {
      let seen = 0;
      plainLook(item).traverseVisible((part) => { if (part instanceof THREE.Mesh) seen++; });
      return seen - 1;
    };
    const head = asItem(make({ lengthM: 0.4, outline: [[0, 0.03, 0.03], [1, 0.03, 0.03]], eye: { station: 12 } }));
    expect([bores(asItem(straight)), bores(head)]).toEqual([0, 1]);
    const { min, max } = box({ ...head, handle: { wood: 'ash', moisture01: 0.1, kind: 'eye', loose01: 0 } });
    expect(max.z, 'the handle lies along the ground').toBeGreaterThan(0.6);
    expect(max.y).toBeLessThan(0.06);
    expect(-min.x, 'and the head is held by its eye').toBeLessThan(max.x / 2);
    const blade = asItem(make({ lengthM: 0.3, outline: [[0, 0.02, 0.005], [1, 0.02, 0.005]] }));
    expect(box({ ...blade, handle: { wood: 'ash', moisture01: 0.1, kind: 'tang', loose01: 0 } }).max.z, 'a grip is no shaft').toBeLessThan(0.05);
  });

  it('stand on the point they are put at', () => {
    for (const item of [heap(10), { id: 2, kind: 'thing', thing: 'sledge', where: { at: 'hands' } }, { id: 3, kind: 'timber', wood: 'oak', form: 'post', lengthM: 2, widthM: 0.12, thicknessM: 0.12, moisture01: 0.2, where: { at: 'hands' } }] as const) {
      const box = new THREE.Box3().setFromObject(plainLook(item));
      expect(box.min.y, item.kind).toBeCloseTo(0, 6);
    }
  });
});

describe('the props of the smithy', () => {
  /** What the renderer would draw. */
  const drawn = (root: THREE.Object3D) => {
    const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
    root.traverseVisible((node) => { if (node instanceof THREE.Mesh && node.material.visible) meshes.push(node as (typeof meshes)[number]); });
    return meshes;
  };
  const colours = ({ geometry }: THREE.Mesh) => {
    const colour = geometry.getAttribute('color');
    return new Set(Array.from({ length: colour.count }, (_, i) => new THREE.Color().fromBufferAttribute(colour as THREE.BufferAttribute, i).getHexString()));
  };

  const built = () => {
    const { scene } = createSmithy(), props = createJourneyProps(scene);
    return { props, all: scene.getObjectByName('journey')!, mats: roomOf(scene).mats };
  };

  it('are one draw each, and only what stands on the ground casts a shadow', () => {
    const { props, all, mats } = built();
    expect(drawn(all)).toHaveLength(5);
    expect(drawn(all).filter((mesh) => mesh.castShadow)).toHaveLength(2);
    for (const [prop, casts] of [[props.cot, true], [props.block, true], [props.gate, false], [props.letter, false]] as const) {
      const [mesh, ...more] = drawn(prop);
      expect(more).toEqual([]);
      expect(mesh!.castShadow).toBe(casts);
    }
    // What is of wood alone has the room's own; what is of several stuffs is painted, all with one material.
    expect(drawn(props.block)[0]!.material).toBe(mats.oak);
    expect(drawn(props.gate)[0]!.material).toBe(mats.timber);
    expect(drawn(props.cot)[0]!.material).toBe(drawn(props.letter)[0]!.material);
    expect(colours(drawn(props.letter)[0]!).size).toBe(3);
    // The cot is painted point by point: its wool, linen and straw show by their uneven tone.
    expect(colours(drawn(props.cot)[0]!).size).toBeGreaterThan(300);
    // What comes and goes is a mesh of its own.
    props.parcel(true);
    expect(drawn(props.gate)).toHaveLength(2);
    expect(drawn(props.gate).some(({ material }) => material === mats.hessian), 'the parcel is sewn up in sacking').toBe(true);
    props.stick(1.2);
    expect(drawn(props.block)).toHaveLength(2);
  });

  it('have a cot that fills the place kept for it, with a blanket that hangs down its side toward the room', () => {
    const { props } = built(), [mesh] = drawn(props.cot);
    props.cot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(props.cot);
    expect(box.min.y).toBeCloseTo(0, 6);
    expect(box.max.y - COT.topY).toBeLessThan(0.1);
    for (const [low, high, from, to] of [[box.min.x, box.max.x, COT.minX, COT.maxX], [box.min.z, box.max.z, COT.minZ, COT.maxZ]] as const) {
      expect(low).toBeGreaterThan(from - 0.06);
      expect(high).toBeLessThan(to + 0.02);
      expect(high - low).toBeGreaterThan(to - from - 0.05);
    }
    // Beyond the frame there is only cloth, and it comes down past the rail.
    const at = mesh!.geometry.getAttribute('position'), p = new THREE.Vector3();
    let hem = 1;
    for (let i = 0; i < at.count; i++) if (p.fromBufferAttribute(at, i).applyMatrix4(mesh!.matrixWorld).z < COT.minZ - 0.01) hem = Math.min(hem, p.y);
    expect(hem).toBeLessThan(0.25);
    expect(hem).toBeGreaterThan(0.1);
    expect(mesh!.geometry.index!.count / 3).toBeLessThan(12_000);
  });

  it('try a piece on a stand of the room\'s own wood, stone and iron, in three draws at the most', () => {
    const { props, all, mats } = built(), others = new Set(drawn(all));
    const stuff = (mesh: THREE.Mesh) => Object.entries(mats).find(([, material]) => material === mesh.material)?.[0];
    const stuffs = (id: TrialId) => {
      props.stand(id);
      return drawn(all).filter((mesh) => !others.has(mesh)).map(stuff).sort();
    };
    expect(stuffs('alden')).toEqual(['hearthStone', 'hearthStone']);
    expect(stuffs('mara')).toEqual(['oak', 'timber']);
    expect(stuffs('miller')).toEqual(['iron', 'oak', 'timber']);
    expect(stuffs('corin')).toEqual(['iron', 'oak']);
  });
});

describe('the Journey record', () => {
  const good: JourneySave = {
    version: JOURNEY_SAVE_VERSION, savedAt: '2026-12-28T00:00:00Z', atH: 7, rockAtH: 6.5, place: 'mine', stance: { x: 15, y: 0, z: 5, yaw: 0, pitch: 0 },
    parts: { items: { version: 1, data: {} } },
  };
  const record = (value: unknown) => ({ read: async () => value, write: vi.fn(async () => {}), clear: vi.fn(async () => {}), setAside: vi.fn(async () => {}) }) satisfies RawRecord;

  it('reads what it wrote, and nothing that is not one', () => {
    expect(readJourney(good)).toBe(good);
    for (const [what, bad] of Object.entries({
      nothing: null, list: [], version: { ...good, version: 2 }, clock: { ...good, atH: NaN }, past: { ...good, atH: -1 }, rock: { ...good, rockAtH: undefined }, place: { ...good, place: 'moon' },
      stance: { ...good, stance: { ...good.stance, y: undefined } }, parts: { ...good, parts: null },
      strangePart: { ...good, parts: { attic: { version: 1, data: 0 } } }, partWithoutVersion: { ...good, parts: { items: { data: 0 } } },
    })) expect(() => readJourney(bad), what).toThrow('cannot be read');
  });

  it('is never cleared or written over when it cannot be read', async () => {
    const raw = record({ ...good, version: 2 });
    const { game, writable } = await beginLoad(createJourneySaves(raw)).within(1000);
    expect(game).toBeNull();
    expect(writable()).toBe(false);
    expect(raw.clear).not.toHaveBeenCalled();
    expect(raw.setAside).not.toHaveBeenCalled();
  });

  it('begins a new Journey where there is none, and may then be written', async () => {
    const { game, writable } = await beginLoad(createJourneySaves(record(undefined))).within(1000);
    expect(game).toBeNull();
    expect(writable()).toBe(true);
  });
});
