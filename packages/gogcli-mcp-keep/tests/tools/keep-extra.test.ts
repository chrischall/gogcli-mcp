import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { registerExtraKeepTools, noteSnapshot } from '../../src/tools/keep-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import type { ElicitRequest, ElicitResult } from '@modelcontextprotocol/server';
import { pos } from '../../../gogcli-mcp/src/argv.js';
import { resetConfirmTokenState } from '../../../gogcli-mcp/src/send-confirm-token.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

const ORIGINAL_ENV = { ...process.env };
const ROOT = join(homedir(), 'gogcli-mcp-files');
let harness: TestHarness;

beforeEach(async () => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.MCP_CONFIRM_MODE;
  delete process.env.GOG_FILE_ROOTS;
  process.env.GOG_ACCOUNT = 'admin@example.com';
  resetConfirmTokenState();
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  harness = await createTestHarness(registerExtraKeepTools, {
    elicitation: async () => ({ action: 'accept', content: { confirmed: true } }),
  });
});
afterEach(async () => {
  await harness.close();
  process.env = ORIGINAL_ENV;
});

const json = (r: { content: Array<{ text?: string }> }) => JSON.parse(r.content[0]!.text as string);
const text = (r: { content: Array<{ text?: string }> }) => r.content[0]!.text as string;
const callsTo = (...words: string[]) => vi.mocked(lib.runOrDiagnose).mock.calls.filter(([args]) =>
  words.every((w, i) => args[i] === w));

describe('registerExtraKeepTools surface', () => {
  it('registers the six keep tools', async () => {
    expect((await harness.listTools()).map((t) => t.name).sort()).toEqual([
      'gog_keep_attachment', 'gog_keep_create', 'gog_keep_delete', 'gog_keep_get', 'gog_keep_list', 'gog_keep_search',
    ]);
  });

  it('never exposes a service-account key path, nor --impersonate (a no-op without one)', async () => {
    for (const tool of (await harness.client.listTools()).tools) {
      const props = Object.keys((tool.inputSchema as { properties?: Record<string, unknown> }).properties ?? {});
      expect(props).not.toContain('serviceAccount');
      expect(props).not.toContain('impersonate');
      expect(props).toContain('account');
    }
  });
});

describe('gog_keep_list', () => {
  it('lists with no flags by default', async () => {
    await harness.callTool('gog_keep_list', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['keep', 'list'], { account: undefined });
  });

  it('passes pagination, filter and account', async () => {
    await harness.callTool('gog_keep_list', {
      max: 20, pageToken: 'tok', all: true, filter: 'trashed = true', account: 'a@example.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['keep', 'list', '--max=20', '--page=tok', '--all', '--filter=trashed = true'],
      { account: 'a@example.com' },
    );
  });
});

describe('gog_keep_get', () => {
  it('gets a note by id', async () => {
    await harness.callTool('gog_keep_get', { noteId: 'abc' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['keep', 'get', pos('abc')], { account: undefined });
  });

  it('passes the account to act as', async () => {
    await harness.callTool('gog_keep_get', { noteId: 'notes/abc', account: 'u@example.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['keep', 'get', pos('notes/abc')], { account: 'u@example.com' });
  });
});

describe('gog_keep_search', () => {
  it('searches by query', async () => {
    await harness.callTool('gog_keep_search', { query: '-groceries' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['keep', 'search', pos('-groceries')], { account: undefined });
  });

  it('passes max and account', async () => {
    await harness.callTool('gog_keep_search', { query: 'milk', max: 50, account: 'a@example.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['keep', 'search', '--max=50', pos('milk')], { account: 'a@example.com' });
  });
});

describe('gog_keep_create', () => {
  it('creates a text note', async () => {
    await harness.callTool('gog_keep_create', { title: 'Ideas', text: 'one\ntwo' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['keep', 'create', '--title=Ideas', '--text=one\ntwo'], { account: undefined });
  });

  it('creates a checklist note with one --item per entry', async () => {
    await harness.callTool('gog_keep_create', { items: ['milk', 'eggs'], account: 'a@example.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['keep', 'create', '--item=milk', '--item=eggs'], { account: 'a@example.com' });
  });

  it('refuses text and items together, and neither', async () => {
    const both = await harness.callTool('gog_keep_create', { text: 'x', items: ['y'] });
    expect(both.isError).toBe(true);
    expect(text(both)).toMatch(/text and items are mutually exclusive/);
    const neither = await harness.callTool('gog_keep_create', { title: 'only a title' });
    expect(neither.isError).toBe(true);
    expect(text(neither)).toMatch(/Pass text .* or items/);
    const emptyList = await harness.callTool('gog_keep_create', { items: [] });
    expect(emptyList.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('refuses blank text and blank items before calling gog', async () => {
    const blankText = await harness.callTool('gog_keep_create', { text: '  \n ' });
    expect(blankText.isError).toBe(true);
    expect(text(blankText)).toMatch(/Pass text .* or items/);
    const blankItem = await harness.callTool('gog_keep_create', { items: ['milk', ' '] });
    expect(blankItem.isError).toBe(true);
    expect(text(blankItem)).toMatch(/item 2 is blank/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('escapes commas so gog keeps each item whole (kong splits --item on ",")', async () => {
    await harness.callTool('gog_keep_create', { items: ['Buy milk, eggs', 'a\\b', 'ends in \\'] });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['keep', 'create', '--item=Buy milk\\, eggs', '--item=a\\b', '--item=ends in \\'], { account: undefined });
  });

  it('refuses an item with a backslash right before a comma, which gog cannot receive intact', async () => {
    const result = await harness.callTool('gog_keep_create', { items: ['C:\\,D:'] });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/backslash immediately before a comma/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_keep_attachment', () => {
  it('defaults --out to the file root, named after the attachment id', async () => {
    await harness.callTool('gog_keep_attachment', { attachmentName: 'notes/n1/attachments/att9' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['keep', 'attachment', `--out=${join(ROOT, 'att9')}`, pos('notes/n1/attachments/att9')], { account: undefined });
  });

  it('defaults into the first configured root when GOG_FILE_ROOTS is set', async () => {
    process.env.GOG_FILE_ROOTS = '/tmp/keep-root';
    await harness.callTool('gog_keep_attachment', { attachmentName: 'notes/n1/attachments/att9' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['keep', 'attachment', '--out=/tmp/keep-root/att9', pos('notes/n1/attachments/att9')], { account: undefined });
  });

  it('passes a confined out, mimeType and account', async () => {
    const out = join(ROOT, 'keep', 'photo.jpg');
    await harness.callTool('gog_keep_attachment', {
      attachmentName: 'notes/n1/attachments/att9', out, mimeType: 'image/jpeg', account: 'a@example.com',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['keep', 'attachment', `--out=${out}`, '--mime-type=image/jpeg', pos('notes/n1/attachments/att9')],
      { account: 'a@example.com' },
    );
  });

  it('refuses an out outside the file roots, stdout, and a default that escapes the root', async () => {
    const outside = await harness.callTool('gog_keep_attachment', { attachmentName: 'notes/n1/attachments/a', out: '/etc/passwd' });
    expect(outside.isError).toBe(true);
    expect(text(outside)).toMatch(/out .* is outside/);
    const dash = await harness.callTool('gog_keep_attachment', { attachmentName: 'notes/n1/attachments/a', out: '-' });
    expect(dash.isError).toBe(true);
    expect(text(dash)).toMatch(/stdout/);
    const escape = await harness.callTool('gog_keep_attachment', { attachmentName: 'notes/n1/attachments/..' });
    expect(escape.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_keep_delete', () => {
  const NOTE = (updateTime = '2026-12-01T10:00:00Z', body: unknown = { text: { text: 'x'.repeat(250) } }) =>
    JSON.stringify({ note: { name: 'notes/n1', title: 'Shopping', updateTime, body } });

  function stub(note: string | undefined) {
    vi.mocked(lib.runOrDiagnose).mockImplementation(async (args) => {
      if (args[1] === 'get') {
        return note === undefined
          ? { content: [{ type: 'text', text: 'Error: not found' }], isError: true }
          : rawTextResult(note);
      }
      return rawTextResult('{"deleted":true}');
    });
  }

  async function prompted(answer: ElicitResult = { action: 'accept', content: { confirmed: true } }) {
    const seen: ElicitRequest[] = [];
    const h = await createTestHarness(registerExtraKeepTools, { elicitation: async (r) => { seen.push(r); return answer; } });
    const details = () => JSON.parse(seen[0]!.params.message.split('\n').slice(1).join('\n')).details;
    return { harness: h, seen, details };
  }

  it('reads the note fresh, asks with its title and the first 200 chars, then deletes with --force', async () => {
    stub(NOTE());
    const { harness: h, seen, details } = await prompted();
    await h.callTool('gog_keep_delete', { noteId: 'n1', account: 'a@example.com' });
    expect(seen[0]!.params.message).toMatch(/PERMANENTLY/);
    expect(details()).toEqual({
      note: { name: 'notes/n1', title: 'Shopping', body: 'x'.repeat(200) + '…' },
      deletes: 'permanently deletes the note',
    });
    expect(callsTo('keep', 'get')[0]).toEqual([
      ['keep', 'get', pos('n1')], { account: 'a@example.com' }]);
    expect(callsTo('keep', 'delete')[0]).toEqual([
      ['keep', 'delete', pos('n1'), '--force'], { account: 'a@example.com' }]);
    await h.close();
  });

  it('deletes nothing when the user declines, or when the read fails', async () => {
    stub(NOTE());
    const declined = await prompted({ action: 'decline' });
    expect(json(await declined.harness.callTool('gog_keep_delete', { noteId: 'n1' })))
      .toMatchObject({ cancelled: true, action: 'keep.delete' });
    await declined.harness.close();
    stub(undefined);
    const failed = await prompted();
    expect((await failed.harness.callTool('gog_keep_delete', { noteId: 'n1' })).isError).toBe(true);
    expect(failed.seen).toHaveLength(0);
    await failed.harness.close();
    expect(callsTo('keep', 'delete')).toHaveLength(0);
  });

  it('refuses a client that cannot be prompted when MCP_CONFIRM_MODE=refuse', async () => {
    process.env.MCP_CONFIRM_MODE = 'refuse';
    stub(NOTE());
    const h = await createTestHarness(registerExtraKeepTools);
    const r = json(await h.callTool('gog_keep_delete', { noteId: 'n1' }));
    expect(r).toMatchObject({ reason: 'confirmation-unsupported', action: 'keep.delete' });
    expect(callsTo('keep', 'delete')).toHaveLength(0);
    await h.close();
  });

  it('token fallback: a note edited between the phases (updateTime moved) is DRAFT_CHANGED', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub(NOTE());
    const h = await createTestHarness(registerExtraKeepTools);
    const p1 = json(await h.callTool('gog_keep_delete', { noteId: 'n1' }));
    expect(p1.preview.note.title).toBe('Shopping');
    expect(callsTo('keep', 'delete')).toHaveLength(0);
    stub(NOTE('2026-12-02T10:00:00Z'));
    expect(json(await h.callTool('gog_keep_delete', { noteId: 'n1', confirmToken: p1.confirmToken })))
      .toMatchObject({ error: 'DRAFT_CHANGED' });
    stub(NOTE());
    await h.callTool('gog_keep_delete', { noteId: 'n1', confirmToken: p1.confirmToken });
    expect(callsTo('keep', 'delete')).toHaveLength(1);
    await h.close();
  });
});

describe('noteSnapshot', () => {
  it('summarises a text note, a checklist, a bare note and unreadable output', () => {
    expect(noteSnapshot(JSON.stringify({ note: { name: 'notes/a', title: 'T', updateTime: 'u', body: { text: { text: 'short' } } } }), 'a'))
      .toEqual({ name: 'notes/a', title: 'T', body: 'short', revision: 'u' });
    expect(noteSnapshot(JSON.stringify({ note: { name: 'notes/b', body: { list: { listItems: [
      { text: { text: 'milk' }, checked: true }, { text: { text: 'eggs' } }, {},
    ] } } } }), 'b')).toEqual({ name: 'notes/b', body: '[x] milk\n[ ] eggs\n[ ] ' });
    expect(noteSnapshot(JSON.stringify({ name: 'notes/c', title: 7 }), 'c')).toEqual({ name: 'notes/c' });
    expect(noteSnapshot('null', 'd')).toEqual({ name: 'd' });
    expect(noteSnapshot('nope', 'e')).toEqual({ name: 'e' });
  });
});
