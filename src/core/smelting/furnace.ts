/** Working the bloomery (docs/04 §4.1): bellows, charging, tapping, and breaking it open. */
import * as THREE from 'three';
import type { SmeltUnit } from '../../contracts/building';
import type { HeapItem } from '../../contracts/item';
import { STUFF } from '../../contracts/stuff';
import { restingBellows, stepBellows } from '../../game/bellows';
import { breaksOpen, newShaft, SHAFT, takesScoop } from '../../smelt/shaft';
import { shaftSigns } from '../../smelt/signs';
import { FURNACE, furnaceView } from '../../world/smelting/units';
import { createSlagRun } from '../../world/smelting/hands';
import { glow } from '../../world/smelting/parts';
import type { Activity, Fixture } from '../areas/area';
import { at } from './bench';
import { spotOf, type Offer, type Work, type Yard } from './yard';

/** A scoop of each (kg). One of charcoal to one of ore is 1.3 parts; an extra one now and then makes it rich. */
export const SCOOP_KG = { charcoal: 2, ore: 1.5, limestone: 1.5 } as const;
/** Holding the pick to the breast wall this long pulls it out (s). */
const BREAK_S = 1.2;
/** A run of slag stays bright this long (s). */
const RUN_S = 9;
/** Cooler than this (K), what comes out of the hearth neither glows nor sparks. */
const GLOWS_K = 1000;

export function furnaceWork({ host, bench, core, air, press, sound }: Yard, unit: SmeltUnit, view: ReturnType<typeof furnaceView>): Work {
  const { input, items } = host;
  const NEW = newShaft();
  const now = () => core.state()?.shafts[unit.id] ?? NEW;
  const isOre = (heap: Readonly<HeapItem>) => heap.ore !== undefined;
  // Nobody is at the bellows after a load, whatever the saved fire was blown with: the first frame says so.
  let bellows = restingBellows, sentFlow = NaN, breaking = 0, working = false, gurgled = false;
  const mouth = spotOf(unit, FURNACE.run), throat = spotOf(unit, FURNACE.throat);
  const run = createSlagRun(view.group, FURNACE.run);
  let runAge = Infinity, runK = 0;

  const scoop = (what: 'charcoal' | 'ore' | 'limestone') => {
    if (!takesScoop(now())) return host.say('It is full to the throat. Let it sink.', 'full', 4);
    const heap = bench.heaps(unit, what === 'ore' ? isOre : bench.of(what))[0];
    if (!heap) return host.say(`There is no ${what} beside the furnace.`, `no ${what}`, 4);
    core.send({ type: 'charge', unit: unit.id, ...bench.takeFrom(heap, SCOOP_KG[what]) });
    sound()?.scoop(what !== 'charcoal');
  };
  const eye = at(unit, 0.35, 1.55, 2), aim = at(unit, 0.12, 0.8, 0);
  const work: Activity = {
    id: 'furnace', posesHands: false,
    view: { position: new THREE.Vector3(eye.x, eye.y, eye.z), target: new THREE.Vector3(aim.x, aim.y, aim.z) },
    rooted: () => true,
    begin: () => void (working = true),
    end() {
      working = false;
      breaking = 0;
    },
    release: () => void (breaking = 0),
    step({ dtS }) {
      const shaft = now();
      if (input.pressed('KeyE')) return host.end();
      bellows = stepBellows(bellows, input.leftHeld() || input.leftPressed(), dtS);
      if (input.rightPressed()) scoop('charcoal');
      if (input.pressed('KeyR')) scoop('ore');
      if (input.pressed('KeyT')) scoop('limestone');
      if (input.pressed('KeyF')) {
        if (shaft.lit) core.send({ type: 'tap', unit: unit.id });
        else if (shaft.cells.coal[0]! > 0.5) core.send({ type: 'lightShaft', unit: unit.id });
        else host.say(breaksOpen(shaft) ? 'No charcoal lies at the tuyere, and no fire will take. Break it open and charge it again.' : 'There is nothing in it to light. Charcoal first.');
      }
      breaking = input.held('KeyG') && breaksOpen(shaft) ? breaking + dtS : 0;
      if (breaking < BREAK_S) return;
      breaking = 0;
      core.send({ type: 'breakOpen', unit: unit.id });
      host.end();
    },
    pose() {},
    hud() {
      const shaft = now();
      const keys = [
        'LMB bellows', 'RMB charcoal', 'R ore', bench.kg(unit, 'limestone') > 0 ? 'T limestone' : null, shaft.lit ? 'F tap the slag' : 'F light it',
        breaksOpen(shaft) ? 'hold G break it open' : null, 'E step back',
      ];
      return { prompt: [shaftSigns(shaft).words, ...keys].filter(Boolean).join('   ·   '), reticle: 'hidden', charge01: breaking > 0 ? breaking / BREAK_S : null };
    },
  };
  /** Each stuff has its place on the furnace's left; the bellows stand on its right. */
  const beside = (heap: Readonly<HeapItem>) => (heap.ore ? at(unit, -0.95, 0, 1.25) : heap.stuff === 'charcoal' ? at(unit, -1.25, 0, 0.25) : heap.stuff === 'clay' ? at(unit, 1.2, 0, 1.1) : at(unit, -1.75, 0, 1));

  const mending = (): Offer | null => {
    if (now().breast === 'closed') return null;
    if (bench.kg(unit, 'clay') < SHAFT.mendClayKg) return { words: 'The breast is open. It wants clay beside it to wall it up' };
    return {
      words: 'E — wall up the breast with clay',
      act() {
        bench.take(unit, 'clay', SHAFT.mendClayKg);
        core.send({ type: 'mendShaft', unit: unit.id });
        sound()?.pat();
      },
    };
  };
  const fixture: Fixture = {
    id: `smelt:${unit.id}`, place: unit.place, object: view.target,
    prompt() {
      const item = items.inHands();
      if (item) return item.kind === 'heap' ? `E — set the ${STUFF[item.stuff]!.name.toLowerCase()} down by the furnace` : null;
      return mending()?.words ?? `${shaftSigns(now()).words}   ·   E — work the furnace`;
    },
    use() {
      const item = items.inHands();
      if (item?.kind === 'heap') return bench.setBeside(unit, item, beside(item));
      if (now().breast === 'closed') return void host.begin(work);
      press(mending);
    },
  };

  return {
    fixtures: [fixture],
    heard(event) {
      if (event.type === 'shaftCracked') {
        sound()?.split(0.8);
        host.caption('The clay splits with a crack');
        host.say('The clay was still wet, and the blast has split it. It will lose heat until it is mended.');
      }
      if (event.type === 'tapped') {
        if (event.massKg < 0.3) {
          sound()?.hiss();
          return host.say(event.stiff === 'cold' ? 'It will not run: thick as dough, and dull.' : 'Only fire comes out. There is no slag to speak of.', 'tap', 3);
        }
        sound()?.run(event.stiff !== null);
        runAge = 0;
        runK = event.tempK;
        air.sparks(mouth.x, mouth.y + 0.1, mouth.z, 24, event.tempK, 0.8);
        if (event.stiff) host.say(event.stiff === 'cold' ? 'It creeps out thick and dull. The hearth is too cold for it.' : 'It is bright, and creeps out thick and pale. There is too much lime in it.', 'tap', 6);
        bench.put(unit.place, at(unit, -0.35, 0, 1), 'slag', event.massKg);
      }
      if (event.type === 'brokenOpen') {
        const { bloom, smelt, ore, burn, tapped } = event;
        const hearthK = bloom?.tempK ?? now().tempK[0]!, glows = hearthK > GLOWS_K;
        sound()?.split(1);
        if (glows) air.sparks(mouth.x, mouth.y + 0.25, mouth.z, 60, hearthK, 1.6);
        bench.put(unit.place, at(unit, -0.35, 0, 1), 'slag', event.slagKg);
        bench.put(unit.place, at(unit, -1.25, 0, 0.25), 'charcoal', event.charcoalKg);
        bench.put(unit.place, at(unit, -1.75, 0, 1), 'limestone', event.limestoneKg);
        if (!ore) return host.say('No ore had gone in. It is empty again, and wants its breast walled up.');
        host.happen({ type: 'smelted', smelt, ore, bloomKg: bloom?.massKg ?? 0, burn, tapped });
        if (!bloom) return host.say('Nothing in there holds together. It is all cinder.');
        const lump = { kind: 'bloom', ...bloom, atH: host.clock.atH, origin: { ore, smelt } } as const;
        if (!items.add({ ...lump, where: { at: 'hands' } }, 'furnace').ok) {
          items.add({ ...lump, where: { at: 'floor', place: unit.place, pose: { ...at(unit, 0.3, 0, 0.95), yaw: 0 } } }, 'furnace');
        }
        const poor = burn === 'castLumps' ? 'The bloom is small, and hard shining lumps lie in the slag: iron that ran, and is lost.' : burn === 'cold' ? 'A ragged thing, half of it cinder.' : null;
        host.say(glows ? poor ?? 'It comes out glowing in the tongs. To the stump, while it is hot.'
          : `${poor ?? 'It holds together.'} It is black and cold, and must be heated through again before it is struck.`);
      }
    },
    update({ dtS, active }) {
      const shaft = now(), signs = shaftSigns(shaft), { player } = host;
      if (active && !working) bellows = stepBellows(bellows, false, dtS);
      if (Math.abs(bellows.flow01 - sentFlow) > 0.01 || (bellows.flow01 === 0 && sentFlow !== 0)) {
        sentFlow = bellows.flow01;
        core.send({ type: 'blow', unit: unit.id, flow01: sentFlow });
      }
      const throatK = shaft.lit ? shaft.tempK[SHAFT.cells - 1]! : 293;
      view.update({
        wet01: signs.wet01, cracked01: shaft.cracked01, open: shaft.breast === 'open', eyeK: signs.eyeK, throatK, stack01: signs.stack01,
        bellows01: bellows.position01, hearthK: shaft.tempK[0]!,
      }, dtS);
      if (runAge < RUN_S) {
        if (active) runAge += dtS;
        run.object.visible = runAge < RUN_S;
        glow(run.skin, runK - 70 * runAge);
      }
      // Heard from where the player stands, and in the smithy's scene only.
      const near01 = host.place() === unit.place && active ? Math.max(0, 1 - Math.hypot(player.x - unit.pose.x, player.z - unit.pose.z) / 9) : 0;
      const heat01 = shaft.lit ? Math.min(1, Math.max(0, (signs.eyeK - 600) / 850)) : 0;
      sound()?.furnace(heat01 * near01, bellows.flow01, signs.gurgle01 * near01);
      if (signs.gurgle01 > 0 && !gurgled && near01 > 0) host.caption('Slag gurgles at the tuyere');
      gurgled = signs.gurgle01 > 0;
      if (!active || !shaft.lit) return;
      const { x, y, z } = throat;
      if (signs.flame !== 'none') air.flame(signs.flame, x, y, z, signs.flame01, dtS, 0.11);
      air.smoke(signs.wet01 > 0.05 ? 'white' : signs.flame === 'none' || signs.flame === 'dull' ? 'brown' : 'blue', x, y + 0.3, z, signs.wet01 > 0.05 ? 8 : signs.flame === 'dull' ? 7 : 3, dtS, 0.09);
      air.light(x, y + 0.35, z, 5 * signs.flame01);
    },
  };
}
