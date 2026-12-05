import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraGroupsTools } from '../../src/tools/groups-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import { pos } from '../../../gogcli-mcp/src/argv.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

let harness: TestHarness;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  harness = await createTestHarness(registerExtraGroupsTools);
});

afterEach(async () => {
  await harness.close();
});

describe('registerExtraGroupsTools', () => {
  it('registers the two read-only Groups tools', async () => {
    const { tools } = await harness.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['gog_groups_list', 'gog_groups_members']);
    for (const t of tools) expect(t.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });
});

describe('gog_groups_list', () => {
  it('runs groups list with no flags by default', async () => {
    await harness.callTool('gog_groups_list', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['groups', 'list'], { account: undefined });
  });

  it('passes pagination flags and account', async () => {
    await harness.callTool('gog_groups_list', { max: 10, pageToken: 'tok', all: true, account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['groups', 'list', '--max=10', '--page=tok', '--all'],
      { account: 'a@b.com' },
    );
  });
});

describe('gog_groups_members', () => {
  it('lists members of a group', async () => {
    await harness.callTool('gog_groups_members', { groupEmail: 'eng@example.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['groups', 'members', pos('eng@example.com')], { account: undefined });
  });

  it('passes pagination flags (page alias)', async () => {
    await harness.callTool('gog_groups_members', { groupEmail: 'eng@example.com', max: 5, page: 'p2' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['groups', 'members', pos('eng@example.com'), '--max=5', '--page=p2'],
      { account: undefined },
    );
  });
});
