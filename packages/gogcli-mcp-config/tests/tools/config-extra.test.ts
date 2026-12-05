import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraConfigTools } from '../../src/tools/config-extra.js';

describe('registerExtraConfigTools', () => {
  it('registers no tools yet (scaffold)', async () => {
    const harness = await createTestHarness(registerExtraConfigTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
