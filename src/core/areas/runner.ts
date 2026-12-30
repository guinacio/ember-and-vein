/**
 * The player's hands in a Journey: what the reticle rests on, the work that has begun, and the thing being carried. Both
 * places run it, so that a door, a pick or a woodpile works the same in the yard and in the mine (`area.ts`).
 */
import * as THREE from 'three';
import type { Item, ItemId } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import { joined } from '../../game/lessons';
import type { Input } from '../input';
import { alongSight } from '../targeting';
import type { Activity, ActivityHud, Area, AreaFrame, Fixture } from './area';

/** Where an item is held before the camera, and how it is turned. */
const HELD_AT = new THREE.Vector3(0.22, -0.28, -0.55);
const HELD_TURN = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0.5, 0));

export interface RunnerOptions {
  areas: readonly Area[];
  input: Pick<Input, 'pressed'>;
  camera: THREE.PerspectiveCamera;
  scenes: Readonly<Record<PlaceId, THREE.Scene>>;
  inHands(): Readonly<Item> | null;
  /** The tongs hold the live bar: no other work can begin. */
  tongsFull(): boolean;
  look(item: Readonly<Item>): THREE.Object3D;
  say(text: string): void;
}

export interface Runner {
  /** Some work has the hands, and nothing else may act. */
  work(): Activity | null;
  /** The player may not walk now. */
  rooted(): boolean;
  begin(activity: Activity): boolean;
  end(): void;
  /** Focus was lost. */
  release(): void;
  /** Leaves the place: work ends, and a tool in the hands is no longer at anything. */
  leave(): void;
  /**
   * The first half of a frame. `taken`: `E` does something at the place's own station under the reticle, which is nearer
   * than any fixture (`aimM`), so it is not for us. Gives whether `E` was used.
   */
  step(frame: AreaFrame, place: PlaceId, taken: boolean): boolean;
  /** After the camera moved: finds what the reticle rests on and poses what the hands hold. */
  pose(frame: AreaFrame, place: PlaceId): void;
  /** How far off the thing under the reticle is (m); infinite when there is none. Nearer things of the place win. */
  aimM(): number;
  /** The fixture under the reticle, for tooling. */
  aimed(): Fixture | null;
  /** Null: nothing to show, so the place shows its own. */
  hud(place: PlaceId, taken: boolean): ActivityHud | null;
}

export function createRunner({ areas, input, camera, scenes, inHands, tongsFull, look, say }: RunnerOptions): Runner {
  let work: Activity | null = null;
  /** The tool in the hands, working while the player walks. */
  let tool: Activity | null = null;
  /** What was in the hands when the tool was found. */
  let toolFor: ItemId | null = null;
  let aimed: { fixture: Fixture; distanceM: number } | null = null;
  /** What the thing under the reticle says of itself, when `E` does nothing with it. */
  let aside: string | null = null;
  let held: THREE.Object3D | null = null;
  const raycaster = new THREE.Raycaster();
  const centre = new THREE.Vector2();

  const setTool = (next: Activity | null) => {
    if (next === tool) return;
    tool?.end();
    tool = next;
    tool?.begin();
  };
  const elsewhere = (place: PlaceId) => {
    for (const area of areas) {
      const does = area.elsewhere?.(place);
      if (does && does.prompt() !== null) return does;
    }
    return null;
  };
  const findTool = (place: PlaceId) => {
    const item = inHands();
    toolFor = item?.id ?? null;
    for (const area of areas) {
      const activity = area.inHand?.(item, place);
      if (activity) return setTool(activity);
    }
    setTool(null);
  };
  const aim = (place: PlaceId) => {
    raycaster.setFromCamera(centre, camera);
    aimed = aside = null;
    let asideM = Infinity;
    for (const area of areas) for (const fixture of area.fixtures()) {
      if (fixture.place !== place) continue;
      raycaster.far = Math.min(alongSight(raycaster.ray.direction, fixture.reachM), aimed?.distanceM ?? Infinity);
      fixture.object.updateWorldMatrix(true, true);
      const hit = raycaster.intersectObject(fixture.object, true)[0];
      if (!hit) continue;
      if (fixture.prompt() !== null) aimed = { fixture, distanceM: hit.distance };
      else if (hit.distance < asideM) [aside, asideM] = [fixture.aside?.() ?? null, hit.distance];
    }
    if (aimed && walled(place, aimed.distanceM)) aimed = null;
    if (aimed || (aside !== null && walled(place, asideM))) aside = null;
  };
  /** Something solid stands nearer than this under the reticle. */
  const walled = (place: PlaceId, withinM: number): boolean => {
    raycaster.far = withinM;
    return areas.some((area) => {
      const solid = area.solid?.(place);
      solid?.updateWorldMatrix(true, true);
      return !!solid && raycaster.intersectObject(solid, true).length > 0;
    });
  };
  /** Out of the hands. Whoever has it now may already have put it in a group of their own. */
  const letGo = () => {
    if (held && (held.parent === scenes.smithy || held.parent === scenes.mine)) held.removeFromParent();
    held = null;
  };
  /** What the hands hold, before the camera, unless the work poses it. */
  const hold = (place: PlaceId) => {
    const item = inHands();
    const next = item ? look(item) : null;
    if (next !== held) letGo();
    held = next;
    if (!held || (work ?? tool)?.posesHands) return;
    if (held.parent !== scenes[place]) scenes[place].add(held);
    held.visible = true;
    held.position.copy(HELD_AT).applyMatrix4(camera.matrixWorld);
    held.quaternion.copy(camera.quaternion).multiply(HELD_TURN);
  };

  return {
    work: () => work,
    rooted: () => (work ? work.view !== null || work.rooted() : tool?.rooted() ?? false),
    begin(activity) {
      const why = work ? 'You are in the middle of something.' : tongsFull() && !activity.oneHanded ? 'Put the bar down first.' : null;
      if (why) {
        say(why);
        return false;
      }
      setTool(null);
      work = activity;
      work.begin();
      return true;
    },
    end() {
      const was = work;
      work = null;
      was?.end();
    },
    release() {
      (work ?? tool)?.release();
    },
    leave() {
      const was = work;
      work = null;
      was?.end();
      setTool(null);
      aimed = aside = null;
      letGo();
    },
    step(frame, place, taken) {
      if (!frame.active) return false;
      if (work) {
        work.step(frame);
        return true;
      }
      let used = false;
      if (input.pressed('KeyE')) {
        // Asked again now: what the last frame saw may be gone.
        const does = taken ? null : aimed ? (aimed.fixture.prompt() !== null ? aimed.fixture : null) : elsewhere(place);
        does?.use();
        used = does !== null;
      }
      if (work) return true;
      findTool(place);
      tool?.step(frame);
      return used;
    },
    pose(frame, place) {
      camera.updateMatrixWorld();
      if (work) aimed = aside = null;
      else aim(place);
      // It left the hands since the tool worked: nobody may pose it there again.
      if (tool && (inHands()?.id ?? null) !== toolFor) findTool(place);
      hold(place);
      (work ?? tool)?.pose(frame);
    },
    aimM: () => aimed?.distanceM ?? Infinity,
    aimed: () => aimed?.fixture ?? null,
    hud(place, taken) {
      if (work) return work.hud();
      const own = tool?.hud() ?? null;
      const here = taken || !aimed ? null : aimed.fixture.prompt();
      const down = taken || aimed ? null : elsewhere(place)?.prompt() ?? null;
      if (!own && here === null && down === null) return null;
      return {
        // What the tool does to what it points at comes before what else the hands could do.
        prompt: joined(aside, here, own?.prompt, down),
        reticle: aimed && !taken ? 'active' : own?.reticle ?? 'idle',
        charge01: own?.charge01 ?? null,
      };
    },
  };
}
