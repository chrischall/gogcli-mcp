import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { accountParam, runOrDiagnose, registerRunTool } from './utils.js';
import { pos } from '../argv.js';
import type { GogArg } from '../runner.js';
import { gatedElsewhere, hasCommandWord } from '../dispatch-confirmation.js';

// `contacts batch delete` has no alias in gog 0.43.0.
const BATCH_DELETE = new Set(['delete']);

/** gog_contacts_run must not permanently delete what gog_contacts_batch_delete would ask about (#418 review). */
export function vetContactsRun(subcommand: string, args: readonly string[]): string | undefined {
  if (subcommand.toLowerCase() !== 'batch' || !hasCommandWord(args, BATCH_DELETE)) return undefined;
  return gatedElsewhere('gog contacts batch delete', 'gog_contacts_run', 'deletes contacts for good, with no Trash to restore them from', 'gog_contacts_batch_delete');
}

/** A contact field that takes one value or a list (gog >= 0.50 repeats the flag per value). */
export const oneOrMany = z.union([z.string(), z.array(z.string())]);

export function registerContactsTools(server: McpServer): void {
  server.registerTool('gog_contacts_search', {
    description: 'Search personal Google Contacts by name, email, or phone. Returns at most 30 matches (Google\'s ceiling for contact search). For searching the Workspace directory (internal users not in your personal contacts), use gog_people_search from gogcli-mcp-contacts.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      query: z.string().describe('Search query (name, email, or phone)'),
      account: accountParam,
    }),
  }, async ({ query, account }) => {
    return runOrDiagnose(['contacts', 'search', pos(query)], { account });
  });

  server.registerTool('gog_contacts_list', {
    description: 'List all Google Contacts.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      account: accountParam,
    }),
  }, async ({ account }) => {
    return runOrDiagnose(['contacts', 'list'], { account });
  });

  server.registerTool('gog_contacts_get', {
    description: 'Get a contact by resource name.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      resourceName: z.string().describe('Contact resource name (e.g. people/c12345)'),
      account: accountParam,
    }),
  }, async ({ resourceName, account }) => {
    return runOrDiagnose(['contacts', 'get', pos(resourceName)], { account });
  });

  server.registerTool('gog_contacts_create', {
    description: 'Create a new Google Contact.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      givenName: z.string().describe('Given (first) name'),
      familyName: z.string().optional().describe('Family (last) name'),
      email: oneOrMany.optional().describe('Email address, or a list of them'),
      phone: oneOrMany.optional().describe('Phone number, or a list of them'),
      org: z.string().optional().describe('Organization/company name'),
      title: z.string().optional().describe('Job title'),
      account: accountParam,
    }),
  }, async ({ givenName, familyName, email, phone, org, title, account }) => {
    const args: GogArg[] = ['contacts', 'create', `--given=${givenName}`];
    if (familyName) args.push(`--family=${familyName}`);
    if (email) for (const e of [email].flat()) args.push(`--email=${e}`);
    if (phone) for (const p of [phone].flat()) args.push(`--phone=${p}`);
    if (org) args.push(`--org=${org}`);
    if (title) args.push(`--title=${title}`);
    return runOrDiagnose(args, { account });
  });

  registerRunTool(server, { service: 'contacts', examples: '"update", "delete", "directory"', vet: vetContactsRun });
}
