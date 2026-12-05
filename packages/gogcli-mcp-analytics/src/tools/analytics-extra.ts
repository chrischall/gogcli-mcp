import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { accountParam, runOrDiagnose, paginationParams, pushPaginationFlags, pos } from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// Google Analytics 4: the Admin API's account summaries and the Data API's
// runReport. Both are reads.
export function registerExtraAnalyticsTools(server: McpServer): void {
  server.registerTool('gog_analytics_accounts', {
    description: 'List GA4 account summaries, each with its properties (use a property ID with gog_analytics_report).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      ...paginationParams,
      max: z.number().int().optional().describe('Max account summaries per page (gog default: 50; API max 200)'),
      account: accountParam,
    }),
  }, async ({ max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['analytics', 'accounts'];
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_analytics_report', {
    description: 'Run a GA4 report (Analytics Data API runReport) for one property over a date range. ' +
      'Page through rows with max + offset.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      property: z.string().describe('GA4 property ID or resource name (e.g. 123456789 or properties/123456789)'),
      from: z.string().optional().describe('Start date: YYYY-MM-DD or a GA relative date such as 7daysAgo (gog default: 7daysAgo)'),
      to: z.string().optional().describe('End date: YYYY-MM-DD or a GA relative date such as today or yesterday (gog default: today)'),
      dimensions: z.string().optional().describe('Comma-separated GA4 dimensions, e.g. "date,country" (gog default: date)'),
      metrics: z.string().optional().describe('Comma-separated GA4 metrics, e.g. "activeUsers,sessions" (gog default: activeUsers)'),
      max: z.number().int().min(1).max(250000).optional().describe('Max rows to return, 1-250000 (gog default: 100)'),
      offset: z.number().int().min(0).optional().describe('Row offset for pagination (gog default: 0)'),
      account: accountParam,
    }),
  }, async ({ property, from, to, dimensions, metrics, max, offset, account }) => {
    const args: GogArg[] = ['analytics', 'report', pos(property)];
    if (from) args.push(`--from=${from}`);
    if (to) args.push(`--to=${to}`);
    if (dimensions) args.push(`--dimensions=${dimensions}`);
    if (metrics) args.push(`--metrics=${metrics}`);
    if (max !== undefined) args.push(`--max=${max}`);
    if (offset !== undefined) args.push(`--offset=${offset}`);
    return runOrDiagnose(args, { account });
  });
}
