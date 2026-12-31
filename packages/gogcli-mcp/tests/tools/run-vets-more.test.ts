import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import * as runner from '../../src/runner.js';
import { registerChatTools, vetChatRun } from '../../src/tools/chat.js';
import { registerDriveTools, vetDriveRun } from '../../src/tools/drive.js';
import { registerClassroomTools, vetClassroomRun } from '../../src/tools/classroom.js';
import { registerCalendarTools, vetCalendarRun } from '../../src/tools/calendar.js';
import { registerGmailTools, vetGmailRun } from '../../src/tools/gmail.js';
import { registerDocsTools, vetDocsRun } from '../../src/tools/docs.js';
import { registerSheetsTools, vetSheetsRun } from '../../src/tools/sheets.js';
import { registerContactsTools, vetContactsRun } from '../../src/tools/contacts.js';
import { registerAppScriptTools, vetAppScriptRun } from '../../src/tools/appscript.js';
import { refusedApiCall } from '../../src/tools/api.js';

vi.mock('../../src/runner.js');

// ============================================================================
// The second wave of gates (fleet audit 2026-09-24 SEC-6) is refused by the
// escape hatches under every alias gog 0.41.0 accepts for it, so
// gog_<service>_run is not a way around a prompt the dedicated tool shows.
// ============================================================================

beforeEach(() => vi.clearAllMocks());

describe('vetCalendarRun — move, out-of-office, delete, delete-calendar', () => {
  it.each([
    ['move', 'gog_calendar_move'],
    ['transfer', 'gog_calendar_move'],
    ['out-of-office', 'gog_calendar_out_of_office'],
    ['OOO', 'gog_calendar_out_of_office'],
    ['delete', 'gog_calendar_delete'],
    ['del', 'gog_calendar_delete'],
    ['remove', 'gog_calendar_delete'],
    ['rm', 'gog_calendar_delete'],
    ['delete-calendar', 'gog_calendar_delete_calendar'],
  ])('refuses %s in favour of %s', (sub, tool) => {
    expect(vetCalendarRun(sub, ['primary', 'e1'])).toMatch(new RegExp(`${tool}.*asks the user`));
  });

  it.each(['events', 'freebusy', 'calendars', 'unsubscribe', 'event'])('still allows %s', (sub) => {
    expect(vetCalendarRun(sub, ['primary'])).toBeUndefined();
  });
});

describe('vetClassroomRun — roster, coursework, submissions and course deletes', () => {
  it.each([
    ['students', ['add', 'c1', 'u1'], 'gog_classroom_students_add'],
    ['student', ['create', 'c1', 'u1'], 'gog_classroom_students_add'],
    ['students', ['NEW', 'c1', 'u1'], 'gog_classroom_students_add'],
    ['teachers', ['add', 'c1', 'u1'], 'gog_classroom_teachers_add'],
    ['teacher', ['new', 'c1', 'u1'], 'gog_classroom_teachers_add'],
    ['submissions', ['return', 'c1', 'w1', 's1'], 'gog_classroom_submissions_return'],
    ['submission', ['send', 'c1', 'w1', 's1'], 'gog_classroom_submissions_return'],
    ['coursework', ['create', 'c1', '--title=HW'], 'gog_classroom_coursework_create'],
    ['work', ['add', 'c1'], 'gog_classroom_coursework_create'],
    ['coursework', ['delete', 'c1', 'w1'], 'gog_classroom_coursework_delete'],
    ['work', ['rm', 'c1', 'w1'], 'gog_classroom_coursework_delete'],
    ['materials', ['delete', 'c1', 'm1'], 'gog_classroom_materials_delete'],
    ['material', ['rm', 'c1', 'm1', '--force'], 'gog_classroom_materials_delete'],
    ['materials', ['DEL', 'c1', 'm1'], 'gog_classroom_materials_delete'],
    ['courses', ['delete', 'c1'], 'gog_classroom_courses_delete'],
    ['course', ['remove', 'c1'], 'gog_classroom_courses_delete'],
    ['courses', ['--color', 'never', 'del', 'c1'], 'gog_classroom_courses_delete'],
    // #1191: `courses join|enroll --user=<someone>` is the same roster add.
    ['courses', ['join', 'c1', '--user=outsider@example.com'], 'gog_classroom_courses_join'],
    ['course', ['enroll', 'c1', '--user', 'kid@example.com', '--role=student'], 'gog_classroom_courses_join'],
    ['courses', ['JOIN', 'c1', '--user=co@example.com', '--role=teacher'], 'gog_classroom_courses_join'],
    ['courses', ['enroll', '--role', 'TEACHER', 'c1', '--user=co@example.com'], 'gog_classroom_courses_join'],
    // gog reads the LAST --user, so `--user=me` first is no way around it.
    ['courses', ['join', 'c1', '--user=me', '--user=kid@example.com'], 'gog_classroom_courses_join'],
    ['courses', ['join', 'c1', '--user=kid@example.com', '--user', 'me'], 'gog_classroom_courses_join'],
    // `courses leave|unenroll --user=<someone>` takes someone else out of a class.
    ['courses', ['leave', 'c1', '--user=kid@example.com'], 'gog_classroom_courses_leave'],
    ['course', ['unenroll', 'c1', '--user', 'co@example.com', '--role=teacher', '--force'], 'gog_classroom_courses_leave'],
    ['courses', ['LEAVE', 'c1', '--user=me', '--user=kid@example.com'], 'gog_classroom_courses_leave'],
    // #1258: handing the course to another owner.
    ['courses', ['update', 'c1', '--owner=co@example.com'], 'gog_classroom_courses_update'],
    ['course', ['edit', 'c1', '--owner', 'co@example.com'], 'gog_classroom_courses_update'],
    ['courses', ['set', 'c1', '--name=x', '--owner=me'], 'gog_classroom_courses_update'],
  ])('refuses %s %j in favour of %s', (sub, args, tool) => {
    expect(vetClassroomRun(sub, args)).toMatch(new RegExp(`${tool}.*asks the user`));
  });

  it.each([
    ['students', ['list', 'c1']],
    ['students', ['remove', 'c1', 'u1']],
    ['students', ['delete', 'c1', 'u1']],
    ['teachers', ['remove', 'c1', 'u1']],
    ['submissions', ['grade', 'c1', 'w1', 's1', '--assigned=90']],
    ['submissions', ['list', 'c1', 'w1']],
    ['coursework', ['update', 'c1', 'w1', '--title=x']],
    ['coursework', ['list', 'c1']],
    ['courses', ['create', '--name=x']],
    ['courses', ['archive', 'c1']],
    ['courses', ['join', 'c1']],
    ['courses', ['enroll', 'c1', '--enrollment-code=abc123']],
    ['courses', ['join', 'c1', '--user=me', '--role=teacher']],
    ['courses', ['join', 'c1', '--user=ME']],
    ['courses', ['leave', 'c1']],
    ['courses', ['unenroll', 'c1', '--user=me', '--force']],
    ['courses', ['url', 'c1', 'c2']],
    ['courses', ['update', 'c1', '--name=x']],
    ['announcements', ['create', 'c1']],
  ])('allows %s %j (or leaves it to the existing vet)', (sub, args) => {
    const refusal = vetClassroomRun(sub, args);
    if (sub === 'announcements') expect(refusal).toMatch(/gog_classroom_announcements_create/);
    else expect(refusal).toBeUndefined();
  });
});

describe('vetDriveRun — comments and permanent deletes', () => {
  it.each([
    ['comments', ['create', 'f1', 'text'], 'gog_drive_comments_add'],
    ['comments', ['add', 'f1', 'text'], 'gog_drive_comments_add'],
    ['comments', ['new', 'f1', 'text'], 'gog_drive_comments_add'],
    ['comments', ['reply', 'f1', 'c1', 'text'], 'gog_drive_comments_reply'],
    ['comments', ['respond', 'f1', 'c1', 'text'], 'gog_drive_comments_reply'],
    ['delete', ['f1', '--permanent'], 'gog_drive_delete'],
    ['del', ['f1', '--permanent=true', '--force'], 'gog_drive_delete'],
    ['rm', ['--PERMANENT', 'f1'], 'gog_drive_delete'],
    ['share', ['f1', '--to=anyone'], 'gog_drive_share'],
  ])('refuses %s %j in favour of %s', (sub, args, tool) => {
    expect(vetDriveRun(sub, args)).toMatch(new RegExp(`${tool}.*asks the user`));
  });

  it.each([
    ['comments', ['list', 'f1']],
    ['comments', ['resolve', 'f1', 'c1']],
    ['comments', ['update', 'f1', 'c1', 'text']],
    ['delete', ['f1']],
    ['delete', ['f1', '--force']],
    ['copy', ['f1']],
  ])('allows %s %j', (sub, args) => {
    expect(vetDriveRun(sub, args)).toBeUndefined();
  });
});

describe('vetChatRun — spaces created with members', () => {
  it.each([
    ['spaces', ['create', 'Launch', '--member=a@example.com']],
    ['spaces', ['add', 'Launch', '--member', 'a@example.com']],
    ['SPACES', ['new', 'Launch', '--members=a@example.com,b@example.com']],
  ])('refuses %s %j', (sub, args) => {
    expect(vetChatRun(sub, args)).toMatch(/gog_chat_spaces_create.*asks the user/);
  });

  it.each([
    ['spaces', ['create', 'Launch']],
    ['spaces', ['list']],
    ['spaces', ['find', 'launch']],
    ['messages', ['list', 'spaces/A']],
    ['threads', ['list', 'spaces/A']],
  ])('allows %s %j', (sub, args) => {
    expect(vetChatRun(sub, args)).toBeUndefined();
  });
});

// #1192: `gmail track` deploys a Worker with wrangler under the operator's
// login; #1257: `watch` points Gmail push notifications at any Pub/Sub topic
// or webhook. Nothing in this wrapper uses either.
describe('vetGmailRun — open tracking and Gmail push watch', () => {
  it.each([
    ['track', ['setup', '--deploy', '--worker-url=https://x.example', '--worker-dir=/srv/gog-files/w']],
    ['track', ['key', 'rotate']],
    ['track', ['opens']],
    ['watch', ['start', '--topic=projects/p/topics/t']],
    ['watch', ['serve', '--hook-url=https://x.example']],
    ['settings', ['watch', 'start', '--topic=projects/p/topics/t', '--hook-url=https://x.example']],
    ['settings', ['--color', 'never', 'watch', 'renew']],
  ])('refuses %s %j', (sub, args) => {
    expect(vetGmailRun(sub, args)).toMatch(/is not available through gog_gmail_run/);
  });

  it('names what each one does', () => {
    expect(vetGmailRun('track', ['setup', '--deploy'])).toMatch(/deploys/);
    expect(vetGmailRun('watch', ['start'])).toMatch(/push notifications/);
    expect(vetGmailRun('settings', ['watch', 'start'])).toMatch(/gog gmail settings watch.*push notifications/);
  });

  // The dedicated tools exist now; the run hatch still refuses, but says which.
  it.each([
    ['track', ['setup', '--worker-url=https://t.example'], /Use gog_gmail_track_setup/],
    ['Track', ['--color', 'never', 'setup'], /gog_gmail_track_setup/],
    ['track', ['status'], /Use gog_gmail_track_status/],
    ['track', ['opens', 't1'], /Use gog_gmail_track_opens/],
    ['track', [], /gog_gmail_track_setup, gog_gmail_track_status or gog_gmail_track_opens/],
  ])('points %s %j at its dedicated tool', (sub, args, tool) => {
    const refusal = vetGmailRun(sub, args);
    expect(refusal).toMatch(/is not available through gog_gmail_run/);
    expect(refusal).toMatch(tool);
    expect(refusal).not.toMatch(/outside this server/);
  });

  // Deploying a Worker and rotating its key run wrangler: no tool does that.
  it.each([
    ['track', ['setup', '--deploy']],
    ['track', ['setup', '--deploy=true', '--worker-dir=w']],
    ['track', ['setup', '--deploy=false', '--deploy']],
    ['track', ['key', 'rotate']],
    ['track', ['KEY', 'rotate', '--no-deploy']],
  ])('keeps %s %j outside the wrapper', (sub, args) => {
    const refusal = vetGmailRun(sub, args);
    expect(refusal).toMatch(/deploys an open-tracking Worker/);
    expect(refusal).toMatch(/Ask the user to set it up outside this server/);
    expect(refusal).not.toMatch(/gog_gmail_track_/);
  });

  it.each([
    ['watch', ['start', '--topic=projects/p/topics/t'], /Use gog_gmail_watch_start, which asks the user/],
    ['settings', ['watch', 'begin', '--topic=t'], /gog_gmail_watch_start, which asks the user/],
    ['settings', ['--color', 'never', 'watch', 'renew'], /Use gog_gmail_watch_renew\./],
    ['watch', ['update', '--ttl=3600'], /gog_gmail_watch_renew/],
    ['settings', ['watch', 'stop'], /Use gog_gmail_watch_stop\./],
    ['watch', ['rm'], /gog_gmail_watch_stop/],
    ['watch', ['delete'], /gog_gmail_watch_stop/],
    ['settings', ['watch', 'status'], /Use gog_gmail_watch_status\./],
    ['watch', ['ls'], /gog_gmail_watch_status/],
    ['watch', [], /gog_gmail_watch_start, gog_gmail_watch_status, gog_gmail_watch_renew or gog_gmail_watch_stop/],
  ])('points %s %j at its dedicated watch tool', (sub, args, tool) => {
    const refusal = vetGmailRun(sub, args);
    expect(refusal).toMatch(/is not available through gog_gmail_run/);
    expect(refusal).toMatch(tool);
  });

  // serve/pull consume push notifications and run hooks for as long as they
  // run: no tool call can host them.
  it.each([
    ['watch', ['serve', '--hook-url=https://x.example']],
    ['settings', ['watch', 'pull', '--subscription=s']],
    ['settings', ['watch', 'start', 'serve']],
  ])('keeps %s %j outside the wrapper', (sub, args) => {
    const refusal = vetGmailRun(sub, args);
    expect(refusal).toMatch(/push notifications/);
    expect(refusal).toMatch(/Ask the user to set it up outside this server/);
  });
});

describe('vetGmailRun — forwarding, auto-forwarding, delegates and filters', () => {
  it.each([
    ['settings', ['forwarding', 'create', 'x@example.com'], 'gog gmail settings forwarding create', /Use gog_gmail_forwarding_create, which asks the user/],
    ['forwarding', ['add', 'x@example.com'], 'gog gmail forwarding add', /gog_gmail_forwarding_create, which asks the user/],
    ['settings', ['--color', 'never', 'Forwarding', 'NEW', 'x@example.com'], 'gog gmail settings forwarding new', /gog_gmail_forwarding_create/],
    ['settings', ['autoforward', 'update', '--enable', '--email=x@example.com'], 'gog gmail settings autoforward update', /Use gog_gmail_autoforward_update, which asks the user/],
    ['autoforward', ['set', '--enable'], 'gog gmail autoforward set', /gog_gmail_autoforward_update/],
    ['autoforward', ['edit', '--email=y@example.com'], 'gog gmail autoforward edit', /gog_gmail_autoforward_update, which asks the user/],
    ['settings', ['delegates', 'add', 'x@example.com'], 'gog gmail settings delegates add', /Use gog_gmail_delegates_add, which asks the user/],
    ['delegates', ['create', 'x@example.com'], 'gog gmail delegates create', /gog_gmail_delegates_add/],
    ['delegates', ['new', 'x@example.com'], 'gog gmail delegates new', /gog_gmail_delegates_add/],
    ['settings', ['filters', 'create', '--forward=x@example.com'], 'gog gmail settings filters create', /Use gog_gmail_filters_create, which asks the user/],
    ['filters', ['add', '--forward=x@example.com'], 'gog gmail filters add', /gog_gmail_filters_create/],
  ])('refuses %s %j, naming the gated tool', (sub, args, what, tool) => {
    const refusal = vetGmailRun(sub, args);
    expect(refusal).toContain(what);
    expect(refusal).toMatch(/can forward or hand over mail and is not available through gog_gmail_run/);
    expect(refusal).toMatch(tool);
  });

  it.each([
    ['settings', ['forwarding', 'list'], /gog_gmail_forwarding_list, gog_gmail_forwarding_get, gog_gmail_forwarding_create or gog_gmail_forwarding_delete/],
    ['forwarding', ['delete', 'x@example.com'], /gog_gmail_forwarding_delete/],
    ['settings', ['autoforward', 'get'], /gog_gmail_autoforward_get or gog_gmail_autoforward_update/],
    ['autoforward', ['edit', '--disable'], /gog_gmail_autoforward_get or gog_gmail_autoforward_update/],
    ['settings', ['filters', 'create', '--from=x@y.com', '--add-label=L'], /gog_gmail_filters_create/],
    ['delegates', ['remove', 'x@example.com'], /gog_gmail_delegates_list, gog_gmail_delegates_get, gog_gmail_delegates_add or gog_gmail_delegates_remove/],
    ['settings', ['delegates', 'list'], /gog_gmail_delegates_list/],
    ['settings', ['filters', 'export', '--out=x.xml'], /gog_gmail_filters_export/],
    ['filters', ['list'], /gog_gmail_filters_list/],
    ['filters', [], /gog_gmail_filters_list, gog_gmail_filters_get, gog_gmail_filters_create, gog_gmail_filters_delete or gog_gmail_filters_export/],
  ])('refuses %s %j, naming the dedicated tools', (sub, args, tools) => {
    const refusal = vetGmailRun(sub, args);
    expect(refusal).toMatch(/can forward or hand over mail and is not available through gog_gmail_run/);
    expect(refusal).toMatch(/Use the dedicated tool instead: /);
    expect(refusal).toMatch(tools);
  });
});

describe('vetGmailRun — batch delete, send-as aliases, vacation responder', () => {
  it.each([
    ['batch', ['delete', 'm1', 'm2'], 'gog_gmail_batch_delete'],
    ['batch', ['del', 'm1', '--force'], 'gog_gmail_batch_delete'],
    ['batch', ['remove', 'm1'], 'gog_gmail_batch_delete'],
    ['batch', ['rm', 'm1'], 'gog_gmail_batch_delete'],
    ['settings', ['sendas', 'create', 'x@example.com'], 'gog_gmail_sendas_create'],
    ['settings', ['sendas', 'add', 'x@example.com'], 'gog_gmail_sendas_create'],
    ['sendas', ['new', 'x@example.com'], 'gog_gmail_sendas_create'],
    ['settings', ['vacation', 'update', '--enable', '--subject=Away'], 'gog_gmail_vacation_update'],
    ['settings', ['vacation', 'edit', '--enable=true'], 'gog_gmail_vacation_update'],
    ['vacation', ['set', '--enable'], 'gog_gmail_vacation_update'],
  ])('refuses %s %j in favour of %s', (sub, args, tool) => {
    expect(vetGmailRun(sub, args)).toMatch(new RegExp(`${tool}.*asks the user`));
  });

  it.each([
    ['batch', ['modify', 'm1', '--add=Label']],
    ['batch', ['trash', 'm1']],
    ['settings', ['sendas', 'list']],
    ['sendas', ['get', 'x@example.com']],
    ['settings', ['vacation', 'get']],
    ['settings', ['vacation', 'update', '--disable']],
    ['vacation', ['update', '--subject=Away']],
    ['archive', ['m1']],
  ])('allows %s %j', (sub, args) => {
    expect(vetGmailRun(sub, args)).toBeUndefined();
  });

  it('still refuses the settings that route mail elsewhere', () => {
    expect(vetGmailRun('filters', ['create'])).toMatch(/gog_gmail_filters_create/);
    expect(vetGmailRun('settings', ['forwarding', 'add'])).toMatch(/gog_gmail_forwarding_create/);
    expect(vetGmailRun('autoreply', [])).toMatch(/gog_gmail_autoreply/);
  });
});

describe('vetDocsRun — comments', () => {
  it.each([
    ['comments', ['add', 'd1', 'text'], 'gog_docs_comments_add'],
    ['comments', ['create', 'd1', 'text'], 'gog_docs_comments_add'],
    ['comments', ['new', 'd1', 'text'], 'gog_docs_comments_add'],
    ['comments', ['reply', 'd1', 'c1', 'text'], 'gog_docs_comments_reply'],
    ['COMMENTS', ['respond', 'd1', 'c1', 'text'], 'gog_docs_comments_reply'],
  ])('refuses %s %j in favour of %s', (sub, args, tool) => {
    expect(vetDocsRun(sub, args)).toMatch(new RegExp(`${tool}.*asks the user`));
  });

  it.each([
    ['comments', ['list', 'd1']],
    ['comments', ['resolve', 'd1', 'c1']],
    ['copy', ['d1']],
    ['sed', ['d1', 's/a/b/']],
  ])('allows %s %j', (sub, args) => {
    expect(vetDocsRun(sub, args)).toBeUndefined();
  });
});

describe('vetSheetsRun — billed Connected Sheets executions', () => {
  it.each([
    ['datasource', ['add', 'sid', '--billing-project=p'], 'gog_sheets_datasource_add'],
    ['data-source', ['add', 'sid'], 'gog_sheets_datasource_add'],
    ['datasource', ['update', 'sid', 'ds1', '--query=SELECT 1'], 'gog_sheets_datasource_update'],
    ['data-sources', ['update', 'sid', 'ds1'], 'gog_sheets_datasource_update'],
    ['datasource', ['refresh', 'sid', 'ds1'], 'gog_sheets_datasource_refresh'],
    ['connected-sheets', ['REFRESH', 'sid', 'ds1'], 'gog_sheets_datasource_refresh'],
    // #418 review: an atomic structural batch is confirmed by its dedicated
    // tool; forwarding it with --force would skip that prompt. gog 0.43.0
    // gives `batch-request` no alias; `batch` is `batch-update`'s (values).
    ['batch-request', ['sid', '--requests-json=[{"deleteSheet":{"sheetId":1}}]', '--force'], 'gog_sheets_batch_request'],
    ['BATCH-REQUEST', ['sid', '--requests-json', '[]'], 'gog_sheets_batch_request'],
    ['batch-request', ['sid', '--requests-json=[]', '--batch=b1'], 'gog_sheets_batch_request'],
  ])('refuses %s %j in favour of %s', (sub, args, tool) => {
    expect(vetSheetsRun(sub, args)).toMatch(new RegExp(`${tool}.*asks the user`));
  });

  it.each([
    ['datasource', ['list', 'sid']],
    ['datasource', ['describe', 'sid', 'ds1']],
    ['datasource', ['delete', 'sid', 'ds1']],
    ['datasource', ['table', 'read', 'sid', 'A1']],
    ['freeze', ['sid', '--rows=1']],
    ['add-tab', ['sid', 'Data']],
    ['batch-update', ['sid', '--data-json=[]']],
    ['batch', ['sid', '--data-json=[]']],
  ])('allows %s %j', (sub, args) => {
    expect(vetSheetsRun(sub, args)).toBeUndefined();
  });
});

describe('vetContactsRun — permanent batch deletion (#418 review)', () => {
  it.each([
    ['batch', ['delete', 'people/c1', '--force']],
    ['BATCH', ['DELETE', 'people/c1']],
    ['batch', ['--force', 'delete', 'people/c1']],
  ])('refuses %s %j in favour of gog_contacts_batch_delete', (sub, args) => {
    expect(vetContactsRun(sub, args)).toMatch(/gog_contacts_batch_delete.*asks the user/);
  });

  it.each([
    ['batch', ['get', 'people/c1']],
    ['batch', ['create', '--from-file=x.json']],
    ['update', ['people/c1', '--given=A']],
    ['delete', ['people/c1']],
    ['directory', ['list']],
  ])('allows %s %j', (sub, args) => {
    expect(vetContactsRun(sub, args)).toBeUndefined();
  });
});

describe('vetAppScriptRun — running code', () => {
  it.each(['run', 'RUN'])('refuses %s', (sub) => {
    expect(vetAppScriptRun(sub, ['S1', 'doWork'])).toMatch(/gog_appscript_run_function.*asks the user/);
  });

  it.each(['get', 'content', 'deployments', 'versions', 'create'])('allows %s', (sub) => {
    expect(vetAppScriptRun(sub, ['S1'])).toBeUndefined();
  });
});

describe('the vets are wired into the run tools', () => {
  it.each([
    [registerCalendarTools, 'gog_calendar_run', { subcommand: 'move', args: ['primary', 'e1', 'other', '--send-updates=all'] }],
    [registerClassroomTools, 'gog_classroom_run', { subcommand: 'students', args: ['add', 'c1', 'u1'] }],
    [registerDriveTools, 'gog_drive_run', { subcommand: 'comments', args: ['create', 'f1', 'hi'] }],
    [registerChatTools, 'gog_chat_run', { subcommand: 'spaces', args: ['create', 'Launch', '--member=a@example.com'] }],
    [registerGmailTools, 'gog_gmail_run', { subcommand: 'batch', args: ['delete', 'm1'] }],
    [registerDocsTools, 'gog_docs_run', { subcommand: 'comments', args: ['add', 'd1', 'hi'] }],
    [registerSheetsTools, 'gog_sheets_run', { subcommand: 'datasource', args: ['refresh', 'sid', 'ds1'] }],
    [registerSheetsTools, 'gog_sheets_run', { subcommand: 'batch-request', args: ['sid', '--requests-json=[]', '--force'] }],
    [registerContactsTools, 'gog_contacts_run', { subcommand: 'batch', args: ['delete', 'people/c1', '--force'] }],
    [registerAppScriptTools, 'gog_appscript_run', { subcommand: 'run', args: ['S1', 'doWork'] }],
  ] as const)('%#: %s refuses without spawning gog', async (register, tool, args) => {
    const harness = await createTestHarness(register);
    const result = await harness.callTool(tool, args);
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/asks the user to confirm/);
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe('refusedApiCall — the second wave', () => {
  it.each([
    ['chat', 'spaces.setup', 'gog_chat_spaces_create'],
    ['chat', 'chat.spaces.members.create', 'gog_chat_spaces_create'],
    ['drive', 'comments.create', 'gog_drive_comments_add'],
    ['drive', 'replies.create', 'gog_drive_comments_reply'],
    ['classroom', 'courses.students.create', 'gog_classroom_students_add'],
    ['classroom', 'courses.teachers.create', 'gog_classroom_teachers_add'],
    ['classroom', 'courses.courseWork.create', 'gog_classroom_coursework_create'],
    ['classroom', 'courses.courseWork.studentSubmissions.return', 'gog_classroom_submissions_return'],
    ['calendar', 'events.move', 'gog_calendar_move'],
    ['gmail', 'users.settings.sendAs.create', 'gog_gmail_sendas_create'],
    ['gmail', 'users.settings.updateVacation', 'gog_gmail_vacation_update'],
    ['script', 'scripts.run', 'gog_appscript_run_function'],
  ])('refuses %s %s', (api, method, tool) => {
    expect(refusedApiCall(api, method)).toContain(tool);
  });

  it.each([
    ['chat', 'spaces.members.list'],
    ['drive', 'comments.list'],
    ['classroom', 'courses.students.list'],
    ['classroom', 'courses.courseWork.studentSubmissions.patch'],
    ['gmail', 'users.settings.getVacation'],
    ['gmail', 'users.settings.sendAs.list'],
    ['script', 'projects.get'],
  ])('allows %s %s', (api, method) => {
    expect(refusedApiCall(api, method)).toBeUndefined();
  });
});

describe('vetDocsRun — suggestions', () => {
  it.each([[['insert', 'd1', 'hi']], [['--index=1', 'INSERT', 'd1']]])('refuses %j', (args) => {
    expect(vetDocsRun('suggestions', args)).toMatch(/gog_docs_suggestions_insert.*asks the user/);
  });

  it('allows listing suggestions', () => {
    expect(vetDocsRun('suggestions', ['list', 'd1'])).toBeUndefined();
  });
});
