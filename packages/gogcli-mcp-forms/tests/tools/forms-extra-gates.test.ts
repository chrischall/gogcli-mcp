import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraFormsTools } from '../../src/tools/forms-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import type { ElicitRequest, ElicitResult } from '@modelcontextprotocol/server';
import { pos } from '../../../gogcli-mcp/src/argv.js';
import { resetConfirmTokenState } from '../../../gogcli-mcp/src/send-confirm-token.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

// Publishing a form opens it to respondents, and a watch streams every new
// response to a Pub/Sub topic someone else may own: both ask first, naming the
// form by its title (read fresh) rather than an opaque id.

const ORIGINAL_ENV = { ...process.env };
beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.MCP_CONFIRM_MODE;
  resetConfirmTokenState();
});
afterEach(() => { process.env = ORIGINAL_ENV; });

const json = (r: { content: Array<{ text?: string }> }) => JSON.parse(r.content[0]!.text as string);
async function prompted(answer: ElicitResult = { action: 'accept', content: { confirmed: true } }) {
  const seen: ElicitRequest[] = [];
  const harness = await createTestHarness(registerExtraFormsTools, { elicitation: async (r) => { seen.push(r); return answer; } });
  const details = () => JSON.parse(seen[0]!.params.message.split('\n').slice(1).join('\n')).details;
  return { harness, seen, details };
}
const unprompted = () => createTestHarness(registerExtraFormsTools);

let revision = 'rev1';
const form = () => JSON.stringify({
  form: {
    formId: 'f1',
    revisionId: revision,
    responderUri: 'https://docs.google.com/forms/d/e/xyz/viewform',
    info: { title: 'Lunch survey', documentTitle: 'Lunch survey (doc)' },
    publishSettings: { publishState: { isPublished: false, isAcceptingResponses: false } },
  },
  edit_url: 'https://docs.google.com/forms/d/f1/edit',
});
const FORM_VIEW = { id: 'f1', title: 'Lunch survey', responderUri: 'https://docs.google.com/forms/d/e/xyz/viewform' };

function stub(opts: { failGet?: boolean; body?: string } = {}) {
  vi.mocked(lib.runOrDiagnose).mockImplementation(async (args) => {
    if (args[0] === 'forms' && args[1] === 'get') {
      if (opts.failGet) return { content: [{ type: 'text', text: 'Error: not found' }], isError: true };
      return rawTextResult(opts.body ?? form());
    }
    return rawTextResult('{"ok":true}');
  });
}
const callsTo = (...words: string[]) => vi.mocked(lib.runOrDiagnose).mock.calls.filter(([args]) =>
  words.every((w, i) => args[i] === w));

type Case = {
  tool: string;
  args: Record<string, unknown>;
  action: string;
  details: Record<string, unknown>;
  write: string[];
  argv: unknown[];
  note: RegExp;
  changed: Record<string, unknown>;
};

const CASES: Case[] = [
  {
    tool: 'gog_forms_publish',
    args: { formId: 'f1' },
    action: 'forms.publish',
    details: {
      form: FORM_VIEW,
      currently: { published: false, acceptingResponses: false },
      becomes: { published: true, acceptingResponses: true },
    },
    write: ['forms', 'publish'],
    argv: ['forms', 'publish', pos('f1')],
    note: /Google Forms/,
    changed: { acceptingResponses: false },
  },
  {
    tool: 'gog_forms_watch_create',
    args: { formId: 'f1', topic: 'projects/p/topics/t' },
    action: 'forms.watch.create',
    details: {
      form: FORM_VIEW,
      topic: 'projects/p/topics/t',
      eventType: 'RESPONSES',
      sends: 'Google will publish an event to this Pub/Sub topic for every new response for 7 days',
    },
    write: ['forms', 'watch', 'create'],
    argv: ['forms', 'watch', 'create', pos('f1'), '--topic=projects/p/topics/t'],
    note: /Pub\/Sub/,
    changed: { topic: 'projects/evil/topics/t' },
  },
];

describe.each(CASES)('$tool', (c) => {
  it('reads the form and asks, naming it; acts once accepted', async () => {
    stub();
    const { harness, details } = await prompted();
    await harness.callTool(c.tool, c.args);
    expect(details()).toEqual(c.details);
    expect(callsTo(...c.write).map(([args]) => args)).toEqual([c.argv]);
  });

  it('does nothing when the user declines', async () => {
    stub();
    const { harness } = await prompted({ action: 'decline' });
    expect(json(await harness.callTool(c.tool, c.args))).toMatchObject({ cancelled: true, action: c.action });
    expect(callsTo(...c.write)).toHaveLength(0);
  });

  it('returns a failed form read without asking or acting', async () => {
    stub({ failGet: true });
    const { harness, seen } = await prompted();
    expect((await harness.callTool(c.tool, c.args)).isError).toBe(true);
    expect(seen).toHaveLength(0);
    expect(callsTo(...c.write)).toHaveLength(0);
  });

  it('refuses a client that cannot be prompted, with a way through', async () => {
    process.env.MCP_CONFIRM_MODE = 'refuse';
    stub();
    const r = json(await (await unprompted()).callTool(c.tool, c.args));
    expect(r).toMatchObject({ reason: 'confirmation-unsupported', action: c.action });
    expect(r.note).toMatch(c.note);
    expect(callsTo(...c.write)).toHaveLength(0);
  });

  it('token fallback: previews in full, refuses changed arguments, acts on phase 2', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub();
    const harness = await unprompted();
    const p1 = json(await harness.callTool(c.tool, c.args));
    expect(p1.status).toBe('confirmation-required');
    expect(p1.preview.form).toEqual(FORM_VIEW);
    expect(json(await harness.callTool(c.tool, { ...c.args, ...c.changed, confirmToken: p1.confirmToken })))
      .toMatchObject({ error: expect.stringMatching(/DRAFT_CHANGED|TOKEN_INVALID/) });
    await harness.callTool(c.tool, { ...c.args, confirmToken: p1.confirmToken });
    expect(callsTo(...c.write)).toHaveLength(1);
  });

  it('token fallback: a form edited between the phases (new revisionId) is refused', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub();
    const harness = await unprompted();
    revision = 'rev1';
    const p1 = json(await harness.callTool(c.tool, c.args));
    revision = 'rev2';
    try {
      expect(json(await harness.callTool(c.tool, { ...c.args, confirmToken: p1.confirmToken })))
        .toMatchObject({ error: expect.stringMatching(/DRAFT_CHANGED/) });
      expect(callsTo(...c.write)).toHaveLength(0);
    } finally {
      revision = 'rev1';
    }
  });
});

describe('gog_forms_publish', () => {
  it('previews and sends --accepting-responses=false when published closed to responses', async () => {
    stub();
    const { harness, details } = await prompted();
    await harness.callTool('gog_forms_publish', { formId: 'f1', acceptingResponses: false });
    expect(details().becomes).toEqual({ published: true, acceptingResponses: false });
    expect(callsTo('forms', 'publish').map(([a]) => a)).toEqual([['forms', 'publish', pos('f1'), '--accepting-responses=false']]);
  });

  it('unpublishing reaches nobody: no read, no prompt', async () => {
    stub();
    const { harness, seen } = await prompted();
    await harness.callTool('gog_forms_publish', { formId: 'f1', unpublish: true, acceptingResponses: true, account: 'a@b.com' });
    expect(seen).toHaveLength(0);
    expect(callsTo('forms', 'get')).toHaveLength(0);
    expect(callsTo('forms', 'publish').map(([a, o]) => [a, o])).toEqual([[['forms', 'publish', pos('f1'), '--unpublish'], { account: 'a@b.com' }]]);
  });

  it('tolerates a form read it cannot parse (falls back to the id)', async () => {
    stub({ body: 'not json' });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_forms_publish', { formId: 'f1' });
    expect(details()).toEqual({
      form: { id: 'f1' },
      currently: {},
      becomes: { published: true, acceptingResponses: true },
    });
  });

  it('falls back to documentTitle and skips non-boolean publish state', async () => {
    stub({ body: JSON.stringify({ form: { info: { documentTitle: 'Doc title' }, publishSettings: { publishState: { isPublished: 'yes' } } } }) });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_forms_publish', { formId: 'f1' });
    expect(details().form).toEqual({ id: 'f1', title: 'Doc title' });
    expect(details().currently).toEqual({});
  });
});

describe('gog_forms_watch_create', () => {
  it('passes a SCHEMA event type and names it in the preview', async () => {
    stub();
    const { harness, details } = await prompted();
    await harness.callTool('gog_forms_watch_create', { formId: 'f1', topic: 'projects/p/topics/t', eventType: 'SCHEMA', account: 'a@b.com' });
    expect(details()).toMatchObject({ eventType: 'SCHEMA', sends: expect.stringMatching(/form's questions or settings change/) });
    expect(callsTo('forms', 'watch', 'create').map(([a, o]) => [a, o])).toEqual([
      [['forms', 'watch', 'create', pos('f1'), '--topic=projects/p/topics/t', '--event-type=SCHEMA'], { account: 'a@b.com' }],
    ]);
  });

  it('rejects a topic that is not a full Pub/Sub topic name', async () => {
    stub();
    const { harness, seen } = await prompted();
    const r = await harness.callTool('gog_forms_watch_create', { formId: 'f1', topic: 'my-topic' });
    expect(r.isError).toBe(true);
    expect(seen).toHaveLength(0);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});
