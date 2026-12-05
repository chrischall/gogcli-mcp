import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { join } from 'node:path';
import { registerExtraDriveTools } from '../../src/tools/drive-extra.js';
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

// The drive commands TODO.md listed as still unwrapped: raw, inventory,
// bulk remove-public|update-role, and changes poll|watch|stop.

const ORIGINAL_ENV = { ...process.env };
beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.MCP_CONFIRM_MODE;
  delete process.env.GOG_ACCOUNT;
  resetConfirmTokenState();
});
afterEach(() => { process.env = ORIGINAL_ENV; });

const json = (r: { content: Array<{ text?: string }> }) => JSON.parse(r.content[0]!.text as string);
const text = (r: { content: Array<{ text?: string }> }) => r.content[0]!.text as string;

async function prompted(answer: ElicitResult = { action: 'accept', content: { confirmed: true } }) {
  const seen: ElicitRequest[] = [];
  const harness = await createTestHarness(registerExtraDriveTools, { elicitation: async (r) => { seen.push(r); return answer; } });
  const details = () => JSON.parse(seen[0]!.params.message.split('\n').slice(1).join('\n')).details;
  return { harness, seen, details };
}
const unprompted = () => createTestHarness(registerExtraDriveTools);

const callsTo = (...words: string[]) => vi.mocked(lib.runOrDiagnose).mock.calls.filter(([args]) =>
  words.every((w, i) => args[i] === w));

// ---------------------------------------------------------------------------
// Reads and plain writes (no gate)
// ---------------------------------------------------------------------------

describe('ungated drive tools', () => {
  let harness: TestHarness;
  beforeEach(async () => {
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
    harness = await createTestHarness(registerExtraDriveTools);
  });

  describe('gog_drive_raw', () => {
    it('dumps Files.Get verbatim (lossless)', async () => {
      await harness.callTool('gog_drive_raw', { fileId: 'f1' });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'raw', pos('f1')], { account: undefined, lossless: true });
    });

    it('passes --fields and --pretty', async () => {
      await harness.callTool('gog_drive_raw', { fileId: 'f1', fields: 'id,version', pretty: true, account: 'a@b.com' });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['drive', 'raw', pos('f1'), '--fields=id,version', '--pretty'], { account: 'a@b.com', lossless: true });
    });
  });

  describe('gog_drive_inventory', () => {
    it('runs with gog defaults when nothing is passed', async () => {
      await harness.callTool('gog_drive_inventory', {});
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'inventory'], { account: undefined });
    });

    it('passes every scope and sort flag; allDrives=false narrows to My Drive', async () => {
      await harness.callTool('gog_drive_inventory', {
        parent: 'p1', depth: 3, max: 0, sort: 'size', order: 'desc', allDrives: false, account: 'a@b.com',
      });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['drive', 'inventory', '--parent=p1', '--depth=3', '--max=0', '--sort=size', '--order=desc', '--all-drives=false'],
        { account: 'a@b.com' });
    });

    it('sends nothing for allDrives=true (gog default)', async () => {
      await harness.callTool('gog_drive_inventory', { allDrives: true });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(['drive', 'inventory'], { account: undefined });
    });

    it('rejects a sort key gog does not know', async () => {
      const r = await harness.callTool('gog_drive_inventory', { sort: 'name' });
      expect(r.isError).toBe(true);
      expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    });
  });

  describe('gog_drive_changes_stop', () => {
    it('stops the channel by id and resource id', async () => {
      await harness.callTool('gog_drive_changes_stop', { channelId: 'ch1', resourceId: 'r1', account: 'a@b.com' });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['drive', 'changes', 'stop', pos('ch1'), pos('r1')], { account: 'a@b.com' });
    });
  });

  describe('gog_drive_changes_poll', () => {
    it('polls once, with a per-account default state file under the first file root', async () => {
      await harness.callTool('gog_drive_changes_poll', { account: 'me@example.com' });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['drive', 'changes', 'poll', `--state-file=${join('/', 'state', 'drive-changes-my-me@example.com.json')}`, '--max-iterations=1'],
        { account: 'me@example.com' });
    });

    it('keys the default state file on GOG_ACCOUNT, then "default", and on the shared drive (sanitized)', async () => {
      process.env.GOG_ACCOUNT = 'env@example.com';
      await harness.callTool('gog_drive_changes_poll', { drive: '0A/../x' });
      expect(vi.mocked(lib.runOrDiagnose).mock.calls[0]![0]).toContain(
        `--state-file=${join('/', 'state', 'drive-changes-0A_.._x-env@example.com.json')}`);
      delete process.env.GOG_ACCOUNT;
      await harness.callTool('gog_drive_changes_poll', {});
      expect(vi.mocked(lib.runOrDiagnose).mock.calls[1]![0]).toContain(
        `--state-file=${join('/', 'state', 'drive-changes-my-default.json')}`);
    });

    it('passes drive, filter file, max and includeRemoved=false; never --on-change or --interval', async () => {
      await harness.callTool('gog_drive_changes_poll', {
        stateFile: '/srv/state.json', drive: 'd1', filterFile: 'f1', max: 50, includeRemoved: false,
      });
      const args = vi.mocked(lib.runOrDiagnose).mock.calls[0]![0];
      expect(args).toEqual([
        'drive', 'changes', 'poll', '--state-file=/srv/state.json', '--max-iterations=1',
        '--drive=d1', '--filter-file=f1', '--max=50', '--include-removed=false',
      ]);
      expect(args.some((a) => typeof a === 'string' && /--on-change|--interval/.test(a))).toBe(false);
    });

    it('sends nothing for includeRemoved=true (gog default)', async () => {
      await harness.callTool('gog_drive_changes_poll', { stateFile: '/s.json', includeRemoved: true });
      expect(lib.runOrDiagnose).toHaveBeenCalledWith(
        ['drive', 'changes', 'poll', '--state-file=/s.json', '--max-iterations=1'], { account: undefined });
    });

    it('says so when there is nothing new (gog prints nothing)', async () => {
      vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult(''));
      const r = json(await harness.callTool('gog_drive_changes_poll', { stateFile: '/s.json' }));
      expect(r).toMatchObject({ changes: [], stateFile: '/s.json' });
      expect(r.note).toMatch(/No new changes/);
    });

    it('passes a non-empty result and an error through untouched', async () => {
      vi.mocked(lib.runOrDiagnose).mockResolvedValueOnce(rawTextResult('{"kind":"drive_changes","changes":[{"fileId":"f"}]}'));
      expect(text(await harness.callTool('gog_drive_changes_poll', { stateFile: '/s.json' }))).toContain('drive_changes');
      vi.mocked(lib.runOrDiagnose).mockResolvedValueOnce({ content: [{ type: 'text', text: '' }], isError: true });
      expect((await harness.callTool('gog_drive_changes_poll', { stateFile: '/s.json' })).isError).toBe(true);
    });

    it('confines stateFile to GOG_FILE_ROOTS', async () => {
      process.env.GOG_FILE_ROOTS = '/srv/gog-files';
      const r = await harness.callTool('gog_drive_changes_poll', { stateFile: '/etc/passwd' });
      expect(r.isError).toBe(true);
      expect(text(r)).toMatch(/stateFile ".*" is outside the directories/);
      expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    });

    it('defaults the state file under the FIRST configured root, not ~/gogcli-mcp-files', async () => {
      process.env.GOG_FILE_ROOTS = '/srv/gog-files';
      await harness.callTool('gog_drive_changes_poll', { account: 'a@b.com' });
      expect(vi.mocked(lib.runOrDiagnose).mock.calls[0]![0]).toContain(
        `--state-file=${join('/srv/gog-files', 'state', 'drive-changes-my-a@b.com.json')}`);
    });
  });
});

// ---------------------------------------------------------------------------
// gog_drive_changes_watch: change notifications to a caller-chosen URL
// ---------------------------------------------------------------------------

describe('gog_drive_changes_watch', () => {
  const ARGS = { token: 't100', webhookUrl: 'https://hooks.example.com/drive' };
  beforeEach(() => vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{"channel":{"id":"c"}}')));

  it('asks with the URL and the starting token, then watches', async () => {
    const { harness, details } = await prompted();
    await harness.callTool('gog_drive_changes_watch', {
      ...ARGS, channelId: 'c1', channelToken: 'secret', drive: 'd1', expirationMs: 1_800_000_000_000, account: 'a@b.com',
    });
    expect(details()).toEqual({
      webhookUrl: 'https://hooks.example.com/drive', token: 't100', drive: 'd1', channelId: 'c1',
      channelToken: 'provided', expiresAt: new Date(1_800_000_000_000).toISOString(),
    });
    expect(callsTo('drive', 'changes', 'watch')[0]).toEqual([
      ['drive', 'changes', 'watch', '--token=t100', '--webhook-url=https://hooks.example.com/drive',
        '--channel-id=c1', '--channel-token=secret', '--drive=d1', '--expiration-ms=1800000000000'],
      { account: 'a@b.com' },
    ]);
  });

  it('shows My Drive when no shared drive is named', async () => {
    const { harness, details } = await prompted();
    await harness.callTool('gog_drive_changes_watch', ARGS);
    expect(details()).toEqual({ webhookUrl: ARGS.webhookUrl, token: 't100', drive: 'My Drive' });
    expect(callsTo('drive', 'changes', 'watch')[0]![0]).toEqual(
      ['drive', 'changes', 'watch', '--token=t100', '--webhook-url=https://hooks.example.com/drive']);
  });

  it('refuses a non-HTTPS URL before asking', async () => {
    const { harness, seen } = await prompted();
    const r = await harness.callTool('gog_drive_changes_watch', { ...ARGS, webhookUrl: 'http://hooks.example.com/x' });
    expect(r.isError).toBe(true);
    expect(seen).toHaveLength(0);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('watches nothing when the user declines', async () => {
    const r = json(await (await prompted({ action: 'decline' })).harness.callTool('gog_drive_changes_watch', ARGS));
    expect(r).toMatchObject({ cancelled: true, action: 'drive.changes-watch' });
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('refuses a client that cannot be prompted under MCP_CONFIRM_MODE=refuse', async () => {
    process.env.MCP_CONFIRM_MODE = 'refuse';
    const r = json(await (await unprompted()).callTool('gog_drive_changes_watch', ARGS));
    expect(r).toMatchObject({ reason: 'confirmation-unsupported', action: 'drive.changes-watch' });
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('token fallback: the channelToken VALUE is bound (through args), though the preview only says it was provided', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_drive_changes_watch', { ...ARGS, channelToken: 'secret' }));
    expect(p1.preview.channelToken).toBe('provided');
    expect(JSON.stringify(p1)).not.toContain('secret');
    expect(json(await harness.callTool('gog_drive_changes_watch', {
      ...ARGS, channelToken: 'other', confirmToken: p1.confirmToken,
    }))).toMatchObject({ error: 'DRAFT_CHANGED' });
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('token fallback: a token for one URL cannot authorise another; the same call watches', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_drive_changes_watch', ARGS));
    expect(p1.preview).toEqual({ webhookUrl: ARGS.webhookUrl, token: 't100', drive: 'My Drive' });
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    expect(json(await harness.callTool('gog_drive_changes_watch', {
      ...ARGS, webhookUrl: 'https://evil.example.com/', confirmToken: p1.confirmToken,
    }))).toMatchObject({ error: 'TOKEN_INVALID' });
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
    await harness.callTool('gog_drive_changes_watch', { ...ARGS, confirmToken: p1.confirmToken });
    expect(callsTo('drive', 'changes', 'watch')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// gog drive bulk: rewrites permissions across a tree
// ---------------------------------------------------------------------------

const dryRun = (op: string, request: Record<string, unknown>) => JSON.stringify({ dry_run: true, op, request });
const SCOPE = { all_drives: true, depth: 2, file_id: '', max: 500, parent: 'root' };
const finding = (i: number, extra: Record<string, unknown> = {}) => ({
  fileId: `f${i}`, fileName: `File ${i}`, path: `Folder/File ${i}`, permissionId: `anyoneWithLink`,
  permissionType: 'anyone', role: 'reader', reasons: ['public'], ...extra,
});
const AUDIT = (findings: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ findings, findingCount: findings.length, scannedFileCount: 40, truncated: false, ...extra });

function stubBulk(opts: { dry?: string; audit?: string; failing?: string } = {}) {
  vi.mocked(lib.runOrDiagnose).mockImplementation(async (args) => {
    const words = args.filter((a): a is string => typeof a === 'string' && !a.startsWith('--')).join(' ');
    if (opts.failing && words === opts.failing && (opts.failing !== 'drive bulk remove-public' || args.includes('--dry-run'))) {
      return { content: [{ type: 'text', text: 'Error: invalid --from' }], isError: true };
    }
    if (args.includes('--dry-run')) {
      return rawTextResult(opts.dry ?? dryRun(`drive.${words.split(' ').slice(1).join('.')}`, SCOPE));
    }
    if (words === 'drive audit sharing') return rawTextResult(opts.audit ?? AUDIT([finding(1)]));
    return rawTextResult('{"items":[],"count":0,"truncated":false}');
  });
}

describe('gog_drive_bulk_remove_public', () => {
  it('previews a fresh dry-run plus the public permissions it would remove, then runs with --force LAST', async () => {
    stubBulk({ audit: AUDIT([finding(1), finding(3)]) });
    const { harness, details } = await prompted();
    await harness.callTool('gog_drive_bulk_remove_public', {
      parent: 'p1', depth: 0, max: 10, allDrives: false, account: 'a@b.com',
    });
    const scopeArgs = ['--parent=p1', '--depth=0', '--max=10', '--all-drives=false'];
    // The elicitation round trip re-enters the handler, so every read runs once per entry.
    const calls = callsTo('drive', 'bulk', 'remove-public').map(([a]) => a);
    expect(calls[0]).toEqual(['drive', 'bulk', 'remove-public', ...scopeArgs, '--dry-run']);
    expect(calls.filter((a) => a.includes('--force'))).toEqual([['drive', 'bulk', 'remove-public', ...scopeArgs, '--force']]);
    expect(calls.at(-1)).toContain('--force');
    expect(callsTo('drive', 'audit', 'sharing')[0]![0]).toEqual(['drive', 'audit', 'sharing', ...scopeArgs, '--public-only']);
    expect(details()).toEqual({
      scope: SCOPE,
      publicPermissions: 2,
      scannedFiles: 40,
      truncated: false,
      permissions: [
        { file: 'Folder/File 1', fileId: 'f1', permissionId: 'anyoneWithLink', role: 'reader' },
        { file: 'Folder/File 3', fileId: 'f3', permissionId: 'anyoneWithLink', role: 'reader' },
      ],
    });
  });

  it('lists inherited public permissions apart, with their source, and never counts them as removed', async () => {
    // gog's delete loop skips inherited permissions: f2 inherits from the scan
    // root p1 (never itself scanned), f4 from folder f1, which IS a removal.
    stubBulk({ audit: AUDIT([
      finding(1),
      finding(2, { inherited: true, permissionDetails: { inheritedFrom: 'p1' } }),
      finding(4, { inherited: true, permissionDetails: { inheritedFrom: 'f1' } }),
      finding(5, { inherited: true }),
    ]) });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_drive_bulk_remove_public', { parent: 'p1' });
    const d = details();
    expect(d.publicPermissions).toBe(1);
    expect(d.permissions).toEqual([{ file: 'Folder/File 1', fileId: 'f1', permissionId: 'anyoneWithLink', role: 'reader' }]);
    expect(d.inheritedNotRemoved).toEqual([
      { file: 'Folder/File 2', fileId: 'f2', permissionId: 'anyoneWithLink', role: 'reader', inheritedFrom: 'p1', sourceRemovedToo: false },
      { file: 'Folder/File 4', fileId: 'f4', permissionId: 'anyoneWithLink', role: 'reader', inheritedFrom: 'f1', sourceRemovedToo: true },
      { file: 'Folder/File 5', fileId: 'f5', permissionId: 'anyoneWithLink', role: 'reader', inheritedFrom: 'unknown', sourceRemovedToo: false },
    ]);
    expect(d.inheritedNote).toMatch(/NOT changed by this call/);
    expect(d.inheritedNotShown).toBeUndefined();
  });

  it('caps the inherited list too', async () => {
    const many = Array.from({ length: 53 }, (_, i) => finding(i + 10, { inherited: true, permissionDetails: { inheritedFrom: 'p1' } }));
    stubBulk({ audit: AUDIT([finding(1), ...many]) });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_drive_bulk_remove_public', {});
    expect(details().inheritedNotRemoved).toHaveLength(50);
    expect(details().inheritedNotShown).toBe(3);
  });

  it.each([
    ['no public permission at all', []],
    ['only inherited ones', [finding(2, { inherited: true, permissionDetails: { inheritedFrom: 'root' } })]],
  ])('returns without asking or removing when the audit finds %s', async (_label, findings) => {
    stubBulk({ audit: AUDIT(findings) });
    const { harness, seen } = await prompted();
    const r = json(await harness.callTool('gog_drive_bulk_remove_public', {}));
    expect(seen).toHaveLength(0);
    expect(r).toMatchObject({ removed: 0, publicPermissions: 0, permissions: [] });
    expect(r.note).toMatch(/nothing to remove/);
    expect(r.inheritedNotRemoved ?? []).toHaveLength(findings.length);
    expect(vi.mocked(lib.runOrDiagnose).mock.calls.some(([a]) => a.includes('--force'))).toBe(false);
  });

  it('scopes to one file with --file', async () => {
    stubBulk();
    const { harness } = await prompted();
    await harness.callTool('gog_drive_bulk_remove_public', { file: 'f9' });
    expect(callsTo('drive', 'bulk', 'remove-public').at(-1)![0]).toEqual(['drive', 'bulk', 'remove-public', '--file=f9', '--force']);
  });

  it('caps the listed permissions and says how many are not shown; names a file by fileName, then id', async () => {
    const many = Array.from({ length: 55 }, (_, i) => finding(i, i === 0 ? { path: undefined } : i === 1 ? { path: undefined, fileName: undefined } : {}));
    stubBulk({ audit: AUDIT(many, { truncated: true }) });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_drive_bulk_remove_public', {});
    const d = details();
    expect(d.permissions).toHaveLength(50);
    expect(d.notShown).toBe(5);
    expect(d.truncated).toBe(true);
    expect(d.permissions[0].file).toBe('File 0');
    expect(d.permissions[1].file).toBe('f1');
  });

  it('degrades to the raw text when gog output is not the JSON it expects', async () => {
    stubBulk({ dry: 'not json', audit: '[]' });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_drive_bulk_remove_public', {});
    expect(details()).toEqual({ scope: 'not json', audit: expect.stringMatching(/^unreadable/), publicPermissions: 0, permissions: [] });
  });

  it.each([['oops', '{}'], ['null', '{"op":"x"}']])('reads audit %s as no findings and dry-run %s as its raw text', async (audit, dry) => {
    stubBulk({ audit, dry });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_drive_bulk_remove_public', {});
    expect(details()).toEqual({ scope: dry, audit: expect.stringMatching(/^unreadable/), publicPermissions: 0, permissions: [] });
  });

  it.each(['drive bulk remove-public', 'drive audit sharing'])('returns a failed read (%s) without asking or removing', async (failing) => {
    stubBulk({ failing });
    const { harness, seen } = await prompted();
    expect((await harness.callTool('gog_drive_bulk_remove_public', {})).isError).toBe(true);
    expect(seen).toHaveLength(0);
    expect(vi.mocked(lib.runOrDiagnose).mock.calls.some(([a]) => a.includes('--force'))).toBe(false);
  });

  it('removes nothing when the user declines', async () => {
    stubBulk();
    const r = json(await (await prompted({ action: 'decline' })).harness.callTool('gog_drive_bulk_remove_public', {}));
    expect(r).toMatchObject({ cancelled: true, action: 'drive.bulk-remove-public' });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls.some(([a]) => a.includes('--force'))).toBe(false);
  });

  it('token fallback: a public permission appearing between the phases is DRAFT_CHANGED', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stubBulk();
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_drive_bulk_remove_public', {}));
    expect(p1.preview.permissions).toHaveLength(1);
    stubBulk({ audit: AUDIT([finding(1), finding(2)]) });
    expect(json(await harness.callTool('gog_drive_bulk_remove_public', { confirmToken: p1.confirmToken })))
      .toMatchObject({ error: 'DRAFT_CHANGED' });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls.some(([a]) => a.includes('--force'))).toBe(false);
  });

  it('token fallback: a file newly inheriting public access between the phases is DRAFT_CHANGED', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stubBulk();
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_drive_bulk_remove_public', {}));
    stubBulk({ audit: AUDIT([finding(1), finding(2, { inherited: true, permissionDetails: { inheritedFrom: 'root' } })]) });
    expect(json(await harness.callTool('gog_drive_bulk_remove_public', { confirmToken: p1.confirmToken })))
      .toMatchObject({ error: 'DRAFT_CHANGED' });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls.some(([a]) => a.includes('--force'))).toBe(false);
  });

  it('token fallback: an unchanged re-read removes', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stubBulk();
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_drive_bulk_remove_public', {}));
    await harness.callTool('gog_drive_bulk_remove_public', { confirmToken: p1.confirmToken });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls.filter(([a]) => a.includes('--force'))).toHaveLength(1);
  });
});

describe('gog_drive_bulk_update_role', () => {
  const ARGS = { from: 'writer' as const, to: 'reader' as const };
  const REQUEST = { ...SCOPE, from: 'writer', to: 'reader', type: '', target: '' };

  it('previews a fresh dry-run of the same command, then runs it with --force LAST', async () => {
    stubBulk({ dry: dryRun('drive.bulk.update-role', REQUEST) });
    const { harness, details } = await prompted();
    await harness.callTool('gog_drive_bulk_update_role', {
      ...ARGS, file: 'f1', parent: 'p1', depth: 1, max: 5, allDrives: false, type: 'anyone', target: 'x.com', account: 'a@b.com',
    });
    const flags = ['--file=f1', '--parent=p1', '--depth=1', '--max=5', '--all-drives=false', '--from=writer', '--to=reader', '--type=anyone', '--target=x.com'];
    const calls = callsTo('drive', 'bulk', 'update-role');
    expect(calls[0]).toEqual([['drive', 'bulk', 'update-role', ...flags, '--dry-run'], { account: 'a@b.com' }]);
    expect(calls.filter(([a]) => a.includes('--force'))).toEqual([[['drive', 'bulk', 'update-role', ...flags, '--force'], { account: 'a@b.com' }]]);
    expect(calls.at(-1)![0].at(-1)).toBe('--force');
    expect(details()).toMatchObject({ change: 'writer → reader', scope: REQUEST });
    expect(details().rewrites).toMatch(/every/);
  });

  it('rejects a role gog does not know, before any call', async () => {
    const { harness, seen } = await prompted();
    const r = await harness.callTool('gog_drive_bulk_update_role', { from: 'owner', to: 'reader' });
    expect(r.isError).toBe(true);
    expect(seen).toHaveLength(0);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it('returns a failed dry-run (gog validates there) without asking', async () => {
    stubBulk({ failing: 'drive bulk update-role' });
    const { harness, seen } = await prompted();
    expect((await harness.callTool('gog_drive_bulk_update_role', ARGS)).isError).toBe(true);
    expect(seen).toHaveLength(0);
    expect(callsTo('drive', 'bulk', 'update-role')).toHaveLength(1);
  });

  it('rewrites nothing when the user declines, or when the client cannot be prompted under refuse', async () => {
    stubBulk();
    const r = json(await (await prompted({ action: 'decline' })).harness.callTool('gog_drive_bulk_update_role', ARGS));
    expect(r).toMatchObject({ cancelled: true, action: 'drive.bulk-update-role' });
    process.env.MCP_CONFIRM_MODE = 'refuse';
    expect(json(await (await unprompted()).callTool('gog_drive_bulk_update_role', ARGS)))
      .toMatchObject({ reason: 'confirmation-unsupported' });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls.some(([a]) => a.includes('--force'))).toBe(false);
  });

  it('token fallback: different roles are DRAFT_CHANGED; the same call rewrites', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stubBulk({ dry: dryRun('drive.bulk.update-role', REQUEST) });
    const harness = await unprompted();
    const p1 = json(await harness.callTool('gog_drive_bulk_update_role', ARGS));
    expect(p1.preview).toMatchObject({ change: 'writer → reader', scope: REQUEST });
    expect(json(await harness.callTool('gog_drive_bulk_update_role', { ...ARGS, to: 'commenter', confirmToken: p1.confirmToken })))
      .toMatchObject({ error: 'DRAFT_CHANGED' });
    await harness.callTool('gog_drive_bulk_update_role', { ...ARGS, confirmToken: p1.confirmToken });
    expect(vi.mocked(lib.runOrDiagnose).mock.calls.filter(([a]) => a.includes('--force'))).toHaveLength(1);
  });
});

describe('gog_drive_upload points at gog_drive_raw for the version', () => {
  it('names the dedicated tool instead of the run hatch', async () => {
    const harness = await createTestHarness(registerExtraDriveTools);
    const tool = (await harness.client.listTools()).tools.find((t) => t.name === 'gog_drive_upload')!;
    expect(tool.description).toContain('gog_drive_raw');
    expect(tool.description).not.toContain('gog_drive_run');
    const ifVersion = (tool.inputSchema.properties as Record<string, { description?: string }>).ifVersion!.description!;
    expect(ifVersion).toContain('gog_drive_raw');
  });
});
