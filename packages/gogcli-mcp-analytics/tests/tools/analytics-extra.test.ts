import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraAnalyticsTools } from '../../src/tools/analytics-extra.js';

describe('registerExtraAnalyticsTools', () => {
  it('registers no dedicated tools yet (Task 10 fills it)', async () => {
    const harness = await createTestHarness(registerExtraAnalyticsTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
