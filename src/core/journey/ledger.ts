/** What stands in the ledger now, and the hands that turn its pages (docs/06 §4). */
import * as THREE from 'three';
import type { PieceItem } from '../../contracts/item';
import { SITE } from '../../contracts/site';
import { forge } from '../../forge';
import { COMMISSION, type CommissionState } from '../../game/journey/commissions';
import { ENDING, FIRST_LETTER, TOOL_PAGES } from '../../game/journey/pages';
import { nth, recordLines, recordNumbers, type PieceFacts, type RecordLine } from '../../game/journey/record';
import { hvToHrc } from '../../sim/phases';
import type { LedgerBook, LedgerEntry, LedgerSection } from '../../ui/ledger';
import type { Activity, AreaHost } from '../areas/area';
import { compositionOf, reading } from './pieces';
import type { JourneyState } from './state';

const SECTIONS = ['letters', 'seen', 'plans', 'pieces', 'hill'] as const;
type SectionId = (typeof SECTIONS)[number];

export const factsOf = (item: Readonly<PieceItem>): PieceFacts =>
  ({ record: item.record, origin: item.piece.origin, composition: compositionOf(item.piece), handle: item.handle });

/** The page of a piece: its story, and the numbers overleaf. */
export function pageOf({ items, clock }: Pick<AreaHost, 'items' | 'clock'>, item: Readonly<PieceItem>): { lines: RecordLine[]; numbers: string[] } {
  const facts = factsOf(item);
  const hv = Math.max(...reading(item, clock.atH).stations.map((one) => one.hv));
  return { lines: recordLines(facts), numbers: recordNumbers(facts, forge.lengthM(item.piece.shape), items.massKg(item), { hv, hrc: hvToHrc(hv) }) };
}

const cap = (text: string) => text[0]!.toUpperCase() + text.slice(1);

function letterPage({ id, stage, tries, looked }: CommissionState): LedgerEntry {
  const { who, wants, letter, seen, answers, page, drawing } = COMMISSION[id];
  return {
    id, title: `${who}: ${wants}`, drawing, done: stage === 'done',
    body: [
      ...(stage === 'done' ? [] : letter),
      ...(looked ? [seen] : []),
      ...tries.flatMap((how) => { const said = answers[how]; return said ? [`“${said}”`] : []; }).slice(-2),
      ...(stage === 'done' ? [`“${page}”`] : []),
    ],
  };
}

export function sections(state: JourneyState, host: Pick<AreaHost, 'items' | 'clock' | 'plans'>): LedgerSection[] {
  const { known, commissions, made, letterRead, endedAtH } = state;
  const open = commissions.filter((one) => one.stage === 'open' || one.stage === 'done');
  const letters: LedgerEntry[] = [
    ...(endedAtH !== null ? [{ id: 'ending', drawing: 'blade', ...ENDING }] : []),
    ...open.filter((one) => one.stage === 'open').map(letterPage),
    ...open.filter((one) => one.stage === 'done').map(letterPage),
    ...(letterRead ? [{ id: 'first', drawing: 'letter', his: true, ...FIRST_LETTER }] : []),
  ];
  const seen: LedgerEntry[] = [...known.notes].reverse().map((note) => ({
    id: note.key, title: note.text.split(/[.,]/)[0]!, drawing: note.drawing,
    body: [note.text, ...(note.times > 1 ? [`${note.times} times now.`] : []), ...(note.advice ? [note.advice] : [])],
  }));
  const plans: LedgerEntry[] = [
    ...host.plans().map((plan): LedgerEntry => ({
      id: `plan:${plan.id}`, title: plan.name, his: true, done: plan.state === 'done', drawing: 'hearth',
      body: [
        plan.state === 'done' ? 'It stands.' : plan.state === 'begun' ? 'Begun.' : 'Not begun.',
        ...(plan.state === 'done' ? [] : new Set(plan.needs.flatMap(({ whence }) => whence ?? []))),
      ],
      needs: plan.state === 'done' ? [] : plan.needs.map(({ what, unit, want, have }) => {
        const amount = (n: number) => (unit === 'kg' ? `${Math.round(n)} kg` : String(Math.floor(n)));
        return { what, want: amount(want), have: amount(have), met: have >= want };
      }),
      // One that is begun is gone on with. Of furniture there can be another, though the first is only marked out.
      ...(plan.state === 'done' ? {} : { action: 'E — set about it' }),
    })),
    ...TOOL_PAGES.map((page) => ({ his: true, ...page })),
  ];
  const pieces: LedgerEntry[] = [...made].reverse().flatMap(({ id, name, nth: n, gone }): LedgerEntry[] => {
    const item = host.items.get(id);
    const page = gone ?? (item?.kind === 'piece' ? pageOf(host, item) : null);
    if (!page) return [];
    return [{
      id: `piece:${id}`, title: `${name}, the ${nth(n)}`, done: gone !== undefined,
      body: [page.lines.map((one) => one.text).join(' ') || 'Nothing to say of it yet.', ...(gone ? [`${cap(gone.to)} has it now.`] : [])], back: page.numbers,
    }];
  });
  return [
    { id: 'letters', name: 'Letters', empty: 'No letters.', entries: letters },
    { id: 'seen', name: 'What I have seen', empty: 'Nothing yet.', entries: seen },
    { id: 'plans', name: 'Plans', empty: '', entries: plans },
    { id: 'pieces', name: 'Pieces', empty: 'Nothing made yet.', entries: pieces },
    {
      id: 'hill', name: 'The hill', empty: known.taps.length ? '○ clear   ● heavy   ◎ hollow   × loose' : 'The old drift, as far as it goes. It goes into the hill across the yard, on the left from the door. Nothing sounded yet.', entries: [],
      sketch: { line: SITE.adit.line, marks: known.taps },
    },
  ];
}

export interface LedgerWork extends Activity {
  /** The part of the book to open at. */
  openAt(section: SectionId): void;
  /** Null: closed. For tooling. */
  shown(): { section: string; entry: string | null; text: string } | null;
}

export function ledgerActivity(host: AreaHost, state: () => JourneyState, book: LedgerBook | null, turned: () => void): LedgerWork {
  let open = false;
  let section = 0, entry = 0, overleaf = false;
  let all: LedgerSection[] = [];
  const position = new THREE.Vector3(), target = new THREE.Vector3();
  let view = { position, target };

  const show = () => {
    all = sections(state(), host);
    entry = Math.max(0, Math.min(entry, all[section]!.entries.length - 1));
    book?.show({ sections: all, section, entry, overleaf, plain: state().plain });
  };
  return {
    id: 'ledger', oneHanded: true,
    get view() { return view; },
    rooted: () => true,
    begin() {
      open = true;
      // The head stays where it is, bent a little over the book.
      host.camera.getWorldPosition(position);
      host.camera.getWorldDirection(target).setY(target.y - 0.25).add(position);
      view = { position: position.clone(), target: target.clone() };
      turned();
      show();
    },
    end() {
      open = false;
      book?.show(null);
    },
    release() {},
    step() {
      const { input } = host;
      if (input.pressed('Tab')) return host.end();
      const { length } = all[section]!.entries;
      const was = `${section}/${entry}/${overleaf}/${state().plain}`;
      const wheel = input.wheel();
      if (input.pressed('KeyA') || input.pressed('KeyD')) [section, entry, overleaf] = [(section + (input.pressed('KeyD') ? 1 : SECTIONS.length - 1)) % SECTIONS.length, 0, false];
      if (input.pressed('KeyW') || wheel < 0) [entry, overleaf] = [Math.max(0, entry - 1), false];
      if (input.pressed('KeyS') || wheel > 0) [entry, overleaf] = [Math.min(length - 1, entry + 1), false];
      if (input.pressed('KeyF') && all[section]!.entries[entry]?.back) overleaf = !overleaf;
      if (input.pressed('KeyT')) state().plain = !state().plain;
      const chosen = all[section]!.entries[entry];
      if (input.pressed('KeyE') && chosen?.action) {
        host.end();
        return host.startPlan(chosen.id.slice('plan:'.length));
      }
      if (`${section}/${entry}/${overleaf}/${state().plain}` === was) return;
      turned();
      show();
    },
    pose() {},
    hud: () => ({ prompt: null, reticle: 'hidden', charge01: null }),
    openAt(id) {
      [section, entry, overleaf] = [SECTIONS.indexOf(id), 0, false];
    },
    shown() {
      if (!open) return null;
      const page = all[section]!.entries[entry];
      return { section: all[section]!.id, entry: page?.id ?? null, text: page ? [page.title, ...page.body].join('\n') : '' };
    },
  };
}

