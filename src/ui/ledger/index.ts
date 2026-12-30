/**
 * The ledger (docs/06 §4, docs/02 §7): a book over the picture. The left page lists what a part of it holds, the right page
 * shows one entry. It only draws what it is given and knows no rule.
 */
import { element } from '../dom';
import { drawing } from './drawings';
import { LEDGER_CSS } from './styles';

export interface LedgerEntry {
  id: string;
  title: string;
  /** The old smith wrote it, not the player. */
  his?: boolean;
  drawing?: string;
  body: readonly string[];
  /** Overleaf: numbers for whoever wants them. */
  back?: readonly string[];
  /** What is needed, and how much of it is there. */
  needs?: readonly { what: string; want: string; have: string; met: boolean }[];
  done?: boolean;
  /** What `E` does with it: "E — set about it". */
  action?: string;
}

export interface LedgerSection {
  id: string;
  name: string;
  /** Shown when it holds nothing. */
  empty: string;
  entries: readonly LedgerEntry[];
  /** The sketch of the hill: a line walked, and marks beside it, in metres. */
  sketch?: { line: readonly (readonly [number, number])[]; marks: readonly { x: number; z: number; sound: string }[] };
}

export interface LedgerView {
  sections: readonly LedgerSection[];
  section: number;
  entry: number;
  overleaf: boolean;
  /** Plain type instead of the two handwritings. */
  plain: boolean;
}

export interface LedgerBook {
  /** Null closes it. */
  show(view: LedgerView | null): void;
}

const LISTED = 14;
/** The writing on the right page, and how small it may get (px). */
const WRITTEN_PX = 18, SMALLEST_PX = 12;

export function createLedgerBook(root: HTMLElement): LedgerBook {
  const doc = root.ownerDocument;
  const book = element(doc, 'div', 'ev-ledger');
  book.hidden = true;
  book.setAttribute('role', 'document');
  book.setAttribute('aria-label', 'Ledger');
  const tabs = element(doc, 'div', 'ev-ledger-tabs');
  const left = element(doc, 'div', 'ev-ledger-page');
  const right = element(doc, 'div', 'ev-ledger-page');
  const pages = element(doc, 'div', 'ev-ledger-pages');
  const keys = element(doc, 'div', 'ev-ledger-keys');
  pages.append(left, right);
  book.append(tabs, pages, keys);
  root.append(element(doc, 'style', '', LEDGER_CSS), book);

  const list = (section: LedgerSection, chosen: number) => {
    left.replaceChildren(element(doc, 'h2', '', section.name));
    if (section.sketch) left.append(sketch(doc, section.sketch));
    const from = Math.max(0, Math.min(chosen - Math.floor(LISTED / 2), section.entries.length - LISTED));
    const names = element(doc, 'ol');
    section.entries.slice(from, from + LISTED).forEach((entry, i) => {
      const line = element(doc, 'li', entry.done ? 'ev-done' : '', entry.title);
      if (from + i === chosen) line.setAttribute('aria-current', 'true');
      names.append(line);
    });
    left.append(names);
    if (!section.entries.length) left.append(element(doc, 'p', '', section.empty));
  };
  const page = (entry: LedgerEntry | undefined, overleaf: boolean) => {
    right.replaceChildren();
    if (!entry) return;
    right.dataset.hand = entry.his ? 'his' : 'mine';
    // Before the title, which then runs beside it and not across it.
    const picture = entry.drawing && !overleaf ? drawing(doc, entry.drawing) : null;
    if (picture) right.append(picture);
    right.append(element(doc, 'h2', '', entry.title));
    for (const text of overleaf ? entry.back ?? [] : entry.body) right.append(element(doc, 'p', '', text));
    if (entry.needs?.length && !overleaf) {
      const needs = element(doc, 'ul');
      for (const { what, want, have, met } of entry.needs) needs.append(element(doc, 'li', met ? 'ev-done' : '', `${what}: ${want}, ${have} at hand`));
      right.append(needs);
    }
  };

  /** A long letter in a low window is written smaller: a page has no second side for what does not fit. */
  const fit = () => {
    for (let px = WRITTEN_PX; px >= SMALLEST_PX; px--) {
      right.style.fontSize = `${px}px`;
      if (!(right.scrollHeight > right.clientHeight)) return;
    }
  };

  return {
    show(view) {
      book.hidden = !view;
      if (!view) return;
      book.dataset.plain = String(view.plain);
      const section = view.sections[view.section]!;
      const entry = section.entries[view.entry];
      tabs.replaceChildren(...view.sections.map((one, i) => {
        const tab = element(doc, 'span', '', one.name);
        if (i === view.section) tab.setAttribute('aria-current', 'true');
        return tab;
      }));
      list(section, view.entry);
      page(entry, view.overleaf);
      fit();
      keys.textContent = [
        'A / D — part of the book', section.entries.length > 1 ? 'W / S — page' : null, entry?.back?.length ? 'F — turn it over' : null,
        entry?.action ?? null, view.plain ? 'T — handwriting' : 'T — plain type', 'Tab — close',
      ].filter(Boolean).join('   ·   ');
    },
  };
}

const SVG = 'http://www.w3.org/2000/svg';
const MARKS: Readonly<Record<string, string>> = { ring: '○', knock: '●', drum: '◎', rattle: '×' };

function sketch(doc: Document, { line, marks }: NonNullable<LedgerSection['sketch']>): SVGSVGElement {
  const all = [...line, ...marks.map(({ x, z }) => [x, z] as const)];
  const [x0, x1] = [Math.min(...all.map(([x]) => x)) - 1, Math.max(...all.map(([x]) => x)) + 1];
  const [z0, z1] = [Math.min(...all.map(([, z]) => z)) - 1, Math.max(...all.map(([, z]) => z)) + 1];
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `${x0} ${z0} ${x1 - x0} ${z1 - z0}`);
  svg.setAttribute('class', 'ev-ledger-hill');
  const path = doc.createElementNS(SVG, 'path');
  path.setAttribute('d', line.map(([x, z], i) => `${i ? 'L' : 'M'}${x} ${z}`).join(' '));
  svg.append(path);
  for (const { x, z, sound } of marks) {
    const mark = doc.createElementNS(SVG, 'text');
    mark.setAttribute('x', String(x));
    mark.setAttribute('y', String(z));
    mark.textContent = MARKS[sound] ?? '·';
    svg.append(mark);
  }
  return svg;
}
