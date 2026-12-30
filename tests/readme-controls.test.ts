/**
 * The README's controls tables and the title card (`CONTROL_GROUPS`) list the same keys, group for group. Keys are
 * compared by name, not by wording: "Hold left mouse, then release" and "Hold left mouse" are both LMB. A deliberate
 * difference goes in `ALLOWED` with its reason, and an entry the tables no longer need fails the test.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTROL_GROUPS } from '../src/ui/logic';

/** README table (the second header cell) → title card group heading. */
const GROUPS = {
  'In the workshop': 'In the smithy',
  'At the anvil': 'At the anvil',
  'At the vise': 'At the vise',
  'At the grindstone': 'At the grindstone',
  'On your back and in your hands': 'On your back and in your hands',
  'In the hill': 'In the hill',
  'At the furnace, the stone and the stump': 'At the furnace, the stone and the stump',
} as const;

type Side = 'readmeOnly' | 'cardOnly';
/** Group heading → keys that one side lists and the other deliberately does not, and why. */
const ALLOWED: Record<string, Partial<Record<Side, Record<string, string>>>> = {};

const NAMED = new Set(['Shift', 'Space', 'Esc', 'F2', 'F3', 'Backspace', 'Tab']);

/**
 * The keys a first-column cell names. Mouse buttons become LMB / RMB, scrolling becomes Wheel, other mouse use is
 * Mouse; a lone capital or digit is a key; the "within 3 s" of the Backspace row is a time, not the 3 key.
 */
function keysOf(cell: string): Set<string> {
  const keys = new Set<string>();
  const text = cell
    .replace(/\bwithin \d+ ?s\b/g, '')
    .replace(/\bleft mouse\b/gi, 'LMB')
    .replace(/\bright mouse\b/gi, 'RMB')
    .replace(/\b(wheel|scroll)\b/gi, 'Wheel')
    .replace(/\bmouse\b/gi, 'Mouse');
  for (const word of text.split(/[^A-Za-z0-9]+/)) {
    if (/^[A-Z0-9]$/.test(word) || NAMED.has(word) || word === 'LMB' || word === 'RMB' || word === 'Wheel' || word === 'Mouse') {
      keys.add(word);
    }
  }
  return keys;
}

/** The README's "Input | <group>" tables, by group name, as the keys of each row's first cell. */
function readmeKeys(): Map<string, Set<string>> {
  const lines = readFileSync(new URL('../README.md', import.meta.url), 'utf8').split(/\r?\n/);
  const tables = new Map<string, Set<string>>();
  let current: Set<string> | null = null;
  for (const line of lines) {
    const header = /^\|\s*Input\s*\|\s*([^|]+?)\s*\|\s*$/.exec(line);
    if (header) {
      current = new Set();
      tables.set(header[1]!, current);
      continue;
    }
    if (!line.startsWith('|')) {
      current = null;
      continue;
    }
    if (!current || /^\|\s*-/.test(line)) continue;
    const first = line.split('|')[1]!;
    for (const key of keysOf(first)) current.add(key);
  }
  return tables;
}

const cardKeys = (heading: string): Set<string> => {
  const group = CONTROL_GROUPS.find((g) => g.heading === heading);
  expect(group, `the card has a "${heading}" group`).toBeDefined();
  return new Set(group!.controls.flatMap(([keys]) => [...keysOf(keys)]));
};

describe('keysOf', () => {
  it('reads key names out of a free-form cell', () => {
    expect([...keysOf('W A S D / mouse')]).toEqual(['W', 'A', 'S', 'D', 'Mouse']);
    expect([...keysOf('Left mouse at the bellows or with the bar in the hearth')]).toEqual(['LMB']);
    expect([...keysOf('Hold (Shift +) left mouse')]).toEqual(['Shift', 'LMB']);
    expect([...keysOf('Hold right mouse + move up or down')]).toEqual(['RMB']);
    expect([...keysOf('Mouse left or right')]).toEqual(['Mouse']);
    expect([...keysOf('Backspace twice within 3 s')]).toEqual(['Backspace']);
    expect([...keysOf('Scroll / Q')]).toEqual(['Wheel', 'Q']);
    expect([...keysOf('Q at the rack, before the piece there is worked')]).toEqual(['Q']);
    expect([...keysOf('1 / 2 / 3 / 4')]).toEqual(['1', '2', '3', '4']);
  });
});

describe('README controls tables and the title card', () => {
  const readme = readmeKeys();

  it('finds one table per card group', () => {
    expect([...readme.keys()].sort()).toEqual(Object.keys(GROUPS).sort());
    expect(CONTROL_GROUPS.map((g) => g.heading).sort()).toEqual(Object.values(GROUPS).sort());
  });

  for (const [table, heading] of Object.entries(GROUPS)) {
    it(`"${heading}" lists the keys of the README's "${table}" table, and no others`, () => {
      const inReadme = readme.get(table)!;
      const onCard = cardKeys(heading);
      const allowed = ALLOWED[heading] ?? {};
      const readmeOnly = [...inReadme].filter((k) => !onCard.has(k) && !(k in (allowed.readmeOnly ?? {})));
      const cardOnly = [...onCard].filter((k) => !inReadme.has(k) && !(k in (allowed.cardOnly ?? {})));
      expect(readmeOnly, 'in the README table but not on the card').toEqual([]);
      expect(cardOnly, 'on the card but not in the README table').toEqual([]);
    });
  }

  it('keeps no allow-list entry the two lists no longer need', () => {
    for (const [heading, sides] of Object.entries(ALLOWED)) {
      const table = Object.entries(GROUPS).find(([, h]) => h === heading)![0];
      for (const key of Object.keys(sides.readmeOnly ?? {})) {
        expect(readme.get(table)!.has(key) && !cardKeys(heading).has(key), `${heading}: ${key}`).toBe(true);
      }
      for (const key of Object.keys(sides.cardOnly ?? {})) {
        expect(cardKeys(heading).has(key) && !readme.get(table)!.has(key), `${heading}: ${key}`).toBe(true);
      }
    }
  });
});
