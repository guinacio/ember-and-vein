/**
 * The prompt line: its words leave the page with the fade, so a hidden prompt never shows a station's old hints. And the
 * keys, which nobody is shown before they ask.
 */
import { describe, expect, it } from 'vitest';
import { createHud } from '../src/ui';

type Listener = (event: { stopPropagation(): void }) => void;

class FakeNode {
  className = '';
  textContent = '';
  hidden = false;
  width = 0;
  height = 0;
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  children: FakeNode[] = [];
  listeners = new Map<string, Listener[]>();
  private classes = new Set<string>();
  constructor(readonly tag: string, readonly ownerDocument: FakeDocument) {}
  get classList() {
    return {
      toggle: (name: string, on?: boolean) => {
        const want = on ?? !this.classes.has(name);
        if (want) this.classes.add(name);
        else this.classes.delete(name);
        return want;
      },
      remove: (name: string) => void this.classes.delete(name),
      contains: (name: string) => this.classes.has(name) || this.className.split(' ').includes(name),
    };
  }
  append(...nodes: FakeNode[]) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: FakeNode[]) {
    this.children.splice(0, this.children.length, ...nodes);
  }
  setAttribute() {}
  addEventListener(type: string, fn: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  getContext() {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }
  fire(type: string) {
    for (const fn of this.listeners.get(type) ?? []) fn({ stopPropagation() {} });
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
  const hud = createHud(root as unknown as HTMLElement);
  const named = (name: string) => root.find((n) => n.className.split(' ').includes(name))!;
  return { hud, named, prompt: named('ev-prompt') };
}

const ANVIL_HINT = 'LMB strike   ·   A / D slide along   ·   E take';
const TUB_HINT = 'E — plunge it in the tub   ·   Shift+E — lay it in flat   ·   hottest 150 °C';

describe('HUD prompt', () => {
  it('shows a prompt, and keeps its words while it fades out', () => {
    const { hud, prompt } = setup();
    hud.setPrompt(ANVIL_HINT);
    expect(prompt.textContent).toBe(ANVIL_HINT);
    expect(prompt.classList.contains('ev-show')).toBe(true);
    hud.setPrompt(null);
    expect(prompt.classList.contains('ev-show')).toBe(false);
    expect(prompt.textContent).toBe(ANVIL_HINT);
  });

  it('empties a hidden prompt once the fade ends: the anvil hints do not outlive a scrap that returns to the rack', () => {
    const { hud, prompt } = setup();
    hud.setPrompt(ANVIL_HINT);
    hud.setPrompt(null);
    prompt.fire('transitionend');
    expect(prompt.textContent).toBe('');
  });

  it('empties the tub hints the same way when a scrap leaves nothing to prompt for', () => {
    const { hud, prompt } = setup();
    hud.setPrompt(TUB_HINT);
    hud.setPrompt(null);
    prompt.fire('transitionend');
    expect(prompt.textContent).toBe('');
  });

  it('leaves a prompt that came back before the fade ended', () => {
    const { hud, prompt } = setup();
    hud.setPrompt(TUB_HINT);
    hud.setPrompt(null);
    hud.setPrompt('E — take the bar in the tongs');
    prompt.fire('transitionend');
    expect(prompt.textContent).toBe('E — take the bar in the tongs');
  });
});

describe('the keys', () => {
  const lists = (title: FakeNode) => title.children.filter((n) => n.className === 'ev-controls');

  it('are folded on the title card of either game until the player asks, and then are those of that game', () => {
    const { hud, named } = setup(), title = named('ev-title');
    for (const mode of ['journey', 'forge'] as const) {
      hud.setModes(mode, () => {});
      expect(lists(title).map((list) => list.hidden), mode).toEqual([true, true]);
    }
    named('ev-keys').fire('click');
    expect(lists(title).filter((list) => !list.hidden).map((list) => list.dataset.mode)).toEqual(['forge']);
    hud.setModes('journey', () => {});
    expect(lists(title).filter((list) => !list.hidden).map((list) => list.dataset.mode)).toEqual(['journey']);
    named('ev-keys').fire('click');
    expect(lists(title).every((list) => list.hidden)).toBe(true);
  });

  it('of one place show beside the work, and go', () => {
    const { hud, named } = setup(), here = named('ev-here');
    expect(here.hidden).toBe(true);
    hud.setModes('journey', () => {});
    hud.setKeys('anvil');
    expect(here.hidden).toBe(false);
    expect(here.find((n) => n.textContent === 'At the anvil')).toBeDefined();
    expect(here.find((n) => n.textContent === 'In the hill')).toBeUndefined();
    hud.setKeys(null);
    expect(here.hidden).toBe(true);
  });
});
