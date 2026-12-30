/** Enforces the layering rules in PLAN.md. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../src');

/** Which sibling layers each layer may import from, besides itself. */
const ALLOWED: Record<string, readonly string[]> = {
  contracts: [],
  sim: ['contracts'],
  forge: ['contracts'],
  render: ['contracts'],
  world: ['contracts', 'render'],
  audio: ['contracts'],
  ui: ['contracts'],
  game: ['contracts'],
  rock: ['contracts'],
  smelt: ['contracts'],
  core: ['contracts', 'sim', 'forge', 'rock', 'smelt', 'render', 'world', 'audio', 'ui', 'game'],
};

/** Layers that must run without a renderer. */
const NO_THREE = new Set(['sim', 'forge', 'rock', 'smelt', 'audio', 'ui']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

function imports(path: string): { spec: string; typeOnly: boolean }[] {
  const source = readFileSync(path, 'utf8');
  const pattern = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^'"\n;]*?\{[^}]*\}\s*from\s*|[^'"\n;]*?from\s*)?['"]([^'"]+)['"]/g;
  return [...source.matchAll(pattern)].map((m) => ({ spec: m[2]!, typeOnly: Boolean(m[1]) }));
}

describe('module boundaries', () => {
  const layered = files(SRC)
    .map((path) => ({ path, rel: relative(SRC, path).split(sep) }))
    .filter((f) => f.rel.length > 1);

  it('every layer folder is declared', () => {
    expect([...new Set(layered.map((f) => f.rel[0]!))].filter((l) => !(l in ALLOWED))).toEqual([]);
  });

  it('layers only import what they are allowed to', () => {
    const violations: string[] = [];
    for (const { path, rel } of layered) {
      const layer = rel[0]!;
      for (const { spec, typeOnly } of imports(path)) {
        const where = `${rel.join('/')} -> ${spec}`;
        if (spec.startsWith('.')) {
          const target = relative(SRC, resolve(dirname(path), spec)).split(sep)[0]!;
          if (target !== layer && !ALLOWED[layer]?.includes(target)) violations.push(where);
        } else if (spec === 'three' || spec.startsWith('three/')) {
          if (NO_THREE.has(layer) || (layer === 'contracts' && !typeOnly)) violations.push(where);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
