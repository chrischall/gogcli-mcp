import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  accountParam,
  runOrDiagnose,
  pos,
  CONFIRM_FALLBACK_DESCRIPTION,
  confirmTokenParam,
  requireDispatchConfirmation,
  resultText,
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

const formIdParam = z.string().describe('Form ID (from the form URL)');
const indexParam = (what: string) => z.number().int().min(0).describe(`${what} (0-based; see gog_forms_get items)`);

interface FormSnapshot {
  form: { id: string; title?: string; responderUri?: string };
  published?: boolean;
  acceptingResponses?: boolean;
  revision?: string;
}

/**
 * The parts of a fresh `gog forms get` a confirmation names: the form's title
 * and responder link (what respondents open), its publish state, and its
 * revisionId, bound as the token's revision so a form edited between the two
 * phases is refused. Tolerates a body it cannot parse (falls back to the id).
 */
function formSnapshot(raw: string, formId: string): FormSnapshot {
  type Raw = {
    revisionId?: unknown;
    responderUri?: unknown;
    info?: { title?: unknown; documentTitle?: unknown };
    publishSettings?: { publishState?: { isPublished?: unknown; isAcceptingResponses?: unknown } };
  };
  let form: Raw | undefined;
  try {
    form = (JSON.parse(raw) as { form?: Raw } | null)?.form;
  } catch {
    form = undefined;
  }
  const str = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined);
  const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
  const title = str(form?.info?.title) ?? str(form?.info?.documentTitle);
  const responderUri = str(form?.responderUri);
  const state = form?.publishSettings?.publishState;
  const published = bool(state?.isPublished);
  const acceptingResponses = bool(state?.isAcceptingResponses);
  return {
    form: { id: formId, ...(title ? { title } : {}), ...(responderUri ? { responderUri } : {}) },
    ...(published === undefined ? {} : { published }),
    ...(acceptingResponses === undefined ? {} : { acceptingResponses }),
    ...(str(form?.revisionId) ? { revision: str(form?.revisionId) } : {}),
  };
}

async function readForm(formId: string, account: string | undefined) {
  const got = await runOrDiagnose(['forms', 'get', pos(formId)], { account });
  return got.isError ? { error: got } : { snapshot: formSnapshot(resultText(got), formId) };
}

const QUESTION_TYPES = ['text', 'paragraph', 'radio', 'checkbox', 'dropdown', 'scale', 'date', 'time'] as const;
const EVENT_TYPES = ['RESPONSES', 'SCHEMA'] as const;

/** Escape ',' for a kong slice flag (no `sep` tag), which splits each value on unescaped commas. */
const escapeListComma = (value: string): string => value.replaceAll(',', '\\,');

export function registerExtraFormsTools(server: McpServer): void {
  server.registerTool('gog_forms_raw', {
    description: 'Dump the raw Google Forms API response for a form (Forms.Get) as JSON, verbatim and lossless. '
      + 'For the usual read, use gog_forms_get.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      account: accountParam,
    }),
  }, async ({ formId, account }) => {
    return runOrDiagnose(['forms', 'raw', pos(formId)], { account, lossless: true });
  });

  server.registerTool('gog_forms_create', {
    description: 'Create a new, empty Google Form (unpublished). Add questions with gog_forms_questions_add, '
      + 'then open it to respondents with gog_forms_publish.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      title: z.string().describe('Form title'),
      description: z.string().optional().describe('Form description'),
      account: accountParam,
    }),
  }, async ({ title, description, account }) => {
    const args: GogArg[] = ['forms', 'create', `--title=${title}`];
    if (description) args.push(`--description=${description}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_forms_update', {
    description: 'Update a Google Form\'s title, description, or quiz mode. Give at least one.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      title: z.string().optional().describe('New form title'),
      description: z.string().optional().describe('New form description'),
      quiz: z.boolean().optional().describe('Turn quiz mode on (true) or off (false); omit to leave it'),
      account: accountParam,
    }),
  }, async ({ formId, title, description, quiz, account }) => {
    const args: GogArg[] = ['forms', 'update', pos(formId)];
    if (title) args.push(`--title=${title}`);
    if (description) args.push(`--description=${description}`);
    if (quiz !== undefined) args.push(`--quiz=${quiz}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_forms_publish', {
    description: 'Publish a Google Form to respondents (optionally not yet accepting responses), or unpublish it. '
      + 'Publishing reads the form and asks the MCP host to show the user a confirmation prompt naming it and its '
      + 'responder link first; nothing is published unless they accept. Unpublishing closes the form and asks nothing.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      unpublish: z.boolean().optional().describe('Unpublish instead (closes the form to respondents; also stops responses)'),
      acceptingResponses: z.boolean().optional().describe('When publishing: whether it accepts responses (default true)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ formId, unpublish, acceptingResponses, account, confirmToken }, ctx) => {
    if (unpublish) {
      return runOrDiagnose(['forms', 'publish', pos(formId), '--unpublish'], { account });
    }
    const accepting = acceptingResponses !== false;
    const read = await readForm(formId, account);
    if (read.error) return read.error;
    const { form, published, acceptingResponses: currentlyAccepting, revision } = read.snapshot;
    const view = {
      form,
      currently: {
        ...(published === undefined ? {} : { published }),
        ...(currentlyAccepting === undefined ? {} : { acceptingResponses: currentlyAccepting }),
      },
      becomes: { published: true, acceptingResponses: accepting },
    };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'forms.publish',
      message: 'Review and confirm publishing this form to respondents:',
      confirmationLabel: 'Confirm that this form should be published now.',
      details: view,
      unsupportedNote: 'Ask the user to publish it from Google Forms (the Publish button).',
      fallback: {
        args: { formId, acceptingResponses, account },
        tool: 'gog_forms_publish',
        account,
        confirmToken,
        // The handler's read above runs on every call, so each phase binds a fresh snapshot.
        subject: () => ({ target: formId, revision, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    const args: GogArg[] = ['forms', 'publish', pos(formId)];
    if (!accepting) args.push('--accepting-responses=false');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_forms_questions_add', {
    description: 'Add a question to a Google Form (appended unless index is given). Choice types take options; '
      + 'quiz forms take correct answers and points.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      title: z.string().describe('Question text'),
      type: z.enum(QUESTION_TYPES).optional().describe('Question type (gog default text)'),
      description: z.string().optional().describe('Question help text'),
      required: z.boolean().optional().describe('Whether an answer is required'),
      options: z.array(z.string()).optional().describe('Choice options, for radio/checkbox/dropdown; one array element per option (commas inside an option are kept)'),
      index: z.number().int().min(0).optional().describe('Position to insert at (0-based; default append)'),
      points: z.number().int().positive().optional().describe('Quiz points, when correct is set'),
      correct: z.array(z.string()).optional().describe('Correct answer value(s) for quiz grading; one element per answer, matching an option exactly (commas are kept)'),
      scaleLow: z.number().int().min(0).max(1).optional().describe('Scale minimum: 0 or 1 (gog default 1)'),
      scaleHigh: z.number().int().min(2).max(10).optional().describe('Scale maximum: 2 through 10 (gog default 5)'),
      scaleLowLabel: z.string().optional().describe('Label for the low end of a scale'),
      scaleHighLabel: z.string().optional().describe('Label for the high end of a scale'),
      includeTime: z.boolean().optional().describe('Date questions: include a time picker'),
      includeYear: z.boolean().optional().describe('Date questions: include the year'),
      duration: z.boolean().optional().describe('Time questions: ask for a duration instead of a time of day'),
      account: accountParam,
    }),
  }, async ({
    formId, title, type, description, required, options, index, points, correct,
    scaleLow, scaleHigh, scaleLowLabel, scaleHighLabel, includeTime, includeYear, duration, account,
  }) => {
    const args: GogArg[] = ['forms', 'questions', 'add', pos(formId), `--title=${title}`];
    if (type) args.push(`--type=${type}`);
    if (description) args.push(`--description=${description}`);
    if (required) args.push('--required');
    // gog's --option/--correct are kong slice flags split on ',': escape each comma so one
    // value ("Yes, I agree") stays one value. kong's SplitEscaped turns `\,` back into ','.
    for (const option of options ?? []) args.push(`--option=${escapeListComma(option)}`);
    if (index !== undefined) args.push(`--index=${index}`);
    if (points !== undefined) args.push(`--points=${points}`);
    for (const answer of correct ?? []) args.push(`--correct=${escapeListComma(answer)}`);
    if (scaleLow !== undefined) args.push(`--scale-low=${scaleLow}`);
    if (scaleHigh !== undefined) args.push(`--scale-high=${scaleHigh}`);
    if (scaleLowLabel) args.push(`--scale-low-label=${scaleLowLabel}`);
    if (scaleHighLabel) args.push(`--scale-high-label=${scaleHighLabel}`);
    if (includeTime) args.push('--include-time');
    if (includeYear) args.push('--include-year');
    if (duration) args.push('--duration');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_forms_questions_delete', {
    description: 'Delete a question from a Google Form by its 0-based index. Submitted responses are kept.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      index: indexParam('Question index'),
      account: accountParam,
    }),
  }, async ({ formId, index, account }) => {
    // gog gates this op; without --force the runner's --no-input makes it refuse.
    return runOrDiagnose(['forms', 'questions', 'delete', pos(formId), pos(String(index)), '--force'], { account });
  });

  server.registerTool('gog_forms_questions_move', {
    description: 'Move a question in a Google Form to a new position (0-based indices).',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      oldIndex: indexParam('Current question index'),
      newIndex: indexParam('Target question index'),
      account: accountParam,
    }),
  }, async ({ formId, oldIndex, newIndex, account }) => {
    return runOrDiagnose(['forms', 'questions', 'move', pos(formId), pos(String(oldIndex)), pos(String(newIndex))], { account });
  });

  server.registerTool('gog_forms_watch_create', {
    description: 'Create a watch that makes Google publish an event to a Cloud Pub/Sub topic for every new response '
      + '(RESPONSES) or every question/settings change (SCHEMA) of a form, for 7 days (renew with gog_forms_watch_renew). '
      + 'Reads the form and asks the MCP host to show the user a confirmation prompt naming it and the topic first; '
      + 'nothing is created unless they accept.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      topic: z.string().regex(/^projects\/[^/]+\/topics\/[^/]+$/, 'must be projects/<project>/topics/<topic>')
        .describe('Full Pub/Sub topic name: projects/<project>/topics/<topic>'),
      eventType: z.enum(EVENT_TYPES).optional().describe('What to watch (gog default RESPONSES)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ formId, topic, eventType, account, confirmToken }, ctx) => {
    const event = eventType ?? 'RESPONSES';
    const sends = event === 'RESPONSES'
      ? 'Google will publish an event to this Pub/Sub topic for every new response for 7 days'
      : 'Google will publish an event to this Pub/Sub topic every time the form\'s questions or settings change, for 7 days';
    const read = await readForm(formId, account);
    if (read.error) return read.error;
    const view = { form: read.snapshot.form, topic, eventType: event, sends };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'forms.watch.create',
      message: 'Review and confirm sending this form\'s events to a Pub/Sub topic:',
      confirmationLabel: 'Confirm that this watch should be created now.',
      details: view,
      unsupportedNote: 'Ask the user to create the watch themselves (Forms API watches.create) for the Pub/Sub topic they own.',
      fallback: {
        args: { formId, topic, eventType, account },
        tool: 'gog_forms_watch_create',
        account,
        confirmToken,
        subject: () => ({ target: formId, revision: read.snapshot.revision, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    const args: GogArg[] = ['forms', 'watch', 'create', pos(formId), `--topic=${topic}`];
    if (eventType) args.push(`--event-type=${eventType}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_forms_watch_list', {
    description: 'List the Pub/Sub watches on a Google Form, with their topics, event types and expiry.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      account: accountParam,
    }),
  }, async ({ formId, account }) => {
    return runOrDiagnose(['forms', 'watch', 'list', pos(formId)], { account });
  });

  server.registerTool('gog_forms_watch_renew', {
    description: 'Renew a Google Form watch for another 7 days.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      watchId: z.string().describe('Watch ID (from gog_forms_watch_list)'),
      account: accountParam,
    }),
  }, async ({ formId, watchId, account }) => {
    return runOrDiagnose(['forms', 'watch', 'renew', pos(formId), pos(watchId)], { account });
  });

  server.registerTool('gog_forms_watch_delete', {
    description: 'Delete a Google Form watch, stopping its Pub/Sub notifications (a new one can be created).',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      formId: formIdParam,
      watchId: z.string().describe('Watch ID (from gog_forms_watch_list)'),
      account: accountParam,
    }),
  }, async ({ formId, watchId, account }) => {
    return runOrDiagnose(['forms', 'watch', 'delete', pos(formId), pos(watchId)], { account });
  });
}
