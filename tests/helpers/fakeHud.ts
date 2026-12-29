/**
 * Just enough DOM for `createHud`, with a canvas that records its transforms, fills and paths, in drawing order.
 * The same stand-in as tests/anvil-strip-mirror.test.ts, with each fill's colour kept, for the bench strip tests.
 */
import { createHud } from '../../src/ui';

export interface CanvasCall { op: string; args: number[]; transform: string; fillStyle: string }
interface FakeNode { className: string; textContent: string; children: FakeNode[] }

export function fakeHud() {
  const calls: CanvasCall[] = [];
  let transform = 'identity';
  class Node {
    className = ''; textContent = ''; hidden = false; width = 0; height = 0;
    dataset: Record<string, string> = {}; style: Record<string, string> = {}; children: Node[] = [];
    constructor(readonly tag: string, readonly ownerDocument: unknown) {}
    get classList() { return { toggle() {}, remove() {}, add() {} }; }
    append(...nodes: Node[]) { this.children.push(...nodes); }
    replaceChildren(...nodes: Node[]) { this.children = nodes; }
    setAttribute() {}
    addEventListener() {}
    getContext() {
      const ctx: Record<string, unknown> = { fillStyle: '' };
      return new Proxy(ctx, {
        get: (t, k) => {
          if (k === 'setTransform') return (...a: number[]) => void (transform = a.join(',') === '1,0,0,1,0,0' ? 'identity' : a.join(','));
          if (k === 'fillRect' || k === 'moveTo' || k === 'lineTo') {
            return (...a: number[]) => void calls.push({ op: k, args: a, transform, fillStyle: String(t.fillStyle) });
          }
          if (k === 'measureText') return () => ({ width: 10 });
          return k in t ? t[k as string] : () => {};
        },
        set: (t, k, v) => ((t[k as string] = v), true),
      });
    }
  }
  const doc = { createElement: (tag: string) => new Node(tag, doc), createElementNS: (_: string, tag: string) => new Node(tag, doc) };
  const root = new Node('div', doc);
  const find = (node: FakeNode, name: string): FakeNode | undefined =>
    node.className === name ? node : node.children.map((n) => find(n, name)).find(Boolean);
  return {
    calls, root, hud: createHud(root as unknown as HTMLElement),
    /** The strip's end labels, left then right, as shown. */
    ends: () => find(root as unknown as FakeNode, 'ev-ends')!.children.map((n) => n.textContent),
  };
}
