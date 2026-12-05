import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraGroupsTools } from '../../src/tools/groups-extra.js';

describe('registerExtraGroupsTools', () => {
  it('registers no dedicated tools yet (Task 10 fills it)', async () => {
    const harness = await createTestHarness(registerExtraGroupsTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
