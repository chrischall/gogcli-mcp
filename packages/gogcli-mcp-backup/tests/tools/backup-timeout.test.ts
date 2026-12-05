import { describe, it, expect, vi } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import * as runner from '../../../gogcli-mcp/src/runner.js';
import { registerExtraBackupTools } from '../../src/tools/backup-extra.js';

// backup-extra.test.ts mocks runOrDiagnose, so it only proves the tools ASK for
// the long timeout. This file keeps the real runOrDiagnose and mocks one layer
// lower, at run(), to prove the timeout actually reaches the spawn: the seam's
// declared options type does not name `timeout`, so a refactor that rebuilt the
// options object there would drop it silently and every real backup would die
// at the runner's 30 s default.
vi.mock('../../../gogcli-mcp/src/runner.js', async (importOriginal) => {
  const actual = await importOriginal<typeof runner>();
  return { ...actual, run: vi.fn(async () => '{"repo":"/r"}') };
});

describe('backup timeout', () => {
  it('reaches run() through the real runOrDiagnose seam', async () => {
    const harness = await createTestHarness(registerExtraBackupTools);
    await harness.callTool('gog_backup_status', { noPull: true });
    expect(runner.run).toHaveBeenCalledWith(['backup', 'status', '--no-pull'],
      expect.objectContaining({ timeout: 600_000 }));
    await harness.close();
  });
});
