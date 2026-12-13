/** Scene and rendering contracts. */
import type * as THREE from 'three';
import type { AnvilGeometry } from './anvil';
import type { BilletMeshBuffers } from './billet';

export type InteractableId = 'hearth' | 'bellows' | 'anvil' | 'tub' | 'rack';

export interface Interactable {
  id: InteractableId;
  /** Raycast target (recursive). May be an invisible but raycastable proxy mesh. */
  object: THREE.Object3D;
}

/** Axis-aligned footprint on the floor plane. */
export interface FloorBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Pose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

export type BilletAnchorId = 'rack' | 'hearth' | 'anvil' | 'tub';

export interface WorldVisualState {
  timeS: number;
  fire01: number;
  bedK: number;
  airflow01: number;
  /** Bellows handle position: 0 = raised, 1 = fully pressed. */
  bellows01: number;
  boil01: number;
}

export interface SmithyWorld {
  scene: THREE.Scene;
  interactables: readonly Interactable[];
  colliders: readonly FloorBox[];
  walkBounds: FloorBox;
  /** yaw follows three's convention: 0 looks down -Z. */
  spawn: { x: number; z: number; yaw: number };
  /**
   * Pose of the billet mesh origin (tang end); billet local +X points to the tip.
   * `anvil`: position lies ON the face (y = anvil face height); the game raises the bar by half its height.
   * `hearth` and `tub`: the part from IMMERSION_FROM onward sits inside the coals / water.
   * The game rolls the bar by post-multiplying a rotation about local X.
   */
  billetAnchors: Record<BilletAnchorId, Pose>;
  /** Station-focus camera over the anvil. */
  anvilCamera: { position: THREE.Vector3; target: THREE.Vector3 };
  /** The anvil's working surfaces as data; the anvil mesh is built from the same values. */
  anvil: AnvilGeometry;
  /** Grip at the origin, handle along +Y, striking face toward -Z. Not added to the scene. */
  hammer: THREE.Group;
  /** Jaws at the origin, reins running toward -X. Not added to the scene. */
  tongs: THREE.Group;
  /** Optional grip for finished pieces, in billet-local space. */
  patternTrim: THREE.Group;
  update(dtS: number, state: WorldVisualState): void;
  reflectBar(centreM: number, halfLengthM: number, intensity: number): void;
  burstSparks(at: THREE.Vector3, count: number, tempK: number): void;
}

export interface BilletView {
  mesh: THREE.Mesh;
  previewCut(planes: Float32Array | null): void;
  /** Call after forge.writeMesh() changed the buffers. */
  markGeometryChanged(): void;
  /** Per-station arrays (length BILLET.stations). */
  setHeat(surfaceK: Float32Array, scale01: Float32Array, damage01: Float32Array): void;
}

export type GraphicsQuality = 'Performance' | 'Balanced' | 'High';

export interface RenderPipeline {
  renderer: THREE.WebGLRenderer;
  setSize(width: number, height: number, quality?: GraphicsQuality): void;
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
}

export type CreateSmithy = () => SmithyWorld;
export type CreateBilletView = (buffers: BilletMeshBuffers) => BilletView;
export type CreateRenderPipeline = (canvas: HTMLCanvasElement) => RenderPipeline;
