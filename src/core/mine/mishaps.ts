/**
 * When it goes wrong (docs/03 §5.3 and §6): the roof comes down on the player, or the air runs out, and they wake at the
 * mouth the next morning. And nobody gets stuck: a ledge can be climbed, and who is shut in is told what to do.
 */
import type { Item, Where } from '../../contracts/item';
import type { PlaceId } from '../../contracts/place';
import type { Vec3 } from '../../contracts/rock';
import { SITE } from '../../contracts/site';
import type { ToolWear } from '../../contracts/tool';
import { untilMorning } from '../../game/journey/clock';
import type { Veil } from '../../world/mine';
import type { Activity, AreaFrame, AreaHost } from '../areas/area';
import { isKnown } from '../rockWalk';
import { bodyIn } from './breath';
import type { Eye } from './eye';
import type { Kit } from './kit';
import type { Black, MineState } from './state';
import { ledgeAhead, shutIn } from './ways';

/** Everything is black this long before the morning (s), and it takes this long to see again. */
const BLACK_S = 2.6;
const WAKING_S = 2.8;
const BENT: ToolWear = { dullM: 0, chipM: 0, bendRad: 0.12, mushroomM: 0 };
/** Pushing on without getting anywhere: words about climbing, then about being shut in (s). */
const PUSHED_S = 0.7, SHUT_IN_S = 2.5;

const FELL = 'Morning. Somebody pulled you out to the mouth. What you carried is under the rock.';

/** `tellRock`: it hears at once that the player is somewhere else. */
export function createMishaps(host: AreaHost, state: MineState, kit: Kit, eye: Eye, veil: Record<PlaceId, Veil>, tellRock: (at: Readonly<{ x: number; y: number; z: number }>) => void) {
  const { items, player, input } = host;
  /** Lying there. In a Journey opened in the black not yet, until the first frame. */
  let down = false;
  let blackS = 0, wakingS = 0;
  let pushedS = 0, checkedS = 0;
  const last = { x: 0, z: 0 };

  const lying: Activity = {
    id: 'lying', view: null, posesHands: false, rooted: () => true,
    begin() {}, end() {}, release() {}, step() {}, pose() {},
    hud: () => ({ prompt: null, reticle: 'hidden', charge01: null }),
  };

  /** The salvaged pick: the oldest one there is. It is never lost to a fall (docs/03 §5.3). */
  const pickOf = (list: readonly Readonly<Item>[]) => list.filter((item) => host.tools.miningTool(item) === 'pick').sort((a, b) => a.id - b.id)[0];

  /** What was carried lies under the rock, but for one pick, which stays in the hand. */
  const bury = ({ place, at: [x, , z] }: NonNullable<Black['under']>) => {
    const { hands, belt } = kit.now();
    const carried = [...(hands ? [hands] : []), ...belt, ...items.all().filter((item) => item.where.at === 'back')];
    const nearby = kit.now().floor.filter(({ where }) => where.at === 'floor' && where.place === place && Math.hypot(where.pose.x - x, where.pose.z - z) < 4);
    const kept = pickOf(carried) ?? pickOf(nearby);
    const y = host.walk().floorAt(x, z, player.y) ?? player.y;
    carried.filter((item) => item.id !== kept?.id && !(item.kind === 'thing' && item.thing === 'lamp')).forEach((item, i) => {
      const angle = i * 2.4;
      const where: Where = { at: 'floor', place, pose: { x: x + 0.22 * Math.cos(angle), y, z: z + 0.22 * Math.sin(angle), yaw: angle } };
      items.move(item.id, where);
      if (item.kind === 'piece') host.tools.wear(item.id, BENT);
    });
    if (kept) items.move(kept.id, { at: 'hands' });
  };

  const wake = ({ why, under }: Black) => {
    if (under) bury(under);
    const mouth = host.rock.hello()?.mouth;
    // They were carried out before the night: what comes down in it comes down on nobody.
    if (mouth) tellRock(mouth);
    host.rest(untilMorning(host.clock));
    if (mouth) host.go('smithy', { ...mouth, pitch: 0 });
    host.end();
    host.say(why, 'woke', 0);
    state.black = null;
    down = false;
    wakingS = WAKING_S;
  };
  const lieDown = () => {
    // Whatever has the hands lets go: nobody pushes a barrow in the black.
    host.end();
    host.begin(lying);
    down = true;
    blackS = 0;
  };
  const goBlack = (next: Black) => {
    if (state.black) return;
    state.black = next;
    lieDown();
  };

  const climb = () => {
    const ledge = ledgeAhead(host.walk(), player, player.yaw);
    if (!ledge) return;
    const from = { x: player.x, y: player.y, z: player.z };
    host.go(host.place(), { ...player, ...ledge });
    eye.climbed(from);
  };

  /** In the mine the way out is round the bend, or on past what the rock has told of. The bog lies open to the yard. */
  const isOut = (at: { x: number; y: number; z: number }) => at.x < SITE.bendX || !isKnown(host.rock.near().chunks, at);
  /** A person who cannot get out is told how; one who has nothing to dig with is fetched. */
  const advise = () => {
    const shut = shutIn(host.walk(), player, host.place() === 'mine' ? isOut : undefined);
    if (!shut) return;
    if (shut.climbs) return host.say('It can be climbed where the side is lowest. Space — climb.', 'shutIn', 25);
    if (/pick|bar|sledge/.test(kit.list())) return host.say('The sides are too high to climb. Cut one of them down into steps.', 'shutIn', 25);
    stranded = true;
    host.say('No way out, and nothing here to dig with. Space — sit down and wait for someone to come.', 'shutIn', 25);
  };
  let stranded = false;

  return {
    black: () => state.black !== null,
    /** The roof fell on the player, who may have fainted under it already. */
    fell(at: Vec3) {
      const next: Black = { why: FELL, under: { place: host.place(), at } };
      if (state.black && !state.black.under) state.black = next;
      else goBlack(next);
    },
    fainted() {
      host.happen({ type: 'fainted' });
      goBlack({ why: 'Morning, at the mouth. The air in there was gone long before you were.', under: null });
    },
    /** While the player walks. */
    keys({ dtS }: AreaFrame) {
      const pushes = input.held('KeyW') || input.held('KeyA') || input.held('KeyS') || input.held('KeyD');
      const moved = Math.hypot(player.x - last.x, player.z - last.z);
      Object.assign(last, { x: player.x, z: player.z });
      if (moved > dtS * 0.4) {
        pushedS = Math.max(0, pushedS - dtS * 2);
        if (pushedS === 0) stranded = false;
      } else if (pushes) pushedS += dtS;
      checkedS -= dtS;
      if (pushedS > PUSHED_S && input.held('KeyW') && checkedS < 0 && ledgeAhead(host.walk(), player, player.yaw)) {
        checkedS = 1;
        host.say('Space — climb up', 'climb', 40);
      } else if (pushedS > SHUT_IN_S && checkedS < 0) {
        checkedS = 4;
        advise();
      }
      if (!input.pressed('Space')) return;
      // Who was just told to sit down has nothing to climb that leads out.
      if (!stranded) return climb();
      stranded = false;
      goBlack({ why: 'Someone from the village heard you, and let down a rope. It is morning.', under: null });
    },
    update({ dtS, active }: AreaFrame, air: { oxygen: number; smoke01: number }) {
      if (active && state.black) {
        if (!down) lieDown();
        if ((blackS += dtS) > BLACK_S) wake(state.black);
      }
      if (active) wakingS = Math.max(0, wakingS - dtS);
      const { edges01 } = bodyIn(air.oxygen, air.smoke01);
      const black01 = state.black ? 1 : (wakingS / WAKING_S) ** 1.5;
      for (const place of ['smithy', 'mine'] as const) veil[place].set(place === host.place() ? black01 : 0, place === host.place() ? edges01 * 0.9 : 0);
    },
  };
}
export type Mishaps = ReturnType<typeof createMishaps>;
