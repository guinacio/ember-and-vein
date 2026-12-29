/** The choice of game on the title card: a Journey, or the forge alone (docs/19 decision 6). */
import type { GameMode } from '../contracts/presentation';
import { element } from './dom';

const MODES: readonly { value: GameMode; label: string; hint: string }[] = [
  { value: 'journey', label: 'Journey', hint: 'a ruined smithy, a hill of iron ore, and nothing given' },
  { value: 'forge', label: 'Free forge', hint: 'steel on the rack and a finished smithy' },
];

export interface ModesPanel {
  node: HTMLElement;
  /** Marks `current`; pressing the other one calls `onChoose`. Hidden until this is first called. */
  set(current: GameMode, onChoose: (mode: GameMode) => void): void;
}

export function modesPanel(doc: Document): ModesPanel {
  let current: GameMode = 'forge';
  let onChoose: (mode: GameMode) => void = () => {};

  const node = element(doc, 'div', 'ev-modes');
  node.hidden = true;
  node.setAttribute('role', 'group');
  node.setAttribute('aria-label', 'Game');
  // As in the settings panel: a press here must not reach the canvas, whose mousedown enters play.
  for (const type of ['click', 'pointerdown', 'mousedown', 'dblclick']) {
    node.addEventListener(type, (event) => event.stopPropagation());
  }
  const hint = element(doc, 'span', 'ev-hint');
  const segments = element(doc, 'div', 'ev-segments');
  const buttons = MODES.map((mode) => {
    const button = element(doc, 'button', 'ev-option', mode.label);
    button.type = 'button';
    button.dataset.mode = mode.value;
    button.addEventListener('click', () => {
      if (mode.value !== current) onChoose(mode.value);
    });
    segments.append(button);
    return { button, mode };
  });
  node.append(segments, hint);

  return {
    node,
    set(next, callback) {
      current = next;
      onChoose = callback;
      node.hidden = false;
      for (const { button, mode } of buttons) button.setAttribute('aria-pressed', String(mode.value === current));
      hint.textContent = MODES.find((mode) => mode.value === current)!.hint;
    },
  };
}
