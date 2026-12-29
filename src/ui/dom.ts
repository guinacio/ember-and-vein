/** Small builders for the HUD's DOM. Text always goes in through textContent. */
import type { GameMode } from '../contracts/presentation';
import { controlsIn, TITLE } from './logic';

export function element<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** The lower third of a circle of radius 16 about the reticle, drawn left to right. */
const ARC = 'M 10.14 32 A 16 16 0 0 0 37.86 32';

export function chargeArc(doc: Document): { svg: SVGSVGElement; fill: SVGPathElement } {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'ev-charge');
  svg.setAttribute('viewBox', '0 0 48 48');
  const path = (className: string) => {
    const node = doc.createElementNS(SVG_NS, 'path');
    node.setAttribute('class', className);
    node.setAttribute('d', ARC);
    // Normalised length, so the dash offset is simply 1 - charge.
    node.setAttribute('pathLength', '1');
    svg.append(node);
    return node;
  };
  path('ev-track');
  return { svg, fill: path('ev-fill') };
}

export interface TitleCard {
  node: HTMLElement;
  /** Its first words and its keys are those of this game. */
  show(mode: GameMode): void;
}

export function titleCard(doc: Document, modes: HTMLElement, settings: HTMLElement): TitleCard {
  const node = element(doc, 'div', 'ev-title');
  const first = element(doc, 'p', 'ev-first');
  const controls = element(doc, 'div', 'ev-controls');
  node.append(
    element(doc, 'h1', '', TITLE.name),
    element(doc, 'p', 'ev-mood', TITLE.mood),
    first,
    modes,
    element(doc, 'p', 'ev-enter', TITLE.enter),
    controls,
    settings,
  );
  const show = (mode: GameMode) => {
    first.textContent = TITLE.first[mode];
    controls.dataset.mode = mode;
    controls.replaceChildren(...controlsIn(mode).map((group) => {
      const list = element(doc, 'dl');
      list.append(element(doc, 'h2', '', group.heading));
      for (const [keys, action] of group.controls) list.append(element(doc, 'dt', '', keys), element(doc, 'dd', '', action));
      return list;
    }));
  };
  show('forge');
  return { node, show };
}
