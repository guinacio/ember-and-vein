/** The settings panel on the title card. Vitest runs in node here, so a minimal fake DOM stands in. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type GameSettings } from '../src/contracts/settings';
import { createHud } from '../src/ui';

type Listener = (event: FakeEvent) => void;
interface FakeEvent {
  type: string;
  stopped: boolean;
  stopPropagation(): void;
}

class FakeNode {
  className = '';
  textContent = '';
  type = '';
  hidden = false;
  width = 0;
  height = 0;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  attrs: Record<string, string> = {};
  children: FakeNode[] = [];
  parent: FakeNode | null = null;
  listeners = new Map<string, Listener[]>();
  constructor(
    readonly tag: string,
    readonly ownerDocument: FakeDocument,
  ) {}
  get classList() {
    return { toggle: () => {}, remove: () => {} };
  }
  append(...nodes: FakeNode[]) {
    for (const n of nodes) {
      n.parent = this;
      this.children.push(n);
    }
  }
  replaceChildren(...nodes: FakeNode[]) {
    this.children.splice(0);
    this.append(...nodes);
  }
  setAttribute(name: string, value: string) {
    this.attrs[name] = value;
  }
  addEventListener(type: string, fn: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  getContext() {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }
  /** Bubbles up the parent chain until a listener stops it. */
  dispatch(type: string) {
    const event: FakeEvent = { type, stopped: false, stopPropagation() { this.stopped = true; } };
    for (let n: FakeNode | null = this; n && !event.stopped; n = n.parent) {
      for (const fn of n.listeners.get(type) ?? []) fn(event);
    }
  }
  find(pred: (n: FakeNode) => boolean): FakeNode | undefined {
    if (pred(this)) return this;
    for (const c of this.children) {
      const hit = c.find(pred);
      if (hit) return hit;
    }
    return undefined;
  }
}

class FakeDocument extends FakeNode {
  constructor() {
    super('#document', null as never);
  }
  createElement(tag: string) {
    return new FakeNode(tag, this);
  }
  createElementNS(_ns: string, tag: string) {
    return new FakeNode(tag, this);
  }
}

function setup() {
  const doc = new FakeDocument();
  const root = doc.createElement('div');
  doc.append(root);
  const hud = createHud(root as unknown as HTMLElement);
  const click = (pred: (n: FakeNode) => boolean) => {
    const node = root.find(pred);
    if (!node) throw new Error('control not found');
    node.dispatch('click');
    return node;
  };
  const byText = (text: string) => (n: FakeNode) => n.tag === 'button' && n.textContent === text;
  const bySetting = (name: string) => (n: FakeNode) => n.tag === 'button' && n.dataset.setting === name;
  return { doc, root, hud, click, byText, bySetting };
}

const start: GameSettings = { ...DEFAULT_SETTINGS, heatingPace: 'workshop', realDamage: false };

describe('HUD settings panel', () => {
  it('renders the current values with aria-pressed', () => {
    const { root, hud, byText, bySetting } = setup();
    hud.setSettings({ ...DEFAULT_SETTINGS, heatingPace: 'realistic', realDamage: true }, () => {});
    expect(root.find((n) => n.className === 'ev-settings')).toBeDefined();
    expect(root.find(byText('Workshop'))!.attrs['aria-pressed']).toBe('false');
    expect(root.find(byText('Realistic'))!.attrs['aria-pressed']).toBe('true');
    expect(root.find(bySetting('realDamage'))!.attrs['aria-pressed']).toBe('true');
  });

  it('Realistic reports the pace and keeps real damage', () => {
    const { hud, click, byText } = setup();
    const calls: GameSettings[] = [];
    hud.setSettings({ ...DEFAULT_SETTINGS, heatingPace: 'workshop', realDamage: true }, (s) => calls.push(s));
    click(byText('Realistic'));
    expect(calls).toEqual([{ ...DEFAULT_SETTINGS, heatingPace: 'realistic', realDamage: true }]);
  });

  it('toggles real damage on and off', () => {
    const { root, hud, click, bySetting } = setup();
    const calls: GameSettings[] = [];
    hud.setSettings(start, (s) => calls.push(s));
    click(bySetting('realDamage'));
    expect(root.find(bySetting('realDamage'))!.attrs['aria-pressed']).toBe('true');
    click(bySetting('realDamage'));
    expect(calls).toEqual([
      { ...DEFAULT_SETTINGS, heatingPace: 'workshop', realDamage: true },
      { ...DEFAULT_SETTINGS, heatingPace: 'workshop', realDamage: false },
    ]);
  });

  it('shows each game the switches that do something in it, and none is named like a game', () => {
    const { root, hud, click, bySetting } = setup();
    const calls: GameSettings[] = [];
    hud.setSettings(start, (s) => calls.push(s));
    const panel = root.find((n) => n.className === 'ev-settings')!;
    const shown = () => panel.children.filter((row) => row.className === 'ev-setting' && !row.hidden).map((row) => row.dataset.setting ?? row.children[0]!.dataset.setting);
    expect(shown()).toEqual(['heatingPace', 'realDamage']);
    expect(panel.find((n) => /drilling/.test(n.textContent))).toBeUndefined();
    hud.setModes('journey', () => {});
    expect(shown()).toEqual(['heatingPace', 'journeyDamage', 'captions', 'steadyView']);
    expect(panel.find((n) => /drilling/.test(n.textContent))).toBeDefined();
    for (const setting of ['journeyDamage', 'captions', 'steadyView']) click(bySetting(setting));
    expect(calls.at(-1)).toEqual({ ...DEFAULT_SETTINGS, journeyDamage: false, captions: false, steadyView: true });
    // A button that says "Journey" is the choice of game, for a screen reader and for the browser tests alike.
    expect(panel.find((n) => n.tag === 'button' && /journey|free forge/i.test(n.textContent))).toBeUndefined();
  });

  it('keeps clicks inside the panel from reaching the document', () => {
    const { doc, root, hud, click, byText } = setup();
    hud.setSettings(start, () => {});
    const reached: string[] = [];
    for (const type of ['click', 'mousedown', 'pointerdown']) doc.addEventListener(type, () => reached.push(type));
    const button = click(byText('Realistic'));
    button.dispatch('mousedown');
    button.dispatch('pointerdown');
    root.find((n) => n.className === 'ev-settings')!.dispatch('click');
    expect(reached).toEqual([]);
  });

  it('replaces the callback when called again', () => {
    const { hud, click, byText } = setup();
    const first: GameSettings[] = [];
    const second: GameSettings[] = [];
    hud.setSettings(start, (s) => first.push(s));
    hud.setSettings({ ...DEFAULT_SETTINGS, heatingPace: 'realistic', realDamage: false }, (s) => second.push(s));
    click(byText('Workshop'));
    expect(first).toEqual([]);
    expect(second).toEqual([{ ...DEFAULT_SETTINGS, heatingPace: 'workshop', realDamage: false }]);
  });
});

describe('HUD choice of game', () => {
  const byMode = (mode: string) => (n: FakeNode) => n.tag === 'button' && n.dataset.mode === mode;

  it('is hidden until the game offers it', () => {
    const { root, hud } = setup();
    const panel = root.find((n) => n.className === 'ev-modes')!;
    expect(panel.hidden).toBe(true);
    hud.setModes('forge', () => {});
    expect(panel.hidden).toBe(false);
  });

  it('marks the current one and reports only the other', () => {
    const { root, hud, click } = setup();
    const chosen: string[] = [];
    hud.setModes('forge', (mode) => chosen.push(mode));
    expect(root.find(byMode('forge'))!.attrs['aria-pressed']).toBe('true');
    expect(root.find(byMode('journey'))!.attrs['aria-pressed']).toBe('false');
    click(byMode('forge'));
    expect(chosen).toEqual([]);
    click(byMode('journey'));
    expect(chosen).toEqual(['journey']);
  });
});
