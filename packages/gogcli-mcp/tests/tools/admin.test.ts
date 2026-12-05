import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerAdminTools } from '../../src/tools/admin.js';
import * as runner from '../../src/runner.js';

vi.mock('../../src/runner.js');

const setupHandlers = () => createTestHarness(registerAdminTools);

beforeEach(() => vi.clearAllMocks());

describe('gog_admin_run', () => {
  it('is the only tool the base registers for admin', async () => {
    const harness = await setupHandlers();
    expect((await harness.listTools()).map((t) => t.name)).toEqual(['gog_admin_run']);
  });

  it('passes subcommand, args and account to runner', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_admin_run', { subcommand: 'users', args: ['--max=5'], account: 'a@x.com' });
    expect(runner.run).toHaveBeenCalledWith(['admin', 'users', '--max=5'], { account: 'a@x.com' });
  });

  it('refuses a safety-flag override without spawning gog', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_admin_run', { subcommand: 'users', args: ['--readonly=false'] });
    expect(result.isError).toBe(true);
    expect(runner.run).not.toHaveBeenCalled();
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Run failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_admin_run', { subcommand: 'users', args: [] });
    expect(result.content[0]!.text).toBe('Error: Run failed');
  });
});
