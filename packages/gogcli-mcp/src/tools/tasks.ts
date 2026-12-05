import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { accountParam, runOrDiagnose, registerRunTool, paginationParams, pushPaginationFlags } from './utils.js';
import { pos } from '../argv.js';
import type { GogArg } from '../runner.js';

export function registerTasksTools(server: McpServer): void {
  server.registerTool('gog_tasks_lists', {
    description: 'List all Google Task lists.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ account, ...pagination }) => {
    const args: GogArg[] = ['tasks', 'lists', 'list'];
    pushPaginationFlags(args, pagination);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_tasks_list', {
    description: 'List tasks in a Google Task list. Completed and assigned tasks are included by default; deleted and hidden ones are not.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      tasklistId: z.string().describe('Task list ID (use gog_tasks_lists to find IDs)'),
      ...paginationParams,
      showCompleted: z.boolean().optional().describe('Include completed tasks (default true)'),
      showDeleted: z.boolean().optional().describe('Include deleted tasks (default false)'),
      showHidden: z.boolean().optional().describe('Include hidden tasks, i.e. completed ones cleared from the list (default false)'),
      showAssigned: z.boolean().optional().describe('Include tasks assigned to you from Docs/Chat (default true)'),
      dueMin: z.string().optional().describe('Lower bound for due date (RFC3339)'),
      dueMax: z.string().optional().describe('Upper bound for due date (RFC3339)'),
      completedMin: z.string().optional().describe('Lower bound for completion date (RFC3339)'),
      completedMax: z.string().optional().describe('Upper bound for completion date (RFC3339)'),
      updatedMin: z.string().optional().describe('Lower bound for last-updated time (RFC3339)'),
      account: accountParam,
    }),
  }, async ({
    tasklistId, max, pageToken, page, all,
    showCompleted, showDeleted, showHidden, showAssigned,
    dueMin, dueMax, completedMin, completedMax, updatedMin, account,
  }) => {
    const args: GogArg[] = ['tasks', 'list', pos(tasklistId)];
    pushPaginationFlags(args, { max, pageToken, page, all });
    // gog defaults --show-completed and --show-assigned to true, so only an
    // explicit false is sent.
    if (showCompleted === false) args.push('--show-completed=false');
    if (showDeleted) args.push('--show-deleted');
    if (showHidden) args.push('--show-hidden');
    if (showAssigned === false) args.push('--show-assigned=false');
    if (dueMin) args.push(`--due-min=${dueMin}`);
    if (dueMax) args.push(`--due-max=${dueMax}`);
    if (completedMin) args.push(`--completed-min=${completedMin}`);
    if (completedMax) args.push(`--completed-max=${completedMax}`);
    if (updatedMin) args.push(`--updated-min=${updatedMin}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_tasks_get', {
    description: 'Get a specific task by ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      tasklistId: z.string().describe('Task list ID'),
      taskId: z.string().describe('Task ID'),
      account: accountParam,
    }),
  }, async ({ tasklistId, taskId, account }) => {
    return runOrDiagnose(['tasks', 'get', pos(tasklistId), pos(taskId)], { account });
  });

  server.registerTool('gog_tasks_add', {
    description: 'Add a task to a Google Task list, optionally as a subtask (parent) or after a sibling (previous). '
      + 'A repeat cadence creates one task per occurrence (Google Tasks has no recurring tasks); it needs due plus repeatCount or repeatUntil.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      tasklistId: z.string().describe('Task list ID'),
      title: z.string().describe('Task title'),
      notes: z.string().optional().describe('Task notes/description'),
      due: z.string().optional().describe('Due date (YYYY-MM-DD or RFC3339; Google Tasks may ignore the time)'),
      parent: z.string().optional().describe('Parent task ID: create as a subtask'),
      previous: z.string().optional().describe('Previous sibling task ID: place the new task after it'),
      repeat: z.enum(['daily', 'weekly', 'monthly', 'yearly']).optional().describe('Create repeated tasks at this cadence'),
      repeatCount: z.number().int().positive().optional().describe('Number of occurrences to create (needs repeat or recurRrule)'),
      repeatUntil: z.string().optional().describe('Repeat until this date (YYYY-MM-DD or RFC3339; needs repeat or recurRrule)'),
      recurRrule: z.string().optional().describe('Cadence as an RRULE, FREQ plus optional INTERVAL (e.g. "FREQ=WEEKLY;INTERVAL=2"); alternative to repeat'),
      account: accountParam,
    }),
  }, async ({ tasklistId, title, notes, due, parent, previous, repeat, repeatCount, repeatUntil, recurRrule, account }) => {
    const args: GogArg[] = ['tasks', 'add', pos(tasklistId), `--title=${title}`];
    if (notes) args.push(`--notes=${notes}`);
    if (due) args.push(`--due=${due}`);
    if (parent) args.push(`--parent=${parent}`);
    if (previous) args.push(`--previous=${previous}`);
    if (repeat) args.push(`--repeat=${repeat}`);
    if (repeatCount !== undefined) args.push(`--repeat-count=${repeatCount}`);
    if (repeatUntil) args.push(`--repeat-until=${repeatUntil}`);
    if (recurRrule) args.push(`--recur-rrule=${recurRrule}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_tasks_done', {
    description: 'Mark a task as completed.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      tasklistId: z.string().describe('Task list ID'),
      taskId: z.string().describe('Task ID'),
      account: accountParam,
    }),
  }, async ({ tasklistId, taskId, account }) => {
    return runOrDiagnose(['tasks', 'done', pos(tasklistId), pos(taskId)], { account });
  });

  server.registerTool('gog_tasks_delete', {
    description: 'Delete a task.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      tasklistId: z.string().describe('Task list ID'),
      taskId: z.string().describe('Task ID'),
      account: accountParam,
    }),
  }, async ({ tasklistId, taskId, account }) => {
    // gog gates this delete behind a confirmation; the runner injects
    // --no-input, so without --force it refuses at runtime.
    return runOrDiagnose(['tasks', 'delete', pos(tasklistId), pos(taskId), '--force'], { account });
  });

  registerRunTool(server, { service: 'tasks', examples: '"update", "undo", "clear"' });
}
