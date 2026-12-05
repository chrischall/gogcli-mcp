import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerExtraAdminTools } from '../../src/tools/admin-extra.js';
import * as lib from '../../../gogcli-mcp/src/lib.js';
import { createTestHarness, type TestHarness } from '@chrischall/mcp-utils/test';
import { rawTextResult } from '@chrischall/mcp-utils';
import { pos } from '../../../gogcli-mcp/src/argv.js';

vi.mock('../../../gogcli-mcp/src/lib.js', async (importOriginal) => {
  const actual = await importOriginal<typeof lib>();
  return { ...actual, runOrDiagnose: vi.fn() };
});

let harness: TestHarness;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}'));
  // The gated tools are exercised prompt-by-prompt in admin-extra-gates.test.ts;
  // here the user accepts, so only the argv shape is under test.
  harness = await createTestHarness(registerExtraAdminTools, {
    elicitation: async () => ({ action: 'accept', content: { confirmed: true } }),
  });
});

/** The argv of the last call whose leading words match. */
const lastCall = (...words: string[]) => vi.mocked(lib.runOrDiagnose).mock.calls
  .filter(([args]) => words.every((w, i) => args[i] === w)).at(-1);

describe('registerExtraAdminTools', () => {
  it('registers the 14 dedicated admin tools', async () => {
    expect((await harness.listTools()).map((t) => t.name).sort()).toEqual([
      'gog_admin_groups_list',
      'gog_admin_groups_members_add',
      'gog_admin_groups_members_list',
      'gog_admin_groups_members_remove',
      'gog_admin_orgunits_create',
      'gog_admin_orgunits_delete',
      'gog_admin_orgunits_get',
      'gog_admin_orgunits_list',
      'gog_admin_orgunits_update',
      'gog_admin_users_create',
      'gog_admin_users_delete',
      'gog_admin_users_get',
      'gog_admin_users_list',
      'gog_admin_users_suspend',
    ]);
  });

  it('annotates reads read-only, orgunits_create non-destructive and every other write destructive', async () => {
    const { tools } = await harness.client.listTools();
    const ann = Object.fromEntries(tools.map((t) => [t.name, t.annotations]));
    for (const read of ['users_list', 'users_get', 'groups_list', 'groups_members_list', 'orgunits_list', 'orgunits_get']) {
      expect(ann[`gog_admin_${read}`]).toEqual({ readOnlyHint: true, openWorldHint: true });
    }
    expect(ann.gog_admin_orgunits_create).toEqual({ destructiveHint: false, openWorldHint: true });
    for (const write of ['users_create', 'users_delete', 'users_suspend', 'groups_members_add', 'groups_members_remove', 'orgunits_update', 'orgunits_delete']) {
      expect(ann[`gog_admin_${write}`]).toEqual({ destructiveHint: true, openWorldHint: true });
    }
  });
});

describe('gog_admin_users_list', () => {
  it('passes the domain and pagination flags', async () => {
    await harness.callTool('gog_admin_users_list', { domain: 'example.com', max: 50, pageToken: 'tok', all: true, account: 'admin@example.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['admin', 'users', 'list', '--domain=example.com', '--max=50', '--page=tok', '--all'],
      { account: 'admin@example.com' },
    );
  });

  it('requires a domain (gog refuses to list without one)', async () => {
    expect((await harness.callTool('gog_admin_users_list', {})).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_admin_users_get', () => {
  it('reads one user, the email as a positional', async () => {
    await harness.callTool('gog_admin_users_get', { userEmail: 'ann@example.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['admin', 'users', 'get', pos('ann@example.com')], { account: undefined });
  });
});

describe('gog_admin_users_create', () => {
  const BASE = { email: 'new@example.com', given: 'New', family: 'Person' };

  it('requires a password change at first sign-in by default and sends no password', async () => {
    await harness.callTool('gog_admin_users_create', BASE);
    expect(lastCall('admin', 'users', 'create')![0]).toEqual([
      'admin', 'users', 'create', pos('new@example.com'), '--given=New', '--family=Person', '--change-password',
    ]);
  });

  it('passes every optional flag', async () => {
    await harness.callTool('gog_admin_users_create', {
      ...BASE, orgUnit: '/Staff', recoveryEmail: 'r@other.com', recoveryPhone: '+15551234567',
      suspended: true, archived: true, changePassword: true, account: 'admin@example.com',
    });
    expect(lastCall('admin', 'users', 'create')).toEqual([[
      'admin', 'users', 'create', pos('new@example.com'), '--given=New', '--family=Person',
      '--org-unit=/Staff', '--recovery-email=r@other.com', '--recovery-phone=+15551234567',
      '--suspended', '--archived', '--change-password',
    ], { account: 'admin@example.com' }]);
  });

  it('omits --change-password when changePassword is false', async () => {
    await harness.callTool('gog_admin_users_create', { ...BASE, changePassword: false, suspended: false, archived: false });
    expect(lastCall('admin', 'users', 'create')![0]).toEqual([
      'admin', 'users', 'create', pos('new@example.com'), '--given=New', '--family=Person',
    ]);
  });

  it('takes no password, hashFunction or admin params', async () => {
    const tool = (await harness.client.listTools()).tools.find((t) => t.name === 'gog_admin_users_create')!;
    const props = Object.keys((tool.inputSchema as { properties: object }).properties);
    expect(props).not.toContain('password');
    expect(props).not.toContain('hashFunction');
    expect(props).not.toContain('admin');
    expect(tool.description).toMatch(/generatedPassword/);
  });

  it('requires given and family names (gog refuses without them)', async () => {
    expect((await harness.callTool('gog_admin_users_create', { email: 'new@example.com' })).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });

  it("returns gog's generatedPassword to the caller verbatim", async () => {
    const out = JSON.stringify({ archived: false, email: 'new@example.com', generatedPassword: 'aB3!xY9#qW<rTy12', id: '1', suspended: false });
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult(out));
    const r = await harness.callTool('gog_admin_users_create', BASE);
    expect(r.content).toEqual([{ type: 'text', text: out }]);
  });

  it('warns, without failing, when redaction has cut into the generated password', async () => {
    const out = JSON.stringify({ email: 'new@example.com', generatedPassword: 'Kq7$[REDACTED]', id: '1' });
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult(out));
    const r = await harness.callTool('gog_admin_users_create', BASE);
    expect(r.isError).toBeFalsy();
    expect(r.content[0]).toEqual({ type: 'text', text: out });
    expect((r.content[1] as { text: string }).text).toMatch(/WARNING.*new@example\.com.*NOT usable.*Reset it.*Admin console/s);
  });

  it('passes a gog error through unchanged', async () => {
    const err = { content: [{ type: 'text' as const, text: 'Error: entity already exists' }], isError: true };
    vi.mocked(lib.runOrDiagnose).mockResolvedValue(err);
    expect(await harness.callTool('gog_admin_users_create', BASE)).toMatchObject(err);
  });
});

describe('gog_admin_users_delete', () => {
  it('reads the user, then deletes with --force last', async () => {
    await harness.callTool('gog_admin_users_delete', { userEmail: 'ann@example.com', account: 'admin@example.com' });
    expect(lastCall('admin', 'users', 'get')).toEqual([['admin', 'users', 'get', pos('ann@example.com')], { account: 'admin@example.com' }]);
    expect(lastCall('admin', 'users', 'delete')).toEqual([
      ['admin', 'users', 'delete', pos('ann@example.com'), '--force'], { account: 'admin@example.com' },
    ]);
  });
});

describe('gog_admin_users_suspend', () => {
  it('reads the user, then suspends with --force last', async () => {
    await harness.callTool('gog_admin_users_suspend', { userEmail: 'ann@example.com' });
    expect(lastCall('admin', 'users', 'get')![0]).toEqual(['admin', 'users', 'get', pos('ann@example.com')]);
    expect(lastCall('admin', 'users', 'suspend')![0]).toEqual(['admin', 'users', 'suspend', pos('ann@example.com'), '--force']);
  });
});

describe('gog_admin_groups_list', () => {
  it('passes the domain and pagination flags', async () => {
    await harness.callTool('gog_admin_groups_list', { domain: 'example.com', max: 10, page: 'p2' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['admin', 'groups', 'list', '--domain=example.com', '--max=10', '--page=p2'], { account: undefined },
    );
  });

  it('requires a domain (gog refuses to list without one)', async () => {
    expect((await harness.callTool('gog_admin_groups_list', {})).isError).toBe(true);
  });
});

describe('gog_admin_groups_members_list', () => {
  it('lists a group by positional email, with pagination', async () => {
    await harness.callTool('gog_admin_groups_members_list', { groupEmail: 'eng@example.com', all: true });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['admin', 'groups', 'members', 'list', pos('eng@example.com'), '--all'], { account: undefined },
    );
  });
});

describe('gog_admin_groups_members_add', () => {
  it('adds with gog\'s default role when none is given', async () => {
    await harness.callTool('gog_admin_groups_members_add', { groupEmail: 'eng@example.com', memberEmail: 'ann@example.com' });
    expect(lastCall('admin', 'groups', 'members', 'add')![0]).toEqual(
      ['admin', 'groups', 'members', 'add', pos('eng@example.com'), pos('ann@example.com')]);
  });

  it('passes --role', async () => {
    await harness.callTool('gog_admin_groups_members_add', { groupEmail: 'eng@example.com', memberEmail: 'ann@example.com', role: 'MANAGER' });
    expect(lastCall('admin', 'groups', 'members', 'add')![0]).toEqual(
      ['admin', 'groups', 'members', 'add', pos('eng@example.com'), pos('ann@example.com'), '--role=MANAGER']);
  });

  it('rejects a role outside MEMBER/MANAGER/OWNER', async () => {
    expect((await harness.callTool('gog_admin_groups_members_add', { groupEmail: 'g@x.com', memberEmail: 'm@x.com', role: 'ADMIN' })).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});

describe('gog_admin_groups_members_remove', () => {
  it('removes with --force last', async () => {
    await harness.callTool('gog_admin_groups_members_remove', { groupEmail: 'eng@example.com', memberEmail: 'ann@example.com' });
    expect(lastCall('admin', 'groups', 'members', 'remove')![0]).toEqual(
      ['admin', 'groups', 'members', 'remove', pos('eng@example.com'), pos('ann@example.com'), '--force']);
  });
});

describe('gog_admin_orgunits_list', () => {
  it('lists with gog defaults when nothing is given', async () => {
    await harness.callTool('gog_admin_orgunits_list', {});
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['admin', 'orgunits', 'list'], { account: undefined });
  });

  it('passes --parent and --type', async () => {
    await harness.callTool('gog_admin_orgunits_list', { parent: '/Staff', type: 'all' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['admin', 'orgunits', 'list', '--parent=/Staff', '--type=all'], { account: undefined });
  });

  it('rejects an unknown type', async () => {
    expect((await harness.callTool('gog_admin_orgunits_list', { type: 'everything' })).isError).toBe(true);
  });
});

describe('gog_admin_orgunits_get', () => {
  it('reads one org unit by positional path', async () => {
    await harness.callTool('gog_admin_orgunits_get', { path: '/Staff/Eng' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['admin', 'orgunits', 'get', pos('/Staff/Eng')], { account: undefined });
  });
});

describe('gog_admin_orgunits_create', () => {
  it('creates by positional name', async () => {
    await harness.callTool('gog_admin_orgunits_create', { name: 'Eng' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['admin', 'orgunits', 'create', pos('Eng')], { account: undefined });
  });

  it('passes --parent and --description', async () => {
    await harness.callTool('gog_admin_orgunits_create', { name: 'Eng', parent: '/Staff', description: 'Engineers' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['admin', 'orgunits', 'create', pos('Eng'), '--parent=/Staff', '--description=Engineers'], { account: undefined },
    );
  });
});

describe('gog_admin_orgunits_update', () => {
  it('sends only the fields given', async () => {
    await harness.callTool('gog_admin_orgunits_update', { path: '/Staff/Eng', name: 'Engineering' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['admin', 'orgunits', 'update', pos('/Staff/Eng'), '--name=Engineering'], { account: undefined },
    );
    await harness.callTool('gog_admin_orgunits_update', { path: '/Staff/Eng', parent: '/Ops' });
    expect(lib.runOrDiagnose).toHaveBeenLastCalledWith(
      ['admin', 'orgunits', 'update', pos('/Staff/Eng'), '--parent=/Ops'], { account: undefined },
    );
  });

  it('passes every field, an empty description clearing it', async () => {
    await harness.callTool('gog_admin_orgunits_update', { path: '/Staff/Eng', name: 'R&D', description: '', parent: '/' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(
      ['admin', 'orgunits', 'update', pos('/Staff/Eng'), '--name=R&D', '--description=', '--parent=/'], { account: undefined },
    );
  });
});

describe('gog_admin_orgunits_delete', () => {
  it('deletes with --force last and asks nothing', async () => {
    await harness.callTool('gog_admin_orgunits_delete', { path: '/Staff/Old' });
    expect(lib.runOrDiagnose).toHaveBeenCalledTimes(1);
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['admin', 'orgunits', 'delete', pos('/Staff/Old'), '--force'], { account: undefined });
  });
});
