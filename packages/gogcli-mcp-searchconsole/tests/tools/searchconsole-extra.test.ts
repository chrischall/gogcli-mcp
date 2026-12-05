import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraSearchconsoleTools } from '../../src/tools/searchconsole-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import { pos } from '../../../gogcli-mcp/src/argv.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return {
    ...actual,
    runOrDiagnose: vi.fn(),
  };
});

const SITE = 'https://example.com/';
let harness: TestHarness;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  harness = await createTestHarness(registerExtraSearchconsoleTools);
});

afterEach(async () => {
  await harness.close();
});

describe('registerExtraSearchconsoleTools', () => {
  it('registers the eight dedicated Search Console tools', async () => {
    const names = (await harness.listTools()).map((t) => t.name).sort();
    expect(names).toEqual([
      'gog_searchconsole_inspect',
      'gog_searchconsole_query',
      'gog_searchconsole_sitemaps_delete',
      'gog_searchconsole_sitemaps_get',
      'gog_searchconsole_sitemaps_list',
      'gog_searchconsole_sitemaps_submit',
      'gog_searchconsole_sites_get',
      'gog_searchconsole_sites_list',
    ]);
  });
});

describe('gog_searchconsole_sites_list', () => {
  it('runs searchconsole sites list', async () => {
    await harness.callTool('gog_searchconsole_sites_list', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['searchconsole', 'sites', 'list'], { account: undefined });
  });

  it('forwards account', async () => {
    await harness.callTool('gog_searchconsole_sites_list', { account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['searchconsole', 'sites', 'list'], { account: 'a@b.com' });
  });
});

describe('gog_searchconsole_sites_get', () => {
  it('wraps siteUrl as a positional', async () => {
    await harness.callTool('gog_searchconsole_sites_get', { siteUrl: 'sc-domain:example.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'sites', 'get', pos('sc-domain:example.com')],
      { account: undefined },
    );
  });
});

describe('gog_searchconsole_query', () => {
  it('runs a minimal query with the site and date range', async () => {
    await harness.callTool('gog_searchconsole_query', { siteUrl: SITE, from: '2026-11-01', to: '2026-11-30' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'query', pos(SITE), '--from=2026-11-01', '--to=2026-11-30'],
      { account: undefined },
    );
  });

  it.each([
    [{}],
    [{ from: '2026-11-01' }],
    [{ to: '2026-11-30' }],
  ])('refuses a query with no request and an incomplete date range (%o)', async (dates) => {
    const res = await harness.callTool('gog_searchconsole_query', { siteUrl: SITE, ...dates });
    expect(res.isError).toBe(true);
    expect(JSON.stringify(res.content)).toContain('`from` and `to` are both required unless `request` is given');
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('refuses `request` combined with flat params (gog would silently ignore them)', async () => {
    const res = await harness.callTool('gog_searchconsole_query', {
      siteUrl: SITE,
      request: { startDate: '2026-11-01', endDate: '2026-11-30' },
      filters: ['country:equals:usa'],
      offset: 0,
    });
    expect(res.isError).toBe(true);
    const text = JSON.stringify(res.content);
    expect(text).toContain('`request` cannot be combined with flat params');
    expect(text).toContain('filters, offset');
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('passes every flag, repeating --filter', async () => {
    await harness.callTool('gog_searchconsole_query', {
      siteUrl: SITE,
      from: '2026-11-01',
      to: '2026-11-30',
      dimensions: 'DATE,QUERY',
      type: 'IMAGE',
      filters: ['country:equals:usa', 'device:equals:MOBILE'],
      aggregation: 'BY_PAGE',
      dataState: 'ALL',
      max: 25000,
      offset: 1000,
      account: 'a@b.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      [
        'searchconsole', 'query', pos(SITE),
        '--from=2026-11-01', '--to=2026-11-30', '--dimensions=DATE,QUERY', '--type=IMAGE',
        '--filter=country:equals:usa', '--filter=device:equals:MOBILE',
        '--aggregation=BY_PAGE', '--data-state=ALL', '--max=25000', '--offset=1000',
      ],
      { account: 'a@b.com' },
    );
  });

  it('passes offset 0 explicitly', async () => {
    await harness.callTool('gog_searchconsole_query', { siteUrl: SITE, from: '2026-11-01', to: '2026-11-30', offset: 0 });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'query', pos(SITE), '--from=2026-11-01', '--to=2026-11-30', '--offset=0'],
      { account: undefined },
    );
  });

  it('serialises a request object to inline JSON', async () => {
    const request = { startDate: '2026-11-01', endDate: '2026-11-30', dimensions: ['QUERY'], rowLimit: 10 };
    await harness.callTool('gog_searchconsole_query', { siteUrl: SITE, request });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'query', pos(SITE), `--request=${JSON.stringify(request)}`],
      { account: undefined },
    );
  });

  it('rejects a string request (gog would read it as a file path)', async () => {
    const res = await harness.callTool('gog_searchconsole_query', { siteUrl: SITE, request: '/etc/passwd' });
    expect(res.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('rejects an unknown search type', async () => {
    const res = await harness.callTool('gog_searchconsole_query', { siteUrl: SITE, from: '2026-11-01', to: '2026-11-30', type: 'WEBS' });
    expect(res.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_searchconsole_inspect', () => {
  it('wraps siteUrl and url as positionals', async () => {
    await harness.callTool('gog_searchconsole_inspect', { siteUrl: SITE, url: 'https://example.com/a' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'inspect', pos(SITE), pos('https://example.com/a')],
      { account: undefined },
    );
  });

  it('passes --language', async () => {
    await harness.callTool('gog_searchconsole_inspect', { siteUrl: SITE, url: 'https://example.com/a', language: 'zh-TW' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'inspect', pos(SITE), pos('https://example.com/a'), '--language=zh-TW'],
      { account: undefined },
    );
  });
});

describe('gog_searchconsole_sitemaps_list', () => {
  it('lists sitemaps for a site', async () => {
    await harness.callTool('gog_searchconsole_sitemaps_list', { siteUrl: SITE });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'sitemaps', 'list', pos(SITE)],
      { account: undefined },
    );
  });

  it('passes --sitemap-index', async () => {
    await harness.callTool('gog_searchconsole_sitemaps_list', { siteUrl: SITE, sitemapIndex: 'https://example.com/index.xml' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'sitemaps', 'list', pos(SITE), '--sitemap-index=https://example.com/index.xml'],
      { account: undefined },
    );
  });
});

describe.each([
  ['gog_searchconsole_sitemaps_get', 'get'],
  ['gog_searchconsole_sitemaps_submit', 'submit'],
])('%s', (tool, verb) => {
  it(`runs sitemaps ${verb} with both positionals`, async () => {
    await harness.callTool(tool, { siteUrl: SITE, feedpath: 'https://example.com/sitemap.xml', account: 'a@b.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'sitemaps', verb, pos(SITE), pos('https://example.com/sitemap.xml')],
      { account: 'a@b.com' },
    );
  });
});

describe('gog_searchconsole_sitemaps_delete', () => {
  it('appends --force last (gog gates the delete; the runner injects --no-input)', async () => {
    await harness.callTool('gog_searchconsole_sitemaps_delete', { siteUrl: SITE, feedpath: 'https://example.com/sitemap.xml' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['searchconsole', 'sitemaps', 'delete', pos(SITE), pos('https://example.com/sitemap.xml'), '--force'],
      { account: undefined },
    );
  });
});

describe('annotations', () => {
  it('marks reads read-only, submit non-destructive and delete destructive', async () => {
    const byName = new Map((await harness.client.listTools()).tools.map((t) => [t.name, t.annotations]));
    for (const read of ['sites_list', 'sites_get', 'query', 'inspect', 'sitemaps_list', 'sitemaps_get']) {
      expect(byName.get(`gog_searchconsole_${read}`)).toEqual({ readOnlyHint: true, openWorldHint: true });
    }
    expect(byName.get('gog_searchconsole_sitemaps_submit')).toEqual({ destructiveHint: false, openWorldHint: true });
    expect(byName.get('gog_searchconsole_sitemaps_delete')).toEqual({ destructiveHint: true, openWorldHint: true });
  });
});
