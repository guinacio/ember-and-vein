/** Small builders for the HUD's DOM. Text always goes in through textContent. */
import type { GameMode } from '../contracts/presentation';
import { controlsIn, TITLE, type ControlGroup } from './logic';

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

/** Keys and what they do, a list for each place. */
export function keyLists(doc: Document, groups: readonly ControlGroup[]): HTMLElement {
  const lists = element(doc, 'div', 'ev-controls');
  for (const group of groups) {
    const list = element(doc, 'dl');
    list.append(element(doc, 'h2', '', group.heading));
    for (const [keys, action] of group.controls) list.append(element(doc, 'dt', '', keys), element(doc, 'dd', '', action));
    lists.append(list);
  }
  return lists;
}

/**
 * The HUD lets clicks fall through to the canvas, whose mousedown enters play (`src/core/input.ts`). What can be pressed
 * on the title card keeps its presses to itself.
 */
export function keepPresses(node: HTMLElement): void {
  for (const type of ['click', 'pointerdown', 'mousedown', 'dblclick']) node.addEventListener(type, (event) => event.stopPropagation());
}

export interface TitleCard {
  node: HTMLElement;
  /** Its keys are those of this game. */
  show(mode: GameMode): void;
}

export function titleCard(doc: Document, modes: HTMLElement, settings: HTMLElement): TitleCard {
  const node = element(doc, 'div', 'ev-title');
  const controls = (['forge', 'journey'] as const).map((mode) => {
    const lists = keyLists(doc, controlsIn(mode));
    lists.dataset.mode = mode;
    return { mode, lists };
  });
  // The game teaches them where they are met, so nobody has to read them before they go in.
  const keys = element(doc, 'button', 'ev-option ev-keys', TITLE.keys);
  keys.type = 'button';
  keepPresses(keys);
  let current: GameMode = 'forge', open = false;
  const fold = () => {
    keys.setAttribute('aria-expanded', String(open));
    node.dataset.keys = open ? 'open' : 'folded';
    for (const one of controls) one.lists.hidden = !open || one.mode !== current;
  };
  keys.addEventListener('click', () => {
    open = !open;
    fold();
  });
  node.append(
    element(doc, 'h1', '', TITLE.name),
    element(doc, 'p', 'ev-mood', TITLE.mood),
    modes,
    element(doc, 'p', 'ev-enter', TITLE.enter),
    settings,
    keys,
    ...controls.map(({ lists }) => lists),
  );
  fold();
  return {
    node,
    show(mode) {
      current = mode;
      fold();
    },
  };
}
