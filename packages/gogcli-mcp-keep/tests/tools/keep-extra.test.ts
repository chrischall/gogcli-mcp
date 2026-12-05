import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraKeepTools } from '../../src/tools/keep-extra.js';

describe('registerExtraKeepTools', () => {
  it('registers no dedicated tools yet (Task 4 fills it)', async () => {
    const harness = await createTestHarness(registerExtraKeepTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
