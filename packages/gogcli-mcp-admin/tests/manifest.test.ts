import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { authToolsFor, registerAdminTools } from '../../gogcli-mcp/src/lib.js';
import { registerExtraAdminTools } from '../src/tools/admin-extra.js';

describe('manifest.json', () => {
  it('lists exactly the tools src/index.ts registers', async () => {
    // The same registrar list src/index.ts hands to runMcp.
    const harness = await createTestHarness((server) => {
      authToolsFor('people')(server as never);
      registerAdminTools(server as never);
      registerExtraAdminTools(server as never);
    });
    const names = (await harness.listTools()).map((t) => t.name);
    await harness.close();
    const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8')) as { tools: Array<{ name: string }> };
    expect(manifest.tools.map((t) => t.name).sort()).toEqual(names.sort());
  });
});
