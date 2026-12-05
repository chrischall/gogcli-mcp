import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraAnalyticsTools } from '../../src/tools/analytics-extra.js';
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
  harness = await createTestHarness(registerExtraAnalyticsTools);
});

afterEach(async () => {
  await harness.close();
});

describe('registerExtraAnalyticsTools', () => {
  it('registers the two read-only Analytics tools', async () => {
    const { tools } = await harness.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['gog_analytics_accounts', 'gog_analytics_report']);
    for (const t of tools) expect(t.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });
});

describe('gog_analytics_accounts', () => {
  it('runs analytics accounts with no flags by default', async () => {
    await harness.callTool('gog_analytics_accounts', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['analytics', 'accounts'], { account: undefined });
  });

  it('passes pagination flags and account', async () => {
    await harness.callTool('gog_analytics_accounts', { max: 200, pageToken: 'tok', all: true, account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['analytics', 'accounts', '--max=200', '--page=tok', '--all'],
      { account: 'a@b.com' },
    );
  });
});

describe('gog_analytics_report', () => {
  it('runs a report with gog defaults when only the property is given', async () => {
    await harness.callTool('gog_analytics_report', { property: '123456789' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['analytics', 'report', pos('123456789')], { account: undefined });
  });

  it('passes every report flag', async () => {
    await harness.callTool('gog_analytics_report', {
      property: 'properties/123',
      from: '2026-11-01',
      to: 'yesterday',
      dimensions: 'date,country',
      metrics: 'activeUsers,sessions',
      max: 500,
      offset: 100,
      account: 'a@b.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      [
        'analytics', 'report', pos('properties/123'),
        '--from=2026-11-01', '--to=yesterday', '--dimensions=date,country', '--metrics=activeUsers,sessions',
        '--max=500', '--offset=100',
      ],
      { account: 'a@b.com' },
    );
  });

  it('sends an explicit offset of 0', async () => {
    await harness.callTool('gog_analytics_report', { property: '1', offset: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['analytics', 'report', pos('1'), '--offset=0'], { account: undefined });
  });

  it('rejects a max outside gog\'s 1-250000 range', async () => {
    const result = await harness.callTool('gog_analytics_report', { property: '1', max: 0 });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});
