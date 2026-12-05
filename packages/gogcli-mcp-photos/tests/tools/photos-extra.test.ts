import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraPhotosTools } from '../../src/tools/photos-extra.js';

describe('registerExtraPhotosTools', () => {
  it('registers no dedicated tools yet (Task 5 fills it)', async () => {
    const harness = await createTestHarness(registerExtraPhotosTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
