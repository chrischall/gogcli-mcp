import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraSearchconsoleTools } from '../../src/tools/searchconsole-extra.js';

describe('registerExtraSearchconsoleTools', () => {
  it('registers no dedicated tools yet (Task 7 fills it)', async () => {
    const harness = await createTestHarness(registerExtraSearchconsoleTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
