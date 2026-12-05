import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraAdsenseTools } from '../../src/tools/adsense-extra.js';

describe('registerExtraAdsenseTools', () => {
  it('registers no dedicated tools yet (Task 8 fills it)', async () => {
    const harness = await createTestHarness(registerExtraAdsenseTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
