/**
 * A Journey from the letter to the blade over the hearth (docs/19: the gate for `main`), in one save, by the hands of
 * `helpers/journeyPlayer.ts`: they press, strike and wait, and are given nothing. Each chapter opens the save that
 * the one before it left, and prints what it took. It is not among the tests of `npm test`:
 *   npm run journey                      all of it, some ten minutes
 *   npm run journey -- -t "a bloomery"   one chapter, after those before it
 * `JOURNEY_SAVES=folder`, a folder that is there, keeps every chapter's save and what was seen and said in it, and a
 * chapter run alone goes on from them.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { expect, it, vi } from 'vitest';
import { createMiner, type Laid } from './helpers/journeyMiner';
import { createPlayer, type Player, type Tally } from './helpers/journeyPlayer';
import { openJourney, type JourneyRig } from './helpers/journeyRig';

vi.setConfig({ testTimeout: 1_800_000 });

/** Where things lie in the yard and the mine. */
const AT = {
  ore: [-0.9, 9.3], raw: [3.6, 8.6], sand: [1.6, 9.4], clay: [0.3, 12.4], pit: [1.2, 6.4], hearth: [-2.4, -1], quarry: [17.3, 4.75], lime: [17.3, 5.65], other: [6.5, 8.5],
} as const;
const LAID: Laid = { sledge: [18.5, 5.2], heaps: { buildingStone: AT.quarry, limestone: AT.lime, hematite: [16, 4.75], rubble: [16, 5.65] }, other: [15.2, 5.6] };

export const CHAPTERS: readonly (readonly [name: string, play: (p: Player, rig: JourneyRig) => void])[] = [
  ['the letter, the first fire, and a point for the pick', (p, rig) => {
    p.use('letter');
    rig.press('Tab');
    p.use('site:clearHearth');
    p.workOn();
    p.use('hearth');
    p.use(p.the('Pick'));
    const pointed = () => rig.said.some((line) => line.startsWith('That is a point again'));
    for (let heat = 0; heat < 4 && !pointed(); heat++) {
      p.heat(1240, 0.3);
      p.use('anvil');
      for (let n = 0; n < 40 && !pointed(); n++) {
        p.aim(p.state().lengthM - 0.004);
        if (n % 2) rig.press('KeyQ');
        p.swing();
      }
    }
    p.lift();
    p.heat(1150, 0.4);
    p.temperTip(/its end: bronze/);
    p.setDown(-1.9, 0.9);
    // It cools while the first clamp is built.
    p.work('site:clamp1');
    p.use('smelt:clamp1');
    p.whenCool(p.the('Pick'));
    p.use(p.the('Pick'));
    p.use('block');
    p.workOn();
    expect(rig.said).toContain('It holds. The head does not move.');
    p.setDown(6.5, 9.5);
  }],
  ['a bloomery', (p) => {
    p.bring('fieldstone', 60, 2, 11.5, 'heap');
    p.bring('sand', 60, ...AT.sand, 'heap');
    p.bring('clay', 120, ...AT.clay, 'heap');
    p.work('site:bloomery');
  }],
  ['bog ore', (p) => {
    p.use(p.the('basket'));
    p.bog(3);
    expect(p.kg('bogIron')).toBeGreaterThan(20);
  }],
  ['a drill and a wedge', (p) => {
    p.use(p.the('Bar'));
    p.forge('Drill', { share: 0.5 });
    p.lift();
    p.cool(0.6, 0.6);
    p.use(p.the('Bar'));
    p.forge('Wedge', { share: 0.4 });
    p.part('Wedge');
    p.lift();
    p.setDown(-0.5, 0.9);
  }],
  ['timber, and three more wedges', (p, rig) => {
    p.lay(p.the('axe'), 3.6, 13.2);
    p.lay(p.the('woodSaw'), 3.9, 12.9);
    p.work('tree:oak');
    p.lay(p.the('axe'), -2.1, 14);
    p.lay(p.the('woodSaw'), -0.9, 13.7);
    p.saw(/post/, 2);
    p.saw(/plank/, 1);
    p.work('tree:larch');
    p.saw(/plank/, 1);
    p.saw(/firewood/, 4);
    p.feed();
    p.whenCool(p.the('Wedge'));
    p.use(p.the('Wedge'));
    p.use('block');
    rig.press('KeyB');
    rig.frame(2);
    p.toBelt(p.the('hammer'));
    p.toBelt(p.the('Drill'));
  }],
  ['the first stones out of the hill', (p, rig) => {
    p.use(p.the('lamp'));
    p.use(p.the('pryBar'));
    p.toMine();
    p.walk([19, 5.2]);
    p.setDown(18.3, 5);
    rig.lookAt(21, 1.3, 5.2);
    rig.press('KeyL');
    rig.frame(3);
    p.toYard();
    p.use(p.the('sledge'));
    p.toMine();
    p.walk([18.4, 5.2]);
    p.setDown(...LAID.sledge);
    p.walk([19.1, 5.2]);
    const m = createMiner(p, LAID);
    m.dig([[19.8, 0.35, 4.2], [23, 1.85, 5.5]], [21.5, 1.2, 4.7], 4);
    m.tidy();
    expect(p.kg('buildingStone')).toBeGreaterThan(50);
  }],
  ['the evening of the first day: a second clamp, and the ore in the roast pit', (p) => {
    p.haul('buildingStone', AT.hearth);
    p.saw(/firewood/, 1);
    p.work('site:clamp2');
    p.use('smelt:clamp2');
    p.bring('fieldstone', 120, 0.9, 6.4, 'heap');
    p.work('site:roastPit');
    p.saw(/firewood/, 1);
    p.roast('bogIron', 25);
  }],
  ['by lamplight in the mine', (p) => {
    p.toMine();
    const m = createMiner(p, LAID), enough = () => p.kg('buildingStone') + m.looseKg() > 440;
    // Where nothing in reach moves any more, a step into the room that was won.
    for (const x of [19.2, 19.6, 20]) {
      if (enough()) break;
      p.walk([x, 5]);
      m.dig([[x + 0.4, 0.35, 4.2], [23, 1.85, 5.5]], [21.5, 1.2, 4.7], 12, enough);
      m.tidy();
    }
    expect(p.kg('buildingStone')).toBeGreaterThan(400);
  }],
  ['stone home, limestone in the pit, and to bed', (p) => {
    p.haul('limestone', AT.pit);
    p.chargePit('limestone', 50);
    p.tendClamps();
    for (let load = 0; load < 7; load++) p.haul('buildingStone', AT.hearth);
    p.tendClamps();
    p.sleep();
    p.tendClamps();
    p.use('smelt:roastPit');
    expect(p.kg('quicklime')).toBeGreaterThan(20);
  }],
  ['day 2: mortar, and the first two courses of the hood', (p) => {
    p.bring('quicklime', p.kg('quicklime'), 2.9, 11.6, 'heap');
    p.bring('sand', 75, 2.2, 13.2, 'dig:sand');
    p.work('trough');
    p.bring('mortar', 75, -0.4, 0.4, 'heap');
    p.use('site:chimney30');
    p.workOn();
    p.lookAt('site:chimney30');
  }],
  ['day 2: firebricks, and wood', (p, rig) => {
    p.work('tree:larch');
    p.saw(/firewood/, 6);
    p.bring('clay', 40, 3.6, 8.6, 'dig:clay');
    p.bring('sand', 14, 1.6, 9.4, 'dig:sand');
    p.bring('oldBrick', 28, 3.4, 9.8, 'heap');
    p.lay(p.the('brickMould'), 1.4, 8.9);
    p.use('smelt:dressingStone:bricks');
    for (let n = 0; n < 26 && rig.state().work; n++) p.swing(1.5, 0.2);
    p.leave();
    p.tendClamps();
  }],
  ['day 2: more ore, while the clamps burn', (p) => {
    p.bog(3);
    p.roast('bogIron', 25);
    p.tendClamps();
    p.sleep();
    p.tendClamps();
  }],
  ['day 3: charcoal, and the first smelt', (p) => {
    p.use('smelt:clamp1');
    p.use('smelt:clamp2');
    p.chargePit('rawBrick', 57);
    p.work('tree:larch');
    for (const clamp of ['smelt:clamp1', 'smelt:clamp2']) {
      p.lookAt(clamp);
      p.use(clamp);
    }
    p.feed();
    p.bring('charcoal', 62, -0.8, 11.4, 'heap', 1);
    p.bring('bogIron', 23, 0.7, 9.2, 'heap', 1);
    p.smelt(23);
    p.consolidate();
    p.cutBars();
    p.note(JSON.stringify(p.pieces('Bar').map((one) => one.piece.composition)));
  }],
  ['day 3: a crank and a strap out of the first bars, and the clamps again', (p, rig) => {
    const bar = () => p.the('Bar', (one) => rig.journey.items.massKg(one) > 1.2);
    p.whenCool(bar());
    p.use(bar());
    p.forge('Crank', { untilFit: 78, enough: 77, share: 0.6, heats: 8 });
    p.lift();
    p.bend(0.12, 1.2);
    p.lift();
    p.cool(1.4, 1.2);
    p.toBlock(p.the('Crank'));
    p.setDown(-1.4, 1.5);
    p.use(bar());
    p.forge('Strap', { untilFit: 78, enough: 60, share: 0.6, heats: 8 });
    p.lift();
    p.cool(1.4, 1.2);
    p.toBlock(p.the('Strap'));
    p.setDown(0.4, -0.3);
  }],
  ['day 3: both clamps again, and the grindstone', (p) => {
    p.work('tree:larch');
    p.saw(/firewood/, 14);
    // The charcoal lies where the clamp is to stand.
    p.bring('charcoal', p.kg('charcoal') - 7, -0.5, 11.5, 'heap', 1.6);
    p.bring('cordwood', 300, -0.6, 8.9, 'heap', 1.2);
    p.work('site:clamp1');
    p.use('smelt:clamp1');
    p.work('site:clamp2');
    p.use('smelt:clamp2');
    p.lay(p.the('oak post'), -2.2, 1.9);
    p.lay(p.the('oak post', (one) => one.where.at === 'floor' && one.where.pose.z > 5), -0.4, 1.8);
    p.work('site:grindstone');
    p.fromBelt('Drill', 0.9, 1.5);
    // Its page: "a little wider than the bar". It had spread to one and a half times that.
    p.grindEnd({ edges: true, maxS: 45 });
    p.grindEnd();
    p.setDown(0.4, 1.6);
  }],
  ['day 3: the second smelt, and the second strap', (p, rig) => {
    p.bring('bogIron', 22, 0.7, 9.2, 'heap', 1);
    p.smelt(22);
    p.consolidate();
    p.cutBars();
    const bar = () => p.the('Bar', (one) => rig.journey.items.massKg(one) > 1.2);
    p.whenCool(bar());
    p.use(bar());
    p.go('hearth');
    p.setDown(1.4, 1.2);
    p.feed();
    p.use(bar());
    p.forge('Strap', { untilFit: 78, enough: 60, share: 0.6, heats: 8 });
    p.lift();
    p.cool(1.4, 1.2);
    p.toBlock(p.the('Strap'));
    p.setDown(0.4, -0.3);
    p.bring('fieldstone', 100, -1.25, 0.75, 'heap', 1);
    p.use('site:chimney30');
    p.workOn();
    p.tendClamps();
    p.sleep();
    p.rig.seconds(20);
    p.tendClamps();
  }],
  ['day 4: a wedge for Alden, a box for steel, and a pot for oil', (p, rig) => {
    p.use('gate');
    rig.press('Tab');
    p.use(p.the("Alden's wedge"));
    p.setDown(8, 4.6);
    p.fromBelt('wedge', 7, 5.2);
    p.use('gate');
    p.workOn();
    p.use('smelt:roastPit');
    p.chargePit('rawBrick', 33);
    p.bring('clay', 20, 0.5, 0.7, 'dig:clay');
    p.bring('sand', 10, 0.1, 1.1, 'heap');
    p.work('site:steelBox');
    p.lay(p.the('oilPot'), 1.1, 0.3);
    p.lay(p.the('oak plank'), 1.4, 0.8);
    p.work('site:oilPot');
  }],
  ['day 4: a day without charcoal, and three more loads of ore', (p) => {
    p.bog(3);
    p.sleep();
    p.rig.seconds(20);
    p.tendClamps();
  }],
  ['day 5: charcoal, a firebrick pot, and the plate on its shoulder', (p) => {
    p.use('smelt:clamp1');
    p.use('smelt:clamp2');
    p.use('smelt:roastPit');
    p.roast('bogIron', 25);
    p.bring('firebrick', 72, 0, 0.5, 'heap', 2.4);
    p.bring('clay', 22, 0.5, 0.7, 'dig:clay', 1);
    p.work('site:firepot14');
    p.lay(p.the('temperPlate'), -1.4, 0.2);
    p.work('site:temperPlate');
    p.work('tree:larch');
    p.saw(/firewood/, 14);
    for (const clamp of ['smelt:clamp1', 'smelt:clamp2']) {
      p.lookAt(clamp);
      p.use(clamp);
    }
    expect(p.kg('charcoal')).toBeGreaterThan(90);
  }],
  ['day 5: the third smelt, and iron folded twice', (p) => {
    p.feed();
    p.bring('charcoal', 72, -0.8, 11.4, 'heap', 1);
    p.bring('bogIron', p.kg('bogIron'), 0.7, 9.2, 'heap', 1);
    p.bring('sand', 5, 1.5, 11.6, 'dig:sand', 1);
    p.bring('clay', 8, 0.3, 12.4, 'dig:clay', 1);
    p.smelt(p.kg('bogIron'));
    p.consolidate();
    p.fold(2);
    p.cutBars();
    p.note(JSON.stringify(p.pieces('Bar').map((one) => one.piece.composition)));
  }],
  ['day 5: a blade out of the folded iron, and into the clay box for the night', (p, rig) => {
    const folded = () => p.the('Bar', (one) => one.kind === 'piece' && (one.piece.origin?.folds ?? 0) > 1);
    p.whenCool(folded());
    p.use(folded());
    p.forge('Knife', { untilFit: 85, enough: 80, share: 0.6, heats: 10 });
    p.straighten(0.3);
    p.holdBy('tang');
    p.lift();
    p.cool(1.4, 1.2);
    p.bring('clay', 5, 0.4, 0.1, 'heap', 0.4);
    p.bring('charcoal', 9, 0, -0.5, 'heap', 1);
    // Its edge is ground while it is soft.
    p.whenCool(p.the('Knife'));
    p.use(p.the('Knife'));
    p.grindEdge();
    p.use('smelt:steelBox');
    for (let n = 0; n < 7 && !rig.said.some((line) => line.startsWith('Lit')) && p.lookAt('smelt:steelBox').includes('E — '); n++) {
      if (/break it open|take the bars out/.test(p.prompt())) break;
      p.use('smelt:steelBox');
    }
  }],
  ['day 5: a clamp for the days to come, and to bed', (p) => {
    // What the last clamp left on its ground lies where the next one goes.
    for (const heap of p.heaps('charcoal')) {
      if (heap.where.at !== 'floor' || Math.hypot(heap.where.pose.x + 2.2, heap.where.pose.z - 7.7) > 1) continue;
      p.use(`item:${heap.id}`);
      p.setDown(-0.5, 11.5);
    }
    p.bring('cordwood', 300, -0.6, 8.9, 'heap', 1.2);
    p.work('site:clamp1');
    p.use('smelt:clamp1');
    p.tendClamps();
    p.sleep();
    p.rig.seconds(20);
    p.tendClamps();
    p.use('smelt:steelBox');
    p.note(JSON.stringify(p.pieces('Knife').map((one) => one.piece.composition)));
  }],
  ['day 6: the blade hardened, ground, tempered, and over the hearth', (p, rig) => {
    p.use('gate');
    rig.press('Tab');
    p.feed();
    p.use(p.the('Knife'));
    p.heat(1110, 0.55);
    p.go('tub');
    p.note(`at the tub: ${p.prompt()}`);
    rig.press('KeyE');
    for (let n = 0; n < 40 && !/E — take the knife/.test(p.prompt()); n++) rig.seconds(1);
    rig.seconds(10);
    p.note(`in the tub: ${p.prompt()}`);
    rig.press('KeyE');
    rig.frame(2);
    p.grindBright();
    p.temper(/golden straw|bronze/);
    p.whenCool(p.the('Knife'));
    p.use(p.the('Knife'));
    p.use('holder:pegs');
    expect(rig.said).toContain('It hangs over the hearth.');
    expect(rig.state()).toMatchObject({ ended: true, ledger: { section: 'letters', entry: 'ending' } });
  }],
];

// ---- one save through all of it

interface Kept {
  saved: NonNullable<Parameters<typeof openJourney>[0]>['saved'];
  tally: Tally;
}
const DIR = process.env.JOURNEY_SAVES;
const kept: Kept[] = [];

async function play(n: number): Promise<void> {
  const [name, chapter] = CHAPTERS[n]!;
  if (n > 0 && !kept[n - 1]) {
    const file = `${DIR}/${n - 1}.save`;
    if (DIR && existsSync(file)) kept[n - 1] = deserialize(readFileSync(file)) as Kept;
    else await play(n - 1);
  }
  const from = kept[n - 1], lines: string[] = [], beganMs = performance.now();
  const rig = openJourney(from ? { saved: from.saved } : {});
  const p = createPlayer(rig, from && { ...from.tally }, (line) => {
    lines.push(line);
    if (DIR) appendFileSync(`${DIR}/${n}.log`, `${line}\n`);
  });
  if (DIR) writeFileSync(`${DIR}/${n}.log`, '');
  p.note(name);
  try {
    chapter(p, rig);
    p.note('---');
    const { playS, blows } = p.tally, was = from?.tally ?? { playS: 0, blows: 0 };
    console.log(`${n}  ${name}: until ${p.hour()}, ${((playS - was.playS) / 60).toFixed(1)} min of play, ${blows - was.blows} blows, ${((performance.now() - beganMs) / 1000).toFixed(0)} s`);
    kept[n] = { saved: await rig.leaveAndSave(), tally: p.tally };
    if (DIR) writeFileSync(`${DIR}/${n}.save`, serialize(kept[n]));
  } catch (error) {
    throw new Error(`${name}: ${(error as Error).message}\n${lines.slice(-12).join('\n')}`, { cause: error });
  } finally {
    rig.close();
  }
}

CHAPTERS.forEach(([name], n) => it(name, () => play(n)));
