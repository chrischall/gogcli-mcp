import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraConfigTools, maskConfigSecrets, REDACTED } from '../../src/tools/config-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult, redactSecrets } from '@chrischall/mcp-utils';
import type { ElicitRequest, ElicitResult } from '@modelcontextprotocol/server';
import { pos } from '../../../gogcli-mcp/src/argv.js';
import { resetConfirmTokenState } from '../../../gogcli-mcp/src/send-confirm-token.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

const ORIGINAL_ENV = { ...process.env };
beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.MCP_CONFIRM_MODE;
  delete process.env.MCP_CONFIRM_ELICITATION;
  resetConfirmTokenState();
  stub({});
});
afterEach(() => { process.env = ORIGINAL_ENV; });

const text = (r: { content: Array<{ text?: string }> }) => r.content[0]!.text as string;
const json = (r: { content: Array<{ text?: string }> }) => JSON.parse(text(r));

async function prompted(answer: ElicitResult = { action: 'accept', content: { confirmed: true } }) {
  const seen: ElicitRequest[] = [];
  const harness = await createTestHarness(registerExtraConfigTools, { elicitation: async (r) => { seen.push(r); return answer; } });
  const details = () => JSON.parse(seen[0]!.params.message.split('\n').slice(1).join('\n')).details;
  return { harness, seen, details };
}
const unprompted = () => createTestHarness(registerExtraConfigTools);

/** Answer reads keyed by their command words (pos() values included); a `failing` prefix returns an error result. */
function stub(reads: Record<string, string>, failing?: string) {
  vi.mocked(lib.runOrDiagnose).mockImplementation(async (args) => {
    const key = args.map((a) => (typeof a === 'string' ? a : (a as { value: string }).value)).join(' ');
    if (failing && key.startsWith(failing)) return { content: [{ type: 'text', text: 'Error: config unreadable' }], isError: true };
    for (const [prefix, out] of Object.entries(reads)) if (key.startsWith(prefix)) return rawTextResult(out);
    return rawTextResult('{"saved":true}');
  });
}
/** The first read under `prefix` answers `out`; every later one fails (the token fallback's fresh re-read). */
function onceThenFail(prefix: string, out: string) {
  let reads = 0;
  vi.mocked(lib.runOrDiagnose).mockImplementation(async (args) => {
    const key = args.map((a) => (typeof a === 'string' ? a : (a as { value: string }).value)).join(' ');
    if (!key.startsWith(prefix)) return rawTextResult('{"saved":true}');
    reads += 1;
    return reads === 1 ? rawTextResult(out) : { content: [{ type: 'text', text: 'Error: config unreadable' }], isError: true };
  });
}
const callsTo = (...words: string[]) => vi.mocked(lib.runOrDiagnose).mock.calls.filter(([args]) =>
  words.every((w, i) => args[i] === w));

describe('read tools', () => {
  it('gog_config_keys runs `config keys` and passes the output through', async () => {
    stub({ 'config keys': '{"keys":["timezone"]}' });
    const harness = await unprompted();
    expect(json(await harness.callTool('gog_config_keys', {}))).toEqual({ keys: ['timezone'] });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls[0]).toEqual([['config', 'keys'], {}]);
  });

  it('gog_config_path runs `config path`', async () => {
    stub({ 'config path': '{"path":"/home/me/.config/gogcli/config.json"}' });
    const harness = await unprompted();
    expect(json(await harness.callTool('gog_config_path', {}))).toEqual({ path: '/home/me/.config/gogcli/config.json' });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls[0]).toEqual([['config', 'path'], {}]);
  });

  it('gog_config_no_send_list runs `config no-send list`', async () => {
    stub({ 'config no-send list': '{"accounts":["a@x.com"]}' });
    const harness = await unprompted();
    expect(json(await harness.callTool('gog_config_no_send_list', {}))).toEqual({ accounts: ['a@x.com'] });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls[0]).toEqual([['config', 'no-send', 'list'], {}]);
  });

  it('gog_config_get passes a non-secret value through untouched', async () => {
    stub({ 'config get timezone': '{"key":"timezone","value":"Europe/London"}' });
    const harness = await unprompted();
    expect(json(await harness.callTool('gog_config_get', { key: 'timezone' }))).toEqual({ key: 'timezone', value: 'Europe/London' });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls[0]).toEqual([['config', 'get', pos('timezone')], {}]);
  });

  it.each(['youtube_api_key', 'places_api_key'])('gog_config_get masks a set %s', async (key) => {
    stub({ [`config get ${key}`]: JSON.stringify({ key, value: 'plain-key-value-123' }) });
    const harness = await unprompted();
    const out = await harness.callTool('gog_config_get', { key });
    expect(json(out)).toEqual({ key, value: REDACTED });
    expect(text(out)).not.toContain('plain-key-value-123');
  });

  it('gog_config_get reports an unset secret as empty', async () => {
    stub({ 'config get places_api_key': '{"key":"places_api_key","value":""}' });
    const harness = await unprompted();
    expect(json(await harness.callTool('gog_config_get', { key: 'places_api_key' }))).toEqual({ key: 'places_api_key', value: '' });
  });

  it('gog_config_get rejects a key gog does not know', async () => {
    const harness = await unprompted();
    expect((await harness.callTool('gog_config_get', { key: 'nope' })).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('gog_config_list masks both API keys and keeps the rest', async () => {
    stub({ 'config list': JSON.stringify({
      path: '/p/config.json', timezone: 'UTC', keyring_backend: 'file', gmail_no_send: 'true',
      youtube_api_key: 'AIzaSyD-9tSrke72PouQMnMX-a7eZSW0jkFMBWY', places_api_key: 'plain-key-value-123',
    }) });
    const harness = await unprompted();
    const out = await harness.callTool('gog_config_list', {});
    expect(json(out)).toEqual({
      path: '/p/config.json', timezone: 'UTC', keyring_backend: 'file', gmail_no_send: 'true',
      youtube_api_key: REDACTED, places_api_key: REDACTED,
    });
    expect(text(out)).not.toContain('plain-key-value-123');
    expect(vi.mocked(lib.runOrDiagnose).mock.calls[0]).toEqual([['config', 'list'], {}]);
  });

  it('gog_config_list leaves unset API keys empty', async () => {
    stub({ 'config list': '{"path":"/p","youtube_api_key":"","places_api_key":""}' });
    const harness = await unprompted();
    expect(json(await harness.callTool('gog_config_list', {}))).toEqual({ path: '/p', youtube_api_key: '', places_api_key: '' });
  });

  it('gog_config_list passes a gog error through unchanged', async () => {
    stub({}, 'config list');
    const harness = await unprompted();
    const out = await harness.callTool('gog_config_list', {});
    expect(out.isError).toBe(true);
    expect(text(out)).toBe('Error: config unreadable');
  });
});

describe('maskConfigSecrets', () => {
  // Why the tool masks at all: mcp-utils redactSecrets catches Google's AIza
  // key shape, but gog stores whatever string it was given, and a key that
  // does not look like one survives the shared redactor.
  it('is needed: the shared redactor misses a key without the AIza shape', () => {
    expect(redactSecrets('{"places_api_key":"AIzaSyD-9tSrke72PouQMnMX-a7eZSW0jkFMBWY"}')).not.toContain('AIzaSy');
    expect(redactSecrets('{"places_api_key":"plain-key-value-123"}')).toContain('plain-key-value-123');
  });

  it('masks only the secret fields, non-empty ones', () => {
    expect(json(maskConfigSecrets(rawTextResult('{"youtube_api_key":"k","places_api_key":"","timezone":"UTC"}'))))
      .toEqual({ youtube_api_key: REDACTED, places_api_key: '', timezone: 'UTC' });
  });

  it('withholds output it cannot read rather than risk passing a key through', () => {
    for (const raw of ['places_api_key: plain-key', '[1]', 'null']) {
      const out = maskConfigSecrets(rawTextResult(raw));
      expect(out.isError).toBe(true);
      expect(text(out)).not.toContain('plain-key');
      expect(text(out)).toMatch(/withheld/);
    }
  });

  it('leaves a non-string value alone and an error result untouched', () => {
    expect(json(maskConfigSecrets(rawTextResult('{"places_api_key":null}')))).toEqual({ places_api_key: null });
    const err = { content: [{ type: 'text' as const, text: 'Error: x' }], isError: true };
    expect(maskConfigSecrets(err)).toBe(err);
  });
});

describe('gog_config_set', () => {
  it.each([
    ['timezone', 'America/New_York'],
    ['youtube_api_key', 'some-key'],
    ['places_api_key', '-starts-with-dash'],
    ['gmail_no_send', 'true'],
    ['gmail_no_send', ' YES '],
    ['gmail_no_send', '1'],
  ])('sets %s without asking (no rail weakened)', async (key, value) => {
    const { harness, seen } = await prompted();
    await harness.callTool('gog_config_set', { key, value });
    expect(seen).toHaveLength(0);
    expect(vi.mocked(lib.runOrDiagnose).mock.calls).toEqual([[['config', 'set', pos(key), pos(value)], {}]]);
  });

  it('asks before turning the global Gmail no-send guard off, showing the current value', async () => {
    stub({ 'config get gmail_no_send': '{"key":"gmail_no_send","value":"true"}' });
    const { harness, seen, details } = await prompted();
    await harness.callTool('gog_config_set', { key: 'gmail_no_send', value: 'false' });
    expect(seen).toHaveLength(1);
    expect(details()).toEqual({
      key: 'gmail_no_send', current: 'true', new: 'false',
      effect: expect.stringMatching(/no-send guard/),
    });
    expect(callsTo('config', 'set')[0]![0]).toEqual(['config', 'set', pos('gmail_no_send'), pos('false')]);
  });

  it('treats an unrecognised gmail_no_send value as weakening (asks)', async () => {
    stub({ 'config get gmail_no_send': '{"key":"gmail_no_send","value":"true"}' });
    const { harness, seen } = await prompted();
    await harness.callTool('gog_config_set', { key: 'gmail_no_send', value: 'maybe' });
    expect(seen).toHaveLength(1);
  });

  it('asks before any keyring_backend change', async () => {
    stub({ 'config get keyring_backend': '{"key":"keyring_backend","value":""}' });
    const { harness, details } = await prompted();
    await harness.callTool('gog_config_set', { key: 'keyring_backend', value: 'file' });
    expect(details()).toEqual({ key: 'keyring_backend', current: '', new: 'file', effect: expect.stringMatching(/refresh tokens/) });
    expect(callsTo('config', 'set')).toHaveLength(1);
  });

  it('changes nothing when the user declines, or when the current value cannot be read', async () => {
    stub({ 'config get keyring_backend': '{"key":"keyring_backend","value":"auto"}' });
    const declined = await prompted({ action: 'decline' });
    expect(json(await declined.harness.callTool('gog_config_set', { key: 'keyring_backend', value: 'file' })))
      .toMatchObject({ cancelled: true, action: 'config.set' });
    stub({}, 'config get');
    const failed = await prompted();
    expect((await failed.harness.callTool('gog_config_set', { key: 'keyring_backend', value: 'file' })).isError).toBe(true);
    expect(failed.seen).toHaveLength(0);
    expect(callsTo('config', 'set')).toHaveLength(0);
  });

  it('reads an unreadable current value as empty rather than failing', async () => {
    stub({ 'config get keyring_backend': 'not json' });
    const { harness, details } = await prompted();
    await harness.callTool('gog_config_set', { key: 'keyring_backend', value: 'file' });
    expect(details().current).toBe('');
  });

  it('refuses a client that cannot be prompted', async () => {
    process.env.MCP_CONFIRM_MODE = 'refuse';
    stub({ 'config get keyring_backend': '{"key":"keyring_backend","value":"auto"}' });
    const r = json(await (await unprompted()).callTool('gog_config_set', { key: 'keyring_backend', value: 'file' }));
    expect(r).toMatchObject({ reason: 'confirmation-unsupported', action: 'config.set' });
    expect(callsTo('config', 'set')).toHaveLength(0);
  });

  it('token fallback: a value changed between the phases is DRAFT_CHANGED; an unchanged one is set', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub({ 'config get gmail_no_send': '{"key":"gmail_no_send","value":"true"}' });
    const harness = await unprompted();
    const args = { key: 'gmail_no_send', value: 'false' };
    const p1 = json(await harness.callTool('gog_config_set', args));
    expect(p1.status).toBe('confirmation-required');
    expect(p1.preview).toMatchObject({ key: 'gmail_no_send', current: 'true', new: 'false' });
    expect(callsTo('config', 'set')).toHaveLength(0);
    stub({ 'config get gmail_no_send': '{"key":"gmail_no_send","value":"false"}' });
    expect(json(await harness.callTool('gog_config_set', { ...args, confirmToken: p1.confirmToken })))
      .toMatchObject({ error: 'DRAFT_CHANGED' });
    stub({ 'config get gmail_no_send': '{"key":"gmail_no_send","value":"true"}' });
    await harness.callTool('gog_config_set', { ...args, confirmToken: p1.confirmToken });
    expect(callsTo('config', 'set')).toHaveLength(1);
  });

  it('token fallback: a re-read that fails after the preview read is passed back and nothing is set', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    onceThenFail('config get keyring_backend', '{"key":"keyring_backend","value":"auto"}');
    const harness = await unprompted();
    const out = await harness.callTool('gog_config_set', { key: 'keyring_backend', value: 'file' });
    expect(out.isError).toBe(true);
    expect(text(out)).toBe('Error: config unreadable');
    expect(callsTo('config', 'set')).toHaveLength(0);
  });

  it('reads a current value gog does not report as a string as empty', async () => {
    stub({ 'config get keyring_backend': '{"key":"keyring_backend"}' });
    const { harness, details } = await prompted();
    await harness.callTool('gog_config_set', { key: 'keyring_backend', value: 'file' });
    expect(details().current).toBe('');
  });
});

describe('gog_config_unset', () => {
  it.each(['timezone', 'youtube_api_key', 'places_api_key'])('unsets %s without asking', async (key) => {
    const { harness, seen } = await prompted();
    await harness.callTool('gog_config_unset', { key });
    expect(seen).toHaveLength(0);
    expect(vi.mocked(lib.runOrDiagnose).mock.calls).toEqual([[['config', 'unset', pos(key)], {}]]);
  });

  it.each([
    ['gmail_no_send', /no-send guard/],
    ['keyring_backend', /refresh tokens/],
  ])('asks before unsetting %s', async (key, effect) => {
    stub({ [`config get ${key}`]: JSON.stringify({ key, value: 'x' }) });
    const { harness, details } = await prompted();
    await harness.callTool('gog_config_unset', { key });
    expect(details()).toEqual({ key, current: 'x', new: '(unset)', effect: expect.stringMatching(effect) });
    expect(callsTo('config', 'unset')[0]![0]).toEqual(['config', 'unset', pos(key)]);
  });

  it('unsets nothing when the user declines', async () => {
    stub({ 'config get gmail_no_send': '{"key":"gmail_no_send","value":"true"}' });
    await (await prompted({ action: 'decline' })).harness.callTool('gog_config_unset', { key: 'gmail_no_send' });
    expect(callsTo('config', 'unset')).toHaveLength(0);
  });

  it('token fallback binds the current value', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub({ 'config get gmail_no_send': '{"key":"gmail_no_send","value":"true"}' });
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_config_unset', { key: 'gmail_no_send' }));
    expect(p1.status).toBe('confirmation-required');
    await harness.callTool('gog_config_unset', { key: 'gmail_no_send', confirmToken: p1.confirmToken });
    expect(callsTo('config', 'unset')).toHaveLength(1);
  });
});

describe('gog_config_no_send_set', () => {
  it('guards an account without asking', async () => {
    const { harness, seen } = await prompted();
    await harness.callTool('gog_config_no_send_set', { email: 'kid@example.com' });
    expect(seen).toHaveLength(0);
    expect(vi.mocked(lib.runOrDiagnose).mock.calls).toEqual([[['config', 'no-send', 'set', pos('kid@example.com')], {}]]);
  });
});

describe('gog_config_no_send_remove', () => {
  it('reads the guard list and asks, saying whether the account is guarded', async () => {
    stub({ 'config no-send list': '{"accounts":["kid@example.com"]}' });
    const { harness, details } = await prompted();
    await harness.callTool('gog_config_no_send_remove', { email: ' Kid@Example.com ' });
    expect(details()).toEqual({ email: ' Kid@Example.com ', guarded: true, effect: expect.stringMatching(/send mail from this account/) });
    expect(callsTo('config', 'no-send', 'remove')[0]![0]).toEqual(['config', 'no-send', 'remove', pos(' Kid@Example.com ')]);
  });

  it('reports an account that is not guarded (or an unreadable list) as unguarded', async () => {
    for (const out of ['{"accounts":["other@example.com"]}', '{"accounts":"nope"}', 'not json']) {
      stub({ 'config no-send list': out });
      const { harness, details } = await prompted();
      await harness.callTool('gog_config_no_send_remove', { email: 'kid@example.com' });
      expect(details().guarded).toBe(false);
    }
  });

  it('removes nothing when the user declines, or when the list cannot be read', async () => {
    stub({ 'config no-send list': '{"accounts":["kid@example.com"]}' });
    await (await prompted({ action: 'decline' })).harness.callTool('gog_config_no_send_remove', { email: 'kid@example.com' });
    stub({}, 'config no-send list');
    expect((await (await prompted()).harness.callTool('gog_config_no_send_remove', { email: 'kid@example.com' })).isError).toBe(true);
    expect(callsTo('config', 'no-send', 'remove')).toHaveLength(0);
  });

  it('token fallback: a guard removed between the phases is DRAFT_CHANGED', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub({ 'config no-send list': '{"accounts":["kid@example.com"]}' });
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_config_no_send_remove', { email: 'kid@example.com' }));
    expect(p1.preview).toMatchObject({ email: 'kid@example.com', guarded: true });
    stub({ 'config no-send list': '{"accounts":[]}' });
    expect(json(await harness.callTool('gog_config_no_send_remove', { email: 'kid@example.com', confirmToken: p1.confirmToken })))
      .toMatchObject({ error: 'DRAFT_CHANGED' });
    stub({ 'config no-send list': '{"accounts":["kid@example.com"]}' });
    await harness.callTool('gog_config_no_send_remove', { email: 'kid@example.com', confirmToken: p1.confirmToken });
    expect(callsTo('config', 'no-send', 'remove')).toHaveLength(1);
  });

  it('token fallback: a re-read that fails after the preview read is passed back', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    onceThenFail('config no-send list', '{"accounts":["kid@example.com"]}');
    const harness = await unprompted();
    expect((await harness.callTool('gog_config_no_send_remove', { email: 'kid@example.com' })).isError).toBe(true);
    expect(callsTo('config', 'no-send', 'remove')).toHaveLength(0);
  });
});
