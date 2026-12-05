import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { accountParam, runOrDiagnose, pos } from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

// Dedicated Google Tasks tools: everything `gog tasks` offers beyond the base
// lists/list/get/add/done/delete. Annotations follow gogcli/safety-profiles.
export function registerExtraTasksTools(server: McpServer): void {
  server.registerTool('gog_tasks_update', {
    description: 'Update a task\'s title, notes, due date or status. Only the fields given change; '
      + 'pass an empty string for notes or due to clear it.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      tasklistId: z.string().describe('Task list ID'),
      taskId: z.string().describe('Task ID'),
      title: z.string().optional().describe('New title'),
      notes: z.string().optional().describe('New notes ("" clears them)'),
      due: z.string().optional().describe('New due date, YYYY-MM-DD or RFC3339 ("" clears it; Google Tasks may ignore the time)'),
      status: z.enum(['needsAction', 'completed']).optional().describe('New status'),
      account: accountParam,
    }),
  }, async ({ tasklistId, taskId, title, notes, due, status, account }) => {
    const args: GogArg[] = ['tasks', 'update', pos(tasklistId), pos(taskId)];
    // gog patches a field only when its flag is present, so an empty value is
    // a deliberate clear and must still be sent.
    if (title !== undefined) args.push(`--title=${title}`);
    if (notes !== undefined) args.push(`--notes=${notes}`);
    if (due !== undefined) args.push(`--due=${due}`);
    if (status) args.push(`--status=${status}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_tasks_undo', {
    description: 'Mark a completed task as not completed (needsAction).',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      tasklistId: z.string().describe('Task list ID'),
      taskId: z.string().describe('Task ID'),
      account: accountParam,
    }),
  }, async ({ tasklistId, taskId, account }) => {
    return runOrDiagnose(['tasks', 'undo', pos(tasklistId), pos(taskId)], { account });
  });

  server.registerTool('gog_tasks_clear', {
    description: 'Clear all completed tasks from a task list. They become hidden and no longer appear in the list '
      + '(gog_tasks_list with showHidden still returns them).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      tasklistId: z.string().describe('Task list ID'),
      account: accountParam,
    }),
  }, async ({ tasklistId, account }) => {
    // gog gates the clear behind a confirmation; the runner injects
    // --no-input, so without --force it refuses at runtime.
    return runOrDiagnose(['tasks', 'clear', pos(tasklistId), '--force'], { account });
  });

  server.registerTool('gog_tasks_lists_create', {
    description: 'Create a new Google Task list.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      title: z.string().min(1).describe('Task list title'),
      account: accountParam,
    }),
  }, async ({ title, account }) => {
    return runOrDiagnose(['tasks', 'lists', 'create', pos(title)], { account });
  });

  server.registerTool('gog_tasks_raw', {
    description: 'Dump the raw Google Tasks API response (Tasks.Get) for one task as JSON, verbatim. '
      + 'Use gog_tasks_get for the normalized view.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      tasklistId: z.string().describe('Task list ID'),
      taskId: z.string().describe('Task ID'),
      account: accountParam,
    }),
  }, async ({ tasklistId, taskId, account }) => {
    // Verbatim by contract: see the `lossless` note on runOrDiagnose.
    return runOrDiagnose(['tasks', 'raw', pos(tasklistId), pos(taskId)], { account, lossless: true });
  });
}
