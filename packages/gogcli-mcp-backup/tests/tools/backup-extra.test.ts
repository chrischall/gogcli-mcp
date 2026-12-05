import { describe, it, expect } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerExtraBackupTools } from '../../src/tools/backup-extra.js';

describe('registerExtraBackupTools', () => {
  it('registers no tools yet (scaffold)', async () => {
    const harness = await createTestHarness(registerExtraBackupTools);
    expect(await harness.listTools()).toEqual([]);
    await harness.close();
  });
});
