import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraYoutubeTools } from '../../src/tools/youtube-extra.js';

describe('registerExtraYoutubeTools', () => {
  it('registers no dedicated tools yet (Task 6 fills it)', async () => {
    const harness = await createTestHarness(registerExtraYoutubeTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
