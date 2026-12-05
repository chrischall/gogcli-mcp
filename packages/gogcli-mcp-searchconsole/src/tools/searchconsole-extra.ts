import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { errorResult } from '@chrischall/mcp-utils';
import { accountParam, runOrDiagnose, pos } from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

const siteUrlParam = z.string().describe('Search Console property URL (e.g. "https://example.com/" or "sc-domain:example.com")');
const feedpathParam = z.string().describe('Sitemap URL (e.g. "https://example.com/sitemap.xml")');

// Dedicated Google Search Console tools. `searchconsole searchanalytics query`
// is the same gog struct as `searchconsole query`, so only `query` is wrapped.
// Nothing here reaches another person, so nothing is dispatch-gated.
export function registerExtraSearchconsoleTools(server: McpServer): void {
  server.registerTool('gog_searchconsole_sites_list', {
    description: 'List the Search Console properties (sites) the account can access, with its permission level on each.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      account: accountParam,
    }),
  }, async ({ account }) => {
    return runOrDiagnose(['searchconsole', 'sites', 'list'], { account });
  });

  server.registerTool('gog_searchconsole_sites_get', {
    description: 'Get one Search Console property and the account\'s permission level on it.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      siteUrl: siteUrlParam,
      account: accountParam,
    }),
  }, async ({ siteUrl, account }) => {
    return runOrDiagnose(['searchconsole', 'sites', 'get', pos(siteUrl)], { account });
  });

  server.registerTool('gog_searchconsole_query', {
    description: 'Query Search Console search analytics (clicks, impressions, CTR, position) for a property, grouped by dimensions. '
      + 'Use EITHER the flat params (`from` and `to` required) OR `request`, a full SearchAnalyticsQueryRequest object; '
      + 'gog ignores every flat param once `request` is given, so combining them is refused.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      siteUrl: siteUrlParam,
      from: z.string().optional().describe('Start date (YYYY-MM-DD); required unless `request` is given'),
      to: z.string().optional().describe('End date (YYYY-MM-DD); required unless `request` is given'),
      dimensions: z.string().optional().describe('Comma-separated dimensions: DATE, QUERY, PAGE, COUNTRY, DEVICE, SEARCH_APPEARANCE, HOUR (gog default: QUERY)'),
      type: z.enum(['WEB', 'IMAGE', 'VIDEO', 'NEWS', 'DISCOVER', 'GOOGLE_NEWS']).optional().describe('Search type (gog default: WEB)'),
      filters: z.array(z.string()).optional().describe('Dimension filters, each "dimension:operator:expression" (e.g. "country:equals:usa")'),
      aggregation: z.enum(['AUTO', 'BY_PROPERTY', 'BY_PAGE', 'BY_NEWS_SHOWCASE_PANEL']).optional().describe('How rows are aggregated'),
      dataState: z.enum(['FINAL', 'ALL', 'HOURLY_ALL']).optional().describe('FINAL (settled data only), ALL (include fresh data) or HOURLY_ALL'),
      max: z.number().int().min(1).max(25000).optional().describe('Max rows to return, 1-25000 (gog default: 1000)'),
      offset: z.number().int().min(0).optional().describe('Row offset, for paging past `max` rows'),
      request: z.record(z.string(), z.unknown()).optional().describe('A SearchAnalyticsQueryRequest as a JSON object (e.g. {"startDate":"2026-11-01","endDate":"2026-11-30","dimensions":["QUERY"]}); replaces every flat param, which must then be omitted'),
      account: accountParam,
    }),
  }, async ({ siteUrl, from, to, dimensions, type, filters, aggregation, dataState, max, offset, request, account }) => {
    if (request) {
      // gog builds the request from --request alone and drops every flag
      // (searchconsole_query_plan.go buildRequest), so a flat param beside it
      // would be silently ignored — e.g. a filter returning unfiltered data.
      const flat = { from, to, dimensions, type, filters, aggregation, dataState, max, offset };
      const given = Object.entries(flat).filter(([, v]) => v !== undefined).map(([k]) => k);
      if (given.length > 0) {
        return errorResult(
          `\`request\` cannot be combined with flat params (gog ignores them when \`request\` is given): ${given.join(', ')}. `
          + 'Put them inside the request object, or drop `request`.',
        );
      }
    } else if (!from || !to) {
      return errorResult('`from` and `to` are both required unless `request` is given (dates as YYYY-MM-DD).');
    }
    const args: GogArg[] = ['searchconsole', 'query', pos(siteUrl)];
    if (from) args.push(`--from=${from}`);
    if (to) args.push(`--to=${to}`);
    if (dimensions) args.push(`--dimensions=${dimensions}`);
    if (type) args.push(`--type=${type}`);
    for (const filter of filters ?? []) args.push(`--filter=${filter}`);
    if (aggregation) args.push(`--aggregation=${aggregation}`);
    if (dataState) args.push(`--data-state=${dataState}`);
    if (max !== undefined) args.push(`--max=${max}`);
    if (offset !== undefined) args.push(`--offset=${offset}`);
    // gog's --request also accepts a file path or "-"; serialising an object
    // always yields inline JSON ("{…"), so no caller string reaches it.
    if (request) args.push(`--request=${JSON.stringify(request)}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_searchconsole_inspect', {
    description: 'Inspect a URL\'s Google index status (coverage, crawl, mobile usability, rich results). The URL must live under the property.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      siteUrl: siteUrlParam,
      url: z.string().describe('URL to inspect; must live under the property'),
      language: z.string().optional().describe('BCP-47 language for issue messages (gog default: en-US)'),
      account: accountParam,
    }),
  }, async ({ siteUrl, url, language, account }) => {
    const args: GogArg[] = ['searchconsole', 'inspect', pos(siteUrl), pos(url)];
    if (language) args.push(`--language=${language}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_searchconsole_sitemaps_list', {
    description: 'List the sitemaps submitted for a Search Console property.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      siteUrl: siteUrlParam,
      sitemapIndex: z.string().optional().describe('Only list sitemaps under this sitemap index URL'),
      account: accountParam,
    }),
  }, async ({ siteUrl, sitemapIndex, account }) => {
    const args: GogArg[] = ['searchconsole', 'sitemaps', 'list', pos(siteUrl)];
    if (sitemapIndex) args.push(`--sitemap-index=${sitemapIndex}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_searchconsole_sitemaps_get', {
    description: 'Get one submitted sitemap: status, last download, errors, warnings and indexed counts.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      siteUrl: siteUrlParam,
      feedpath: feedpathParam,
      account: accountParam,
    }),
  }, async ({ siteUrl, feedpath, account }) => {
    return runOrDiagnose(['searchconsole', 'sitemaps', 'get', pos(siteUrl), pos(feedpath)], { account });
  });

  // Not destructive: resubmitting an already-submitted sitemap is harmless,
  // and it notifies no one but Google's crawler.
  server.registerTool('gog_searchconsole_sitemaps_submit', {
    description: 'Submit (or resubmit) a sitemap for a Search Console property.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      siteUrl: siteUrlParam,
      feedpath: feedpathParam,
      account: accountParam,
    }),
  }, async ({ siteUrl, feedpath, account }) => {
    return runOrDiagnose(['searchconsole', 'sitemaps', 'submit', pos(siteUrl), pos(feedpath)], { account });
  });

  // gog gates this delete behind a confirmation; the runner always injects
  // --no-input, so --force is required (searchconsole.go).
  server.registerTool('gog_searchconsole_sitemaps_delete', {
    description: 'Remove a submitted sitemap from a Search Console property (the sitemap file itself is untouched; it can be resubmitted).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      siteUrl: siteUrlParam,
      feedpath: feedpathParam,
      account: accountParam,
    }),
  }, async ({ siteUrl, feedpath, account }) => {
    return runOrDiagnose(['searchconsole', 'sitemaps', 'delete', pos(siteUrl), pos(feedpath), '--force'], { account });
  });
}
