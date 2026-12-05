import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraAdsenseTools } from '../../src/tools/adsense-extra.js';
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

let harness: TestHarness;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  harness = await createTestHarness(registerExtraAdsenseTools);
});

afterEach(async () => {
  await harness.close();
});

const ACCOUNT = 'accounts/pub-123';
const ADCLIENT = 'accounts/pub-123/adclients/ca-pub-123';

// [tool, positional param name, gog command words, paginated (has --all)]
const SIMPLE: Array<[string, string | undefined, string[], boolean]> = [
  ['gog_adsense_accounts_list', undefined, ['accounts', 'list'], true],
  ['gog_adsense_accounts_get', 'adsenseAccount', ['accounts', 'get'], false],
  ['gog_adsense_accounts_children', 'parent', ['accounts', 'children'], true],
  ['gog_adsense_adclients_list', 'adsenseAccount', ['adclients', 'list'], true],
  ['gog_adsense_adclients_get', 'name', ['adclients', 'get'], false],
  ['gog_adsense_adclients_adcode', 'name', ['adclients', 'adcode'], false],
  ['gog_adsense_adunits_list', 'adclient', ['adunits', 'list'], true],
  ['gog_adsense_adunits_get', 'name', ['adunits', 'get'], false],
  ['gog_adsense_adunits_adcode', 'name', ['adunits', 'adcode'], false],
  ['gog_adsense_adunits_linked_custom_channels', 'adunit', ['adunits', 'linkedcustomchannels'], true],
  ['gog_adsense_customchannels_list', 'adclient', ['customchannels', 'list'], true],
  ['gog_adsense_customchannels_get', 'name', ['customchannels', 'get'], false],
  ['gog_adsense_customchannels_linked_adunits', 'customchannel', ['customchannels', 'linkedadunits'], true],
  ['gog_adsense_payments_list', 'adsenseAccount', ['payments', 'list'], false],
  ['gog_adsense_policyissues_list', 'adsenseAccount', ['policyissues', 'list'], true],
  ['gog_adsense_policyissues_get', 'name', ['policyissues', 'get'], false],
  ['gog_adsense_reports_saved_list', 'adsenseAccount', ['reports', 'saved', 'list'], true],
  ['gog_adsense_reports_saved_get', 'name', ['reports', 'saved', 'get'], false],
  ['gog_adsense_sites_list', 'adsenseAccount', ['sites', 'list'], true],
  ['gog_adsense_sites_get', 'name', ['sites', 'get'], false],
  ['gog_adsense_urlchannels_list', 'adclient', ['urlchannels', 'list'], true],
  ['gog_adsense_urlchannels_get', 'name', ['urlchannels', 'get'], false],
];

describe('registerExtraAdsenseTools', () => {
  it('registers the 25 read-only AdSense tools', async () => {
    const { tools } = await harness.client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      ...SIMPLE.map(([n]) => n),
      'gog_adsense_alerts_list',
      'gog_adsense_reports_query',
      'gog_adsense_reports_saved_query',
    ].sort());
    for (const t of tools) {
      expect(t.annotations, t.name).toEqual({ readOnlyHint: true, openWorldHint: true });
    }
  });
});

describe.each(SIMPLE)('%s', (tool, param, words, paginated) => {
  const value = param === 'name' || param === 'adunit' || param === 'customchannel' ? `${ADCLIENT}/x/1` : param === 'adclient' ? ADCLIENT : ACCOUNT;
  const input = (extra: Record<string, unknown> = {}) => (param ? { [param]: value, ...extra } : extra);
  const base = () => ['adsense', ...words, ...(param ? [pos(value)] : [])];

  it('builds the base argv with the positional wrapped in pos()', async () => {
    const result = await harness.callTool(tool, input());
    expect(result.isError).toBeFalsy();
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(base(), { account: undefined });
  });

  it('forwards account', async () => {
    await harness.callTool(tool, input({ account: 'me@x.com' }));
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(base(), { account: 'me@x.com' });
  });

  if (param) {
    it(`requires ${param}`, async () => {
      const result = await harness.callTool(tool, {});
      expect(result.isError).toBe(true);
      expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    });
  }

  if (paginated) {
    it('passes --max, --page and --all', async () => {
      await harness.callTool(tool, input({ max: 10, pageToken: 'tok', all: true }));
      expect(lib.runOrDiagnose).toHaveBeenCalledWith([...base(), '--max=10', '--page=tok', '--all'], { account: undefined });
    });
  } else {
    it('takes no pagination params', async () => {
      const { tools } = await harness.client.listTools();
      const schema = tools.find((t) => t.name === tool)!.inputSchema as { properties: Record<string, unknown> };
      expect(Object.keys(schema.properties)).not.toContain('max');
      expect(Object.keys(schema.properties)).not.toContain('all');
    });
  }
});

describe('gog_adsense_alerts_list', () => {
  it('lists alerts for an account', async () => {
    await harness.callTool('gog_adsense_alerts_list', { adsenseAccount: ACCOUNT });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['adsense', 'alerts', 'list', pos(ACCOUNT)], { account: undefined });
  });

  it('passes --language and the gog account', async () => {
    await harness.callTool('gog_adsense_alerts_list', { adsenseAccount: ACCOUNT, language: 'en-US', account: 'me@x.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['adsense', 'alerts', 'list', pos(ACCOUNT), '--language=en-US'],
      { account: 'me@x.com' },
    );
  });
});

describe('gog_adsense_reports_query', () => {
  it('runs with only the account (gog defaults apply)', async () => {
    await harness.callTool('gog_adsense_reports_query', { adsenseAccount: ACCOUNT });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['adsense', 'reports', 'query', pos(ACCOUNT)], { account: undefined });
  });

  it('builds every flag, repeating --filter and --order-by', async () => {
    await harness.callTool('gog_adsense_reports_query', {
      adsenseAccount: ACCOUNT,
      dateRange: 'LAST_30_DAYS',
      from: '2026-11-01',
      to: '2026-11-30',
      dimensions: 'DATE,COUNTRY_NAME',
      metrics: 'ESTIMATED_EARNINGS,CLICKS',
      filters: ['COUNTRY_NAME==United States', 'PLATFORM_TYPE_NAME==Desktop'],
      orderBy: ['-DATE', '+CLICKS'],
      currency: 'USD',
      language: 'en-US',
      timezone: 'GOOGLE_TIME_ZONE',
      max: 100,
      account: 'me@x.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      [
        'adsense', 'reports', 'query', pos(ACCOUNT),
        '--date-range=LAST_30_DAYS',
        '--from=2026-11-01',
        '--to=2026-11-30',
        '--dimensions=DATE,COUNTRY_NAME',
        '--metrics=ESTIMATED_EARNINGS,CLICKS',
        '--filter=COUNTRY_NAME==United States',
        '--filter=PLATFORM_TYPE_NAME==Desktop',
        '--order-by=-DATE',
        '--order-by=+CLICKS',
        '--currency=USD',
        '--language=en-US',
        '--timezone=GOOGLE_TIME_ZONE',
        '--max=100',
      ],
      { account: 'me@x.com' },
    );
  });

  it('rejects a date range outside the enum', async () => {
    const result = await harness.callTool('gog_adsense_reports_query', { adsenseAccount: ACCOUNT, dateRange: 'LAST_90_DAYS' });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('rejects a timezone outside the enum', async () => {
    const result = await harness.callTool('gog_adsense_reports_query', { adsenseAccount: ACCOUNT, timezone: 'America/New_York' });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_adsense_reports_saved_query', () => {
  const NAME = 'accounts/pub-123/reports/r1';

  it('runs a saved report by name', async () => {
    await harness.callTool('gog_adsense_reports_saved_query', { name: NAME });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['adsense', 'reports', 'saved', 'query', pos(NAME)], { account: undefined });
  });

  it('builds every flag', async () => {
    await harness.callTool('gog_adsense_reports_saved_query', {
      name: NAME,
      dateRange: 'YESTERDAY',
      from: '2026-11-01',
      to: '2026-11-02',
      currency: 'EUR',
      language: 'de',
      timezone: 'ACCOUNT_TIME_ZONE',
      account: 'me@x.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      [
        'adsense', 'reports', 'saved', 'query', pos(NAME),
        '--date-range=YESTERDAY',
        '--from=2026-11-01',
        '--to=2026-11-02',
        '--currency=EUR',
        '--language=de',
        '--timezone=ACCOUNT_TIME_ZONE',
      ],
      { account: 'me@x.com' },
    );
  });

  it('rejects a date range outside the enum', async () => {
    const result = await harness.callTool('gog_adsense_reports_saved_query', { name: NAME, dateRange: 'ALL_TIME' });
    expect(result.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});
