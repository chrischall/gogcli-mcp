import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraYoutubeTools, playlistSnapshot } from '../../src/tools/youtube-extra.js';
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

// A playlist created public/unlisted is published on the user's channel, and a
// playlist delete is permanent: both ask first — prompted, refused, and via the
// token fallback.

const ORIGINAL_ENV = { ...process.env };
beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.MCP_CONFIRM_MODE;
  process.env.GOG_ACCOUNT = 'me@example.com';
  resetConfirmTokenState();
});
afterEach(() => { process.env = ORIGINAL_ENV; });

const json = (r: { content: Array<{ text?: string }> }) => JSON.parse(r.content[0]!.text as string);

async function prompted(answer: ElicitResult = { action: 'accept', content: { confirmed: true } }) {
  const seen: ElicitRequest[] = [];
  const harness = await createTestHarness(registerExtraYoutubeTools, { elicitation: async (r) => { seen.push(r); return answer; } });
  const details = () => JSON.parse(seen[0]!.params.message.split('\n').slice(1).join('\n')).details;
  return { harness, seen, details };
}
const unprompted = () => createTestHarness(registerExtraYoutubeTools);

/** Answer reads keyed by their command words; a `failing` prefix returns an error result. */
function stub(reads: Record<string, string>, failing?: string) {
  vi.mocked(lib.runOrDiagnose).mockImplementation(async (args) => {
    const key = args.filter((a): a is string => typeof a === 'string' && !a.startsWith('--')).join(' ');
    if (failing && key.startsWith(failing)) return { content: [{ type: 'text', text: 'Error: not found' }], isError: true };
    for (const [prefix, out] of Object.entries(reads)) if (key.startsWith(prefix)) return rawTextResult(out);
    return rawTextResult('{"ok":true}');
  });
}
const callsTo = (...words: string[]) => vi.mocked(lib.runOrDiagnose).mock.calls.filter(([args]) =>
  words.every((w, i) => args[i] === w));

describe('gog_youtube_playlists_create', () => {
  it.each([undefined, 'private'] as const)('creates without asking when privacy is %s', async (privacy) => {
    stub({});
    const { harness, seen } = await prompted();
    await harness.callTool('gog_youtube_playlists_create', { title: 'Mix', privacy });
    expect(seen).toHaveLength(0);
    expect(callsTo('youtube', 'playlists', 'create')).toHaveLength(1);
  });

  it.each(['public', 'unlisted'] as const)('asks before publishing a %s playlist, naming title, description and privacy', async (privacy) => {
    stub({});
    const { harness, details, seen } = await prompted();
    await harness.callTool('gog_youtube_playlists_create', { title: 'Mix', description: 'tunes', privacy });
    expect(seen[0]!.params.message).toMatch(/publish/i);
    expect(details()).toMatchObject({ title: 'Mix', description: 'tunes', privacy });
    expect(callsTo('youtube', 'playlists', 'create')[0]![0]).toEqual(
      ['youtube', 'playlists', 'create', '--title=Mix', '--description=tunes', `--privacy=${privacy}`]);
  });

  it('creates nothing when the user declines', async () => {
    stub({});
    const r = await (await prompted({ action: 'decline' })).harness.callTool('gog_youtube_playlists_create', { title: 'Mix', privacy: 'public' });
    expect(r.isError).toBeFalsy();
    expect(callsTo('youtube', 'playlists', 'create')).toHaveLength(0);
  });

  it('refuses a client that cannot be prompted, pointing at a private playlist', async () => {
    process.env.MCP_CONFIRM_MODE = 'refuse';
    stub({});
    const r = json(await (await unprompted()).callTool('gog_youtube_playlists_create', { title: 'Mix', privacy: 'public' }));
    expect(r).toMatchObject({ reason: 'confirmation-unsupported', action: 'youtube.playlists.create' });
    expect(r.note).toMatch(/private/);
    expect(callsTo('youtube', 'playlists', 'create')).toHaveLength(0);
  });

  it('token fallback: phase 1 previews, phase 2 with the token creates', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub({});
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_youtube_playlists_create', { title: 'Mix', privacy: 'public' }));
    expect(p1.preview).toMatchObject({ title: 'Mix', privacy: 'public' });
    expect(callsTo('youtube', 'playlists', 'create')).toHaveLength(0);
    await harness.callTool('gog_youtube_playlists_create', { title: 'Mix', privacy: 'public', confirmToken: p1.confirmToken });
    expect(callsTo('youtube', 'playlists', 'create')).toHaveLength(1);
  });
});

describe('gog_youtube_playlists_delete', () => {
  const PL = (etag = 'e1') => JSON.stringify({ items: [{
    id: 'PL1', etag, snippet: { title: 'Road trip' }, status: { privacyStatus: 'public' }, contentDetails: { itemCount: 12 },
  }] });

  it('reads the playlist and asks by name, privacy and item count, then deletes with --force last', async () => {
    stub({ 'api call youtube': PL() });
    const { harness, details, seen } = await prompted();
    await harness.callTool('gog_youtube_playlists_delete', { playlistId: 'PL1' });
    expect(seen[0]!.params.message).toMatch(/PERMANENTLY/);
    expect(details()).toEqual({
      playlist: { id: 'PL1', title: 'Road trip', privacy: 'public', itemCount: 12 },
      deletes: 'the playlist, for good (the videos themselves are not deleted)',
    });
    expect(callsTo('api', 'call')[0]![0]).toEqual([
      'api', 'call', 'youtube', 'v3', 'playlists.list',
      '--params={"part":"snippet,status,contentDetails","id":"PL1"}',
    ]);
    expect(callsTo('youtube', 'playlists', 'delete')[0]![0]).toEqual(['youtube', 'playlists', 'delete', pos('PL1'), '--force']);
  });

  it('deletes nothing when the user declines, when the read fails, or when the playlist is not found', async () => {
    stub({ 'api call youtube': PL() });
    await (await prompted({ action: 'decline' })).harness.callTool('gog_youtube_playlists_delete', { playlistId: 'PL1' });
    stub({}, 'api call youtube');
    expect((await (await prompted()).harness.callTool('gog_youtube_playlists_delete', { playlistId: 'PL1' })).isError).toBe(true);
    stub({ 'api call youtube': '{"items":[]}' });
    const missing = await (await prompted()).harness.callTool('gog_youtube_playlists_delete', { playlistId: 'PL1' });
    expect(missing.isError).toBe(true);
    expect(missing.content[0]!.text).toMatch(/PL1.*not found/);
    expect(callsTo('youtube', 'playlists', 'delete')).toHaveLength(0);
  });

  it('refuses a client that cannot be prompted', async () => {
    process.env.MCP_CONFIRM_MODE = 'refuse';
    stub({ 'api call youtube': PL() });
    const r = json(await (await unprompted()).callTool('gog_youtube_playlists_delete', { playlistId: 'PL1' }));
    expect(r).toMatchObject({ reason: 'confirmation-unsupported', action: 'youtube.playlists.delete' });
    expect(r.note).toMatch(/YouTube Studio/);
  });

  it('token fallback: a playlist changed between the phases (etag rotated) is DRAFT_CHANGED', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub({ 'api call youtube': PL() });
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_youtube_playlists_delete', { playlistId: 'PL1' }));
    expect(p1.preview.playlist).toEqual({ id: 'PL1', title: 'Road trip', privacy: 'public', itemCount: 12 });
    stub({ 'api call youtube': PL('e2') });
    expect(json(await harness.callTool('gog_youtube_playlists_delete', { playlistId: 'PL1', confirmToken: p1.confirmToken })))
      .toMatchObject({ error: 'DRAFT_CHANGED' });
    stub({ 'api call youtube': PL() });
    await harness.callTool('gog_youtube_playlists_delete', { playlistId: 'PL1', confirmToken: p1.confirmToken });
    expect(callsTo('youtube', 'playlists', 'delete')).toHaveLength(1);
  });

  it('playlistSnapshot reads a bare or result-wrapped list and tolerates unreadable output', () => {
    expect(playlistSnapshot(JSON.stringify({ result: { items: [{ etag: 'e', snippet: { title: 'X' } }] } }), 'p'))
      .toEqual({ id: 'p', title: 'X', etag: 'e' });
    expect(playlistSnapshot(JSON.stringify({ items: [{ snippet: { title: 7 }, status: {}, contentDetails: { itemCount: '3' } }] }), 'p'))
      .toEqual({ id: 'p' });
    expect(playlistSnapshot('{"items":[]}', 'p')).toBeUndefined();
    expect(playlistSnapshot('{"items":"x"}', 'p')).toBeUndefined();
    expect(playlistSnapshot('null', 'p')).toBeUndefined();
    expect(playlistSnapshot('not json', 'p')).toBeUndefined();
  });
});
