/** Scene-graph checks for the smithy (no WebGL needed). */
import { beforeAll, describe, expect, it } from 'vitest';
import { planCut } from '../src/forge/cut';
import { createBilletRig } from '../src/core/billetRig';
import { createWorkpieceStore } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { pointOnBar, solveContact } from '../src/game/contact';
import { ANVIL_HOME } from '../src/game/pose';
import { createSimCore } from '../src/sim/simCore';
import { Box3, Group, Scene, PerspectiveCamera, Light, Mesh, MeshStandardMaterial, Object3D, PointLight, Quaternion, Raycaster, Vector3 } from 'three';
import { isBlocked } from '../src/game/movement';
import { IMMERSION_FROM, STOCK, WORLD } from '../src/contracts/constants';
import type { BenchTool, FloorBox, SmithyWorld } from '../src/contracts/world';
import { createSmithy, HEARTH, TUB } from '../src/world';
import { ANVIL, ANVIL_X, ROOM, WINDOW } from '../src/world/layout';
import { STEAM } from '../src/world/effects';
import { blurRelief } from '../src/world/textures';
import { createFireLights } from '../src/world/hearth';

const BODY_R = 0.25;
const REACH_TARGET = 1.2;
const REACH_MAX = 2.0;

let world: SmithyWorld;
beforeAll(() => {
  world = createSmithy();
}, 60_000);

const isProxy = (o: Object3D) => o.name.startsWith('proxy:');

function walkable(w: SmithyWorld, x: number, z: number): boolean {
  const b = w.walkBounds;
  if (x < b.minX + BODY_R || x > b.maxX - BODY_R || z < b.minZ + BODY_R || z > b.maxZ - BODY_R) return false;
  return !w.colliders.some((c: FloorBox) => x > c.minX - BODY_R && x < c.maxX + BODY_R && z > c.minZ - BODY_R && z < c.maxZ + BODY_R);
}

/** World-space point along the anchored bar, `s` metres from the tang. */
function barPoint(w: SmithyWorld, id: keyof SmithyWorld['billetAnchors'], s: number): Vector3 {
  const a = w.billetAnchors[id];
  return new Vector3(s, 0, 0).applyQuaternion(a.quaternion).add(a.position);
}

function solids(w: SmithyWorld): Object3D[] {
  const out: Object3D[] = [];
  w.scene.traverse((o) => {
    if ((o as Mesh).isMesh && !isProxy(o) && o.name !== 'sky' && !o.name.startsWith('fx:') && !o.name.startsWith('static:blob')) out.push(o);
  });
  return out;
}

describe('masonry relief', () => {
  it('wraps both axes without smearing one row into the next', () => {
    const impulse = new Float32Array(5 * 4);
    impulse[0] = 1;
    const blurred = blurRelief(impulse, 5, 4, 1);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 5; x++) {
        const nearCorner = (x <= 1 || x === 4) && (y <= 1 || y === 3);
        expect(blurred[y*5+x]).toBeCloseTo(nearCorner ? 1/9 : 0, 6);
      }
    }
    expect(impulse[0]).toBe(1);
  });
});

describe('smithy layout', () => {
  it('lines the window recess with masonry and leaves a clear view down the valley', () => {
    const { minY, maxY, minZ, maxZ } = WINDOW;
    const eye = new Vector3(ROOM.minX + .28, WORLD.eyeHeightM, (minZ+maxZ)/2);
    const targets = solids(world);
    const ray = new Raycaster(eye, new Vector3(-1,-.65,0).normalize());
    expect(ray.intersectObjects(targets, false)).toHaveLength(0);

    ray.far = .5;
    for (const depth of [.08, ROOM.wallT-.1]) {
      const middle = new Vector3(ROOM.minX-depth, (minY+maxY)/2, eye.z);
      for (const side of [-1, 1]) {
        ray.set(middle, new Vector3(0,0,side));
        const hit = ray.intersectObjects(targets, false)[0]!;
        expect(hit.object.name).toBe('static:hearthStone');
        expect(hit.point.z).toBeCloseTo(side < 0 ? minZ : maxZ, 1);
      }
      ray.set(middle, new Vector3(0,-1,0));
      const sill = ray.intersectObjects(targets, false)[0]!;
      expect(sill.object.name).toBe('static:hearthStone');
      expect(sill.point.y).toBeCloseTo(minY, 1);
      ray.set(middle, new Vector3(0,1,0));
      expect(ray.intersectObjects(targets, false)[0]!.object.name).toBe('static:oak');
    }
  });

  it('puts the anvil face exactly at the contract height', () => {
    const ray = new Raycaster();
    const targets = solids(world);
    for (const dx of [ANVIL_X.face0 + 0.02, 0, ANVIL_X.face1 - 0.15]) {
      for (const dz of [-0.03, 0.03]) {
        ray.set(new Vector3(ANVIL.x + dx, 2.4, ANVIL.z + dz), new Vector3(0, -1, 0));
        ray.far = 3;
        const hit = ray.intersectObjects(targets, false).find((h) => h.object.name !== 'static:timber' && h.object.name !== 'static:oak' && h.object.name !== 'static:slate');
        expect(hit, `hit at dx=${dx}`).toBeDefined();
        expect(hit!.point.y).toBeCloseTo(WORLD.anvilFaceHeightM, 3);
      }
    }
  });

  it('lays the bar on the anvil face from IMMERSION_FROM.anvil to the tip, tang toward the horn', () => {
    const a = world.billetAnchors.anvil;
    expect(a.position.y).toBeCloseTo(WORLD.anvilFaceHeightM, 6);
    const from = barPoint(world, 'anvil', IMMERSION_FROM.anvil * STOCK.lengthM);
    const tip = barPoint(world, 'anvil', STOCK.lengthM);
    for (const p of [from, tip]) {
      expect(p.x).toBeGreaterThanOrEqual(ANVIL.x + ANVIL_X.face0);
      expect(p.x).toBeLessThanOrEqual(ANVIL.x + ANVIL_X.face1);
      expect(p.y).toBeCloseTo(WORLD.anvilFaceHeightM, 6);
      expect(Math.abs(p.z - ANVIL.z)).toBeLessThan(0.03);
    }
    // Thickness axis stays vertical.
    expect(new Vector3(0, 1, 0).applyQuaternion(a.quaternion).y).toBeCloseTo(1, 6);
  });

  it('has no joins across the working lip of the hearth', () => {
    const masonry = world.scene.getObjectByName('static:hearthStone') as Mesh;
    const ray = new Raycaster();
    const z = (HEARTH.maxZ + HEARTH.pot.maxZ) / 2;
    for (const x of [HEARTH.pot.minX, HEARTH.fire.x, HEARTH.pot.maxX]) {
      ray.set(new Vector3(x, HEARTH.topY + .1, z), new Vector3(0, -1, 0));
      const hit = ray.intersectObject(masonry)[0]!;
      expect(hit.point.y).toBeCloseTo(HEARTH.topY, 1);
      expect(hit.point.y).toBeGreaterThan(HEARTH.topY - .012);
      expect(hit.face!.normal.y).toBeGreaterThan(.65);
    }
  });

  it('buries the hearth bar in the coal bed from IMMERSION_FROM.hearth onward, even when drawn out', () => {
    const { pot } = HEARTH;
    for (const L of [STOCK.lengthM, STOCK.lengthM * 1.6]) {
      for (let f = IMMERSION_FROM.hearth; f <= 1.0001; f += 0.05) {
        const p = barPoint(world, 'hearth', f * L);
        expect(p.x).toBeGreaterThan(pot.minX);
        expect(p.x).toBeLessThan(pot.maxX);
        expect(p.z).toBeGreaterThan(pot.minZ);
        expect(p.z).toBeLessThan(pot.maxZ + 0.01);
        expect(p.y).toBeGreaterThan(pot.floorY + 0.05);
        expect(p.y).toBeLessThan(HEARTH.topY + 0.08);
      }
    }
  });

  it('plunges the tub bar steeply under water from IMMERSION_FROM.water onward', () => {
    const dir = new Vector3(1, 0, 0).applyQuaternion(world.billetAnchors.tub.quaternion);
    expect(dir.y).toBeLessThan(-0.8);
    for (const L of [STOCK.lengthM, STOCK.lengthM * 1.6]) {
      for (let f = IMMERSION_FROM.water + 0.01; f <= 1.0001; f += 0.05) {
        const p = barPoint(world, 'tub', f * L);
        expect(p.y).toBeLessThan(TUB.waterY);
        expect(p.y).toBeGreaterThan(0.08);
        expect(Math.hypot(p.x - TUB.x, p.z - TUB.z)).toBeLessThan(TUB.radius - 0.04);
      }
    }
    expect(world.billetAnchors.tub.position.y).toBeGreaterThan(TUB.waterY);
  });

  it('spawns the player somewhere walkable', () => {
    expect(walkable(world, world.spawn.x, world.spawn.z)).toBe(true);
  });

  it('lets the player reach every interactable from a walkable spot', () => {
    const ray = new Raycaster();
    const blockers = solids(world);
    for (const { id, object } of world.interactables) {
      const box = new Box3().setFromObject(object);
      let best = Infinity;
      const bestEye = new Vector3();
      const bestTarget = new Vector3();
      for (let x = -3; x <= 3; x += 0.05)
        for (let z = -2.4; z <= 2.4; z += 0.05) {
          if (!walkable(world, x, z)) continue;
          const eye = new Vector3(x, WORLD.eyeHeightM, z);
          const target = box.clampPoint(eye, new Vector3());
          const d = eye.distanceTo(target);
          if (d >= best) continue;
          best = d;
          bestEye.copy(eye);
          bestTarget.copy(target);
        }
      expect(best, `${id} reach`).toBeLessThanOrEqual(REACH_TARGET);
      // Only the closest walkable spot matters. Raycast the full scene once per station.
      const aim = bestTarget.lerp(box.getCenter(new Vector3()), 0.05);
      ray.set(bestEye, aim.sub(bestEye).normalize());
      ray.far = REACH_MAX;
      const hit = ray.intersectObject(object, true)[0];
      expect(hit, `${id} ray`).toBeDefined();
      const blocker = ray.intersectObjects(blockers, false)[0];
      expect(blocker?.distance ?? Infinity, `${id} occlusion`).toBeGreaterThanOrEqual(hit!.distance - 1e-3);
      // The reticle takes the nearest interactable: no other proxy may swallow this one (M5: the plate on the hearth).
      const nearest = world.interactables
        .map((other) => ({ id: other.id, hit: ray.intersectObject(other.object, true)[0] }))
        .filter((h) => h.hit)
        .sort((a, b) => a.hit!.distance - b.hit!.distance)[0];
      expect(nearest?.id, `${id} is the nearest interactable along its ray`).toBe(id);
    }
  });

  it('exposes one proxy per interactable', () => {
    expect(world.interactables.map((i) => i.id).sort()).toEqual([
      'anvil', 'bellows', 'grindstone', 'hearth', 'magnet', 'oil', 'plate', 'rack', 'tub', 'vise',
    ]);
  });

  it('frames the anvil camera above and in front of the work, looking down', () => {
    const { position, target } = world.anvilCamera;
    expect(position.y).toBeGreaterThan(target.y + 0.4);
    expect(position.z).toBeGreaterThan(ANVIL.z);
    expect(target.y).toBeCloseTo(WORLD.anvilFaceHeightM, 1);
  });
});

describe('M6 bench props', () => {
  const near = (a: Vector3, b: Vector3) => expect(a.distanceTo(b)).toBeLessThan(1e-6);
  const toolNames: BenchTool[] = ['saw', 'file', 'drill', 'coarseStone', 'fineStone', 'strop'];
  const toolGroup = (t: BenchTool) => world.scene.getObjectByName(`bench:tool:${t}`)!;

  it('puts the vise anchor at the jaw centre with the bar along +Z and up as +Y', () => {
    const a = world.billetAnchors.vise;
    near(a.position, new Vector3(2.42, 0.95, -0.8));
    near(new Vector3(1, 0, 0).applyQuaternion(a.quaternion), new Vector3(0, 0, 1));
    near(new Vector3(0, 1, 0).applyQuaternion(a.quaternion), new Vector3(0, 1, 0));
    near(new Vector3(0, 0, 1).applyQuaternion(a.quaternion), new Vector3(-1, 0, 0));
  });

  it('puts the grindstone anchor on the rim 45 degrees toward the smith, +X along the axle, +Y the rim normal', () => {
    const a = world.billetAnchors.grindstone;
    const s = Math.SQRT1_2;
    near(a.position, new Vector3(-2.6 + 0.3 * s, 0.78 + 0.3 * s, 0.78));
    near(new Vector3(1, 0, 0).applyQuaternion(a.quaternion), new Vector3(0, 0, 1));
    near(new Vector3(0, 1, 0).applyQuaternion(a.quaternion), new Vector3(s, s, 0));
    near(new Vector3(0, 0, 1).applyQuaternion(a.quaternion), new Vector3(-s, s, 0));
    expect(Math.hypot(a.position.x + 2.6, a.position.y - 0.78)).toBeCloseTo(0.3, 6);
  });

  it('raycasts a proxy for each station that contains its anchor', () => {
    for (const id of ['vise', 'grindstone'] as const) {
      const object = world.interactables.find((i) => i.id === id)!.object;
      const box = new Box3().setFromObject(object);
      expect(box.containsPoint(world.billetAnchors[id].position), id).toBe(true);
      const c = box.getCenter(new Vector3());
      const ray = new Raycaster(c.clone().add(new Vector3(0, 2, 0)), new Vector3(0, -1, 0));
      expect(ray.intersectObject(object, true).length, id).toBeGreaterThan(0);
    }
  });

  it('keeps the stations reachable and the spawn free', () => {
    for (const id of ['vise', 'grindstone'] as const) {
      const object = world.interactables.find((i) => i.id === id)!.object;
      const box = new Box3().setFromObject(object);
      expect(box.containsPoint(world.billetAnchors[id].position)).toBe(true);
    }
    expect(isBlocked(world.spawn.x, world.spawn.z, world.colliders, world.walkBounds)).toBe(false);
    expect(isBlocked(1.95, -0.7, world.colliders, world.walkBounds), 'in front of the vise').toBe(false);
    expect(isBlocked(-1.9, 0.75, world.colliders, world.walkBounds), 'in front of the grindstone').toBe(false);
    // The props themselves are solid.
    expect(isBlocked(-2.6, 0.78, world.colliders, world.walkBounds)).toBe(true);
    expect(isBlocked(2.45, -0.8, world.colliders, world.walkBounds)).toBe(true);
  });

  it('sees the jaws and 30 cm of bar from the vise camera', () => {
    const { position, target } = world.bench.viseCamera;
    const cam = new PerspectiveCamera(60, 16 / 9, 0.05, 20);
    cam.position.copy(position);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
    for (const p of [world.billetAnchors.vise.position, barPoint(world, 'vise', 0.3)]) {
      const ndc = p.clone().project(cam);
      expect(Math.max(Math.abs(ndc.x), Math.abs(ndc.y))).toBeLessThan(1);
    }
  });

  // Playtest fix R2: the strip is drawn tang left, tip right. The vise camera shows the bar that way round; the grind
  // camera shows it the other way, which is why the grindstone's strip is mirrored (core/stations/grindstone.ts).
  it('shows the tip on the right at the vise and on the left at the grindstone', () => {
    const screenX = (view: { position: Vector3; target: Vector3 }, p: Vector3) => {
      const cam = new PerspectiveCamera(52, 16 / 9, 0.05, 20);
      cam.position.copy(view.position);
      cam.lookAt(view.target);
      cam.updateMatrixWorld(true);
      return p.clone().project(cam).x;
    };
    // Toward the tip is the anchor's +X, whatever the tool's or the wheel's place along the bar.
    const vise = world.bench.viseCamera, grind = world.bench.grindCamera;
    expect(screenX(vise, barPoint(world, 'vise', 0.1))).toBeGreaterThan(screenX(vise, barPoint(world, 'vise', -0.1)) + 0.2);
    expect(screenX(grind, barPoint(world, 'grindstone', 0.1))).toBeLessThan(screenX(grind, barPoint(world, 'grindstone', -0.1)) - 0.2);
  });

  it('shows exactly one tool off its bench rest pose while it is held', () => {
    world.bench.holdTool(null);
    const rest = new Map(toolNames.map((t) => [t, { p: toolGroup(t).position.clone(), q: toolGroup(t).quaternion.clone() }]));
    const off = () => toolNames.filter((t) => {
      const r = rest.get(t)!;
      return toolGroup(t).position.distanceTo(r.p) > 1e-9 || toolGroup(t).quaternion.angleTo(r.q) > 1e-9;
    });
    expect(off()).toEqual([]);
    for (const t of toolNames) {
      world.bench.holdTool(t, { position: new Vector3(2.42, 1.1, -0.5), quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.5) });
      expect(off(), t).toEqual([t]);
    }
    world.bench.holdTool('saw', { position: new Vector3(1, 1, 1), quaternion: new Quaternion() });
    world.bench.holdTool('file', { position: new Vector3(1, 1, 1), quaternion: new Quaternion() });
    expect(off()).toEqual(['file']);
    world.bench.holdTool(null);
    expect(off()).toEqual([]);
  });

  it('lays every tool on the bench top without overlapping the vise or the bucket', () => {
    world.bench.holdTool(null);
    world.scene.updateMatrixWorld(true);
    const boxes = toolNames.map((t) => new Box3().setFromObject(toolGroup(t)));
    boxes.forEach((b, i) => {
      expect(b.min.y, toolNames[i]).toBeCloseTo(0.84, 2);
      expect(b.min.x).toBeGreaterThan(2.5);
      expect(b.max.x).toBeLessThan(3.0);
      expect(b.min.z).toBeGreaterThan(-0.65);
      expect(b.max.z).toBeLessThan(0.55);
      for (let j = i + 1; j < boxes.length; j++) expect(b.intersectsBox(boxes[j]!), `${toolNames[i]} vs ${toolNames[j]}`).toBe(false);
    });
  });

  it('keeps each tool under 800 triangles', () => {
    for (const t of toolNames) {
      let tris = 0;
      toolGroup(t).traverse((o) => {
        const g = (o as Mesh).geometry;
        if (g) tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      });
      expect(tris, t).toBeLessThan(800);
    }
  });

  it('turns the wheel, moves the treadle and levels the water', () => {
    const pivot = world.scene.getObjectByName('bench:grindstone:wheelPivot')!;
    const treadle = world.scene.getObjectByName('bench:grindstone:treadle')!;
    const water = world.scene.getObjectByName('bench:grindstone:water')!;
    world.bench.setGrindstone({ angleRad: 0, pedal01: 0, water01: 0 });
    expect(water.visible).toBe(false);
    const up = treadle.rotation.z;
    world.bench.setGrindstone({ angleRad: 1.3, pedal01: 1, water01: 1 });
    expect(pivot.rotation.z).toBeCloseTo(1.3, 9);
    expect(treadle.rotation.z).toBeLessThan(up);
    expect(water.visible).toBe(true);
    // Full: the rim (bottom at y = 0.48) dips about 2 cm.
    expect(water.position.y).toBeCloseTo(0.5, 3);
    world.scene.updateMatrixWorld(true);
    const wheel = world.scene.getObjectByName('bench:grindstone:wheel')!;
    const q = wheel.getWorldQuaternion(new Quaternion());
    expect(new Vector3(1, 0, 0).applyQuaternion(q).angleTo(new Vector3(1, 0, 0))).toBeCloseTo(1.3, 6);
    // Pitman ends meet the crank pin and the treadle arm.
    const pitman = world.scene.getObjectByName('bench:grindstone:pitman')!;
    const top = new Vector3(0, 1, 0).multiply(pitman.scale).applyQuaternion(pitman.quaternion).add(pitman.position);
    near(top, new Vector3(-2.6 + 0.07 * Math.cos(1.3), 0.78 + 0.07 * Math.sin(1.3), 1.12));
  });

  // docs/18 G4: the trough reused the tub's water, which the quench's boil scrolls, roughens and patches with glints.
  it('gives the trough its own still, rough water, untouched by the tub boiling', () => {
    const trough = world.scene.getObjectByName('bench:grindstone:water') as Mesh;
    const tub = world.scene.getObjectByName('water') as Mesh;
    const mat = trough.material as MeshStandardMaterial, tubMat = tub.material as MeshStandardMaterial;
    expect(mat).not.toBe(tubMat);
    expect(mat.roughness).toBeGreaterThan(0.4);
    expect(Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile')).toBe(false);
    expect(mat.normalMap).not.toBe(tubMat.normalMap);
    const scale = mat.normalScale.clone(), offset = mat.normalMap!.offset.clone();
    world.update(0.5, { timeS: 3, fire01: 0, bedK: 300, airflow01: 0, bellows01: 0, boil01: 1, magnetPull01: 0, flare01: 0, plateK: 300 });
    // The tub's water did change, so this is not vacuous.
    expect(tubMat.normalScale.x).toBeCloseTo(0.28, 6);
    expect(mat.normalScale).toEqual(scale);
    expect(mat.normalMap!.offset).toEqual(offset);
    world.update(0.5, { timeS: 4, fire01: 0, bedK: 300, airflow01: 0, bellows01: 0, boil01: 0, magnetPull01: 0, flare01: 0, plateK: 300 });
  });

  it('keeps the bench props to few visible meshes and few shadow casters', () => {
    const bench = world.scene.getObjectByName('bench')!;
    const visible = () => {
      const out: Mesh[] = [];
      bench.traverseVisible((o) => {
        if ((o as Mesh).isMesh) out.push(o as Mesh);
      });
      return out;
    };
    world.bench.holdTool(null);
    const idle = visible();
    // Base budget: vise 2 + rack 4 + wheel, crank, treadle, pitman, water, and the two lamp flames as one mesh.
    expect(idle.length).toBeLessThanOrEqual(12);
    expect(idle.filter((m) => m.castShadow).length).toBeLessThanOrEqual(4);
    expect(idle.filter((m) => m.name.startsWith('bench:rack:')).length).toBeLessThanOrEqual(4);
  });

  // Playtest fix R8: a scaled bar at the bench had only the dusk fill on it.
  describe('lamps', () => {
    const lights = () => {
      const out: Light[] = [];
      world.scene.traverseVisible((o) => {
        if ((o as Light).isLight) out.push(o as Light);
      });
      return out;
    };
    const lamp = (id: 'vise' | 'grindstone') => world.scene.getObjectByName(`bench:lamp:${id}`) as PointLight;

    it('hangs a small warm point light over each station, lit and without shadows', () => {
      const bench = world.scene.getObjectByName('bench')!;
      world.scene.updateMatrixWorld(true);
      for (const id of ['vise', 'grindstone'] as const) {
        const light = lamp(id);
        expect(light, id).toBeDefined();
        expect(light.isPointLight, id).toBe(true);
        let parent: Object3D | null = light;
        while (parent && parent !== bench) parent = parent.parent;
        expect(parent, `${id} lamp is in the bench group`).toBe(bench);
        expect(light.visible && light.intensity > 0, id).toBe(true);
        expect(light.castShadow, id).toBe(false);
        // Warm: more red than blue.
        expect(light.color.r, id).toBeGreaterThan(light.color.b * 2);
        // A pool on the work, not a room light: the hearth's glow peaks near 1 cd, and the anvil is out of range.
        expect(light.intensity, id).toBeLessThanOrEqual(1);
        expect(light.distance, id).toBeGreaterThan(0);
        expect(light.distance, id).toBeLessThanOrEqual(2.5);
        const at = light.getWorldPosition(new Vector3());
        expect(at.distanceTo(new Vector3(ANVIL.x, WORLD.anvilFaceHeightM, ANVIL.z)), `${id} lamp to the anvil`).toBeGreaterThan(light.distance);
        // Above the work and within arm's length of it.
        const work = world.billetAnchors[id].position;
        expect(at.y - work.y, id).toBeGreaterThan(0.3);
        expect(at.distanceTo(work), id).toBeLessThan(0.7);
      }
      // The flames are one unlit mesh.
      const flame = world.scene.getObjectByName('bench:lamps:flame') as Mesh;
      expect(flame.isMesh).toBe(true);
      expect(flame.castShadow).toBe(false);
    });

    it('stays out of the frame of both focus cameras', () => {
      for (const [id, view] of [['vise', world.bench.viseCamera], ['grindstone', world.bench.grindCamera]] as const) {
        const cam = new PerspectiveCamera(52, 16 / 9, 0.05, 20);
        cam.position.copy(view.position);
        cam.lookAt(view.target);
        cam.updateMatrixWorld(true);
        const ndc = lamp(id).getWorldPosition(new Vector3()).project(cam);
        expect(ndc.y, id).toBeGreaterThan(1);
      }
    });

    it('keeps the light count constant whatever the bench is doing', () => {
      const count = lights().length;
      // Sky, sun, door and window fills, the hearth's glow and mouth, and the two lamps.
      expect(count).toBe(8);
      expect(lights().filter((l) => (l as PointLight).isPointLight).length).toBe(3);
      const pose = { position: new Vector3(2.42, 1.1, -0.5), quaternion: new Quaternion() };
      for (const tool of toolNames) {
        world.bench.holdTool(tool, pose);
        expect(lights().length, tool).toBe(count);
      }
      world.bench.holdTool(null);
      world.bench.setVise(1);
      world.bench.setGrindstone({ angleRad: 2, pedal01: 1, water01: 0 });
      world.update(1 / 60, { timeS: 1, fire01: 1, bedK: 1500, airflow01: 1, bellows01: 0.5, boil01: 0, magnetPull01: 0, flare01: 0, plateK: 300 });
      expect(lights().length).toBe(count);
      world.bench.setVise(0);
      world.bench.setGrindstone({ angleRad: 0, pedal01: 0, water01: 0.8 });
      world.update(1 / 60, { timeS: 2, fire01: 0, bedK: 300, airflow01: 0, bellows01: 0, boil01: 0, magnetPull01: 0, flare01: 0, plateK: 300 });
      expect(lights().length).toBe(count);
      expect(lamp('vise').intensity).toBeGreaterThan(0);
    });
  });

  it('holding a tool shows its held mesh and collapses only that tool in the rack', () => {
    const bench = world.scene.getObjectByName('bench')!;
    const count = () => {
      let n = 0;
      bench.traverseVisible((o) => {
        if ((o as Mesh).isMesh) n++;
      });
      return n;
    };
    const rackMeshes = () => bench.getObjectByName('bench:rack')!.children as Mesh[];
    const collapsed = (tool: BenchTool) => {
      let any = false;
      let all = true;
      for (const m of rackMeshes()) {
        const r = (m.userData.ranges as Record<string, [number, number]>)[tool];
        if (!r) continue;
        const a = m.geometry.getAttribute('position').array as Float32Array;
        const zero = a.subarray(r[0] * 3, (r[0] + r[1]) * 3).every((v) => v === 0);
        any = true;
        all = all && zero;
      }
      return any && all;
    };
    world.bench.holdTool(null);
    const idle = count();
    expect(toolNames.filter(collapsed)).toEqual([]);
    for (const t of toolNames) {
      world.bench.holdTool(t, { position: new Vector3(2.42, 1.1, -0.5), quaternion: new Quaternion() });
      let meshes = 0;
      toolGroup(t).traverse((o) => {
        if ((o as Mesh).isMesh) meshes++;
      });
      expect(count() - idle, t).toBe(meshes);
      expect(toolGroup(t).visible, t).toBe(true);
      expect(toolNames.filter((o) => toolGroup(o).visible), t).toEqual([t]);
      expect(toolNames.filter(collapsed), t).toEqual([t]);
    }
    // A single-material tool adds exactly one mesh.
    world.bench.holdTool('coarseStone', { position: new Vector3(2.42, 1.1, -0.5), quaternion: new Quaternion() });
    expect(count() - idle).toBe(1);
    world.bench.holdTool(null);
    expect(count()).toBe(idle);
    expect(toolNames.filter(collapsed)).toEqual([]);
  });

  it('opens and closes the vise by about 3 cm at the jaw', () => {
    const front = world.scene.getObjectByName('bench:vise:front')!;
    world.bench.setVise(0);
    expect(front.rotation.z).toBe(0);
    world.bench.setVise(1);
    expect(Math.tan(front.rotation.z) * 0.95).toBeCloseTo(0.03, 4);
    world.bench.setVise(2);
    expect(Math.tan(front.rotation.z) * 0.95).toBeCloseTo(0.03, 4);
    world.bench.setVise(0);
  });
});

describe('smithy budgets and API', () => {
  it('casts shadows from at most two lights', () => {
    const casters: Light[] = [];
    world.scene.traverse((o) => {
      if ((o as Light).isLight && o.castShadow) casters.push(o as Light);
    });
    expect(casters.length).toBeLessThanOrEqual(2);
  });

  it('keeps the drawable object count low enough for the 220 draw-call budget', () => {
    let drawables = 0;
    world.scene.traverse((o) => {
      if (((o as Mesh).isMesh || (o as { isPoints?: boolean }).isPoints) && !isProxy(o)) drawables++;
    });
    // Each drawable can be drawn up to three times (camera + two shadow maps).
    expect(drawables * 3).toBeLessThanOrEqual(220);
  });

  it('returns hammer and tongs as groups outside the scene', () => {
    expect(world.hammer.children.length).toBeGreaterThan(0);
    expect(world.tongs.children.length).toBeGreaterThan(0);
    expect(world.hammer.parent).toBeNull();
    expect(world.tongs.parent).toBeNull();
    // Hammer face toward -Z, handle up +Y.
    const box = new Box3().setFromObject(world.hammer);
    expect(box.max.y).toBeGreaterThan(0.25);
    expect(box.min.z).toBeLessThan(-0.05);
  });

  it('updates and bursts sparks without throwing', () => {
    const state = { timeS: 0, fire01: 1, bedK: 1500, airflow01: 0.8, bellows01: 0.5, boil01: 0.7 };
    for (let i = 0; i < 120; i++) {
      state.timeS += 1 / 60;
      world.update(1 / 60, state);
      if (i % 20 === 0) world.burstSparks(new Vector3(-0.5, 0.8, -0.5), 40, 1300);
    }
    world.update(1 / 60, { ...state, fire01: 0, bedK: 293, airflow01: 0, bellows01: 0, boil01: 0 });
  });
});

describe('frame rate and pool sizing', () => {
  // Regression: half the quench steam was dropped, so a hard quench looked like a medium one.
  it('has room for the steam a full boil spawns', () => {
    const meanLifeS = (STEAM.minLifeS + STEAM.maxLifeS) / 2;
    expect(STEAM.perSecond * meanLifeS).toBeLessThanOrEqual(STEAM.capacity);
  });

  // Regression: the hearth light settled five times faster at 144 Hz than at 30 FPS.
  it('lets the hearth light respond at the same speed at any frame rate', () => {
    const powerAfterQuarterSecond = (fps: number) => {
      const lights = createFireLights(new Object3D());
      const frames = fps / 4;
      let power = 0;
      for (let i = 1; i <= frames; i++) power = lights.update(1 / fps, i / fps, 1, 1500, 0.7).power;
      return power;
    };
    expect(powerAfterQuarterSecond(144) / powerAfterQuarterSecond(32)).toBeCloseTo(1, 2);
  });
});

it('inspects the player mesh without changing its geometry or its next placement', () => {
  const scene = new Scene();
  const tongs = new Group();
  const patternTrim = world.patternTrim.clone();
  const store = createWorkpieceStore();
  const rig = createBilletRig({ ...world, scene, tongs, patternTrim }, store);
  const camera = new PerspectiveCamera(70, 16 / 9, .05, 120);
  const snapshot = createSimCore().snapshot();
  snapshot.surfaceK.fill(1300);
  snapshot.coreK.fill(1200);
  store.strike(snapshot, { atM: .24, rollRad: 0, energyJ: 75, hammer: 'face' });
  const cut = planCut(store.piece().shape, 'Bevel', .18, 1, .4);
  expect(cut.blocked).toBeUndefined();
  store.remove(cut.shape, cut.source, cut.slots);
  const metal = structuredClone(store.piece().shape);
  const mesh = rig.mesh;
  const exposed = mesh.geometry.getAttribute('aFresh').array.slice();
  expect(exposed.some(Boolean)).toBe(true);
  const vertices = mesh.geometry.getAttribute('position').array.slice();
  rig.place('held', camera, 0);
  expect(tongs.visible).toBe(true);
  expect(patternTrim.visible).toBe(false);
  for (const aspect of [16 / 9, 3 / 4]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    rig.place('held', camera, 0, true, -1.32);
    scene.updateMatrixWorld(true);
    expect(patternTrim.visible).toBe(true);
    expect(tongs.visible).toBe(false);
    for (const end of [0, forge.lengthM(store.piece().shape)]) {
      const p = mesh.localToWorld(new Vector3(end, 0, 0)).project(camera);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))).toBeLessThan(1);
    }
    const before = mesh.matrixWorld.clone();
    rig.place('held', camera, 0, true, .45);
    scene.updateMatrixWorld(true);
    expect(mesh.matrixWorld.equals(before)).toBe(false);
  }
  expect(mesh.geometry.getAttribute('position').array).toEqual(vertices);
  rig.place('anvil', camera, Math.PI / 2, true);
  scene.updateMatrixWorld(true);
  expect(patternTrim.visible).toBe(true);
  expect(tongs.visible).toBe(false);
  expect(new Box3().setFromObject(patternTrim).min.y).toBeCloseTo(WORLD.anvilFaceHeightM, 4);
  rig.place('anvil', camera, 0, true, null, false);
  scene.updateMatrixWorld(true);
  expect(patternTrim.visible).toBe(false);
  expect(tongs.visible).toBe(false);
  expect(new Box3().setFromObject(mesh).min.y).toBeCloseTo(WORLD.anvilFaceHeightM, 4);
  rig.place('tub', camera, 0, true);
  rig.place('rack', camera, 0, true);
  expect(store.piece().shape).toEqual(metal);
  expect(mesh.geometry.getAttribute('position').array).toEqual(vertices);
  expect(mesh.geometry.getAttribute('aFresh').array).toEqual(exposed);
  expect(mesh.getWorldScale(new Vector3()).x).toBeCloseTo(1);
  expect(patternTrim.visible).toBe(true);
  store.fresh();
  expect(patternTrim.visible).toBe(false);
});

it('a finished piece on its grip: the hammer lands on the bar as drawn, not inside it (M1 review #5)', () => {
  const scene = new Scene();
  const patternTrim = world.patternTrim.clone();
  const store = createWorkpieceStore();
  const rig = createBilletRig({ ...world, scene, tongs: new Group(), patternTrim }, store);
  const camera = new PerspectiveCamera(70, 16 / 9, .05, 120);
  const { shape, grip } = store.piece();
  const origin = new Vector3(...world.anvil.origin);
  for (const [roll, pose] of [[0, ANVIL_HOME], [Math.PI / 4, { ...ANVIL_HOME, z: .02 }]] as const) {
    const contact = solveContact(shape, grip, pose, roll, world.anvil);
    const aimM = .26;
    // Unfinished: drawn exactly at the solver's rest.
    rig.place('anvil', camera, roll, false, null, true, { anvil: { pose, heldY: contact.heldY } });
    expect(rig.anvilLiftM()).toBe(0);
    // Finished with the grip shown: raised onto the grip, and the rig says by how much.
    rig.place('anvil', camera, roll, true, null, true, { anvil: { pose, heldY: contact.heldY } });
    scene.updateMatrixWorld(true);
    expect(rig.anvilLiftM()).toBeGreaterThan(.003);
    expect(new Box3().setFromObject(patternTrim).min.y).toBeCloseTo(origin.y, 4);
    // The drawn top of the bar at the aim, and where the controller puts the hammer.
    const drawn = rig.surfacePoint(aimM, roll, new Vector3()).sub(origin);
    const { lateral } = rig.extent(rig.stationAt(aimM), roll);
    const hammer = pointOnBar(shape, grip, pose, roll, contact.heldY + rig.anvilLiftM(), aimM, lateral, 1)!;
    expect(hammer.y).toBeCloseTo(drawn.y, 4);
    expect(hammer.x).toBeCloseTo(drawn.x, 4);
    expect(hammer.z).toBeCloseTo(drawn.z, 4);
  }
  // Off the anvil, nothing is raised.
  rig.place('rack', camera, 0, true);
  expect(rig.anvilLiftM()).toBe(0);
});

it('moves the reflection with the hot zone and clears it when the bar leaves', () => {
  const camera = new PerspectiveCamera();
  const reflections: number[][] = [];
  const rig = createBilletRig({
    ...world,
    scene: new Scene(),
    tongs: new Group(),
    reflectBar: (...values) => reflections.push(values),
  }, createWorkpieceStore());
  const snapshot = createSimCore().snapshot();
  rig.place('anvil', camera, 0);
  rig.showHeat(snapshot);
  expect(reflections.at(-1)).toEqual([0, 0, 0]);

  snapshot.surfaceK.fill(1350, snapshot.surfaceK.length / 2);
  rig.showHeat(snapshot);
  const half = reflections.at(-1)!;
  expect(half[0]).toBeCloseTo(STOCK.lengthM * .75);
  expect(half[2]).toBeGreaterThan(0);

  snapshot.surfaceK.fill(1350);
  rig.showHeat(snapshot);
  const full = reflections.at(-1)!;
  expect(full[0]).toBeCloseTo(STOCK.lengthM * .5);
  expect(full[1]).toBeCloseTo(half[1] * 2);
  rig.place('held', camera, 0);
  rig.showHeat(snapshot);
  expect(reflections.at(-1)).toEqual([0, 0, 0]);
});
