import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraTasksTools } from '../../src/tools/tasks-extra.js';

describe('registerExtraTasksTools', () => {
  it('registers no dedicated tools yet (Task 2 fills it)', async () => {
    const harness = await createTestHarness(registerExtraTasksTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
