import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { accountParam, runOrDiagnose, paginationParams, pushPaginationFlags, pos } from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// Google AdSense Management API v2, read-only (scope adsense.readonly). Every
// command here is a read; none is classified by gog's safety profiles, so
// `readOnlyHint: true` is by judgement — nothing in `gog adsense` can write.
const READ = { readOnlyHint: true, openWorldHint: true } as const;

// The positional each command takes. `account` is NOT used as a param name:
// it already means the Google account email (accountParam) on every tool.
const POSITIONALS = {
  adsenseAccount: z.string().describe('AdSense account, e.g. pub-1234567890123456 or accounts/pub-1234567890123456'),
  parent: z.string().describe('Parent AdSense manager account, e.g. pub-… or accounts/pub-…'),
  adclient: z.string().describe('Full ad client resource name, e.g. accounts/pub-…/adclients/ca-pub-…'),
  adunit: z.string().describe('Full ad unit resource name, e.g. accounts/pub-…/adclients/ca-pub-…/adunits/…'),
  customchannel: z.string().describe('Full custom channel resource name, e.g. accounts/pub-…/adclients/ca-pub-…/customchannels/…'),
} as const;

type Positional = keyof typeof POSITIONALS;

const nameParam = (what: string) => z.string().describe(`Full ${what} resource name, e.g. ${
  {
    'ad client': 'accounts/pub-…/adclients/ca-pub-…',
    'ad unit': 'accounts/pub-…/adclients/ca-pub-…/adunits/…',
    'custom channel': 'accounts/pub-…/adclients/ca-pub-…/customchannels/…',
    'URL channel': 'accounts/pub-…/adclients/ca-pub-…/urlchannels/…',
    'policy issue': 'accounts/pub-…/policyIssues/…',
    'saved report': 'accounts/pub-…/reports/…',
    site: 'accounts/pub-…/sites/…',
  }[what]
}`);

interface SimpleTool {
  name: string;
  description: string;
  words: string[];
  // A get-by-name tool names its resource; everything else takes a POSITIONALS key.
  positional?: Positional | { name: string };
  // Only commands that have gog's --all get the --max/--page/--all trio.
  paginated?: boolean;
}

const SIMPLE_TOOLS: SimpleTool[] = [
  { name: 'gog_adsense_accounts_list', words: ['accounts', 'list'], paginated: true,
    description: 'List the AdSense accounts the signed-in user can access. Start here to find the pub-… account the other tools take.' },
  { name: 'gog_adsense_accounts_get', words: ['accounts', 'get'], positional: 'adsenseAccount',
    description: 'Get one AdSense account (display name, time zone, state, creation time).' },
  { name: 'gog_adsense_accounts_children', words: ['accounts', 'children'], positional: 'parent', paginated: true,
    description: 'List the child accounts of an AdSense manager (multiple customer management) account.' },
  { name: 'gog_adsense_adclients_list', words: ['adclients', 'list'], positional: 'adsenseAccount', paginated: true,
    description: 'List the ad clients (product-level containers such as AFC, ca-pub-…) of an AdSense account.' },
  { name: 'gog_adsense_adclients_get', words: ['adclients', 'get'], positional: { name: 'ad client' },
    description: 'Get one AdSense ad client by resource name.' },
  { name: 'gog_adsense_adclients_adcode', words: ['adclients', 'adcode'], positional: { name: 'ad client' },
    description: 'Get the auto-ads site-level ad code (the site-wide script snippet) for an AdSense ad client.' },
  { name: 'gog_adsense_adunits_list', words: ['adunits', 'list'], positional: 'adclient', paginated: true,
    description: 'List the ad units of an AdSense ad client.' },
  { name: 'gog_adsense_adunits_get', words: ['adunits', 'get'], positional: { name: 'ad unit' },
    description: 'Get one AdSense ad unit (display name, state, content ad settings).' },
  { name: 'gog_adsense_adunits_adcode', words: ['adunits', 'adcode'], positional: { name: 'ad unit' },
    description: 'Get the embeddable ad code (HTML snippet) for one AdSense ad unit.' },
  { name: 'gog_adsense_adunits_linked_custom_channels', words: ['adunits', 'linkedcustomchannels'], positional: 'adunit', paginated: true,
    description: 'List the custom channels an AdSense ad unit belongs to.' },
  { name: 'gog_adsense_customchannels_list', words: ['customchannels', 'list'], positional: 'adclient', paginated: true,
    description: 'List the custom channels (ad unit groupings used for reporting) of an AdSense ad client.' },
  { name: 'gog_adsense_customchannels_get', words: ['customchannels', 'get'], positional: { name: 'custom channel' },
    description: 'Get one AdSense custom channel by resource name.' },
  { name: 'gog_adsense_customchannels_linked_adunits', words: ['customchannels', 'linkedadunits'], positional: 'customchannel', paginated: true,
    description: 'List the ad units in an AdSense custom channel.' },
  { name: 'gog_adsense_payments_list', words: ['payments', 'list'], positional: 'adsenseAccount',
    description: 'List an AdSense account\'s payments: past payouts and the current unpaid earnings balance.' },
  { name: 'gog_adsense_policyissues_list', words: ['policyissues', 'list'], positional: 'adsenseAccount', paginated: true,
    description: 'List the policy issues (violations that restrict or disable ad serving) on an AdSense account.' },
  { name: 'gog_adsense_policyissues_get', words: ['policyissues', 'get'], positional: { name: 'policy issue' },
    description: 'Get one AdSense policy issue: the affected site/page, the action taken and the deadline to fix it.' },
  { name: 'gog_adsense_reports_saved_list', words: ['reports', 'saved', 'list'], positional: 'adsenseAccount', paginated: true,
    description: 'List the saved reports defined in an AdSense account (run one with gog_adsense_reports_saved_query).' },
  { name: 'gog_adsense_reports_saved_get', words: ['reports', 'saved', 'get'], positional: { name: 'saved report' },
    description: 'Get a saved AdSense report\'s metadata (title and resource name).' },
  { name: 'gog_adsense_sites_list', words: ['sites', 'list'], positional: 'adsenseAccount', paginated: true,
    description: 'List the sites added to an AdSense account, with their approval state.' },
  { name: 'gog_adsense_sites_get', words: ['sites', 'get'], positional: { name: 'site' },
    description: 'Get one AdSense site (domain, approval state, auto-ads setting).' },
  { name: 'gog_adsense_urlchannels_list', words: ['urlchannels', 'list'], positional: 'adclient', paginated: true,
    description: 'List the URL channels (URL-pattern groupings used for reporting) of an AdSense ad client.' },
  { name: 'gog_adsense_urlchannels_get', words: ['urlchannels', 'get'], positional: { name: 'URL channel' },
    description: 'Get one AdSense URL channel by resource name.' },
];

const DATE_RANGES = ['TODAY', 'YESTERDAY', 'MONTH_TO_DATE', 'YEAR_TO_DATE', 'LAST_7_DAYS', 'LAST_30_DAYS'] as const;
const REPORT_TIMEZONES = ['ACCOUNT_TIME_ZONE', 'GOOGLE_TIME_ZONE'] as const;

const reportWindowParams = {
  dateRange: z.enum(DATE_RANGES).optional().describe('Named date range (gog default: LAST_7_DAYS). Ignored when from/to are set'),
  from: z.string().optional().describe('Start date (YYYY-MM-DD); combine with to for a custom range'),
  to: z.string().optional().describe('End date (YYYY-MM-DD); combine with from for a custom range'),
  currency: z.string().optional().describe('Currency code override, e.g. USD'),
  language: z.string().optional().describe('Language code for report headers, e.g. en-US'),
  timezone: z.enum(REPORT_TIMEZONES).optional().describe('Reporting time zone: ACCOUNT_TIME_ZONE (the default) or GOOGLE_TIME_ZONE (America/Los_Angeles)'),
};

export function registerExtraAdsenseTools(server: McpServer): void {
  for (const spec of SIMPLE_TOOLS) {
    const positional = spec.positional;
    const key = positional === undefined ? undefined : typeof positional === 'string' ? positional : 'name';
    const schema: Record<string, z.ZodType> = {};
    if (positional !== undefined) {
      schema[key!] = typeof positional === 'string' ? POSITIONALS[positional] : nameParam(positional.name);
    }
    if (spec.paginated) Object.assign(schema, paginationParams);
    schema.account = accountParam;

    server.registerTool(spec.name, {
      description: spec.description,
      annotations: READ,
      inputSchema: z.object(schema),
    }, async (input: Record<string, unknown>) => {
      const args: GogArg[] = ['adsense', ...spec.words];
      if (key) args.push(pos(input[key] as string));
      if (spec.paginated) pushPaginationFlags(args, input as Parameters<typeof pushPaginationFlags>[1]);
      return runOrDiagnose(args, { account: input.account as string | undefined });
    });
  }

  server.registerTool('gog_adsense_alerts_list', {
    description: 'List an AdSense account\'s alerts (account-level warnings such as payment holds or site issues). Not paginated.',
    annotations: READ,
    inputSchema: z.object({
      adsenseAccount: POSITIONALS.adsenseAccount,
      language: z.string().optional().describe('Language for the alert messages, e.g. en-US'),
      account: accountParam,
    }),
  }, async ({ adsenseAccount, language, account }) => {
    const args: GogArg[] = ['adsense', 'alerts', 'list', pos(adsenseAccount)];
    if (language) args.push(`--language=${language}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_adsense_reports_query', {
    description:
      'Run an ad-hoc AdSense report for an account. With no options gog reports ESTIMATED_EARNINGS, CLICKS and ' +
      'IMPRESSIONS by DATE over LAST_7_DAYS. Dimension/metric names are the AdSense API v2 enum names ' +
      '(e.g. DATE, COUNTRY_NAME, AD_UNIT_NAME; ESTIMATED_EARNINGS, PAGE_VIEWS, PAGE_VIEWS_RPM).',
    annotations: READ,
    inputSchema: z.object({
      adsenseAccount: POSITIONALS.adsenseAccount,
      ...reportWindowParams,
      dimensions: z.string().optional().describe('Comma-separated dimensions, e.g. DATE,COUNTRY_NAME (gog default: DATE)'),
      metrics: z.string().optional().describe('Comma-separated metrics, e.g. ESTIMATED_EARNINGS,CLICKS,IMPRESSIONS (the gog default)'),
      filters: z.array(z.string()).optional().describe('Report filters, each passed to the API as-is, e.g. "COUNTRY_NAME==United States"'),
      orderBy: z.array(z.string()).optional().describe('Sort order, one entry per key, e.g. "-DATE" for descending'),
      max: z.number().int().optional().describe('Max rows to return'),
      account: accountParam,
    }),
  }, async ({ adsenseAccount, dateRange, from, to, dimensions, metrics, filters, orderBy, currency, language, timezone, max, account }) => {
    const args: GogArg[] = ['adsense', 'reports', 'query', pos(adsenseAccount)];
    if (dateRange) args.push(`--date-range=${dateRange}`);
    if (from) args.push(`--from=${from}`);
    if (to) args.push(`--to=${to}`);
    if (dimensions) args.push(`--dimensions=${dimensions}`);
    if (metrics) args.push(`--metrics=${metrics}`);
    for (const f of filters ?? []) args.push(`--filter=${f}`);
    for (const o of orderBy ?? []) args.push(`--order-by=${o}`);
    if (currency) args.push(`--currency=${currency}`);
    if (language) args.push(`--language=${language}`);
    if (timezone) args.push(`--timezone=${timezone}`);
    if (max !== undefined) args.push(`--max=${max}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_adsense_reports_saved_query', {
    description: 'Run a saved AdSense report (see gog_adsense_reports_saved_list) over a date range.',
    annotations: READ,
    inputSchema: z.object({
      name: nameParam('saved report'),
      ...reportWindowParams,
      account: accountParam,
    }),
  }, async ({ name, dateRange, from, to, currency, language, timezone, account }) => {
    const args: GogArg[] = ['adsense', 'reports', 'saved', 'query', pos(name)];
    if (dateRange) args.push(`--date-range=${dateRange}`);
    if (from) args.push(`--from=${from}`);
    if (to) args.push(`--to=${to}`);
    if (currency) args.push(`--currency=${currency}`);
    if (language) args.push(`--language=${language}`);
    if (timezone) args.push(`--timezone=${timezone}`);
    return runOrDiagnose(args, { account });
  });
}
