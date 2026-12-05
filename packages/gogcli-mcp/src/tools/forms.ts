import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { accountParam, runOrDiagnose, registerRunTool, pageTokenParam, pageAliasParam, resolvePageToken } from './utils.js';
import { pos } from '../argv.js';
import type { GogArg } from '../runner.js';
import { gatedElsewhere, hasCommandWord, lastBoolFlagIsTrue } from '../dispatch-confirmation.js';

// gog 0.48.2 spellings (`gog schema --json`): `forms watch` (alias `watches`)
// with `create` (aliases `add`, `new`); `publish` has no alias.
const WATCH_SUBCOMMANDS = new Set(['watch', 'watches']);
const WATCH_CREATE_WORDS = new Set(['create', 'add', 'new']);

/**
 * gog_forms_run must not publish a form or start a watch: gog_forms_publish and
 * gog_forms_watch_create ask the user first. Unpublishing (closing the form to
 * respondents) reaches nobody and passes — but only when gog will really read
 * --unpublish as true: its LAST occurrence bare or =true|1|yes. `=0`, `=no`
 * and `--unpublish --unpublish=false` all publish.
 */
export function vetFormsRun(subcommand: string, args: readonly string[]): string | undefined {
  const sub = subcommand.toLowerCase();
  const via = 'gog_forms_run';
  if (sub === 'publish' && !lastBoolFlagIsTrue(args, 'unpublish')) {
    return gatedElsewhere('gog forms publish', via, 'publishes the form to respondents', 'gog_forms_publish');
  }
  if (WATCH_SUBCOMMANDS.has(sub)) {
    const create = hasCommandWord(args, WATCH_CREATE_WORDS);
    if (create) {
      return gatedElsewhere(`gog forms ${sub} ${create.toLowerCase()}`, via, 'sends form events to a Pub/Sub topic', 'gog_forms_watch_create');
    }
  }
  return undefined;
}

export function registerFormsTools(server: McpServer): void {
  server.registerTool('gog_forms_get', {
    description: 'Get a Google Form: its title, description, settings and every question (items).',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: z.string().describe('Form ID (from the form URL)'),
      account: accountParam,
    }),
  }, async ({ formId, account }) => {
    return runOrDiagnose(['forms', 'get', pos(formId)], { account });
  });

  server.registerTool('gog_forms_responses_list', {
    description: 'List the responses submitted to a Google Form, newest page first. Paginate with pageToken.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: z.string().describe('Form ID (from the form URL)'),
      filter: z.string().optional().describe('Forms API response filter, e.g. "timestamp > 2026-01-01T00:00:00Z"'),
      max: z.number().int().optional().describe('Max responses per page (gog default 20)'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      account: accountParam,
    }),
  }, async ({ formId, filter, max, pageToken, page, account }) => {
    const args: GogArg[] = ['forms', 'responses', 'list', pos(formId)];
    if (filter) args.push(`--filter=${filter}`);
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_forms_responses_get', {
    description: 'Get one response submitted to a Google Form, with its answers.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: z.string().describe('Form ID (from the form URL)'),
      responseId: z.string().describe('Response ID (from gog_forms_responses_list)'),
      account: accountParam,
    }),
  }, async ({ formId, responseId, account }) => {
    return runOrDiagnose(['forms', 'responses', 'get', pos(formId), pos(responseId)], { account });
  });

  registerRunTool(server, { service: 'forms', examples: '"get", "responses", "questions"', vet: vetFormsRun });
}
