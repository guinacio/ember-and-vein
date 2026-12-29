/**
 * Parts of a merged mesh that can be shown and hidden. All of a room's stone is one draw call; only the triangles of what
 * is shown are drawn, so a ruin and its repair cost what one room does, and a mesh with none of them costs nothing.
 */
import { Vector3, type BufferGeometry, type Matrix4, type Mesh, type Object3D } from 'three';
import { StaticBatch, type BatchAddOptions } from '../kit';

interface Range {
  label: string;
  mesh: Mesh;
  /** The triangles as built. */
  index: Uint32Array;
}

export interface Corner {
  at: Vector3;
  out: Vector3;
}

export class Parts {
  private readonly ranges: Range[] = [];
  private readonly hidden = new Set<string>();

  /** Whose the triangles of `mesh` are, from the first to the last. Those with no label are always there. */
  own(mesh: Mesh, pieces: readonly { label: string; count: number }[]): void {
    let start = 0;
    for (const { label, count } of pieces) {
      this.ranges.push({ label, mesh, index: (mesh.geometry.index!.array as Uint32Array).slice(start, start + count) });
      start += count;
    }
  }
  /** A corner of one of a part's triangles, taken by a number from 0 to 1, and which way it faces. Null: there is no such part. */
  corner(label: string, at01: number): Corner | null {
    const list = this.ranges.filter((range) => range.label === label);
    if (list.length === 0) return null;
    let i = Math.floor(at01 * list.reduce((sum, { index }) => sum + index.length, 0));
    const range = list.find(({ index }) => i < index.length || void (i -= index.length));
    if (!range) return null;
    const { geometry } = range.mesh, read = (name: string) => new Vector3().fromBufferAttribute(geometry.getAttribute(name), range.index[i]!);
    return { at: read('position'), out: read('normal') };
  }
  show(label: string, on: boolean): void {
    if (this.hidden.has(label) !== on) return;
    if (on) this.hidden.delete(label);
    else this.hidden.add(label);
    for (const mesh of new Set(this.ranges.flatMap((range) => (range.label === label ? range.mesh : [])))) {
      const attribute = mesh.geometry.index!;
      let count = 0;
      for (const range of this.ranges) {
        if (range.mesh !== mesh || this.hidden.has(range.label)) continue;
        (attribute.array as Uint32Array).set(range.index, count);
        count += range.index.length;
      }
      mesh.geometry.setDrawRange(0, count);
      mesh.visible = count > 0;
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
      const pieces = this.added.get(mesh.name.replace('static:', ''))!;
      if (pieces.some(({ label }) => label)) this.parts.own(mesh, pieces);
    }
    this.added.clear();
    return meshes;
  }
}
