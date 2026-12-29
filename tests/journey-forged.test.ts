/**
 * The four commissions, made at the anvil: every piece here is drawn, bent, pierced and parted by the rules a player has
 * (`helpers/journeySmith.ts`), and then taken to its trial. No shape is written by hand.
 */
import { describe, expect, it } from 'vitest';
import { RUINED_HEARTH } from '../src/contracts/building';
import type { Composition, PieceItem } from '../src/contracts/item';
import { reading as readAt } from '../src/core/journey/pieces';
import { wedgeTrial } from '../src/core/journey/wedgeTrial';
import { atRest } from '../src/core/stations/history';
import { fit } from '../src/forge/patterns';
import { forge } from '../src/forge';
import { hingeTrial, hookTrial, springTrial, type Trial } from '../src/game/journey/trials';
import { called, edgeAt, nameFor, workingEnd } from '../src/game/tools/edge';
import { struckBody } from '../src/game/tools/struck';
import { createRockCore } from '../src/rock';
import { stockSummary } from '../src/sim/geometry';
import { SimEngine } from '../src/sim/simCore';
import { coolIn, lightFire, meanSurfaceK, place, run, soak, temperTo } from './helpers/heatTreat';
import { smith } from './helpers/journeySmith';
import { asItem, ground, reading, RIGHT } from './helpers/madePieces';

/** Clean iron, and the salvage the player starts with. */
const IRONS: readonly (readonly [string, Composition])[] = [
  ['clean iron', { c: 0.1, s: 0.01, p: 0.03, slag: 1 }], ['old iron', { c: 0.12, s: 0.015, p: 0.05, slag: 2.2 }],
];
const STEEL: Composition = { c: 0.6, s: 0.01, p: 0.03, slag: 0.5 };
const HARDEN_K = 1060;
/** What the ruin's own hearth brings a bar to, blown steadily, less what it loses on the way to the anvil: there is no better one for the first letters. */
const RUIN_K = (() => {
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: stockSummary(), carbonPct: 0.1 });
  sim.handle({ type: 'hearth', curve: RUINED_HEARTH });
  lightFire(sim);
  place(sim, 'hearth');
  run(sim, 180);
  return meanSurfaceK(sim) - 80;
})();

/** Through the fire, into the oil, and on the plate until its colour is as deep as `oxide01`. */
const hardened = (oxide01: number) => (sim: SimEngine) => {
  lightFire(sim);
  soak(sim, HARDEN_K, 5);
  coolIn(sim, 'oil');
  temperTo(sim, oxide01);
};

function end(trial: Trial): string {
  for (let n = 0; n < 60; n++) {
    const beat = trial.act(1);
    if (beat.end) return beat.end.how;
  }
  return 'never';
}
/** As the ledger names it when it is done. */
const named = ({ piece, ...rest }: PieceItem) =>
  called(nameFor(reading({ piece, ...rest })), piece.guide ?? null, piece.guide ? fit(piece.shape, piece.guide) : 0);

describe('made by the rules of the anvil, and taken to its trial', () => {
  it.each(IRONS)('a wedge of %s splits the stone', (_, iron) => {
    const s = smith(iron, undefined, RUIN_K);
    s.drawTo('Wedge');
    s.reheat();
    s.part(s.middleM(20), 'tip');
    const item = s.done('Wedge'), read = reading(item);
    expect(named(item)).toBe('Wedge');
    expect(end(wedgeTrial(createRockCore, edgeAt(read, workingEnd(read), 7850 * forge.volumeM3(item.piece.shape)), struckBody(read)))).toBe('held');
  });

  it.each(IRONS.flatMap(([name, iron]) => [['over the heel', name, iron, false], ['round the horn', name, iron, true]] as const))(
    'a hinge drawn to its guide and bent %s, of %s, carries the gate', (_, _name, iron, horn) => {
      const s = smith(iron, undefined, RUIN_K);
      s.drawTo('Strap hinge');
      s.reheat();
      s.eye(0.06);
      s.reheat();
      s.bend(horn ? 0.1 : 0.06, 1, { horn, energyJ: 60 });
      const item = s.done('Strap hinge');
      expect(named(item)).toBe('Strap hinge');
      expect(end(hingeTrial(reading(item)))).toBe('held');
    });

  it('a thin hinge laid down red has gone soft by the time it is hung, and opens; it is never tried as the steel it was in the fire', () => {
    const item = asItem(RIGHT.miller({ outline: [[0, 0.034, 0.0046], [1, 0.026, 0.0046]] }));
    const sim = new SimEngine();
    sim.handle({ type: 'reset', geometry: forge.summarize(item.piece.shape), carbonPct: 0.1 });
    for (const shell of [sim.bar.surfaceK, sim.bar.coreK]) shell.fill(1250);
    place(sim, 'air');
    run(sim, 1);
    const red = { piece: item.piece, rest: atRest(sim.snapshot(), 10) };
    expect(end(hingeTrial(readAt(red, 10.5)))).toBe('opened');
    expect(end(hingeTrial(readAt({ ...red, rest: { ...red.rest, atH: 10.5 } }, 10.5))), 'as it was put down it would have held').toBe('held');
    expect(readAt(red, 13), 'one reading for as long as it lies cold').toBe(readAt(red, 40));
  });

  /** Drawn, bent on its edge round the horn, ground on one side, hardened in oil and tempered. */
  const hook = (rollRad: number) => {
    const s = smith(STEEL);
    s.drawTo('Pruning hook');
    s.reheat();
    s.bend(0.2, 1, { rollRad, horn: true });
    const { shape } = ground(s.done('Pruning hook'), 20).piece;
    s.reshape(() => shape);
    return s.done('Pruning hook', hardened(0.6));
  };
  it('a pruning hook of steel, bent toward its edge, is as sharp at the last stroke as at the first', () => {
    const item = hook(Math.PI / 2);
    expect(named(item)).toBe('Pruning hook');
    expect(end(hookTrial(reading(item)))).toBe('held');
  });
  it('the same one bent away from its edge lets the branch slide off', () => {
    expect(end(hookTrial(reading(hook(-Math.PI / 2))))).toBe('noHook');
  });

  it('a flat spring of steel, tempered to the end of the colours, comes back straight', () => {
    const s = smith(STEEL);
    s.drawTo('Flat spring');
    const item = s.done('Flat spring', hardened(0.9));
    expect(named(item)).toBe('Flat spring');
    expect(end(springTrial(reading(item)))).toBe('held');
  });
});
