/**
 * Regression: headless Chromium honoured the game's requestPointerLock() and clipped the real
 * desktop cursor to the test viewport.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const e2e = new URL('../e2e/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, e2e), 'utf8');

describe('browser tests never take the real mouse', () => {
  it('every spec gets its `test` from the fixtures that fake pointer lock', () => {
    const specs = readdirSync(e2e).filter((name) => name.endsWith('.spec.ts'));
    expect(specs.length).toBeGreaterThan(0);
    for (const name of specs) {
      expect(read(name), name).toMatch(/from '\.\/fixtures'/);
      expect(read(name), name).not.toMatch(/import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*'@playwright\/test'/);
    }
    expect(read('fixtures.ts')).toContain('fake-pointer-lock.js');
  });

  it('the fake replaces the native lock and reports changes like the real one', async () => {
    const real = () => {
      throw new Error('the real pointer lock was reached');
    };
    class Element {
      requestPointerLock(): unknown {
        return real();
      }
    }
    class Document {
      events: string[] = [];
      get pointerLockElement(): unknown {
        return null;
      }
      exitPointerLock(): void {
        real();
      }
      dispatchEvent(event: { type: string }): void {
        this.events.push(event.type);
      }
    }
    class Event {
      constructor(readonly type: string) {}
    }
    const document = new Document();
    runInNewContext(read('fake-pointer-lock.js'), { Element, Document, Event, document, window: {}, queueMicrotask });

    const canvas = new Element();
    await canvas.requestPointerLock();
    expect(document.pointerLockElement).toBe(canvas);
    document.exitPointerLock();
    expect(document.pointerLockElement).toBeNull();
    await Promise.resolve();
    expect(document.events).toEqual(['pointerlockchange', 'pointerlockchange']);
  });
});
