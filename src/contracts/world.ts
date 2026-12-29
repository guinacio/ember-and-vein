/** Scene and rendering contracts. */
import type * as THREE from 'three';
import type { AnvilGeometry } from './anvil';
import type { BilletMeshBuffers } from './billet';
import type { StationEffect } from './station';

/**
 * `oil`, `plate` and `magnet`: M5's oil pot, temper plate and the magnet on its chain. `vise` and `grindstone`: M6's
 * bench stations.
 */
export type InteractableId =
  | 'hearth' | 'bellows' | 'anvil' | 'tub' | 'rack' | 'oil' | 'plate' | 'magnet' | 'vise' | 'grindstone';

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

export type BilletAnchorId = 'rack' | 'hearth' | 'anvil' | 'tub' | 'oil' | 'plate' | 'vise' | 'grindstone';

export interface WorldVisualState {
  timeS: number;
  fire01: number;
  bedK: number;
  airflow01: number;
  /** Bellows handle position: 0 = raised, 1 = fully pressed. */
  bellows01: number;
  boil01: number;
  /** M5 (all three default to rest: 0, 0 and ambient): how hard the magnet swings toward the smith's bar, 0 = hangs still, 1 = snapped onto it. */
  magnetPull01?: number;
  /** M5: oil flaring in the oil pot, 0..1. */
  flare01?: number;
  /** M5: temper plate temperature (K). */
  plateK?: number;
  /** Base game: the flame of kindling just lit, 0..1, over whatever the coals do. */
  kindling01?: number;
}

/** M6: the hand tools used at the vise. */
export type BenchTool = 'saw' | 'file' | 'drill' | 'coarseStone' | 'fineStone' | 'strop';

/**
 * M6: the workbench, its leg vise and tools, and the treadle grindstone with its trough.
 *
 * Vise frame: `billetAnchors.vise` is the middle of the jaws, with billet local +X along the clamped bar and +Y up
 * at roll 0. Grindstone frame: `billetAnchors.grindstone` is the point of the rim the piece is pressed to, with
 * +X along the axle (the bar lies across the rim) and +Y the rim's outward normal there.
 */
export interface BenchProps {
  /** Station-focus cameras, as `anvilCamera`. */
  viseCamera: { position: THREE.Vector3; target: THREE.Vector3 };
  grindCamera: { position: THREE.Vector3; target: THREE.Vector3 };
  /**
   * Show one tool in hand at a world pose, or `null` to lay every tool back on the bench. The tool's origin is the
   * middle of its cutting part, its local +X is the stroke direction and local +Y points away from the work.
   * `tiltRad` is already in the pose.
   */
  holdTool(tool: BenchTool | null, pose?: Pose): void;
  /** Jaws 0 = clamped, 1 = open about 3 cm. */
  setVise(open01: number): void;
  /** Wheel turned by `angleRad` (accumulated by the caller), treadle at `pedal01` (0 up, 1 down), trough water 0..1. */
  setGrindstone(state: { angleRad: number; pedal01: number; water01: number }): void;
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
   * `hearth`, `tub` and `oil`: the part from IMMERSION_FROM onward sits inside the coals / water / oil.
   * `plate`: like `anvil`, position lies ON the plate's top and the bar lies flat across it.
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
  /** M6: workbench, vise, tools and grindstone. */
  bench: BenchProps;
  update(dtS: number, state: WorldVisualState): void;
  reflectBar(centreM: number, halfLengthM: number, intensity: number): void;
  /**
   * A burst of sparks at `at`. docs/18 G4: `direction` (world, need not be unit length) sends them streaming that way,
   * as off a grinding wheel's rim; absent, they pop up and scatter like hammer scale.
   */
  burstSparks(at: THREE.Vector3, count: number, tempK: number, direction?: THREE.Vector3): void;
  /**
   * Strike v2 phase C: a piece fell off the bar (the station effect `offcut`, less its `type`). `barWorld` is the
   * billet mesh's world matrix while it still shows the whole bar. Returns the seconds until the piece first lands.
   */
  dropOffcut(offcut: OffcutFacts, barWorld: THREE.Matrix4): { fallS: number };
}

/** Strike v2 phase C: what the world needs of an offcut to draw it. */
export type OffcutFacts = Omit<Extract<StationEffect, { type: 'offcut' }>, 'type'>;

/** M6: a hole as the billet shader sees it, in billet-local mesh space (x along the bar, y = v, z = u). */
export interface HoleView {
  /** Where the axis enters the surface. */
  entry: readonly [number, number, number];
  /** Unit drilling direction, from the entry inward. */
  axis: readonly [number, number, number];
  radiusM: number;
  /** Drilled depth from the entry (m), never more than the metal along the axis. */
  depthM: number;
  /** Through the bar: drawn open at both ends. A blind hole has a floor. */
  through: boolean;
  /** Base game: an oval hole (an eye). The way along the bar where it lies, unit; absent for a round one. */
  along?: readonly [number, number, number];
  /** Half an oval's length that way (m); `radiusM` is then half its width. Absent: round. */
  longM?: number;
}

export interface BilletView {
  mesh: THREE.Mesh;
  previewCut(planes: Float32Array | null): void;
  /** Call after forge.writeMesh() changed the buffers. */
  markGeometryChanged(): void;
  /** Per-station arrays (length BILLET.stations). */
  setHeat(surfaceK: Float32Array, scale01: Float32Array, damage01: Float32Array): void;
  /**
   * M5: temper oxide film per station (length BILLET.stations), `SimSnapshot.oxide01`: 0 = bright, then straw,
   * bronze, purple, blue and grey, 1 = scaled over (no colour). Shown only on bright metal: filed, ground or polished
   * faces (`setFinish`) and fresh cuts; on scale or forged black a temper colour cannot be seen.
   */
  setTemper(oxide01: Float32Array): void;
  /** M6: surface finish per station and outline edge (`SurfaceState.finish`, N * R FinishLevel values). */
  setFinish(finish: Uint8Array): void;
  /** M6: drilled holes to cut out of the surface and line with a bore; at most `MAX_HOLES`. */
  setHoles(holes: readonly HoleView[]): void;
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
