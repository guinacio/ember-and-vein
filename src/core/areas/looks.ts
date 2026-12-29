/** How an item looks when no area draws it: the real bar for a piece, and a plain body of the right size for the rest. */
import * as THREE from 'three';
import type { Item } from '../../contracts/item';
import { DAY } from '../../contracts/journey';
import { STUFF, THINGS } from '../../contracts/stuff';
import { paint, pieceLook } from './pieceLook';

const COLOURS: Readonly<Record<string, number>> = {
  charcoal: 0x15130f, cordwood: 0x6b5236, brands: 0x2c241c, bogIron: 0x7a5230, hematite: 0x6b3a33, magnetite: 0x23262b,
  clay: 0x7d6b58, peat: 0x3b2c1e, sand: 0xa08f6d, limestone: 0x8e8778, buildingStone: 0x8e8778, oldBrick: 0x7a4232,
};
const plain = (colour: number, metalness = 0) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85, metalness });
const STONE = 0x5f5a52, WOOD = 0x6b5236, IRON = 0x4a4744;

/** The origin is the middle of the underside, so it can be set down where it is told. */
export function plainLook(item: Readonly<Item>): THREE.Object3D {
  const group = new THREE.Group();
  /** What is as small as a hand throws no shadow that is worth drawing it twice more. */
  const add = (mesh: THREE.Mesh, y: number, casts = true) => {
    mesh.position.y = y;
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  switch (item.kind) {
    case 'heap': {
      const volume = item.massKg / (STUFF[item.stuff]?.heapDensity ?? 1500);
      // A cone at about 35°, the slope most loose stuff rests at.
      const r = Math.cbrt((3 * volume) / (Math.PI * 0.7));
      add(new THREE.Mesh(new THREE.ConeGeometry(r, 0.7 * r, 9), plain(COLOURS[item.stuff] ?? STONE)), 0.35 * r);
      break;
    }
    case 'timber':
      add(new THREE.Mesh(new THREE.BoxGeometry(item.lengthM, item.thicknessM, item.widthM), plain(WOOD)), item.thicknessM / 2);
      break;
    case 'bloom': {
      const r = Math.cbrt((3 * item.massKg) / (4 * Math.PI * 5000));
      add(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), plain(IRON, 0.3)), r * 0.9);
      break;
    }
    case 'piece': return pieceLook(item);
    case 'part':
      add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.06), plain(IRON, 0.5)), 0.015, false);
      break;
    case 'thing': {
      const size = THINGS[item.thing]?.size ?? 'small';
      const [l, h, w] = size === 'long' ? [0.9, 0.05, 0.05] : size === 'worn' ? [0.45, 0.35, 0.35] : [0.22, 0.05, 0.05];
      add(new THREE.Mesh(new THREE.BoxGeometry(l, h, w), plain(size === 'worn' ? WOOD : IRON, 0.2)), h! / 2, size !== 'small');
      break;
    }
  }
  return group;
}

/** Frees what a look holds on the GPU. Shared resources of an area's own must not be in it. */
export function dispose(look: THREE.Object3D): void {
  look.removeFromParent();
  look.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat()) material.dispose();
  });
}

/** Hours of the day between two coats of paint on a bar that glows: every three seconds of play, and at once after a rest. */
const REPAINT_H = 3 * DAY.hoursPerRealS;

/** One look for each item, built when first asked for and again when anything but its place and its record has changed. */
export function createLooks(build: (item: Readonly<Item>) => THREE.Object3D, hoursNow: () => number) {
  const kept = new Map<number, { item: Readonly<Item>; look: THREE.Object3D }>();
  /** Bars that lie about and glow still, by item. They go dark with the clock, though nothing about the item changes. */
  const glowing = new Set<number>();
  let paintedAtH = hoursNow();
  /** Looks out of use, freed only once the ones that replaced them have been drawn: else their shader is compiled again. */
  let retired: THREE.Object3D[] = [];
  let drawnOver: THREE.Object3D[] = [];
  const retire = (look: THREE.Object3D) => {
    look.removeFromParent();
    retired.push(look);
  };
  const same = (a: Readonly<Item>, b: Readonly<Item>) => {
    if (a === b) return true;
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    keys.delete('where');
    keys.delete('record');
    return [...keys].every((key) => (a as unknown as Record<string, unknown>)[key] === (b as unknown as Record<string, unknown>)[key]);
  };
  return {
    of(item: Readonly<Item>): THREE.Object3D {
      const old = kept.get(item.id);
      if (old && same(old.item, item)) {
        old.item = item;
        return old.look;
      }
      if (old) retire(old.look);
      const look = build(item);
      kept.set(item.id, { item, look });
      if (paint(look, hoursNow())) glowing.add(item.id);
      else glowing.delete(item.id);
      return look;
    },
    forget(id: number) {
      const old = kept.get(id);
      if (old) retire(old.look);
      kept.delete(id);
      glowing.delete(id);
    },
    /** Once a frame. */
    sweep() {
      drawnOver.forEach(dispose);
      drawnOver = retired;
      retired = [];
      if (hoursNow() < paintedAtH + REPAINT_H) return;
      paintedAtH = hoursNow();
      for (const id of glowing) if (!paint(kept.get(id)!.look, paintedAtH)) glowing.delete(id);
    },
  };
}
