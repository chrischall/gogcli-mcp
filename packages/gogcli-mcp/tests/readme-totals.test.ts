import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Each sub-package README may state its total ("… — 83 in all"). Nothing else
// checks that number, and it went stale in three packages (#514).
const packagesDir = join(import.meta.dirname, '..', '..');
const stated = readdirSync(packagesDir).flatMap((pkg) => {
  const readme = join(packagesDir, pkg, 'README.md');
  const total = existsSync(readme) ? /\b(\d+) in all\b/.exec(readFileSync(readme, 'utf8'))?.[1] : undefined;
  return total === undefined ? [] : [{ pkg, total: Number(total) }];
});

describe('README tool totals', () => {
  it('finds the READMEs that state one', () => {
    expect(stated.length).toBeGreaterThan(0);
  });

  it.each(stated)('$pkg states its manifest\'s tool count', ({ pkg, total }) => {
    const manifest = JSON.parse(readFileSync(join(packagesDir, pkg, 'manifest.json'), 'utf8')) as { tools: unknown[] };
    expect(total).toBe(manifest.tools.length);
  });
});
