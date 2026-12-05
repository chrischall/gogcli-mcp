import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraSitesTools } from '../../src/tools/sites-extra.js';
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
  harness = await createTestHarness(registerExtraSitesTools);
});

afterEach(async () => {
  await harness.close();
});

describe('registerExtraSitesTools', () => {
  it('registers the four read-only Sites tools', async () => {
    const { tools } = await harness.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['gog_sites_get', 'gog_sites_list', 'gog_sites_search', 'gog_sites_url']);
    for (const t of tools) expect(t.annotations).toEqual({ readOnlyHint: true, openWorldHint: true });
  });
});

describe('gog_sites_list', () => {
  it('runs sites list with no flags by default', async () => {
    await harness.callTool('gog_sites_list', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sites', 'list'], { account: undefined });
  });

  it('passes query, drive, max, pageToken and account', async () => {
    await harness.callTool('gog_sites_list', {
      query: "name contains 'team'", drive: 'D1', max: 5, pageToken: 'tok', account: 'a@b.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sites', 'list', "--query=name contains 'team'", '--drive=D1', '--max=5', '--page=tok'],
      { account: 'a@b.com' },
    );
  });

  it('sends --all-drives=false only when allDrives is false', async () => {
    await harness.callTool('gog_sites_list', { allDrives: false });
    expect(lib.runOrDiagnose).toHaveBeenLastCalledWith(['sites', 'list', '--all-drives=false'], { account: undefined });
    await harness.callTool('gog_sites_list', { allDrives: true });
    expect(lib.runOrDiagnose).toHaveBeenLastCalledWith(['sites', 'list'], { account: undefined });
  });

  it('accepts the deprecated page alias', async () => {
    await harness.callTool('gog_sites_list', { page: 'p2' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sites', 'list', '--page=p2'], { account: undefined });
  });
});

describe('gog_sites_search', () => {
  it('passes the query as one positional', async () => {
    await harness.callTool('gog_sites_search', { query: 'team wiki' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sites', 'search', pos('team wiki')], { account: undefined });
  });

  it('keeps a dash-leading query a positional', async () => {
    await harness.callTool('gog_sites_search', { query: '--readonly=false' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sites', 'search', pos('--readonly=false')], { account: undefined });
  });

  it('passes rawQuery, drive, allDrives, max and pageToken', async () => {
    await harness.callTool('gog_sites_search', {
      query: "name = 'x'", rawQuery: true, drive: 'D1', allDrives: false, max: 3, page: 'tok',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sites', 'search', pos("name = 'x'"), '--raw-query', '--drive=D1', '--all-drives=false', '--max=3', '--page=tok'],
      { account: undefined },
    );
  });

  it('omits --raw-query when false', async () => {
    await harness.callTool('gog_sites_search', { query: 'x', rawQuery: false });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sites', 'search', pos('x')], { account: undefined });
  });
});

describe('gog_sites_get', () => {
  it('gets a site by id', async () => {
    await harness.callTool('gog_sites_get', { siteId: 'S1' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sites', 'get', pos('S1')], { account: undefined });
  });

  it('passes the Drive field mask through', async () => {
    await harness.callTool('gog_sites_get', { siteId: 'S1', fields: 'id,name', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['sites', 'get', pos('S1'), '--fields=id,name'], { account: 'a@b.com' });
  });
});

describe('gog_sites_url', () => {
  it('resolves every id as its own positional', async () => {
    await harness.callTool('gog_sites_url', { siteIds: ['S1', 'https://sites.google.com/d/S2/edit'] });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['sites', 'url', pos('S1'), pos('https://sites.google.com/d/S2/edit')],
      { account: undefined },
    );
  });

  it('rejects an empty id list', async () => {
    const result = await harness.callTool('gog_sites_url', { siteIds: [] });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});
