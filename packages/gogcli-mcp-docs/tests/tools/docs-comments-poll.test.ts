import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { registerExtraDocsTools, googleDocId } from '../../src/tools/docs-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import { pos } from '../../../gogcli-mcp/src/argv.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

const ORIGINAL_ENV = { ...process.env };
let harness: TestHarness;
beforeEach(async () => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.GOG_ACCOUNT;
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{"kind":"docs_comment"}'));
  harness = await createTestHarness(registerExtraDocsTools);
});
afterEach(() => { process.env = ORIGINAL_ENV; });

const argsOf = (i = 0) => vi.mocked(lib.runOrDiagnose).mock.calls[i]![0];

describe('gog_docs_comments_poll', () => {
  it('polls once, with a per-doc, per-account default state file under the first file root', async () => {
    await harness.callTool('gog_docs_comments_poll', { docId: 'd1', account: 'me@example.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['docs', 'comments', 'poll', `--state-file=${join('/', 'state', 'docs-comments-d1-me@example.com.json')}`, '--max-iterations=1', pos('d1')],
      { account: 'me@example.com' });
  });

  it('keeps resolved-including polls in their own default state file (gog refuses a mismatched one)', async () => {
    process.env.GOG_ACCOUNT = 'env@example.com';
    await harness.callTool('gog_docs_comments_poll', { docId: 'https://docs.google.com/document/d/d1/edit', includeResolved: true, max: 20 });
    expect(argsOf()).toEqual([
      'docs', 'comments', 'poll',
      `--state-file=${join('/', 'state', 'docs-comments-d1-resolved-env@example.com.json')}`,
      '--max-iterations=1', '--include-resolved', '--max=20', pos('https://docs.google.com/document/d/d1/edit'),
    ]);
  });

  it('keys the default state file on the Doc ID, so a URL and the bare ID share one cursor', async () => {
    await harness.callTool('gog_docs_comments_poll', { docId: 'https://docs.google.com/document/d/d1/edit', account: 'a@b.com' });
    await harness.callTool('gog_docs_comments_poll', { docId: 'd1', account: 'a@b.com' });
    expect(argsOf(0)[3]).toBe(argsOf(1)[3]);
    expect(argsOf(0).at(-1)).toEqual(pos('https://docs.google.com/document/d/d1/edit')); // gog still gets what was passed
  });

  it('falls back to "default" with no account anywhere, and never passes --on-new or --interval', async () => {
    await harness.callTool('gog_docs_comments_poll', { docId: 'd1', includeResolved: false });
    const args = argsOf();
    expect(args).toContain(`--state-file=${join('/', 'state', 'docs-comments-d1-default.json')}`);
    expect(args.some((a) => typeof a === 'string' && /--on-new|--interval|--include-resolved/.test(a))).toBe(false);
  });

  it('confines an explicit stateFile and uses it as given', async () => {
    await harness.callTool('gog_docs_comments_poll', { docId: 'd1', stateFile: '/srv/s.json' });
    expect(argsOf()).toEqual(['docs', 'comments', 'poll', '--state-file=/srv/s.json', '--max-iterations=1', pos('d1')]);
    process.env.GOG_FILE_ROOTS = '/srv/gog-files';
    const r = await harness.callTool('gog_docs_comments_poll', { docId: 'd1', stateFile: '/etc/passwd' });
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toMatch(/stateFile ".*" is outside the directories/);
    expect(lib.runOrDiagnose).toHaveBeenCalledTimes(1);
  });

  it('defaults under the FIRST configured root', async () => {
    process.env.GOG_FILE_ROOTS = '/srv/gog-files';
    await harness.callTool('gog_docs_comments_poll', { docId: 'd1', account: 'a@b.com' });
    expect(argsOf()).toContain(`--state-file=${join('/srv/gog-files', 'state', 'docs-comments-d1-a@b.com.json')}`);
  });

  it('says so when there is nothing new; passes results and errors through', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValueOnce(rawTextResult('  '));
    const empty = JSON.parse((await harness.callTool('gog_docs_comments_poll', { docId: 'd1', stateFile: '/s.json' })).content[0]!.text as string);
    expect(empty).toMatchObject({ comments: [], stateFile: '/s.json' });
    expect(empty.note).toMatch(/No new or modified comments/);
    expect((await harness.callTool('gog_docs_comments_poll', { docId: 'd1', stateFile: '/s.json' })).content[0]!.text).toContain('docs_comment');
    vi.mocked(lib.runOrDiagnose).mockResolvedValueOnce({ content: [{ type: 'text', text: '' }], isError: true });
    expect((await harness.callTool('gog_docs_comments_poll', { docId: 'd1', stateFile: '/s.json' })).isError).toBe(true);
  });

  it('is a write (it keeps a state file) that is not destructive', async () => {
    const tool = (await harness.client.listTools()).tools.find((t) => t.name === 'gog_docs_comments_poll')!;
    expect(tool.annotations).toEqual({ destructiveHint: false, openWorldHint: true });
  });
});

describe('googleDocId', () => {
  it.each([
    ['d1', 'd1'],
    ['  d1  ', 'd1'],
    ['https://docs.google.com/document/d/abc/edit', 'abc'],
    ['https://www.docs.google.com/document/d/abc', 'abc'],
    ['https://drive.google.com/file/d/xyz/view', 'xyz'],
    ['https://drive.google.com/open?id=qid', 'qid'],
    ['https://docs.google.com/document/d//edit', 'https://docs.google.com/document/d//edit'],
    ['https://docs.google.com/document/u/0/', 'https://docs.google.com/document/u/0/'],
    ['https://example.com/d/abc', 'https://example.com/d/abc'],
  ])('%s -> %s', (input, id) => {
    expect(googleDocId(input)).toBe(id);
  });
});
