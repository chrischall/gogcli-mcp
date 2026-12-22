#!/usr/bin/env node
// The MCP Registry rejects a server.json whose description is over 100
// characters (HTTP 422), and it does so AFTER npm has published, so the release
// goes out half done. It also requires package.json's mcpName to match.
import { globSync, readFileSync } from 'node:fs';

const root = new URL('../packages/', import.meta.url);
const read = (rel) => JSON.parse(readFileSync(new URL(rel, root), 'utf8'));
const files = globSync('*/server.json', { cwd: root });
const problems = files.flatMap((file) => {
  const server = read(file);
  const pkg = read(file.replace(/server\.json$/, 'package.json'));
  const found = [];
  if (server.description.length > 100) found.push(`${file}: description is ${server.description.length} characters (max 100)`);
  if (pkg.mcpName !== server.name) found.push(`${file}: name ${server.name} does not match package.json mcpName ${pkg.mcpName}`);
  return found;
});

if (files.length === 0) problems.push('found no packages/*/server.json');
if (problems.length > 0) {
  console.error(`The MCP Registry would reject:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`${files.length} server.json files fit the MCP Registry's limits`);
