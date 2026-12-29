/** The settings block on the title card: the pace, and what can be turned on and off (docs/06 §7). */
import type { GameMode } from '../contracts/presentation';
import type { GameSettings, HeatingPace } from '../contracts/settings';
import { DEFAULT_SETTINGS } from '../contracts/settings';
import { element, keepPresses } from './dom';

const PACES: readonly { value: HeatingPace; label: string; hint: Readonly<Record<GameMode, string>> }[] = [
  { value: 'workshop', label: 'Workshop', hint: { forge: 'heating 3.5× faster', journey: 'heating 3.5× and drilling 8× faster' } },
  { value: 'realistic', label: 'Realistic', hint: { forge: 'true times', journey: 'true times' } },
];

/** Each game shows the switches that do something in it. */
type Toggle = Exclude<keyof GameSettings, 'heatingPace'>;
const TOGGLES: readonly { setting: Toggle; in: GameMode; label: string; hint: string }[] = [
  { setting: 'realDamage', in: 'forge', label: 'Real damage', hint: 'burnt steel crumbles, cracks grow in the quench' },
  { setting: 'journeyDamage', in: 'journey', label: 'Tools really break', hint: 'the commissions rest on it' },
  { setting: 'captions', in: 'journey', label: 'Captions', hint: 'words for sounds that matter' },
  { setting: 'steadyView', in: 'journey', label: 'Steady view', hint: 'no jolts from blows and falling rock' },
];

export interface SettingsPanel {
  node: HTMLElement;
  /** Shows `current`; the player's changes call `onChange` with the whole new value. */
  set(current: GameSettings, onChange: (next: GameSettings) => void): void;
  /** Its rows are those of this game. */
  show(mode: GameMode): void;
}

export function settingsPanel(doc: Document): SettingsPanel {
  let current: GameSettings = { ...DEFAULT_SETTINGS };
  let onChange: (next: GameSettings) => void = () => {};
  let mode: GameMode = 'forge';

  const node = element(doc, 'div', 'ev-settings');
  node.setAttribute('role', 'group');
  node.setAttribute('aria-label', 'Settings');
  keepPresses(node);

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
  paceRow.setAttribute('aria-label', 'Pace');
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
  paceRow.append(element(doc, 'span', 'ev-label', 'Pace'), segments, paceHint);

  const toggles = TOGGLES.map(({ setting, in: game, label, hint }) => {
    const row = element(doc, 'div', 'ev-setting');
    const node = button('ev-option ev-toggle', label);
    node.dataset.setting = setting;
    node.addEventListener('click', () => apply({ [setting]: !current[setting] }));
    const state = element(doc, 'span', 'ev-state');
    node.append(state);
    row.append(node, element(doc, 'span', 'ev-hint', hint));
    return { setting, game, row, node, state };
  });

  const render = () => {
    for (const pace of PACES) {
      paceButtons.get(pace.value)!.setAttribute('aria-pressed', String(current.heatingPace === pace.value));
    }
    paceHint.textContent = PACES.find((p) => p.value === current.heatingPace)!.hint[mode];
    for (const { setting, game, row, node: toggle, state } of toggles) {
      row.hidden = game !== mode;
      toggle.setAttribute('aria-pressed', String(current[setting]));
      state.textContent = current[setting] ? 'on' : 'off';
    }
  };

  node.append(element(doc, 'h2', '', 'Settings'), paceRow, ...toggles.map(({ row }) => row));
  render();

  return {
    node,
    set(next, callback) {
      current = { ...next };
      onChange = callback;
      render();
    },
    show(next) {
      mode = next;
      render();
    },
  };
}
