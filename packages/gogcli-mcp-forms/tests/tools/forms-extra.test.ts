import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraFormsTools } from '../../src/tools/forms-extra.js';

describe('registerExtraFormsTools', () => {
  it('registers no dedicated tools yet (Task 3 fills it)', async () => {
    const harness = await createTestHarness(registerExtraFormsTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
