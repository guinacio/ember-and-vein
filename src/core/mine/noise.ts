/** Each thing the rock says, as a sound from where it happened, and the sounds that go on by themselves (docs/02 §8). */
import type { RockEvent, RockSnapshot, Vec3 } from '../../contracts/rock';
import { BODY } from '../../contracts/place';
import { SITE } from '../../contracts/site';
import * as voices from '../../audio/mine';
import { groundLook } from '../../render/rock';
import type { AreaFrame, AreaHost } from '../areas/area';
import { bodyIn } from './breath';
import type { Stroke } from './hands';

/** An edge rounder than this (m) sounds dull. */
const BLUNT_M = 0.0025;
const PRY_EVERY_S = 0.22;
const STRIDE_M = 0.72;

export function createNoise(host: AreaHost) {
  const { player, rock } = host;
  let sound: voices.MineSound | null = null;
  let priedAtS = 0, timeS = 0;
  let acrossM = 3, measuredAtS = -1;
  const last = { x: player.x, z: player.z, walkedM: 0 };
  let dripAtS = 3;

  /** The sound's place for the ear: which side, and how far. */
  const from = ([x, y, z]: Vec3): voices.From => {
    const [dx, dy, dz] = [x - player.x, y - player.y - 1.6, z - player.z];
    const awayM = Math.hypot(dx, dy, dz);
    return { pan: awayM < 0.3 ? 0 : (dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / awayM, awayM };
  };
  const play = (voice: voices.Voice, at?: Vec3) => sound?.play(voice, at && from(at));

  /** How far the space reaches round the player (m), on average over four ways. */
  const measure = () => {
    const walk = host.walk();
    let sum = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      let far = 0.5;
      while (far < 5 && !walk.blocked(player.x + dx * far, player.z + dz * far, player.y, BODY.crouchedM)) far += 0.5;
      sum += far;
    }
    return sum / 2;
  };

  return {
    hear(event: RockEvent, stroke: Stroke | null, power01: number) {
      if (!sound) return;
      switch (event.type) {
        case 'chipped': {
          const chippedKg = Object.values(event.kg).reduce((a, b) => a + b, 0);
          return play(voices.blowVoice({ hard01: groundLook(stroke?.hit.layer ?? '').hard01, power01, bounced: event.bounced, chippedKg }), event.at);
        }
        case 'drilled': {
          const item = stroke && host.items.get(stroke.item);
          const radiusM = (item && host.tools.edgeOf(item)?.radiusM) ?? 0;
          return play(voices.drillVoice(event.noteHz, power01, radiusM / BLUNT_M, event.jammed, event.dust01), event.at);
        }
        case 'wedged': return play(voices.wedgeVoice(event.noteHz, event.load01, event.stuck), rock.near().holes.find((hole) => hole.id === event.hole)?.at);
        case 'split': return play(voices.splitVoice(event.clean), event.at);
        case 'freed': return play(voices.freedVoice(event.massKg), event.at);
        case 'landed': return play(voices.landedVoice(event.massKg, event.speedMps), event.at);
        case 'heard': return play(voices.tapVoice(event), event.at);
        case 'roof': return play(voices.roofVoice(event.level), event.at);
        case 'fell': return play(voices.fallVoice(event.massKg), event.at);
        case 'propCreaks': return play(voices.creakVoice(event.load01), rock.near().props.find((prop) => prop.id === event.id)?.at);
        case 'propBroke': return play(voices.propBreaksVoice());
        case 'pried':
          if (timeS - priedAtS < PRY_EVERY_S) return;
          priedAtS = timeS;
          return play(voices.pryVoice(event.moved01), event.at);
        case 'taken': return play(voices.setDownVoice(Object.values(event.kg).reduce((a, b) => a + b, 0) / 3));
      }
    },
    update(frame: AreaFrame, { missed01, fires, gutter01 }: { missed01: number; fires: RockSnapshot['fires']; gutter01: number }) {
      timeS = frame.timeS;
      if (!sound) {
        const stage = host.audio();
        if (!stage) return;
        sound = voices.createMineSound(stage);
      }
      const inMine = host.place() === 'mine' || player.x > SITE.adit.line[0][0];
      if (missed01 > 0) play(voices.missVoice(missed01));
      const near = rock.near();
      if (inMine && timeS - measuredAtS > 0.6) {
        measuredAtS = timeS;
        acrossM = measure();
      }
      const stepped = Math.hypot(player.x - last.x, player.z - last.z);
      last.walkedM += stepped < 1 ? stepped : 0;
      Object.assign(last, { x: player.x, z: player.z });
      const { bog } = SITE;
      const onBog = player.x > bog.minX && player.x < bog.maxX && player.z > bog.minZ && player.z < bog.maxZ;
      if (last.walkedM > STRIDE_M) {
        last.walkedM = 0;
        if (inMine || onBog) play(voices.stepVoice(onBog));
      }
      if (frame.active && inMine && timeS > dripAtS) {
        dripAtS = timeS + 1.5 + 6 * Math.random() / Math.max(1, near.drips.length / 2);
        const drip = near.drips[Math.floor(Math.random() * near.drips.length)];
        if (drip) play(voices.dripVoice(Math.random()), drip);
      }
      const { breath01 } = bodyIn(near.air.oxygen, near.air.smoke01);
      const nearest = fires.reduce((most, { at, heat01 }) => Math.max(most, heat01 / (1 + 0.3 * from(at).awayM)), 0);
      const quiet = !frame.active;
      sound.set({
        inMine: inMine && !quiet, acrossM, draughtMps: Math.hypot(...near.air.draught), fire01: quiet ? 0 : nearest,
        breath01: quiet ? 0 : breath01, gutter01: quiet ? 0 : gutter01, timeS,
      });
    },
  };
}
