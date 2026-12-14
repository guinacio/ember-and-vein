import { afterEach, describe, expect, it, vi } from 'vitest';
import { cancelsKeyDefault, createInput } from '../src/core/input';

describe('cancelsKeyDefault', () => {
  it('always owns F2 and F3', () => {
    for (const active of [true, false]) {
      expect(cancelsKeyDefault('F2', active)).toBe(true);
      expect(cancelsKeyDefault('F3', active)).toBe(true);
    }
  });

  it('owns Space and Backspace only while the game is active', () => {
    for (const code of ['Space', 'Backspace']) {
      expect(cancelsKeyDefault(code, true)).toBe(true);
      expect(cancelsKeyDefault(code, false)).toBe(false);
    }
  });

  it('leaves every other key alone, so Enter and Tab keep working on the pause screen', () => {
    for (const code of ['Enter', 'Tab', 'KeyE', 'Escape']) {
      expect(cancelsKeyDefault(code, true)).toBe(false);
      expect(cancelsKeyDefault(code, false)).toBe(false);
    }
  });
});

/** The real listener, on stand-ins for the window and the document: no DOM is needed to drive it. */
function rig() {
  const windowHandlers = new Map<string, (event: never) => void>();
  const doc = { pointerLockElement: null as unknown, addEventListener: vi.fn() };
  vi.stubGlobal('window', { addEventListener: (type: string, fn: (event: never) => void) => windowHandlers.set(type, fn) });
  vi.stubGlobal('document', doc);
  const canvas = { addEventListener: vi.fn(), requestPointerLock: vi.fn() };
  const input = createInput(canvas as unknown as HTMLCanvasElement, () => {});
  const keydown = (code: string) => {
    const event = { code, repeat: false, preventDefault: vi.fn() };
    windowHandlers.get('keydown')!(event as never);
    return event;
  };
  return { input, keydown, lock: () => (doc.pointerLockElement = canvas) };
}

describe('createInput keydown', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lets Space press a focused button on the pause screen, yet still counts it for the game', () => {
    const { input, keydown } = rig();
    expect(input.active()).toBe(false);
    expect(keydown('Space').preventDefault).not.toHaveBeenCalled();
    expect(keydown('Backspace').preventDefault).not.toHaveBeenCalled();
    expect(keydown('F3').preventDefault).toHaveBeenCalled();
    // The keys still reach the game's keyboard: only the browser default is left alone.
    for (const code of ['Space', 'Backspace', 'F3']) {
      expect(input.pressed(code)).toBe(true);
      expect(input.held(code)).toBe(true);
    }
  });

  it('cancels Space and Backspace once the pointer is locked, and when tooling forces the game active', () => {
    const { input, keydown, lock } = rig();
    lock();
    expect(input.active()).toBe(true);
    expect(keydown('Space').preventDefault).toHaveBeenCalled();
    expect(keydown('Backspace').preventDefault).toHaveBeenCalled();
    expect(input.pressed('Space')).toBe(true);
    expect(input.pressed('Backspace')).toBe(true);

    const forced = rig();
    forced.input.forceActive(true);
    expect(forced.keydown('Space').preventDefault).toHaveBeenCalled();
  });
});
