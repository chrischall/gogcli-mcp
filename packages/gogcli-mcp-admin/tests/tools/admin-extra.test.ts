import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraAdminTools } from '../../src/tools/admin-extra.js';

describe('registerExtraAdminTools', () => {
  it('registers no dedicated tools yet (Task 9 fills it)', async () => {
    const harness = await createTestHarness(registerExtraAdminTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
