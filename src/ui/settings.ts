/** The settings block on the title card: heating pace (segmented) and real damage (toggle). */
import type { GameSettings, HeatingPace } from '../contracts/settings';
import { DEFAULT_SETTINGS } from '../contracts/settings';
import { element } from './dom';

const PACES: readonly { value: HeatingPace; label: string; hint: string }[] = [
  { value: 'workshop', label: 'Workshop', hint: 'coals heat 3.5× faster' },
  { value: 'realistic', label: 'Realistic', hint: 'true forge times' },
];

export interface SettingsPanel {
  node: HTMLElement;
  /** Shows `current`; the player's changes call `onChange` with the whole new value. */
  set(current: GameSettings, onChange: (next: GameSettings) => void): void;
}

export function settingsPanel(doc: Document): SettingsPanel {
  let current: GameSettings = { ...DEFAULT_SETTINGS };
  let onChange: (next: GameSettings) => void = () => {};

  const node = element(doc, 'div', 'ev-settings');
  node.setAttribute('role', 'group');
  node.setAttribute('aria-label', 'Settings');
  // The HUD lets clicks fall through to the canvas, whose mousedown enters play (src/core/input.ts). Anything
  // pressed in this panel must stop here.
  for (const type of ['click', 'pointerdown', 'mousedown', 'dblclick']) {
    node.addEventListener(type, (event) => event.stopPropagation());
  }

  const button = (className: string, label: string): HTMLButtonElement => {
    const b = element(doc, 'button', className, label);
    b.type = 'button';
    return b;
  };
  const apply = (patch: Partial<GameSettings>) => {
    current = { ...current, ...patch };
    render();
    onChange(current);
  };

  const paceRow = element(doc, 'div', 'ev-setting');
  paceRow.dataset.setting = 'heatingPace';
  paceRow.setAttribute('role', 'group');
  paceRow.setAttribute('aria-label', 'Heating pace');
  const paceButtons = new Map<HeatingPace, HTMLButtonElement>();
  const paceHint = element(doc, 'span', 'ev-hint');
  const segments = element(doc, 'div', 'ev-segments');
  for (const pace of PACES) {
    const b = button('ev-option', pace.label);
    b.dataset.value = pace.value;
    b.addEventListener('click', () => apply({ heatingPace: pace.value }));
    paceButtons.set(pace.value, b);
    segments.append(b);
  }
  paceRow.append(element(doc, 'span', 'ev-label', 'Heating pace'), segments, paceHint);

  const damageRow = element(doc, 'div', 'ev-setting');
  const damage = button('ev-option ev-toggle', 'Real damage');
  damage.dataset.setting = 'realDamage';
  damage.addEventListener('click', () => apply({ realDamage: !current.realDamage }));
  const damageState = element(doc, 'span', 'ev-state');
  damage.append(damageState);
  damageRow.append(
    damage,
    element(doc, 'span', 'ev-hint', 'burnt steel crumbles, cracks grow in the quench'),
  );

  const render = () => {
    for (const pace of PACES) {
      paceButtons.get(pace.value)!.setAttribute('aria-pressed', String(current.heatingPace === pace.value));
    }
    paceHint.textContent = PACES.find((p) => p.value === current.heatingPace)!.hint;
    damage.setAttribute('aria-pressed', String(current.realDamage));
    damageState.textContent = current.realDamage ? 'on' : 'off';
  };

  node.append(element(doc, 'h2', '', 'Settings'), paceRow, damageRow);
  render();

  return {
    node,
    set(next, callback) {
      current = { ...next };
      onChange = callback;
      render();
    },
  };
}
