/**
 * Getting and shaping what is built with (docs/05 §2 and §4): digging in the stream's bank, felling at the wood's edge,
 * sawing on the trestles, mixing mortar, and standing timber under a roof in the mine.
 */
import * as THREE from 'three';
import { CARRY, type Item, type NewItem, type TimberItem } from '../../contracts/item';
import type { PropSpec } from '../../contracts/rock';
import { STUFF, WOODS } from '../../contracts/stuff';
import { YARD_SPOTS, type ActSound, type Need } from '../../game/building/builds';
import { gather, lacking, needWords } from '../../game/building/site';
import { log, LOGS_PER_TREE, saw, type Cut } from '../../game/building/timber';
import { DIGS, TREES, type DigStuff, type TreeWood } from '../../world/yard';
import type { Activity, AreaHost, Fixture } from '../areas/area';
import type { Barrow } from './barrow';
import { unseenBox } from './carry';
import { strokes } from './strokes';
import { REACH_M, type Supply } from './supply';

/** Felled so far, by wood. */
export type Felled = Record<TreeWood, number>;
export interface WorksState {
  felled: Felled;
  /** Props set so far: each has a number of its own. */
  props: number;
}
export interface WorksPorts {
  supply: Supply;
  state: WorksState;
  barrow(): Barrow | null;
  sound(what: ActSound): void;
  /** Trees have gone. */
  changed(): void;
}

const at = (x: number, z: number) => ({ place: 'smithy' as const, x, z });
const boxAt = (x: number, y: number, z: number, w: number, h: number, d: number) =>
  unseenBox(new THREE.Box3(new THREE.Vector3(x - w / 2, y, z - d / 2), new THREE.Vector3(x + w / 2, y + h, z + d / 2)));
/** Hours of the day that felling and bucking a tree take, once it has been done by hand. */
const FELL_H = 2;
const CUT_ORDER: readonly Cut[] = ['post', 'plank', 'beam', 'billet'];
const CUT_NAMES: Readonly<Record<Cut, string>> = { post: 'a post', plank: 'three planks', beam: 'a beam', billet: 'six billets' };
const MORTAR: readonly Need[] = [{ stuff: 'quicklime', kg: 5 }, { stuff: 'sand', kg: 15 }];
/** Two of water to five of burnt lime stay in it. */
const MORTAR_KG = 22;

export function createWorks(host: AreaHost, { supply, state, barrow, sound, changed }: WorksPorts) {
  const { items } = host;
  const layer = new THREE.Group();
  host.scenes.smithy.add(layer);
  const put = (object: THREE.Object3D) => {
    layer.add(object);
    return object;
  };

  // ---- clay, sand and fieldstone
  const dig = (stuff: DigStuff): Fixture => {
    const spot = DIGS[stuff], name = STUFF[stuff]!.name.toLowerCase();
    const armful = (): NewItem => ({ kind: 'heap', stuff, massKg: CARRY.basketKg, where: { at: 'hands' } });
    const work = (): Activity => {
      let left = 3;
      return strokes(host, {
        id: 'dig-bank', act: () => (stuff === 'fieldstone' ? 'pick stones out of the bed' : `dig the ${name} loose`),
        land() {
          sound(stuff === 'fieldstone' ? 'stone' : 'dig');
          if (--left > 0) return true;
          left = 3;
          // Into the barrow while it stands by and has room, and at last into the hands.
          const cart = barrow(), load = items.all().filter((item) => item.where.at === 'barrow');
          const near = cart && Math.hypot(cart.at.x - spot.x, cart.at.z - spot.z) < REACH_M;
          const inBarrow = near ? items.add({ ...armful(), where: { at: 'barrow' } }, 'yard') : null;
          if (inBarrow?.ok) {
            const same = load.find((item) => item.kind === 'heap' && item.stuff === stuff);
            if (same) items.merge(inBarrow.id, same.id);
            return true;
          }
          const got = items.add(armful(), 'yard');
          if (!got.ok) host.say(got.why);
          return false;
        },
      });
    };
    return {
      id: `dig:${stuff}`, place: 'smithy', object: put(boxAt(spot.x, -0.15, spot.z, 1.2, 0.4, 0.75)),
      prompt: () => (items.inHands() || host.forge.live()?.location === 'held' ? null : `E — ${stuff === 'fieldstone' ? 'gather fieldstone' : `dig ${name}`}`),
      use: () => void host.begin(work()),
    };
  };

  // ---- trees
  const fell = (wood: TreeWood): Fixture => {
    const row = TREES[wood], name = WOODS[wood]!.name.toLowerCase();
    const standing = () => row[state.felled[wood] % row.length]!;
    const object = put(boxAt(row[0][0], 0, row[0][1], 0.55, 2.2, 0.55));
    const here = () => at(host.player.x, host.player.z);
    const done = () => {
      state.felled[wood]++;
      // Bucked, and laid on the near bank.
      supply.layDown(Array.from({ length: LOGS_PER_TREE }, () => ({ kind: 'timber', ...log(wood), where: { at: 'hands' } }) as NewItem), { ...at(row[0][0], 12.9 - Number(wood === 'oak') * 0.2), yaw: 0 }, 'wood');
      changed();
    };
    const work = (): Activity => {
      let stroke = 0;
      const first = Object.values(state.felled).every((count) => count === 0);
      const acts = first ? ['cut the notch', 'cut the notch deeper', 'chop from behind', 'chop until it goes', 'trim the limbs', 'saw off a length', 'saw the rest into lengths'] : [`fell and buck it, about ${FELL_H} hours`];
      return strokes(host, {
        id: 'fell', act: () => acts[stroke]!,
        land() {
          sound(stroke < 5 ? 'axe' : 'saw');
          if (++stroke < acts.length) return true;
          if (!first) host.rest(FELL_H);
          done();
          host.say(`Six lengths of ${name} lie on the bank, green and heavy.`);
          return false;
        },
      });
    };
    return {
      id: `tree:${wood}`, place: 'smithy', object, reachM: 3,
      prompt() {
        const [x, z] = standing();
        object.position.set(x, object.position.y, z);
        if (host.forge.live()?.location === 'held') return null;
        return state.felled[wood] < row.length ? `E — fell a${/^[aeo]/.test(name) ? 'n' : ''} ${name}` : `E — fetch another ${name} from deeper in the wood`;
      },
      use() {
        const missing = ['axe', 'woodSaw'].find((tool) => !supply.has(here(), tool));
        if (missing) return host.say(missing === 'axe' ? 'That wants an axe.' : 'You need the wood saw to cut it to lengths.');
        host.begin(work());
      },
    };
  };

  // ---- the trestles
  let cut: Cut = 'post';
  const { trestles, trough } = YARD_SPOTS;
  const logNear = () => supply.near(at(trestles.x, trestles.z)).find((item): item is TimberItem => item.kind === 'timber' && item.form === 'log');
  const sawing = (first: TimberItem): Activity => {
    let on = first, stroke = 0;
    const lay = () => void items.move(on.id, { at: 'floor', place: 'smithy', pose: { x: trestles.x, y: 0.65, z: trestles.z, yaw: 0 } });
    lay();
    return strokes(host, {
      id: 'saw', act: () => `saw it into ${CUT_NAMES[cut]}`, more: () => 'Wheel — another cut',
      step() {
        const notches = Math.sign(host.input.wheelDelta());
        if (notches && stroke === 0) cut = CUT_ORDER[(CUT_ORDER.indexOf(cut) + notches + CUT_ORDER.length) % CUT_ORDER.length]!;
      },
      land() {
        sound('saw');
        if (++stroke < 4) return true;
        stroke = 0;
        const { pieces, offcutsKg } = saw(on, cut);
        items.remove(on.id, 'build');
        supply.layDown(pieces.map((one) => ({ kind: 'timber', ...one, where: { at: 'hands' } }) as NewItem), { ...at(trestles.x - 0.1, trestles.z - 0.95 - 0.42 * CUT_ORDER.indexOf(cut)) }, 'build');
        supply.layDown([{ kind: 'heap', stuff: 'cordwood', massKg: offcutsKg, where: { at: 'hands' } }], at(trestles.x - 1.7, trestles.z), 'build');
        const next = logNear();
        if (!next) return false;
        on = next;
        lay();
        return true;
      },
    });
  };
  const trestlesFixture: Fixture = {
    id: 'trestles', place: 'smithy', object: put(boxAt(trestles.x, 0.05, trestles.z, 1.5, 0.75, 0.8)),
    prompt: () => (host.forge.live()?.location === 'held' ? null : logNear() ? 'E — saw a log' : 'The trestles: bring a log to saw'),
    use() {
      const on = logNear();
      if (!on) return host.say('There is no log near the trestles.');
      if (!supply.has(at(trestles.x, trestles.z), 'woodSaw')) return host.say('You need the wood saw for that.');
      host.begin(sawing(on));
    },
  };

  // ---- mortar
  const mortarAt = at(trough.x, trough.z);
  const mixing = (): Activity => {
    let stroke = 0;
    const acts = ['slake the lime: it hisses and swells', 'turn in the sand', 'work it smooth'];
    return strokes(host, {
      id: 'mortar', act: () => acts[stroke]!,
      land() {
        sound(stroke === 0 ? 'earth' : 'mortar');
        if (++stroke < acts.length) return true;
        stroke = 0;
        const takes = gather(MORTAR, supply.near(mortarAt));
        if (!takes) return false;
        supply.take(takes);
        supply.layDown([{ kind: 'heap', stuff: 'mortar', massKg: MORTAR_KG, where: { at: 'hands' } }], at(trough.x, trough.z - 0.75), 'build');
        return lacking(MORTAR, supply.near(mortarAt)) === null;
      },
    });
  };
  const mix: Fixture = {
    id: 'trough', place: 'smithy', object: put(boxAt(trough.x, 0, trough.z, 0.95, 0.35, 0.5)),
    prompt: () => (host.forge.live()?.location === 'held' ? null : lacking(MORTAR, supply.near(mortarAt)) ? 'The mortar trough: burnt lime and three parts of sand' : 'E — mix mortar'),
    use() {
      const missing = lacking(MORTAR, supply.near(mortarAt));
      if (missing) return host.say(`You need ${needWords(missing)} by the trough.`);
      host.begin(mixing());
    },
  };

  // ---- timber under a roof
  const standing = (post: Readonly<Item> | null): post is TimberItem => post?.kind === 'timber' && post.form === 'post';
  let blows = 0, chargeS = 0;
  const HARD = 3;
  /** Height of the roof over a spot ahead that a post can reach, and its floor. */
  const under = (post: TimberItem) => {
    const { x, y, z, yaw } = host.player, walk = host.walk();
    const spot = { x: x - Math.sin(yaw) * 0.8, z: z - Math.cos(yaw) * 0.8 };
    const floorY = walk.floorAt(spot.x, spot.z, y);
    if (floorY === null || walk.blocked(spot.x, spot.z, floorY, 1)) return null;
    for (let h = 1.1; h <= post.lengthM + 0.15; h += 0.05) if (walk.blocked(spot.x, spot.z, floorY, h)) return { ...spot, y: floorY, heightM: h };
    return null;
  };
  /** The other post and the cap of a whole set, when they lie by. */
  const rest = (post: TimberItem): TimberItem[] | null => {
    const near = supply.near({ place: 'mine', x: host.player.x, z: host.player.z }).filter((item): item is TimberItem => item.kind === 'timber' && item.id !== post.id && item.wood === post.wood);
    const other = near.find((item) => item.form === 'post'), cap = near.find((item) => item.form === 'beam');
    return other && cap ? [other, cap] : null;
  };
  let holding: TimberItem | null = null;
  const prop: Activity = {
    id: 'prop', view: null, rooted: () => blows > 0,
    begin: () => void (blows = 0),
    end: () => void (blows = 0),
    release: () => void (chargeS = 0),
    step(frame) {
      const post = holding;
      if (!post) return;
      if (host.input.leftHeld()) {
        chargeS += frame.dtS;
        return;
      }
      const ready = host.input.leftReleased() && chargeS > 0.25;
      chargeS = 0;
      if (host.input.rightPressed()) blows = 0;
      if (!ready) return;
      const spot = under(post);
      if (!spot) return host.say('The roof is out of its reach here.', 'prop', 3);
      sound('mallet');
      if (++blows <= HARD) return;
      const whole = rest(post), parts = [post, ...(whole ?? [])];
      const spec: PropSpec = {
        id: ++state.props, at: [spot.x, spot.y, spot.z], yaw: host.player.yaw, kind: whole ? 'set' : 'prop', heightM: spot.heightM, widthM: whole ? 1.4 : 0,
        thicknessM: post.thicknessM, wood: post.wood, moisture01: post.moisture01, tight01: 1,
      };
      for (const part of parts) items.remove(part.id, 'build');
      host.rock.send({ type: 'setProp', prop: spec });
      blows = 0;
      host.caption('The timber rings tight.');
    },
    pose() {},
    hud() {
      const what = holding && rest(holding) ? 'the timber set' : 'the post';
      return {
        prompt: blows === 0 ? `Hold left mouse, let go — stand ${what} under the roof` : `Hold left mouse, let go — drive the wedge (${blows} of ${HARD})   ·   Right mouse — take it down`,
        reticle: holding && under(holding) ? 'active' : 'idle', charge01: chargeS > 0 ? Math.min(1, chargeS / 0.25) : null,
      };
    },
  };

  const fixtures: Fixture[] = [...(Object.keys(DIGS) as DigStuff[]).map(dig), ...(Object.keys(TREES) as TreeWood[]).map(fell), trestlesFixture, mix];
  return {
    fixtures,
    inHand(item: Readonly<Item> | null, place: string): Activity | null {
      holding = place === 'mine' && standing(item) ? item : null;
      return holding ? prop : null;
    },
  };
}
