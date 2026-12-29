/** Which game the page plays, and changing it (docs/19 decision 6). */
import { describe, expect, it } from 'vitest';
import { changeMode, MODE_KEY, readMode } from '../src/core/mode';

const kept = (value: string | null) => ({ getItem: () => value });

describe('readMode', () => {
  it('is the Journey until the player chooses', () => {
    expect(readMode('', kept(null))).toBe('journey');
    expect(readMode('', undefined)).toBe('journey');
    expect(readMode('?mode=dig', kept('nonsense'))).toBe('journey');
  });
  it('is the last choice, unless the address says otherwise', () => {
    expect(readMode('', kept('forge'))).toBe('forge');
    expect(readMode('?mode=forge', kept('journey'))).toBe('forge');
  });
  it('survives a browser that blocks storage', () => {
    expect(readMode('', { getItem: () => { throw new Error('blocked'); } })).toBe('journey');
  });
});

it('changing over keeps the choice and the rest of the address', () => {
  const went: string[] = [];
  const stored: string[][] = [];
  const page = { href: 'http://localhost:5199/?debug=1#x', assign: (url: string | URL) => void went.push(String(url)) };
  changeMode('journey', page, { setItem: (...args) => void stored.push(args) });
  expect(stored).toEqual([[MODE_KEY, 'journey']]);
  expect(went).toEqual(['http://localhost:5199/?debug=1&mode=journey#x']);
  changeMode('forge', page, { setItem: () => { throw new Error('blocked'); } });
  expect(went[1]).toBe('http://localhost:5199/?debug=1&mode=forge#x');
});
