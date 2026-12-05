import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import * as runner from '../../src/runner.js';
import { registerFormsTools, vetFormsRun } from '../../src/tools/forms.js';
import { registerKeepTools, vetKeepRun } from '../../src/tools/keep.js';
import { registerPhotosTools, vetPhotosRun } from '../../src/tools/photos.js';
import { registerYoutubeTools, vetYoutubeRun } from '../../src/tools/youtube.js';
import { registerAdminTools, vetAdminRun } from '../../src/tools/admin.js';
import { vetCalendarRun } from '../../src/tools/calendar.js';
import { refusedApiCall } from '../../src/tools/api.js';

vi.mock('../../src/runner.js');

// ============================================================================
// The escape hatches of the services added for "wrap every gog command" must
// not be a way around the dispatch rail (#400): every action a dedicated tool
// asks the user about is refused by gog_<service>_run and gog_api_call, under
// every alias gog 0.48.2 accepts for it (`gog schema --json`).
// ============================================================================

beforeEach(() => vi.clearAllMocks());

describe('vetFormsRun', () => {
  it.each([
    [['f1']],
    [['f1', '--accepting-responses=false']],
    [['f1', '--unpublish=false']],
    // kong reads 0/no as false, and the LAST occurrence of a repeated flag wins.
    [['f1', '--unpublish=0']],
    [['f1', '--unpublish=no']],
    [['f1', '--unpublish=NO']],
    [['f1', '--unpublish=']],
    [['f1', '--unpublish=maybe']],
    [['f1', '--unpublish', '--unpublish=false']],
    [['f1', '--unpublish=true', '--unpublish=0']],
  ])('refuses publish %j (it publishes the form to respondents)', (args) => {
    const refusal = vetFormsRun('publish', args);
    expect(refusal).toMatch(/not available through gog_forms_run/);
    expect(refusal).toMatch(/gog_forms_publish.*asks the user/);
  });

  it.each([
    [['f1', '--unpublish']],
    [['f1', '--unpublish=true']],
    [['--unpublish', 'true', 'f1']],
    [['f1', '--unpublish=1']],
    [['f1', '--unpublish=YES']],
    [['f1', '--unpublish=false', '--unpublish']],
    [['f1', '--unpublish=no', '--unpublish=true']],
  ])('allows unpublishing %j', (args) => {
    expect(vetFormsRun('Publish', args)).toBeUndefined();
  });

  it.each([
    ['watch', ['create', 'f1', '--topic=projects/p/topics/t']],
    ['watches', ['add', 'f1']],
    ['WATCH', ['NEW', 'f1']],
  ])('refuses %s %j (sends form events to a Pub/Sub topic)', (sub, args) => {
    expect(vetFormsRun(sub, args)).toMatch(/gog_forms_watch_create.*asks the user/);
  });

  it.each([
    ['watch', ['list', 'f1']],
    ['watch', ['delete', 'f1', 'w1']],
    ['watches', ['renew', 'f1', 'w1']],
    ['get', ['f1']],
    ['responses', ['list', 'f1']],
    ['questions', ['add', 'f1', '--title=Q']],
  ])('allows %s %j', (sub, args) => {
    expect(vetFormsRun(sub, args)).toBeUndefined();
  });
});

describe('vetKeepRun', () => {
  it.each(['delete', 'DELETE'])('refuses %s (permanent)', (sub) => {
    expect(vetKeepRun(sub, ['notes/1'])).toMatch(/gog_keep_delete.*asks the user/);
  });

  it.each(['list', 'get', 'search', 'create', 'attachment'])('allows %s', (sub) => {
    expect(vetKeepRun(sub, [])).toBeUndefined();
  });
});

describe('vetPhotosRun', () => {
  it.each([
    [['create', '--open']],
    [['create', '--open=true']],
    [['start', '--open', 'true']],
  ])('refuses picker %j (opens a browser on the gog host)', (args) => {
    const refusal = vetPhotosRun('picker', args);
    expect(refusal).toMatch(/not available through gog_photos_run/);
    expect(refusal).toMatch(/opens a browser on the gog host/);
  });

  it.each([
    [['create']],
    [['create', '--open=false']],
    [['list', 's1']],
  ])('allows picker %j', (args) => {
    expect(vetPhotosRun('Picker', args)).toBeUndefined();
  });

  it.each([
    ['download', ['m1', '--out=-']],
    ['dl', ['m1', '--out', '-']],
    ['picker', ['download', 's1', '--out=-']],
    ['download', ['m1', '--out=/tmp/x.jpg', '--out=-']],
  ])('refuses %s %j (binary on stdout would corrupt the JSON channel)', (sub, args) => {
    expect(vetPhotosRun(sub, args)).toMatch(/--out=-.*not available through gog_photos_run/);
  });

  it.each([
    ['download', ['m1', '--out=/tmp/x.jpg']],
    ['list', []],
    ['search', ['--from=2026-01-01']],
    ['albums', ['list']],
  ])('allows %s %j', (sub, args) => {
    expect(vetPhotosRun(sub, args)).toBeUndefined();
  });
});

describe('vetYoutubeRun', () => {
  it.each([
    ['playlists', ['delete', 'PL1']],
    ['playlist', ['del', 'PL1']],
    ['PLAYLISTS', ['DELETE', 'PL1']],
  ])('refuses %s %j (permanent)', (sub, args) => {
    expect(vetYoutubeRun(sub, args)).toMatch(/gog_youtube_playlists_delete.*asks the user/);
  });

  it.each([
    ['playlists', ['create', '--title=T', '--privacy=public']],
    ['playlist', ['create', '--title=T', '--privacy', 'unlisted']],
    ['playlists', ['create', '--privacy=PUBLIC']],
    // gog takes the LAST of a repeated flag; any published occurrence refuses.
    ['playlists', ['create', '--title=t', '--privacy=private', '--privacy=public']],
    ['playlists', ['create', '--privacy', 'private', '--privacy', 'unlisted']],
    ['playlists', ['create', '--privacy=public', '--privacy=private']],
  ])('refuses %s %j (publishes)', (sub, args) => {
    expect(vetYoutubeRun(sub, args)).toMatch(/gog_youtube_playlists_create.*asks the user/);
  });

  it.each([
    ['playlists', ['create', '--title=T']],
    ['playlists', ['create', '--title=T', '--privacy=private']],
    ['playlists', ['create', '--privacy', 'private']],
    ['playlists', ['create', '--title=T', '--privacy']],
    ['playlists', ['list', '--mine']],
    ['playlists', ['items', 'list', '--playlist-id=PL1']],
    ['search', ['list', 'cats']],
    ['videos', ['list', '--id=v1']],
    ['channels', ['delete']],
  ])('allows %s %j', (sub, args) => {
    expect(vetYoutubeRun(sub, args)).toBeUndefined();
  });
});

describe('vetAdminRun', () => {
  it.each([
    ['users', ['create', 'a@x.com'], /gog_admin_users_create/],
    ['users', ['add', 'a@x.com'], /gog_admin_users_create/],
    ['Users', ['NEW', 'a@x.com'], /gog_admin_users_create/],
    ['users', ['delete', 'a@x.com'], /gog_admin_users_delete/],
    ['users', ['del', 'a@x.com'], /gog_admin_users_delete/],
    ['users', ['remove', 'a@x.com'], /gog_admin_users_delete/],
    ['users', ['rm', 'a@x.com'], /gog_admin_users_delete/],
    ['users', ['suspend', 'a@x.com'], /gog_admin_users_suspend/],
    ['groups', ['members', 'add', 'g@x.com', 'a@x.com'], /gog_admin_groups_members_add/],
    ['groups', ['members', 'invite', 'g@x.com', 'a@x.com'], /gog_admin_groups_members_add/],
    ['groups', ['members', 'remove', 'g@x.com', 'a@x.com'], /gog_admin_groups_members_remove/],
    ['groups', ['members', 'rm', 'g@x.com', 'a@x.com'], /gog_admin_groups_members_remove/],
    ['groups', ['members', 'del', 'g@x.com', 'a@x.com'], /gog_admin_groups_members_remove/],
    ['GROUPS', ['MEMBERS', 'DELETE', 'g@x.com', 'a@x.com'], /gog_admin_groups_members_remove/],
  ])('refuses %s %j', (sub, args, tool) => {
    const refusal = vetAdminRun(sub, args);
    expect(refusal).toMatch(/not available through gog_admin_run/);
    expect(refusal).toMatch(tool);
    expect(refusal).toMatch(/asks the user to confirm/);
  });

  it.each([
    ['users', ['list']],
    ['users', ['get', 'a@x.com']],
    ['groups', ['list']],
    ['groups', ['members', 'list', 'g@x.com']],
    ['groups', ['delete', 'g@x.com']],
    ['orgunits', ['create', 'Eng']],
    ['ou', ['delete', '/Eng']],
    ['org-units', ['list']],
  ])('allows %s %j', (sub, args) => {
    expect(vetAdminRun(sub, args)).toBeUndefined();
  });
});

describe('vetCalendarRun focus-time', () => {
  it.each([
    ['focus-time', ['--from=2026-10-01T09:00:00Z', '--to=2026-10-01T10:00:00Z']],
    ['focus', ['--auto-decline=all']],
    ['Focus-Time', ['--auto-decline', 'new']],
    // gog takes the LAST of a repeated --auto-decline.
    ['focus-time', ['--auto-decline=none', '--auto-decline=all']],
    ['focus', ['--auto-decline', 'none', '--auto-decline', 'new']],
  ])('refuses %s %j, naming gog_calendar_focus_time', (sub, args) => {
    const refusal = vetCalendarRun(sub, args);
    expect(refusal).toMatch(/not available through gog_calendar_run/);
    expect(refusal).toMatch(/gog_calendar_focus_time, which asks the user to confirm/);
  });

  it('still allows a block that declines nobody', () => {
    expect(vetCalendarRun('focus-time', ['--auto-decline=none'])).toBeUndefined();
    expect(vetCalendarRun('focus', ['--auto-decline', 'NONE'])).toBeUndefined();
    expect(vetCalendarRun('focus-time', ['--auto-decline=all', '--auto-decline=none'])).toBeUndefined();
  });
});

describe('the new vets are wired into the run tools', () => {
  it.each([
    [registerFormsTools, 'gog_forms_run', { subcommand: 'publish', args: ['f1'] }],
    [registerFormsTools, 'gog_forms_run', { subcommand: 'watch', args: ['create', 'f1', '--topic=t'] }],
    [registerKeepTools, 'gog_keep_run', { subcommand: 'delete', args: ['notes/1'] }],
    [registerYoutubeTools, 'gog_youtube_run', { subcommand: 'playlists', args: ['delete', 'PL1'] }],
    [registerAdminTools, 'gog_admin_run', { subcommand: 'users', args: ['suspend', 'a@x.com'] }],
  ] as const)('%#: %s refuses without spawning gog', async (register, tool, args) => {
    const harness = await createTestHarness(register);
    const result = await harness.callTool(tool, args);
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/asks the user to confirm/);
    expect(runner.run).not.toHaveBeenCalled();
  });

  it('gog_photos_run refuses picker --open without spawning gog', async () => {
    const harness = await createTestHarness(registerPhotosTools);
    const result = await harness.callTool('gog_photos_run', { subcommand: 'picker', args: ['create', '--open'] });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/opens a browser/);
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe('refusedApiCall — methods the new dedicated tools gate', () => {
  it.each([
    ['forms', 'forms.setPublishSettings', 'gog_forms_publish'],
    ['forms', 'forms.forms.setPublishSettings', 'gog_forms_publish'],
    ['forms', 'forms.watches.create', 'gog_forms_watch_create'],
    ['youtube', 'playlists.delete', 'gog_youtube_playlists_delete'],
    ['youtube', 'youtube.playlists.insert', 'gog_youtube_playlists_create'],
    ['keep', 'notes.delete', 'gog_keep_delete'],
    ['admin', 'users.insert', 'gog_admin_users_create'],
    ['admin', 'directory.users.delete', 'gog_admin_users_delete'],
    ['admin', 'users.update', 'gog_admin_users_suspend'],
    ['admin', 'users.patch', 'gog_admin_users_suspend'],
    ['Admin', ' members.insert ', 'gog_admin_groups_members_add'],
    ['admin', 'members.delete', 'gog_admin_groups_members_remove'],
  ])('refuses %s %s, naming %s', (api, method, tool) => {
    const refusal = refusedApiCall(api, method);
    expect(refusal).toMatch(/is not available through gog_api_call/);
    expect(refusal).toContain(tool);
  });

  it.each([
    ['forms', 'forms.get'],
    ['forms', 'forms.watches.list'],
    ['youtube', 'playlists.list'],
    ['youtube', 'playlistItems.delete'],
    ['youtube', 'playlists.update'],
    ['keep', 'notes.list'],
    ['admin', 'users.list'],
    ['admin', 'users.aliases.insert'],
    ['admin', 'users.photos.update'],
    ['admin', 'members.list'],
  ])('leaves %s %s to the generic write gate', (api, method) => {
    expect(refusedApiCall(api, method)).toBeUndefined();
  });
});
