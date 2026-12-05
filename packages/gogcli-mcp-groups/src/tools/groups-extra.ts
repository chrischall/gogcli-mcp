import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { accountParam, runOrDiagnose, paginationParams, pushPaginationFlags, pos } from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// Google Groups through the Cloud Identity API. Workspace accounts only: gog
// itself refuses a consumer account with a clear error, so nothing extra here.
export function registerExtraGroupsTools(server: McpServer): void {
  server.registerTool('gog_groups_list', {
    description: 'List the Google Groups you belong to (Google Workspace accounts only).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['groups', 'list'];
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_groups_members', {
    description: 'List the members of a Google Group (Google Workspace accounts only).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      groupEmail: z.string().describe('Group email address (e.g. engineering@company.com)'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ groupEmail, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['groups', 'members', pos(groupEmail)];
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });
}
