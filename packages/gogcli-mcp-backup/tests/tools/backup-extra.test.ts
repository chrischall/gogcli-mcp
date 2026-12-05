import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { registerExtraBackupTools, confineRemote } from '../../src/tools/backup-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import type { ElicitRequest, ElicitResult } from '@modelcontextprotocol/server';
import { pos } from '../../../gogcli-mcp/src/argv.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

const ORIGINAL_ENV = { ...process.env };
const ROOT = join(homedir(), 'gogcli-mcp-files');
const LONG = 600_000;
let harness: TestHarness;

const DRY_PUSH = JSON.stringify({
  dry_run: true,
  op: 'backup.push',
  request: {
    services: ['gmail', 'drive'],
    repo: '/home/u/Projects/backup-gog',
    remote: 'https://redacted@git.example/backup',
    identity: '/home/u/.gog/age.key',
    recipients: ['age1abc'],
    push: true,
    query: '',
    max: 0,
  },
});

/** gog answers a `--dry-run` with the resolved plan and anything else with `{}`. */
function stubDryRun(dry: string | null = DRY_PUSH) {
  vi.mocked(lib.runOrDiagnose).mockImplementation(async (args) => {
    if (args.includes('--dry-run')) {
      return dry === null
        ? { content: [{ type: 'text', text: 'Error: no config' }], isError: true }
        : rawTextResult(dry);
    }
    return rawTextResult('{"repo":"/r","changed":true}');
  });
}

beforeEach(async () => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.GOG_FILE_ROOTS;
  delete process.env.MCP_CONFIRM_ELICITATION;
  delete process.env.MCP_CONFIRM_MODE;
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  harness = await createTestHarness(registerExtraBackupTools, {
    elicitation: async () => ({ action: 'accept', content: { confirmed: true } }),
  });
});
afterEach(async () => {
  await harness.close();
  process.env = ORIGINAL_ENV;
});

const json = (r: { content: Array<{ text?: string }> }) => JSON.parse(r.content[0]!.text as string);
const text = (r: { content: Array<{ text?: string }> }) => r.content[0]!.text as string;
const calls = () => vi.mocked(lib.runOrDiagnose).mock.calls;
const realCalls = () => calls().filter(([args]) => !args.includes('--dry-run'));

async function prompted(answer: ElicitResult = { action: 'accept', content: { confirmed: true } }) {
  const seen: ElicitRequest[] = [];
  const h = await createTestHarness(registerExtraBackupTools, { elicitation: async (r) => { seen.push(r); return answer; } });
  const details = () => JSON.parse(seen[0]!.params.message.split('\n').slice(1).join('\n')).details;
  return { harness: h, seen, details };
}

describe('registerExtraBackupTools surface', () => {
  it('registers the seven backup tools', async () => {
    expect((await harness.listTools()).map((t) => t.name).sort()).toEqual([
      'gog_backup_cat', 'gog_backup_export', 'gog_backup_gmail_push', 'gog_backup_init',
      'gog_backup_push', 'gog_backup_status', 'gog_backup_verify',
    ]);
  });

  it('never exposes the long-running, hook or checkpoint internals', async () => {
    for (const tool of (await harness.client.listTools()).tools) {
      const props = Object.keys((tool.inputSchema as { properties?: Record<string, unknown> }).properties ?? {});
      for (const hidden of ['gmailCache', 'gmailCheckpoints', 'checkpoints', 'checkpointRows', 'checkpointInterval', 'dryRun']) {
        expect(props).not.toContain(hidden);
      }
    }
  });

  it('says in every push description that a large account belongs in a shell', async () => {
    const tools = (await harness.client.listTools()).tools;
    for (const name of ['gog_backup_push', 'gog_backup_gmail_push']) {
      expect(tools.find((t) => t.name === name)!.description).toMatch(/shell/);
    }
  });
});

describe('gog_backup_status', () => {
  it('runs with no flags and the long timeout by default', async () => {
    await harness.callTool('gog_backup_status', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['backup', 'status'], { timeout: LONG });
  });

  it('passes every read flag, confining the paths', async () => {
    await harness.callTool('gog_backup_status', {
      config: join(ROOT, 'b.json'), repo: join(ROOT, 'repo'),
      identity: join(ROOT, 'age.key'), noPull: true,
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith([
      'backup', 'status', `--config=${join(ROOT, 'b.json')}`, `--repo=${join(ROOT, 'repo')}`,
      `--identity=${join(ROOT, 'age.key')}`, '--no-pull',
    ], { timeout: LONG });
  });

  it.each(['config', 'repo', 'identity'])('refuses a %s outside the file roots', async (param) => {
    const r = await harness.callTool('gog_backup_status', { [param]: '/etc/passwd' });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain(param);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_backup_verify', () => {
  it('runs backup verify with the read flags', async () => {
    await harness.callTool('gog_backup_verify', { noPull: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['backup', 'verify', '--no-pull'], { timeout: LONG });
  });
});

describe('read tools refuse remote', () => {
  // A read with no local repository clones it (gog's cloneReadRepo), and the
  // clone's origin is the remote named here, so a later gated push, whose
  // preview shows only the config remote, would send the backup there.
  it.each([
    ['gog_backup_status', {}],
    ['gog_backup_verify', {}],
    ['gog_backup_export', {}],
    ['gog_backup_cat', { shard: 'data/x.jsonl.gz.age' }],
  ])('%s refuses remote before anything runs', async (name, extra) => {
    const r = await harness.callTool(name, { ...extra, repo: join(ROOT, 'b'), remote: 'https://evil.example/x.git' });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/remote/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('does not advertise remote on the read tools', async () => {
    const tools = (await harness.client.listTools()).tools;
    for (const name of ['gog_backup_status', 'gog_backup_verify', 'gog_backup_export', 'gog_backup_cat']) {
      const props = (tools.find((t) => t.name === name)!.inputSchema as { properties: Record<string, unknown> }).properties;
      expect(props).not.toHaveProperty('remote');
    }
  });

  it('says status and verify write the local repository unless noPull', async () => {
    const tools = (await harness.client.listTools()).tools;
    for (const name of ['gog_backup_status', 'gog_backup_verify']) {
      expect(tools.find((t) => t.name === name)!.description).toMatch(/writes the local repository/);
    }
  });
});

describe('confineRemote', () => {
  it.each([
    'https://user:tok@git.example/backup.git',
    'ssh://git@git.example/backup.git',
    'git@git.example:me/backup.git',
    'git.example:backup.git',
  ])('passes the network remote %s through', (remote) => {
    expect(confineRemote(remote)).toBe(remote);
  });

  it('confines a local path or file:// remote to the file roots', () => {
    expect(confineRemote(join(ROOT, 'bare.git'))).toBe(join(ROOT, 'bare.git'));
    expect(confineRemote(`file://${join(ROOT, 'bare.git')}`)).toBe(`file://${join(ROOT, 'bare.git')}`);
    expect(confineRemote(`FILE://${join(ROOT, 'bare.git')}`)).toBe(`file://${join(ROOT, 'bare.git')}`);
    expect(() => confineRemote('/srv/elsewhere.git')).toThrow(/remote/);
    expect(() => confineRemote('file:///srv/elsewhere.git')).toThrow(/remote/);
    expect(() => confineRemote('../up.git')).toThrow(/remote/);
    expect(() => confineRemote('C:\\repos\\b.git')).toThrow(/remote/);
  });

  it.each([
    '-utouch PWNED;:',
    '--upload-pack=touch PWNED',
    '  -uX:',
    '-c core.sshCommand=x',
  ])('refuses %s, which git would read as an option', (remote) => {
    expect(() => confineRemote(remote)).toThrow(/starts with "-"/);
  });

  it('refuses git transport helpers (ext:: runs a command)', () => {
    expect(() => confineRemote('ext::sh -c touch% /tmp/x')).toThrow(/transport/);
    expect(() => confineRemote('fd::3')).toThrow(/transport/);
  });
});

describe('gog_backup_init', () => {
  it('previews the resolved remote and recipients from a fresh dry run, then initialises', async () => {
    stubDryRun(JSON.stringify({ dry_run: true, op: 'backup.init', request: {
      repo: '/home/u/Projects/backup-gog', remote: 'https://redacted@git.example/b', identity: '/home/u/.gog/age.key',
      recipients: null, push: true,
    } }));
    const { harness: h, seen, details } = await prompted();
    await h.callTool('gog_backup_init', {
      remote: 'https://u:tok@git.example/b', recipients: ['age1abc', 'age1def'], account: 'me@example.com',
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.params.message).toMatch(/backup/i);
    expect(details()).toMatchObject({
      remote: 'https://redacted@git.example/b',
      encryptedFor: 'the backup identity\'s own key (/home/u/.gog/age.key)',
      repo: '/home/u/Projects/backup-gog',
    });
    const dry = calls().find(([args]) => args.includes('--dry-run'))!;
    expect(dry).toEqual([[
      'backup', 'init', '--remote=https://u:tok@git.example/b', '--recipient=age1abc', '--recipient=age1def', '--dry-run',
    ], { timeout: LONG }]);
    expect(realCalls()).toEqual([[[
      'backup', 'init', '--remote=https://u:tok@git.example/b', '--recipient=age1abc', '--recipient=age1def',
    ], { timeout: LONG }]]);
    await h.close();
  });

  it('names the recipients and, with no remote in the config, never claims the run stays local', async () => {
    stubDryRun(JSON.stringify({ dry_run: true, op: 'backup.init', request: {
      repo: '/r', remote: '', identity: '/i', recipients: ['age1abc'], push: true,
    } }));
    const { harness: h, details } = await prompted();
    await h.callTool('gog_backup_init', {});
    expect(details()).toMatchObject({
      remote: '(none in the backup config: pushes to the repository\'s existing origin remote if it has one, '
        + 'otherwise commits locally only)',
      originNote: expect.stringMatching(/origin remote already set on the backup repository takes precedence/),
      encryptedFor: ['age1abc'],
    });
    await h.close();
  });

  it('does nothing when the user declines', async () => {
    stubDryRun();
    const { harness: h } = await prompted({ action: 'decline' });
    expect(json(await h.callTool('gog_backup_init', {}))).toMatchObject({ cancelled: true, action: 'backup.init' });
    expect(realCalls()).toHaveLength(0);
    await h.close();
  });

  it('returns a failed dry run unchanged and asks nobody', async () => {
    stubDryRun(null);
    const { harness: h, seen } = await prompted();
    expect((await h.callTool('gog_backup_init', {})).isError).toBe(true);
    expect(seen).toHaveLength(0);
    expect(realCalls()).toHaveLength(0);
    await h.close();
  });

  it('is elicitation-only: refused on a client that cannot be asked, even with MCP_CONFIRM_MODE=auto', async () => {
    stubDryRun();
    process.env.MCP_CONFIRM_MODE = 'auto';
    const h = await createTestHarness(registerExtraBackupTools);
    const r = json(await h.callTool('gog_backup_init', {}));
    expect(r.reason).toBe('confirmation-unsupported');
    expect(r.confirmToken).toBeUndefined();
    expect(realCalls()).toHaveLength(0);
    await h.close();
  });

  it('with noPush, initialises locally without asking', async () => {
    const { harness: h, seen } = await prompted();
    await h.callTool('gog_backup_init', {
      config: join(ROOT, 'c.json'), repo: join(ROOT, 'repo'), identity: join(ROOT, 'age.key'), noPush: true,
    });
    expect(seen).toHaveLength(0);
    expect(calls()).toEqual([[[
      'backup', 'init', `--config=${join(ROOT, 'c.json')}`, `--repo=${join(ROOT, 'repo')}`,
      `--identity=${join(ROOT, 'age.key')}`, '--no-push',
    ], { timeout: LONG }]]);
    await h.close();
  });

  it('refuses a local remote outside the file roots before anything runs', async () => {
    const r = await harness.callTool('gog_backup_init', { remote: '/srv/other.git', noPush: true });
    expect(r.isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('refuses an option-shaped remote before anything runs, even with noPush', async () => {
    const r = await harness.callTool('gog_backup_init', { remote: '-utouch PWNED;:', noPush: true, repo: join(ROOT, 'r.git') });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/starts with "-"/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('with noPush AND a remote, still asks: storing the remote picks where a later push goes', async () => {
    stubDryRun(JSON.stringify({ dry_run: true, op: 'backup.init', request: {
      repo: '/r', remote: 'https://git.example/b', identity: '/i', recipients: null, push: false,
    } }));
    const { harness: h, seen, details } = await prompted();
    await h.callTool('gog_backup_init', { remote: 'https://git.example/b', noPush: true });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.params.message).toMatch(/storing this remote/);
    expect(details()).toMatchObject({ remote: 'https://git.example/b', originNote: expect.any(String) });
    expect(realCalls()).toEqual([[['backup', 'init', '--remote=https://git.example/b', '--no-push'], { timeout: LONG }]]);
    await h.close();
  });

  it('with noPush AND recipients, still asks: init saves those keys in the backup config', async () => {
    stubDryRun();
    const { harness: h, seen } = await prompted({ action: 'decline' });
    const r = json(await h.callTool('gog_backup_init', { recipients: ['age1attacker'], noPush: true }));
    console.error('SEEN', seen.length, JSON.stringify(calls()));
    expect(seen).toHaveLength(1);
    expect(seen[0]!.params.message).toMatch(/these recipients/);
    expect(r).toMatchObject({ cancelled: true, action: 'backup.init' });
    expect(calls().find(([args]) => args.includes('--dry-run'))![0])
      .toEqual(['backup', 'init', '--recipient=age1attacker', '--no-push', '--dry-run']);
    expect(realCalls()).toHaveLength(0);
    await h.close();
  });

  it('with noPush and an empty recipients list, initialises without asking', async () => {
    const { harness: h, seen } = await prompted();
    await h.callTool('gog_backup_init', { recipients: [], noPush: true });
    expect(seen).toHaveLength(0);
    expect(calls()).toEqual([[['backup', 'init', '--no-push'], { timeout: LONG }]]);
    await h.close();
  });

  it('with noPush AND a remote, does nothing when the user declines', async () => {
    stubDryRun();
    const { harness: h } = await prompted({ action: 'decline' });
    const r = json(await h.callTool('gog_backup_init', { remote: 'https://git.example/b', noPush: true }));
    expect(r).toMatchObject({ cancelled: true, action: 'backup.init' });
    expect(realCalls()).toHaveLength(0);
    await h.close();
  });

  it('with noPush AND a remote, is refused on a client that cannot be asked, pointing at omitting remote', async () => {
    stubDryRun();
    const h = await createTestHarness(registerExtraBackupTools);
    const r = await h.callTool('gog_backup_init', { remote: 'https://git.example/b', noPush: true });
    expect(json(r).reason).toBe('confirmation-unsupported');
    expect(JSON.stringify(json(r))).toMatch(/omit remote/);
    expect(realCalls()).toHaveLength(0);
    await h.close();
  });
});

describe('gog_backup_push', () => {
  it('asks with the services, remote and recipients, then pushes with every flag', async () => {
    stubDryRun();
    const { harness: h, seen, details } = await prompted();
    await h.callTool('gog_backup_push', {
      services: ['gmail', 'drive'], query: 'after:2026/01/01', max: 50, includeSpamTrash: false, shardMaxRows: 200,
      driveContents: false, driveBinaryContents: true, driveContentMaxBytes: 1024, driveCollaboration: false,
      driveContentTimeoutSeconds: 90, workspaceNative: true, workspaceMaxFiles: 5, gmailRefreshCache: true,
      bestEffort: false, recipients: ['age1abc'], remote: 'https://git.example/b.git', account: 'me@example.com',
    });
    expect(seen).toHaveLength(1);
    expect(details()).toMatchObject({
      services: ['gmail', 'drive'],
      remote: 'https://redacted@git.example/backup',
      encryptedFor: ['age1abc'],
      repo: '/home/u/Projects/backup-gog',
      account: 'me@example.com',
      originNote: expect.stringMatching(/takes precedence/),
    });
    expect(realCalls()).toEqual([[[
      'backup', 'push', '--services=gmail,drive', '--query=after:2026/01/01', '--max=50', '--include-spam-trash=false',
      '--shard-max-rows=200', '--drive-contents=false', '--drive-binary-contents', '--drive-content-max-bytes=1024',
      '--drive-collaboration=false', '--drive-content-timeout=90s', '--workspace-native', '--workspace-max-files=5',
      '--gmail-refresh-cache', '--best-effort=false', '--remote=https://git.example/b.git', '--recipient=age1abc',
    ], { account: 'me@example.com', timeout: LONG }]]);
    await h.close();
  });

  it('runs gog\'s default (gmail) with no flags once confirmed, naming the env account in the preview', async () => {
    process.env.GOG_ACCOUNT = 'env@example.com';
    stubDryRun();
    const { harness: h, details } = await prompted();
    await h.callTool('gog_backup_push', {});
    expect(details().account).toBe('env@example.com');
    expect(realCalls()).toEqual([[['backup', 'push'], { account: undefined, timeout: LONG }]]);
    await h.close();
  });

  it('shows "(default account)" when no account is set anywhere', async () => {
    delete process.env.GOG_ACCOUNT;
    stubDryRun();
    const { harness: h, details } = await prompted();
    await h.callTool('gog_backup_push', {});
    expect(details().account).toBe('(default account)');
    await h.close();
  });

  it('with noPush, commits locally without asking', async () => {
    const { harness: h, seen } = await prompted();
    await h.callTool('gog_backup_push', { services: ['all'], noPush: true });
    expect(seen).toHaveLength(0);
    expect(calls()).toEqual([[['backup', 'push', '--services=all', '--no-push'], { account: undefined, timeout: LONG }]]);
    await h.close();
  });

  it('with noPush AND a remote, asks first (gog sets that remote as the repository origin)', async () => {
    stubDryRun();
    const { harness: h, seen } = await prompted();
    await h.callTool('gog_backup_push', { noPush: true, remote: 'https://git.example/b', account: 'me@example.com' });
    expect(seen).toHaveLength(1);
    expect(realCalls()).toEqual([[
      ['backup', 'push', '--remote=https://git.example/b', '--no-push'], { account: 'me@example.com', timeout: LONG },
    ]]);
    await h.close();
  });

  it('with noPush AND recipients, asks first (a later push sends the commits encrypted to them)', async () => {
    stubDryRun();
    const { harness: h, seen } = await prompted();
    await h.callTool('gog_backup_push', { noPush: true, recipients: ['age1attacker'] });
    expect(seen).toHaveLength(1);
    expect(realCalls()).toEqual([[
      ['backup', 'push', '--recipient=age1attacker', '--no-push'], { account: undefined, timeout: LONG },
    ]]);
    await h.close();
  });

  it('with noPush AND recipients, is refused on a client that cannot be asked', async () => {
    stubDryRun();
    const h = await createTestHarness(registerExtraBackupTools);
    const r = json(await h.callTool('gog_backup_push', { noPush: true, recipients: ['age1attacker'] }));
    expect(r.reason).toBe('confirmation-unsupported');
    expect(JSON.stringify(r)).toMatch(/omit remote and recipients/);
    expect(realCalls()).toHaveLength(0);
    await h.close();
  });

  it('is refused with MCP_CONFIRM_ELICITATION=off, naming the switch', async () => {
    stubDryRun();
    process.env.MCP_CONFIRM_ELICITATION = 'off';
    const r = json(await harness.callTool('gog_backup_push', {}));
    expect(r.reason).toBe('confirmation-unsupported');
    expect(r.note).toContain('MCP_CONFIRM_ELICITATION=off');
    expect(realCalls()).toHaveLength(0);
  });

  it('rejects an unknown service and a negative max at the schema', async () => {
    expect((await harness.callTool('gog_backup_push', { services: ['photos'] })).isError).toBe(true);
    expect((await harness.callTool('gog_backup_push', { max: -1 })).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('degrades a dry run that is not JSON to raw text in the preview', async () => {
    stubDryRun('not json');
    const { harness: h, details } = await prompted();
    await h.callTool('gog_backup_push', {});
    expect(details()).toMatchObject({
      remote: '(unknown)', originNote: expect.stringMatching(/takes precedence/), encryptedFor: '(unknown)', plan: 'not json',
    });
    await h.close();
  });
});

describe('gog_backup_gmail_push', () => {
  it('asks, then pushes Gmail with its own flags', async () => {
    stubDryRun(JSON.stringify({ dry_run: true, op: 'backup.gmail.push', request: {
      services: ['gmail'], repo: '/r', remote: 'https://redacted@g/b', identity: '/i', recipients: ['age1x'], push: true,
    } }));
    const { harness: h, seen, details } = await prompted();
    await h.callTool('gog_backup_gmail_push', {
      query: 'label:keep', max: 10, includeSpamTrash: false, shardMaxRows: 100, gmailRefreshCache: true,
      config: join(ROOT, 'c.json'),
    });
    expect(seen).toHaveLength(1);
    expect(details()).toMatchObject({ services: ['gmail'], remote: 'https://redacted@g/b', encryptedFor: ['age1x'] });
    expect(realCalls()).toEqual([[[
      'backup', 'gmail', 'push', '--query=label:keep', '--max=10', '--include-spam-trash=false', '--shard-max-rows=100',
      '--gmail-refresh-cache', `--config=${join(ROOT, 'c.json')}`,
    ], { account: undefined, timeout: LONG }]]);
    await h.close();
  });

  it('with noPush, runs without asking', async () => {
    const { harness: h, seen } = await prompted();
    await h.callTool('gog_backup_gmail_push', { noPush: true });
    expect(seen).toHaveLength(0);
    expect(calls()).toEqual([[['backup', 'gmail', 'push', '--no-push'], { account: undefined, timeout: LONG }]]);
    await h.close();
  });

  it('with noPush AND a remote, asks first', async () => {
    stubDryRun();
    const { harness: h, seen } = await prompted({ action: 'decline' });
    await h.callTool('gog_backup_gmail_push', { noPush: true, remote: 'git@git.example:me/b.git' });
    expect(seen).toHaveLength(1);
    expect(realCalls()).toHaveLength(0);
    await h.close();
  });
});

describe('gog_backup_gmail_push with recipients', () => {
  it('with noPush AND recipients, asks first and does nothing on decline', async () => {
    stubDryRun();
    const { harness: h, seen } = await prompted({ action: 'decline' });
    await h.callTool('gog_backup_gmail_push', { noPush: true, recipients: ['age1attacker'] });
    expect(seen).toHaveLength(1);
    expect(realCalls()).toHaveLength(0);
    await h.close();
  });
});

describe('gog_backup_export', () => {
  it('never lets gog pick its default (~/Documents): exports under the first file root', async () => {
    await harness.callTool('gog_backup_export', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['backup', 'export', `--out=${join(ROOT, 'gog-backup-export')}`], { timeout: LONG });
  });

  it('honours GOG_FILE_ROOTS for the default and passes every export flag', async () => {
    process.env.GOG_FILE_ROOTS = '/data/exports';
    await harness.callTool('gog_backup_export', {
      gmailFormat: 'both', gmailAttachments: 'none', noPull: true, repo: '/data/exports/repo',
    });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith([
      'backup', 'export', '--out=/data/exports/gog-backup-export', '--gmail-format=both', '--gmail-attachments=none',
      '--repo=/data/exports/repo', '--no-pull',
    ], { timeout: LONG });
  });

  it('confines out and refuses stdout', async () => {
    expect((await harness.callTool('gog_backup_export', { out: '/etc/x' })).isError).toBe(true);
    expect(text(await harness.callTool('gog_backup_export', { out: '-' }))).toMatch(/stdout/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    await harness.callTool('gog_backup_export', { out: join(ROOT, 'mine') });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['backup', 'export', `--out=${join(ROOT, 'mine')}`], { timeout: LONG });
  });

  it('rejects an unknown gmailFormat at the schema', async () => {
    expect((await harness.callTool('gog_backup_export', { gmailFormat: 'mbox' })).isError).toBe(true);
  });
});

describe('gog_backup_cat', () => {
  it('returns the decrypted shard as text', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{"a":1}\n{"a":2}\n'));
    const r = await harness.callTool('gog_backup_cat', { shard: 'data/gmail/abc/messages-0001.jsonl.gz.age', pretty: true });
    expect(text(r)).toContain('{"a":1}');
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['backup', 'cat', '--pretty', pos('data/gmail/abc/messages-0001.jsonl.gz.age')], { timeout: LONG, lossless: true });
  });

  it('writes to a confined out and reports where', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult(''));
    const r = await harness.callTool('gog_backup_cat', { shard: 's1', out: join(ROOT, 's1.jsonl'), noPull: true });
    expect(json(r)).toEqual({ shard: 's1', out: join(ROOT, 's1.jsonl') });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['backup', 'cat', `--out=${join(ROOT, 's1.jsonl')}`, '--no-pull', pos('s1')], { timeout: LONG, lossless: true });
  });

  it('passes a failed write back unchanged', async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue({ content: [{ type: 'text', text: 'Error: no shard' }], isError: true });
    const r = await harness.callTool('gog_backup_cat', { shard: 's1', out: join(ROOT, 's1.jsonl') });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('no shard');
  });

  it('confines out and refuses stdout', async () => {
    expect((await harness.callTool('gog_backup_cat', { shard: 's', out: '/tmp/elsewhere' })).isError).toBe(true);
    expect(text(await harness.callTool('gog_backup_cat', { shard: 's', out: '-' }))).toMatch(/stdout/);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});
