/**
 * Parts of a merged mesh that can be shown and hidden. All of a room's stone is one draw call; a part that is hidden has
 * its triangles folded to nothing, so a ruin and its repair cost what one room does.
 */
import type { BufferAttribute, BufferGeometry, Matrix4, Mesh, Object3D } from 'three';
import { StaticBatch, type BatchAddOptions } from '../kit';

interface Range {
  mesh: Mesh;
  start: number;
  /** The triangles as built. */
  index: ArrayLike<number>;
}

export class Parts {
  private readonly ranges = new Map<string, Range[]>();
  private readonly hidden = new Set<string>();

  /** `count` indices of `mesh` from `start` on belong to `label`. */
  own(label: string, mesh: Mesh, start: number, count: number): void {
    const list = this.ranges.get(label) ?? [];
    list.push({ mesh, start, index: (mesh.geometry.index!.array as Uint32Array).slice(start, start + count) });
    this.ranges.set(label, list);
  }
  has(label: string): boolean {
    return this.ranges.has(label);
  }
  show(label: string, on: boolean): void {
    if (this.hidden.has(label) !== on) return;
    if (on) this.hidden.delete(label);
    else this.hidden.add(label);
    for (const { mesh, start, index } of this.ranges.get(label) ?? []) {
      const attribute = mesh.geometry.index as BufferAttribute;
      const array = attribute.array as Uint32Array;
      if (on) array.set(index, start);
      else array.fill(0, start, start + index.length);
      attribute.needsUpdate = true;
    }
  }
}

/** A static batch whose pieces carry the label that is current when they are added. */
export class PartBatch extends StaticBatch {
  /** Empty: always there. */
  label = '';
  readonly parts = new Parts();
  private readonly added = new Map<string, { label: string; count: number }[]>();

  /** Everything `build` adds belongs to `label`. */
  part(label: string, build: () => void): void {
    const was = this.label;
    this.label = label;
    build();
    this.label = was;
  }
  override add(key: string, geometry: BufferGeometry, matrix?: Matrix4, options?: BatchAddOptions): void {
    super.add(key, geometry, matrix, options);
    const list = this.added.get(key) ?? [];
    list.push({ label: this.label, count: geometry.index!.count });
    this.added.set(key, list);
  }
  override build(parent: Object3D): Mesh[] {
    const meshes = super.build(parent);
    for (const mesh of meshes) {
      let start = 0;
      for (const { label, count } of this.added.get(mesh.name.replace('static:', '')) ?? []) {
        if (label) this.parts.own(label, mesh, start, count);
        start += count;
      }
    }
    this.added.clear();
    return meshes;
  }
}
