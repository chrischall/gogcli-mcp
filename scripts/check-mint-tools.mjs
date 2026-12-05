#!/usr/bin/env node
// Every package's mint.yaml must propose mcp-host's deny list `tools.disable:
// ["*_run"]` and no `tools.enable` allowlist.
//
// The deny list is what keeps the gog_<service>_run escape hatches (arbitrary
// gog subcommands) off a hosted connector while serving every other tool,
// including tools a later release adds. An allowlist would hold each new tool
// back until someone re-saved it, which is the rot this replaced (CLAUDE.md,
// "Hosted registrations"). A new package copied from one without the block
// would silently propose serving its hatch, so this rides `npm test`.
//
// No YAML library is in the tree, so this reads the one shape we write: a
// top-level `tools:` key whose `disable:` is a flow list on one line.
import { readFileSync, globSync } from 'node:fs';

const root = new URL('../packages/', import.meta.url);
const files = globSync('*/mint.yaml', { cwd: root });
if (files.length === 0) { console.error('found no packages/*/mint.yaml'); process.exit(1); }

const bad = [];
for (const rel of files) {
  const text = readFileSync(new URL(rel, root), 'utf8');
  // The top-level `tools:` block: from the key to the next top-level key.
  const block = text.match(/^tools:[ \t]*\n((?:[ \t]+.*\n?|[ \t]*\n)*)/m)?.[1] ?? '';
  const disable = block.match(/^[ \t]+disable:[ \t]*\[([^\]]*)\]/m)?.[1];
  const entries = disable?.split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')) ?? [];
  const problems = [];
  if (!entries.includes('*_run')) problems.push('tools.disable does not list "*_run"');
  if (/^[ \t]+enable:/m.test(block)) problems.push('tools.enable is set (use the deny list, not an allowlist)');
  if (problems.length) bad.push(`  packages/${rel}: ${problems.join('; ')}`);
}

if (bad.length) {
  console.error(
    'These mint.yaml files do not propose the hosted tool policy:\n' + bad.join('\n') + '\n' +
    'Add:\n  tools:\n    disable: ["*_run"]',
  );
  process.exit(1);
}
console.log(`${files.length} mint.yaml files hide *_run with tools.disable`);
