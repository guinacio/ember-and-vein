/**
 * What the player has met and what they noted (docs/06 §4). Built only from happenings, so the ledger cannot know more than
 * a person who stood there. The first times a thing is seen, a note says what was seen. The third time it says what to change.
 */
import type { Origin } from '../../contracts/item';
import type { Happening } from '../../contracts/journey';
import { STUFF } from '../../contracts/stuff';

export type Drawing =
  | 'tear' | 'flat' | 'along' | 'burnt' | 'edge' | 'bent' | 'head' | 'rock' | 'split' | 'tap' | 'roof' | 'lamp' | 'fire' | 'smoke' | 'bloom' | 'fold'
  | 'quench' | 'wedge' | 'hook' | 'hinge' | 'spring' | 'pick' | 'drill' | 'blade' | 'letter' | 'handle' | 'hearth';

export interface Note {
  key: string;
  /** Times it was seen. */
  times: number;
  /** Clock hour it was last seen. */
  atH: number;
  drawing: Drawing;
  text: string;
  /** From the third time on. */
  advice?: string;
}

export interface Known {
  /** Newest last. */
  notes: Note[];
  /** Ores and other stuff that has been in the player's hands or fire, by key. */
  met: string[];
  /** How the last roast of each ore was stopped. */
  roasts: Record<string, 'haze' | 'clear' | 'fused'>;
  /** What went into each smelt. */
  smelts: Record<number, { ore: string; roast?: 'haze' | 'clear' | 'fused' }>;
  /** Taps worth a mark on the sketch of the hill. */
  taps: { sound: 'ring' | 'knock' | 'drum' | 'rattle'; x: number; y: number; z: number }[];
  /** Counts the happenings of each type, for what waits on them. */
  seen: Partial<Record<Happening['type'], number>>;
}

export const nothingKnown = (): Known => ({ notes: [], met: [], roasts: {}, smelts: {}, taps: [], seen: {} });

const MOST_TAPS = 60;
/** Seen this often, the note says what to do. */
export const TELLS_AT = 3;

interface Written {
  key: string;
  drawing: Drawing;
  text: string;
  advice?: string;
}

const name = (stuff: string) => (STUFF[stuff]?.name ?? stuff).toLowerCase();
const heat = (k: number) => (k < 700 ? 'cold' : k < 950 ? 'dull red' : k < 1150 ? 'cherry' : k < 1300 ? 'orange' : k < 1480 ? 'yellow' : 'near white');

/** What a happening looks like on the page. Null: nothing to note. `origin` is the piece's own, when it is one. */
function written(what: Happening, known: Known, origin: Origin | undefined): Written | null {
  switch (what.type) {
    case 'dug':
      return STUFF[what.stuff]?.is === 'ore' && !known.met.includes(what.stuff)
        ? { key: `dug:${what.stuff}`, drawing: 'rock', text: `${STUFF[what.stuff]!.name}. Heavier in the hand than it looks.` } : null;
    case 'split':
      return what.plane === 'across'
        ? { key: 'splitAcross', drawing: 'split', text: 'It split across the grain. The face is rough and ran where it liked.', advice: 'Set the holes along a bed or a joint. The rock parts there for much less.' }
        : { key: `split:${what.plane}`, drawing: 'split', text: what.plane === 'along' ? 'The rock parted along its bed, flat and clean.' : 'The rock parted beside the joint.' };
    case 'tapped':
      return { key: `tap:${what.sound}`, drawing: 'tap', text: {
        ring: 'The rock rang clear.', knock: 'A dull, heavy knock.', drum: 'It sounded hollow behind.', rattle: 'It rattled under the hammer.',
      }[what.sound] };
    case 'roofWarned':
      return { key: `roof:${what.level}`, drawing: 'roof', text: ['Grit trickled from the roof.', 'Steady dust from the roof, and cracking.', 'A sharp crack overhead.'][what.level - 1]!,
        ...(what.level < 3 ? { advice: 'Grit is the first word the roof says. Set a prop under it, or leave.' } : {}) };
    case 'roofFell':
      return { key: 'roofFell', drawing: 'roof', text: what.hitPlayer ? 'The roof came down on me. I woke at the mouth.' : 'The roof came down.',
        advice: 'It never falls without grit and cracking first. A post cuts the span.' };
    case 'fainted':
      return { key: 'fainted', drawing: 'lamp', text: 'My head swam and I went down. I woke at the mouth.', advice: 'When the lamp sinks to a bead, go back. Two openings make a draught.' };
    case 'fireSet':
      return { key: 'fireSet', drawing: 'fire', text: 'A fire against the face. By the end the rock sounded drummy.' };
    case 'lampSank':
      return { key: 'lampSank', drawing: 'lamp', text: 'The flame sank and smoked.', advice: 'The flame wants the same air I do.' };
    case 'toolFailed':
      return {
        dulled: { key: 'dulled', drawing: 'edge' as const, text: 'The edge went round and stopped biting.', advice: 'An edge that goes round is too soft for that rock. Harden it, or draw it sharp more often.' },
        chipped: { key: 'chipped', drawing: 'edge' as const, text: 'A flake flew off the edge.', advice: 'An edge that chips is too hard. Harden the tip alone, take it out, and let the colours run to bronze before the rest goes in.' },
        bent: { key: 'bent', drawing: 'bent' as const, text: 'The tool took a bend and kept it.', advice: 'It is soft, or thin where it should be thick.' },
        snapped: { key: 'snapped', drawing: 'flat' as const, text: 'The tool snapped.', advice: 'Look at the break. Hard steel and bad iron both snap; soft clean iron bends.' },
        headSpread: { key: 'headSpread', drawing: 'head' as const, text: 'The struck head is spreading.' },
        cameLoose: { key: 'cameLoose', drawing: 'handle' as const, text: 'The head came off its handle.', advice: 'Green wood shrinks and lets go. Seasoned ash holds.' },
      }[what.how];
    case 'clampOpened':
      return { key: `clamp:${what.when}`, drawing: 'smoke', text: {
        early: 'Opened the clamp. Half of it was brown brands, not charcoal.', right: 'Opened the clamp. Black, light, and it rang.', late: 'Opened the clamp. Much of it had burnt to ash.',
      }[what.when], ...(what.when === 'right' ? {} : { advice: 'Close the vents when the smoke is thin and blue. Not before, and not long after.' }) };
    case 'roasted':
      return { key: `roast:${what.stopped}`, drawing: 'smoke', text: {
        haze: `Took the ${name(what.stuff)} off the fire with the haze still on it.`, clear: `Roasted the ${name(what.stuff)} until the air over it was clear.`, fused: `The ${name(what.stuff)} ran together in the roast.`,
      }[what.stopped], ...(what.stopped === 'fused' ? { advice: 'A roast wants a red heat, no more.' } : what.stopped === 'haze' ? { advice: 'Leave it on until the haze is gone.' } : {}) };
    case 'smelted':
      return { key: `smelt:${what.burn}`, drawing: 'bloom', text: {
        cold: 'A ragged bloom, half of it still ore.', good: 'A good bloom. It held together when it was dragged out.', castLumps: 'Hard bright lumps ran out that broke like glass.',
      }[what.burn], ...(what.burn === 'cold' ? { advice: 'The shaft was cold. Blow steadier, and charge slower.' } : what.burn === 'castLumps' ? { advice: 'Too hot for too long, with too much charcoal. Ease the bellows.' } : {}) };
    case 'bloomBroke':
      return { key: 'bloomBroke', drawing: 'bloom', text: what.hard ? 'The bloom flew apart under a hard blow.' : 'The bloom crumbled under the hammer.', advice: 'Tap it closed all round first, at a yellow heat. Then hit it.' };
    case 'folded':
      return what.took ? { key: 'folded', drawing: 'fold', text: 'The fold took. No line to be seen.' }
        : { key: 'foldFailed', drawing: 'fold', text: 'The fold did not take. A dark line runs along it.', advice: 'Clean faces, sand, and a heat where the surface looks wet.' };
    case 'steeled':
      return what.sealed ? { key: 'steeled', drawing: 'fire', text: `A night in the box with charcoal. The bar was ${Math.round(what.thicknessM * 1000)} mm thick.` }
        : { key: 'steelLeaked', drawing: 'fire', text: 'The box leaked, and the bars burned in it.', advice: 'Seal the lid with clay all round.' };
    case 'tore': {
      const roast = origin?.smelt === undefined ? undefined : known.smelts[origin.smelt]?.roast;
      if (what.look === 'raggedHot') {
        return { key: 'tore:raggedHot', drawing: 'tear', text: `${cap(heat(what.tempK))} heat, and it tore at the edge, ragged and dark.${roast === 'haze' ? ' The haze was still on that ore.' : ''}`,
          advice: `Iron that tears like this forges at a bright yellow, or at a dull red. Not between.${known.seen.roasted ? ' Roast the ore until the haze is gone.' : ''}` };
      }
      return {
        flatCold: { key: 'tore:flatCold', drawing: 'flat' as const, text: 'It snapped cold. The break is flat and bright, with coarse grains.',
          advice: `Iron that breaks like this takes no hard blow cold.${known.met.length > 1 ? ' Other ore gives other iron.' : ''}` },
        alongTheBar: { key: 'tore:alongTheBar', drawing: 'along' as const, text: 'It split along its length. The crack is dark inside, like a seam.', advice: `There is slag in the seams.${known.seen.folded ? ' Fold and weld it again.' : ' It wants working at a welding heat.'}` },
        overworked: { key: 'tore:overworked', drawing: 'tear' as const, text: 'It came apart under the hammer. The torn end is bright.', advice: 'It was worked too far, or too cold. When the colour goes, it goes back to the fire.' },
        burnt: { key: 'tore:burnt', drawing: 'burnt' as const, text: 'It threw sparks and then crumbled under the hammer.', advice: 'Take it out before it sparks. Burnt iron does not come back.' },
      }[what.look];
    }
    case 'quenched':
      return what.cracked ? { key: 'quenchCracked', drawing: 'quench', text: `A ping in the ${what.in}, and a crack in the steel.`, advice: 'Quench at the lowest heat that hardens. Oil is gentler.' }
        : {
          hard: { key: 'quenchHard', drawing: 'quench' as const, text: `Out of the ${what.in} hard. A file slides off it.` },
          partly: { key: 'quenchPartly', drawing: 'quench' as const, text: `Out of the ${what.in} harder than it went in, but a file still bites.`,
            advice: 'Take it straight from the fire, hot all through, and leave it in until it is cold.' },
          soft: { key: 'quenchSoft', drawing: 'quench' as const, text: `Out of the ${what.in} as soft as it went in.`, advice: 'Plain iron does not harden. Steel does, from a heat where the magnet lets go.' },
        }[what.came];
    case 'mortarFailed':
      return { key: 'mortarFailed', drawing: 'hearth', text: 'The joints blew when the fire was built up.', advice: 'New mortar wants a night.' };
    case 'handled':
      return { key: what.green ? 'handledGreen' : 'handled', drawing: 'handle', text: what.green ? 'A handle of green wood. It went on easily.' : `A handle of dry ${what.wood}. It rings when knocked.` };
    case 'built':
    case 'parted':
    case 'tempered':
    case 'hung': return null;
  }
}

const cap = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** The next knowledge after a happening. `origin`: that of the piece it names, if the player could follow it back. */
export function noted(known: Known, what: Happening, atH: number, origin?: Origin): Known {
  const next: Known = { ...known, seen: { ...known.seen, [what.type]: (known.seen[what.type] ?? 0) + 1 } };
  const line = written(what, next, origin);
  if (line) {
    const old = known.notes.find((one) => one.key === line.key);
    const times = (old?.times ?? 0) + 1;
    const { advice, ...plain } = line;
    next.notes = [...known.notes.filter((one) => one !== old), { ...plain, times, atH, ...(advice && times >= TELLS_AT ? { advice } : {}) }];
  }
  const meet = (stuff: string) => {
    if (!next.met.includes(stuff)) next.met = [...next.met, stuff];
  };
  if (what.type === 'dug') meet(what.stuff);
  if (what.type === 'tapped') next.taps = [...known.taps, { sound: what.sound, x: what.x, y: what.y, z: what.z }].slice(-MOST_TAPS);
  if (what.type === 'roasted') {
    meet(what.stuff);
    next.roasts = { ...known.roasts, [what.stuff]: what.stopped };
  }
  if (what.type === 'smelted') {
    meet(what.ore);
    const roast = known.roasts[what.ore];
    next.smelts = { ...known.smelts, [what.smelt]: { ore: what.ore, ...(roast ? { roast } : {}) } };
  }
  return next;
}
