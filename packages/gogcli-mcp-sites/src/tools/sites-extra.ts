import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { accountParam, runOrDiagnose, pageTokenParam, pageAliasParam, resolvePageToken, pos } from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// New Google Sites are Drive files (mimeType application/vnd.google-apps.site),
// so every tool here is a Drive read scoped to Sites. gog has no --all on these
// commands, so pagination is max + pageToken by hand.
const siteId = z.string().describe('Site Drive file ID or sites.google.com editor URL');
const driveParam = z.string().optional().describe('Scope to one shared drive (its drive ID). Cannot be combined with allDrives: false.');
const allDrivesParam = z.boolean().optional().describe('Include shared drives (gog default: true). Pass false for My Drive only.');
const maxParam = z.number().int().optional().describe('Max results per page (gog default: 20)');

export function registerExtraSitesTools(server: McpServer): void {
  server.registerTool('gog_sites_list', {
    description: 'List the new Google Sites visible in Drive (including shared drives by default).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      query: z.string().optional().describe('Additional Drive query filter, ANDed with the Sites mime type (e.g. "modifiedTime > \'2026-01-01\'")'),
      drive: driveParam,
      allDrives: allDrivesParam,
      max: maxParam,
      pageToken: pageTokenParam,
      page: pageAliasParam,
      account: accountParam,
    }),
  }, async ({ query, drive, allDrives, max, pageToken, page, account }) => {
    const args: GogArg[] = ['sites', 'list'];
    if (query) args.push(`--query=${query}`);
    if (drive) args.push(`--drive=${drive}`);
    if (allDrives === false) args.push('--all-drives=false');
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sites_search', {
    description: 'Search Google Sites by name/full text, or (rawQuery: true) by a Drive query that is still constrained to Sites.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      query: z.string().describe('Search text, or a Drive query-language expression when rawQuery is true'),
      rawQuery: z.boolean().optional().describe('Treat query as Drive query language and pass it through (still limited to Google Sites)'),
      drive: driveParam,
      allDrives: allDrivesParam,
      max: maxParam,
      pageToken: pageTokenParam,
      page: pageAliasParam,
      account: accountParam,
    }),
  }, async ({ query, rawQuery, drive, allDrives, max, pageToken, page, account }) => {
    const args: GogArg[] = ['sites', 'search', pos(query)];
    if (rawQuery) args.push('--raw-query');
    if (drive) args.push(`--drive=${drive}`);
    if (allDrives === false) args.push('--all-drives=false');
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sites_get', {
    description: 'Get a Google Site\'s Drive metadata (name, owners, timestamps, links).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      siteId,
      fields: z.string().optional().describe('gog\'s Drive API field mask, passed through verbatim; replaces gog\'s default field set (e.g. "id,name,webViewLink")'),
      account: accountParam,
    }),
  }, async ({ siteId: id, fields, account }) => {
    const args: GogArg[] = ['sites', 'get', pos(id)];
    if (fields) args.push(`--fields=${fields}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_sites_url', {
    description: 'Resolve the web URLs for one or more Google Sites (looks each site up in Drive).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      siteIds: z.array(z.string()).min(1).describe('Site Drive file IDs or sites.google.com editor URLs'),
      account: accountParam,
    }),
  }, async ({ siteIds, account }) => {
    return runOrDiagnose(['sites', 'url', ...siteIds.map(pos)], { account });
  });
}
