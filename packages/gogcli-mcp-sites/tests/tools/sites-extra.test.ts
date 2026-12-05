import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraSitesTools } from '../../src/tools/sites-extra.js';

describe('registerExtraSitesTools', () => {
  it('registers no dedicated tools yet (Task 10 fills it)', async () => {
    const harness = await createTestHarness(registerExtraSitesTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
