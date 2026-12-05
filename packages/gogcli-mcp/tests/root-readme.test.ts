import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The root README's Packages table is the first thing a reader sees, and it
// drifted silently for months (gogcli-mcp "52" while the manifest held 116;
// six of ten packages missing). Every workspace gets a row, and each row's
// count is the package manifest's tool count.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const packagesDir = join(repoRoot, 'packages');

function workspacePackages(): string[] {
  return readdirSync(packagesDir).filter((name) => existsSync(join(packagesDir, name, 'manifest.json'))).sort();
}

function manifestToolCount(name: string): number {
  const manifest = JSON.parse(readFileSync(join(packagesDir, name, 'manifest.json'), 'utf8')) as { tools: unknown[] };
  return manifest.tools.length;
}

describe('root README Packages table', () => {
  const readme = readFileSync(join(repoRoot, 'README.md'), 'utf8');
  const packages = workspacePackages();

  it('covers every workspace package', () => {
    expect(packages.length).toBe(21);
  });

  it.each(packages)('%s has a row whose count matches its manifest', (name) => {
    const row = new RegExp(`^\\| \\[${name}\\]\\(packages/${name}\\) \\| (\\d+) \\|`, 'm').exec(readme);
    expect(row, `no README row for ${name}`).not.toBeNull();
    expect(Number(row![1])).toBe(manifestToolCount(name));
  });
});
