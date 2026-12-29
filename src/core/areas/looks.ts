/** How an item looks when no area draws it: the real bar for a piece, and a plain body of the right size for the rest. */
import * as THREE from 'three';
import type { Item } from '../../contracts/item';
import { STUFF, THINGS } from '../../contracts/stuff';
import { forge } from '../../forge';
import { createBilletView, drawnDamage } from '../../render';

const COLOURS: Readonly<Record<string, number>> = {
  charcoal: 0x15130f, cordwood: 0x6b5236, brands: 0x2c241c, bogIron: 0x7a5230, hematite: 0x6b3a33, magnetite: 0x23262b,
  clay: 0x7d6b58, peat: 0x3b2c1e, sand: 0xa08f6d, limestone: 0x8e8778, buildingStone: 0x8e8778, oldBrick: 0x7a4232,
};
const plain = (colour: number, metalness = 0) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85, metalness });
const STONE = 0x5f5a52, WOOD = 0x6b5236, IRON = 0x4a4744;

/** The origin is the middle of the underside, so it can be set down where it is told. */
export function plainLook(item: Readonly<Item>): THREE.Object3D {
  const group = new THREE.Group();
  const add = (mesh: THREE.Mesh, y: number) => {
    mesh.position.y = y;
    mesh.castShadow = mesh.receiveShadow = true;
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
    case 'piece': {
      const { shape, surface, eyes: _eyes } = item.piece;
      const buffers = forge.createMeshBuffers();
      forge.writeMesh(shape, buffers);
      const view = createBilletView(buffers);
      view.setFinish(surface.finish);
      const { bar } = item.rest;
      view.setHeat(bar.surfaceK, bar.scale01, drawnDamage(bar.crack, bar.burn, new Float32Array(bar.crack.length)));
      add(view.mesh, 0.012);
      view.mesh.position.x = -forge.lengthM(shape) / 2;
      if (item.handle) {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.8, 8), plain(WOOD));
        handle.rotation.x = Math.PI / 2;
        add(handle, 0.012);
        handle.position.z = 0.36;
      }
      break;
    }
    case 'part':
      add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.06), plain(IRON, 0.5)), 0.015);
      break;
    case 'thing': {
      const [l, h, w] = THINGS[item.thing]?.size === 'long' ? [0.9, 0.05, 0.05] : THINGS[item.thing]?.size === 'worn' ? [0.45, 0.35, 0.35] : [0.22, 0.05, 0.05];
      add(new THREE.Mesh(new THREE.BoxGeometry(l, h, w), plain(THINGS[item.thing]?.size === 'worn' ? WOOD : IRON, 0.2)), h! / 2);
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

/** One look for each item, built when first asked for and again when anything but its place and its record has changed. */
export function createLooks(build: (item: Readonly<Item>) => THREE.Object3D) {
  const kept = new Map<number, { item: Readonly<Item>; look: THREE.Object3D }>();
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
      return look;
    },
    forget(id: number) {
      const old = kept.get(id);
      if (old) retire(old.look);
      kept.delete(id);
    },
    /** Once a frame. */
    sweep() {
      drawnOver.forEach(dispose);
      drawnOver = retired;
      retired = [];
    },
  };
}
