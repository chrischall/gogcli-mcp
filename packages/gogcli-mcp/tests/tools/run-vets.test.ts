import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import * as runner from '../../src/runner.js';
import { registerChatTools, vetChatRun } from '../../src/tools/chat.js';
import { registerDriveTools, vetDriveRun } from '../../src/tools/drive.js';
import { registerClassroomTools, vetClassroomRun, classroomCreatePublishes, classroomUpdatePublishes, classroomAssigneesWiden } from '../../src/tools/classroom.js';
import { registerCalendarTools, vetCalendarRun } from '../../src/tools/calendar.js';
import { refusedApiCall } from '../../src/tools/api.js';

vi.mock('../../src/runner.js');

// ============================================================================
// The escape hatches must not be a way around the dispatch rail (#400): every
// action a dedicated tool asks the user about is refused by gog_<service>_run
// and gog_api_call, under every alias gog accepts for it.
// ============================================================================

beforeEach(() => vi.clearAllMocks());

describe('vetChatRun', () => {
  it.each([
    ['messages', ['send', 'spaces/A', '--text=hi']],
    ['messages', ['create', 'spaces/A']],
    ['messages', ['post', 'spaces/A']],
    ['dm', ['send', 'a@example.com']],
    ['DM', ['--color', 'never', 'POST', 'a@example.com']],
  ])('refuses %s %j', (sub, args) => {
    expect(vetChatRun(sub, args)).toMatch(/gog_chat_(messages|dm)_send.*asks the user/);
  });

  it.each([
    ['messages', ['list', 'spaces/A']],
    ['messages', ['react', 'spaces/A/messages/B', '--emoji=👍']],
    ['dm', ['space', 'a@example.com']],
    ['spaces', ['send']],
    ['messages', ['search', '--query=send']],
  ])('allows %s %j', (sub, args) => {
    expect(vetChatRun(sub, args)).toBeUndefined();
  });
});

describe('vetDriveRun', () => {
  it.each(['share', 'SHARE'])('refuses %s', (sub) => {
    expect(vetDriveRun(sub, ['f1', '--to=anyone'])).toMatch(/gog_drive_share.*asks the user/);
  });

  // SEC-1 (fleet-audit #930): `drive bulk update-role --from=reader --to=writer`
  // rewrites every matching permission across a tree with no positional path,
  // so neither the share vet nor the path guard saw it.
  it.each([
    ['bulk', ['update-role', '--from=reader', '--to=writer', '--depth=0', '--force'], 'gog drive bulk update-role', /Use gog_drive_bulk_update_role, which asks the user/],
    ['BULK', ['Remove-Public', '--parent=folder1'], 'gog drive bulk remove-public', /Use gog_drive_bulk_remove_public, which asks the user/],
    ['bulk', ['--color', 'never', 'remove-public'], 'gog drive bulk remove-public', /gog_drive_bulk_remove_public/],
    ['bulk', [], 'gog drive bulk', /gog_drive_bulk_update_role or gog_drive_bulk_remove_public, which ask the user/],
    ['bulk', ['--help'], 'gog drive bulk', /gog_drive_bulk_update_role or gog_drive_bulk_remove_public/],
  ])('refuses %s %j, naming the dedicated tool', (sub, args, what, instead) => {
    const refusal = vetDriveRun(sub, args);
    expect(refusal).toContain(what);
    expect(refusal).toMatch(/every matching file/);
    expect(refusal).toMatch(/not available through gog_drive_run/);
    expect(refusal).toMatch(instead);
  });

  // `changes watch` points Drive change notifications at a caller-chosen URL;
  // gog_drive_changes_watch asks first. `changes serve` hosts a webhook server
  // that runs hooks, which no tool call can host.
  it.each([
    ['changes', ['watch', '--token=1', '--webhook-url=https://x.example/hook']],
    ['CHANGES', ['--color', 'never', 'Watch', '--webhook-url', 'https://x.example/hook']],
  ])('refuses %s %j in favour of gog_drive_changes_watch', (sub, args) => {
    expect(vetDriveRun(sub, args)).toMatch(/gog drive changes watch sends Drive change notifications to a caller-chosen URL and is not available through gog_drive_run\. Use gog_drive_changes_watch, which asks the user/);
  });

  it('refuses changes serve outside the wrapper', () => {
    const refusal = vetDriveRun('changes', ['serve', '--bind=127.0.0.1:9000']);
    expect(refusal).toMatch(/gog drive changes serve .*not available through gog_drive_run/);
    expect(refusal).toMatch(/outside this server/);
  });

  it.each([
    ['changes', ['list', '--token=1']],
    ['changes', ['start-token']],
    ['changes', ['poll', '--state-file=x.json', '--max-iterations=1']],
    ['changes', ['stop', 'ch1', 'res1']],
  ])('allows %s %j', (sub, args) => {
    expect(vetDriveRun(sub, args)).toBeUndefined();
  });

  // `unshare` removes a collaborator's access with no preview of who: route it
  // through the dedicated tool, whose call the host shows structured.
  it('refuses unshare in favour of gog_drive_unshare', () => {
    const refusal = vetDriveRun('Unshare', ['f1', 'p1']);
    expect(refusal).toMatch(/not available through gog_drive_run/);
    expect(refusal).toMatch(/gog_drive_unshare/);
  });

  // `permissions <fileId>` only lists (gog 0.41.0 has no mutating form).
  it.each(['permissions', 'copy'])('allows %s', (sub) => {
    expect(vetDriveRun(sub, ['f1'])).toBeUndefined();
  });
});

describe('vetClassroomRun', () => {
  it.each([
    ['announcements', ['create', 'c1', '--text=x']],
    ['announcement', ['add', 'c1']],
    ['ann', ['new', 'c1']],
    ['invitations', ['create', 'c1', 'u1']],
    ['invitation', ['add', 'c1', 'u1']],
    ['invites', ['NEW', 'c1', 'u1']],
  ])('refuses %s %j', (sub, args) => {
    expect(vetClassroomRun(sub, args)).toMatch(/gog_classroom_(announcements|invitations)_create.*asks the user/);
  });

  // SEC-3 (fleet-audit #932): create-as-DRAFT then update-to-PUBLISHED was the
  // same two-step around the create gate that closed for Gmail drafts.
  it.each([
    ['announcements', ['update', 'c1', 'a1', '--state=PUBLISHED']],
    ['announcement', ['edit', 'c1', 'a1', '--state', 'published']],
    ['ann', ['SET', 'c1', 'a1', '--scheduled=2026-10-01T12:00:00Z']],
    ['ann', ['set', 'c1', 'a1', '--state=DRAFT', '--scheduled=2026-10-01T12:00:00Z']],
  ])('refuses publishing an announcement via %s %j', (sub, args) => {
    expect(vetClassroomRun(sub, args)).toMatch(/gog_classroom_announcements_update.*asks the user/);
  });

  it.each([
    ['coursework', ['update', 'c1', 'w1', '--state=PUBLISHED']],
    ['work', ['edit', 'c1', 'w1', '--scheduled=2026-10-01T12:00:00Z']],
  ])('refuses publishing coursework via %s %j', (sub, args) => {
    expect(vetClassroomRun(sub, args)).toMatch(/gog_classroom_coursework_update.*asks the user/);
  });

  // Materials have no dedicated update tool, so publishing one through
  // update/edit/set was the create-as-DRAFT then update-to-PUBLISHED route.
  it.each([
    ['materials', ['update', 'c1', 'm1', '--state=PUBLISHED']],
    ['materials', ['update', 'c1', 'm1', '--state', 'PUBLISHED']],
    ['material', ['edit', 'c1', 'm1', '--state=published']],
    ['material', ['SET', 'c1', 'm1', '--state', 'Published']],
    ['materials', ['set', 'c1', 'm1', '--scheduled=2026-10-01T12:00:00Z']],
    ['material', ['update', 'c1', 'm1', '--state=DRAFT', '--scheduled', '2026-10-01T12:00:00Z']],
    // gog reads the LAST --state; a vet that refuses checks every one.
    ['materials', ['update', 'c1', 'm1', '--state=PUBLISHED', '--state=DRAFT']],
    ['materials', ['update', 'c1', 'm1', '--state=DRAFT', '--state', 'PUBLISHED']],
  ])('refuses publishing material via %s %j', (sub, args) => {
    const refusal = vetClassroomRun(sub, args);
    expect(refusal).toMatch(/publishes material to students and is not available through gog_classroom_run/);
    expect(refusal).toMatch(/Use gog_classroom_materials_update, which asks the user/);
  });

  // Assigning a published item to more students widens who sees it.
  it.each([
    ['announcements', ['assignees', 'c1', 'a1', '--mode=ALL_STUDENTS']],
    ['ann', ['assign', 'c1', 'a1', '--add-student=s1,s2']],
    ['coursework', ['assignees', 'c1', 'w1', '--mode', 'all_students']],
    ['work', ['ASSIGN', 'c1', 'w1', '--add-student', 's1']],
    ['announcement', ['assign', 'c1', 'a1', '--mode=INDIVIDUAL_STUDENTS', '--mode=ALL_STUDENTS']],
    ['coursework', ['assignees', 'c1', 'w1', '--mode=ALL_STUDENTS', '--mode=INDIVIDUAL_STUDENTS']],
  ])('refuses widening assignees via %s %j', (sub, args) => {
    const refusal = vetClassroomRun(sub, args);
    expect(refusal).toMatch(/shows it to more students and is not available through gog_classroom_run/);
    const tool = /^(ann|announcement)/i.test(sub) ? 'gog_classroom_announcements_assignees' : 'gog_classroom_coursework_assignees';
    expect(refusal).toMatch(new RegExp(`Use ${tool}, which asks the user`));
  });

  it.each([
    ['coursework', ['create', 'c1', '--title=HW'], /gog_classroom_coursework_create/],
    ['work', ['add', 'c1', '--title=HW', '--state=PUBLISHED'], /gog_classroom_coursework_create/],
    ['coursework', ['new', 'c1', '--title=HW', '--state=DRAFT', '--scheduled=2026-10-01T12:00:00Z'], /gog_classroom_coursework_create/],
    ['materials', ['create', 'c1', '--title=Notes'], /Use gog_classroom_materials_create, which asks the user/],
    ['material', ['add', 'c1', '--title=Notes', '--state=DRAFT', '--scheduled=2026-10-01T12:00:00Z'], /gog_classroom_materials_create/],
    ['materials', ['new', 'c1', '--title=Notes', '--state=DRAFT', '--state=PUBLISHED'], /gog_classroom_materials_create/],
    ['students', ['add', 'c1', 'u1'], /gog_classroom_students_add/],
    ['student', ['create', 'c1', 'u1'], /gog_classroom_students_add/],
    ['teachers', ['new', 'c1', 'u1'], /gog_classroom_teachers_add/],
    ['teacher', ['add', 'c1', 'u1'], /gog_classroom_teachers_add/],
    ['submissions', ['return', 'c1', 'w1', 's1'], /gog_classroom_submissions_return/],
    ['submission', ['send', 'c1', 'w1', 's1'], /gog_classroom_submissions_return/],
    ['guardian-invitations', ['create', 'student1', '--email=parent@example.com'], /Use gog_classroom_guardian_invitations_create, which asks the user/],
    ['guardian-invites', ['add', 'student1', '--email=parent@example.com'], /gog_classroom_guardian_invitations_create/],
    ['Guardian-Invitations', ['NEW', 'student1', '--email=parent@example.com'], /gog_classroom_guardian_invitations_create/],
    ['guardians', ['delete', 'student1', 'g1'], /Use gog_classroom_guardians_delete, which asks the user/],
    ['guardian', ['rm', 'student1', 'g1', '--force'], /gog_classroom_guardians_delete/],
    ['guardians', ['del', 'student1', 'g1'], /gog_classroom_guardians_delete/],
    ['GUARDIANS', ['--color', 'never', 'remove', 'student1', 'g1'], /gog_classroom_guardians_delete/],
  ])('refuses %s %j', (sub, args, instead) => {
    const refusal = vetClassroomRun(sub, args);
    expect(refusal).toMatch(/not available through gog_classroom_run/);
    expect(refusal).toMatch(instead);
  });

  it.each([
    ['announcements', ['list', 'c1']],
    ['announcements', ['update', 'c1', 'a1', '--text=fixed typo']],
    ['announcements', ['update', 'c1', 'a1', '--state=DRAFT']],
    ['coursework', ['update', 'c1', 'w1', '--title=Renamed']],
    ['coursework', ['create', 'c1', '--title=HW', '--state=DRAFT']],
    ['materials', ['create', 'c1', '--title=Notes', '--state=draft']],
    ['materials', ['list', 'c1']],
    ['materials', ['update', 'c1', 'm1', '--state=DRAFT']],
    ['material', ['edit', 'c1', 'm1', '--title=Renamed']],
    ['announcements', ['assignees', 'c1', 'a1', '--remove-student=s1']],
    ['coursework', ['assign', 'c1', 'w1', '--mode=INDIVIDUAL_STUDENTS', '--remove-student', 's1']],
    ['students', ['list', 'c1']],
    ['students', ['remove', 'c1', 'u1', '--force']],
    ['teachers', ['get', 'c1', 'u1']],
    ['submissions', ['grade', 'c1', 'w1', 's1', '--draft=90']],
    ['submissions', ['turn-in', 'c1', 'w1', 's1']],
    ['guardian-invitations', ['list', 'student1']],
    ['guardians', ['create', 'c1']],
    ['guardians', ['list', 'student1']],
    // Groups with nothing to vet.
    ['profile', ['get']],
    ['topics', ['create', 'c1', '--name=Unit 1']],
    ['guardian', ['get', 'student1', 'g1']],
    ['materials', ['delete', 'c1', 'm1', '--force']],
    ['invitations', ['accept', 'i1']],
    ['courses', ['create']],
  ])('allows %s %j', (sub, args) => {
    expect(vetClassroomRun(sub, args)).toBeUndefined();
  });
});

describe('vetCalendarRun', () => {
  it.each(['create', 'add', 'new', 'update', 'edit', 'set', 'respond', 'rsvp', 'reply', 'Create'])('refuses %s', (sub) => {
    expect(vetCalendarRun(sub, ['primary'])).toMatch(/gog_calendar_(create|update|respond).*asks the user/);
  });

  // SEC-4 (fleet-audit #933): `propose-time --decline` (and --comment, which
  // implies it) declines the event and notifies the organizer, exactly what
  // gog_calendar_respond asks about.
  it.each([
    ['propose-time', ['primary', 'e1', '--decline']],
    ['PROPOSE-TIME', ['primary', 'e1', '--decline=true']],
    ['propose-time', ['primary', 'e1', '--comment=Can we do Tuesday?']],
    ['propose-time', ['primary', 'e1', '--comment', 'Tuesday?']],
  ])('refuses %s %j', (sub, args) => {
    expect(vetCalendarRun(sub, args)).toMatch(/gog_calendar_respond.*asks the user/);
  });

  it('allows propose-time when it only generates the URL', () => {
    expect(vetCalendarRun('propose-time', ['primary', 'e1'])).toBeUndefined();
  });

  // The run tool cannot see an event's guests, so the rest of the guest-visible
  // subcommands are refused outright in favour of their dedicated tools.
  it.each([
    ['move', ['primary', 'e1', 'other'], /gog_calendar_move/],
    ['transfer', ['primary', 'e1', 'other', '--send-updates=none'], /gog_calendar_move/],
    ['delete', ['primary', 'e1', '--force'], /gog_calendar_delete\b/],
    ['del', ['primary', 'e1'], /gog_calendar_delete\b/],
    ['rm', ['primary', 'e1'], /gog_calendar_delete\b/],
    ['remove', ['primary', 'e1'], /gog_calendar_delete\b/],
    ['delete-calendar', ['cal1'], /gog_calendar_delete_calendar/],
    ['out-of-office', ['--from=2026-10-01T09:00:00Z', '--to=2026-10-02T09:00:00Z'], /gog_calendar_out_of_office/],
    ['ooo', ['--from=2026-10-01T09:00:00Z', '--to=2026-10-02T09:00:00Z', '--auto-decline=none'], /gog_calendar_out_of_office/],
    ['focus-time', ['--from=2026-10-01T09:00:00Z', '--to=2026-10-01T10:00:00Z'], /gog_calendar_focus_time/],
    ['focus', ['--from=2026-10-01T09:00:00Z', '--to=2026-10-01T10:00:00Z', '--auto-decline=all'], /gog_calendar_focus_time/],
    ['Focus-Time', ['--from=2026-10-01T09:00:00Z', '--to=2026-10-01T10:00:00Z', '--auto-decline', 'new'], /gog_calendar_focus_time/],
  ])('refuses %s %j', (sub, args, instead) => {
    const refusal = vetCalendarRun(sub, args);
    expect(refusal).toMatch(/not available through gog_calendar_run/);
    expect(refusal).toMatch(instead);
  });

  it('allows a focus-time block that declines nobody', () => {
    expect(vetCalendarRun('focus-time', ['--from=2026-10-01T09:00:00Z', '--to=2026-10-01T10:00:00Z', '--auto-decline=none'])).toBeUndefined();
    expect(vetCalendarRun('focus', ['--from=2026-10-01T09:00:00Z', '--to=2026-10-01T10:00:00Z', '--auto-decline', 'none'])).toBeUndefined();
  });

  it.each(['events', 'freebusy', 'calendars', 'create-calendar', 'working-location', 'unsubscribe'])('allows %s', (sub) => {
    expect(vetCalendarRun(sub, [])).toBeUndefined();
  });
});

describe('the vets are wired into the run tools', () => {
  it.each([
    [registerChatTools, 'gog_chat_run', { subcommand: 'messages', args: ['send', 'spaces/A', '--text=hi'] }],
    [registerDriveTools, 'gog_drive_run', { subcommand: 'share', args: ['f1', '--to=anyone'] }],
    [registerDriveTools, 'gog_drive_run', { subcommand: 'bulk', args: ['update-role', '--from=reader', '--to=writer', '--depth=0', '--force'] }],
    [registerClassroomTools, 'gog_classroom_run', { subcommand: 'ann', args: ['create', 'c1', '--text=x'] }],
    [registerClassroomTools, 'gog_classroom_run', { subcommand: 'announcements', args: ['update', 'c1', 'a1', '--state=PUBLISHED'] }],
    [registerCalendarTools, 'gog_calendar_run', { subcommand: 'rsvp', args: ['primary', 'e1', '--status=accepted'] }],
    [registerCalendarTools, 'gog_calendar_run', { subcommand: 'propose-time', args: ['primary', 'e1', '--decline'] }],
  ] as const)('%#: %s refuses without spawning gog', async (register, tool, args) => {
    const harness = await createTestHarness(register);
    const result = await harness.callTool(tool, args);
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/asks the user to confirm/);
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe('refusedApiCall — the dispatch rail\'s other escape hatch', () => {
  it.each([
    ['chat', 'spaces.messages.create', 'gog_chat_messages_send'],
    ['chat', 'chat.spaces.messages.create', 'gog_chat_messages_send'],
    ['drive', 'permissions.create', 'gog_drive_share'],
    ['drive', 'permissions.update', 'gog_drive_share'],
    ['classroom', 'courses.announcements.create', 'gog_classroom_announcements_create'],
    ['classroom', 'invitations.create', 'gog_classroom_invitations_create'],
    ['calendar', 'events.insert', 'gog_calendar_create'],
    ['Calendar', ' events.patch ', 'gog_calendar_update'],
    ['calendar', 'events.update', 'gog_calendar_update'],
    ['calendar', 'events.import', 'gog_calendar_create'],
    ['calendar', 'events.quickAdd', 'gog_calendar_create'],
    // The raw methods behind the dedicated tools added for "wrap the remaining
    // gog commands" (Discovery ids per `gog api describe`, gog 0.48.2).
    ['classroom', 'userProfiles.guardianInvitations.create', 'gog_classroom_guardian_invitations_create'],
    ['classroom', 'classroom.userProfiles.guardianInvitations.create', 'gog_classroom_guardian_invitations_create'],
    ['classroom', 'userProfiles.guardians.delete', 'gog_classroom_guardians_delete'],
    ['classroom', 'courses.courseWorkMaterials.create', 'gog_classroom_materials_create'],
    ['classroom', 'courses.courseWorkMaterials.patch', 'gog_classroom_materials_update'],
    ['classroom', 'courses.courseWork.modifyAssignees', 'gog_classroom_coursework_assignees'],
    ['classroom', 'courses.announcements.modifyAssignees', 'gog_classroom_announcements_assignees'],
    ['drive', 'changes.watch', 'gog_drive_changes_watch'],
    ['drive', 'drive.changes.watch', 'gog_drive_changes_watch'],
    ['gmail', 'users.watch', 'gog_gmail_watch_start'],
    ['gmail', 'gmail.users.watch', 'gog_gmail_watch_start'],
  ])('refuses %s %s', (api, method, tool) => {
    expect(refusedApiCall(api, method)).toContain(tool);
  });

  it.each([
    ['classroom', 'userProfiles.guardianInvitations.list'],
    ['classroom', 'userProfiles.guardians.list'],
    ['classroom', 'courses.courseWorkMaterials.list'],
    ['classroom', 'courses.courseWorkMaterials.addOnAttachments.create'],
    ['drive', 'changes.list'],
    ['drive', 'channels.stop'],
    ['gmail', 'users.stop'],
  ])('does not refuse %s %s outright', (api, method) => {
    expect(refusedApiCall(api, method)).toBeUndefined();
  });

  // Not refused OUTRIGHT — but not waved through either. Every write here goes
  // through gog_api_call's generic confirmation (SEC-2, fleet-audit #931; see
  // tests/tools/api.test.ts), which asks about the exact method and payload.
  // The hard refusals above are only for actions a dedicated tool already
  // gates with a better preview.
  it.each([
    ['chat', 'spaces.messages.list'],
    ['drive', 'permissions.list'],
    ['drive', 'permissions.delete'],
    ['classroom', 'courses.announcements.list'],
    ['calendar', 'events.list'],
    ['calendar', 'events.delete'],
    ['sheets', 'spreadsheets.values.update'],
  ])('leaves %s %s to the generic write gate', (api, method) => {
    expect(refusedApiCall(api, method)).toBeUndefined();
  });

  it('still refuses Gmail sends', () => {
    expect(refusedApiCall('gmail', 'users.messages.send')).toMatch(/gog_gmail_send/);
  });
});

// The dedicated Classroom tools (gogcli-mcp-classroom) decide "this publishes"
// and "this widens" with the SAME predicates the run vet uses, so the gate and
// the refusal cannot drift. Exported through lib.js for that reason.
describe('Classroom publish / widen predicates (shared with the dedicated tools)', () => {
  it('is exported from lib.js', async () => {
    const lib = await import('../../src/lib.js');
    expect(lib.classroomCreatePublishes).toBe(classroomCreatePublishes);
    expect(lib.classroomUpdatePublishes).toBe(classroomUpdatePublishes);
    expect(lib.classroomAssigneesWiden).toBe(classroomAssigneesWiden);
  });

  it.each([
    [undefined, undefined, true],
    ['PUBLISHED', undefined, true],
    ['published', undefined, true],
    ['DRAFT', undefined, false],
    ['draft', undefined, false],
    ['DRAFT', '2026-10-01T12:00:00Z', true],
    ['DRAFT', '', true],
  ])('a create with state %s and schedule %s reaches students: %s', (state, scheduled, expected) => {
    expect(classroomCreatePublishes(state, scheduled)).toBe(expected);
  });

  it.each([
    [undefined, undefined, false],
    ['PUBLISHED', undefined, true],
    ['Published', undefined, true],
    ['DRAFT', undefined, false],
    [undefined, '2026-10-01T12:00:00Z', true],
    ['DRAFT', '2026-10-01T12:00:00Z', true],
  ])('an update with state %s and schedule %s publishes: %s', (state, scheduled, expected) => {
    expect(classroomUpdatePublishes(state, scheduled)).toBe(expected);
  });

  it.each([
    [undefined, undefined, false],
    [undefined, [], false],
    ['ALL_STUDENTS', undefined, true],
    ['all_students', [], true],
    ['INDIVIDUAL_STUDENTS', undefined, false],
    ['INDIVIDUAL_STUDENTS', ['s1'], true],
    [undefined, ['s1', 's2'], true],
  ])('an assignees change with mode %s adding %j widens: %s', (mode, add, expected) => {
    expect(classroomAssigneesWiden(mode, add)).toBe(expected);
  });
});
