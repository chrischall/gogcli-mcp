import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { registerGroupsTools } from '../../src/tools/groups.js';
import * as runner from '../../src/runner.js';

vi.mock('../../src/runner.js');

const setupHandlers = () => createTestHarness(registerGroupsTools);

beforeEach(() => vi.clearAllMocks());

describe('gog_groups_run', () => {
  it('is the only tool the base registers for groups', async () => {
    const harness = await setupHandlers();
    expect((await harness.listTools()).map((t) => t.name)).toEqual(['gog_groups_run']);
  });

  it('passes subcommand, args and account to runner', async () => {
    vi.mocked(runner.run).mockResolvedValue('{}');
    const harness = await setupHandlers();
    await harness.callTool('gog_groups_run', { subcommand: 'list', args: ['--max=5'], account: 'a@x.com' });
    expect(runner.run).toHaveBeenCalledWith(['groups', 'list', '--max=5'], { account: 'a@x.com' });
  });

  it('refuses a safety-flag override without spawning gog', async () => {
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_groups_run', { subcommand: 'list', args: ['--readonly=false'] });
    expect(result.isError).toBe(true);
    expect(runner.run).not.toHaveBeenCalled();
  });

  it('returns error text on failure', async () => {
    vi.mocked(runner.run).mockRejectedValue(new Error('Run failed'));
    const harness = await setupHandlers();
    const result = await harness.callTool('gog_groups_run', { subcommand: 'list', args: [] });
    expect(result.content[0]!.text).toBe('Error: Run failed');
  });
});
