import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { authToolsFor, registerTasksTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraTasksTools } from '../src/tools/tasks-extra.js';

describe('manifest.json', () => {
  it('lists exactly the tools src/index.ts registers', async () => {
    // The same registrar list src/index.ts hands to runMcp.
    const harness = await createTestHarness((server) => {
      authToolsFor('tasks')(server as never);
      registerTasksTools(server as never);
      registerExtraTasksTools(server as never);
    });
    const names = (await harness.listTools()).map((t) => t.name);
    await harness.close();
    const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8')) as { tools: Array<{ name: string }> };
    expect(manifest.tools.map((t) => t.name).sort()).toEqual(names.sort());
  });
});
