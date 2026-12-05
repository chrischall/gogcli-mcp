import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { registerExtraClassroomTools } from '../../src/tools/classroom-extra.js';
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

// ============================================================================
// Guardians, guardian invitations, materials, courses join/leave/url and
// assignees (TODO.md "still unwrapped"). Each write that reaches someone —
// a guardian invitation email, a published material, a roster change for
// someone else, a widened assignee list — or that destroys teacher content
// for good asks first, naming what it acts on from a fresh read.
// ============================================================================

const ORIGINAL_ENV = { ...process.env };
beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.MCP_CONFIRM_MODE;
  resetConfirmTokenState();
});
afterEach(() => { process.env = ORIGINAL_ENV; });

const json = (r: { content: Array<{ text?: string }> }) => JSON.parse(r.content[0]!.text as string);
async function prompted(answer: ElicitResult = { action: 'accept', content: { confirmed: true } }) {
  const seen: ElicitRequest[] = [];
  const harness = await createTestHarness(registerExtraClassroomTools, { elicitation: async (r) => { seen.push(r); return answer; } });
  const details = () => JSON.parse(seen[0]!.params.message.split('\n').slice(1).join('\n')).details;
  return { harness, seen, details };
}
const unprompted = () => createTestHarness(registerExtraClassroomTools);

const COURSE_VIEW = { id: 'c1', name: 'Algebra II', section: 'Period 3' };
const READS: Record<string, unknown> = {
  'classroom courses get': { course: { id: 'c1', name: 'Algebra II', section: 'Period 3' } },
  'classroom coursework get': { coursework: { id: 'w1', title: 'HW 3', state: 'PUBLISHED', updateTime: '2026-09-01T10:00:00Z' } },
  'classroom announcements get': { announcement: { id: 'a1', text: 'Field trip Friday', state: 'PUBLISHED', updateTime: '2026-09-02T10:00:00Z' } },
  'classroom materials get': { material: { id: 'm1', title: 'Reading list', description: 'Ch 1-3', state: 'DRAFT', updateTime: '2026-09-03T10:00:00Z' } },
  'classroom guardians get': { guardian: { guardianId: 'g1', studentId: 's1', guardianProfile: { name: { fullName: 'Pat Parent' }, emailAddress: 'pat@example.com' } } },
  'classroom profile get': { profile: { name: { fullName: 'Kid One' }, emailAddress: 'kid@example.com' } },
  'classroom students get': { student: { userId: 's2', profile: { name: { fullName: 'Sam Two' }, emailAddress: 'sam@example.com' } } },
};

function stub(failing?: string, overrides: Record<string, unknown> = {}) {
  vi.mocked(lib.runOrDiagnose).mockImplementation(async (args) => {
    const key = args.filter((a): a is string => typeof a === 'string' && !a.startsWith('--')).join(' ');
    if (failing && key.startsWith(failing)) return { content: [{ type: 'text', text: 'Error: not found' }], isError: true };
    const reads = { ...READS, ...overrides };
    for (const [prefix, body] of Object.entries(reads)) {
      if (key.startsWith(prefix)) return rawTextResult(typeof body === 'string' ? body : JSON.stringify(body));
    }
    return rawTextResult('{"ok":true}');
  });
}
const callsTo = (...words: string[]) => vi.mocked(lib.runOrDiagnose).mock.calls.filter(([args]) =>
  words.every((w, i) => args[i] === w));

type Case = {
  tool: string;
  args: Record<string, unknown>;
  action: string;
  details: Record<string, unknown>;
  preview?: Record<string, unknown>;
  write: string[];
  argv: unknown[];
  note: RegExp;
  reads: string[];
  changed: Record<string, unknown>;
};

const CASES: Case[] = [
  {
    tool: 'gog_classroom_guardians_delete',
    args: { studentId: 's1', guardianId: 'g1' },
    action: 'classroom.guardian-delete',
    details: { student: 'Kid One <kid@example.com>', guardian: 'Pat Parent <pat@example.com>', removes: "the guardian's access to the student's Classroom email summaries" },
    write: ['classroom', 'guardians', 'delete'],
    argv: ['classroom', 'guardians', 'delete', pos('s1'), pos('g1'), '--force'],
    note: /remove the guardian from Classroom/,
    reads: ['classroom guardians get'],
    changed: { guardianId: 'g2' },
  },
  {
    tool: 'gog_classroom_guardian_invitations_create',
    args: { studentId: 's1', email: 'pat@example.com' },
    action: 'classroom.guardian-invitation-create',
    details: { student: 'Kid One <kid@example.com>', guardianEmail: 'pat@example.com', sends: "an email inviting this address to receive the student's Classroom summaries" },
    write: ['classroom', 'guardian-invitations', 'create'],
    argv: ['classroom', 'guardian-invitations', 'create', pos('s1'), '--email=pat@example.com'],
    note: /invite the guardian from Classroom/,
    reads: [],
    changed: { email: 'other@example.com' },
  },
  {
    tool: 'gog_classroom_materials_create',
    args: { courseId: 'c1', title: 'Reading list', description: 'Ch 1-3', topic: 't1' },
    action: 'classroom.material-create',
    details: { course: COURSE_VIEW, title: 'Reading list', publishes: 'immediately', descriptionPreview: 'Ch 1-3' },
    preview: { course: COURSE_VIEW, title: 'Reading list', publishes: 'immediately', description: 'Ch 1-3' },
    write: ['classroom', 'materials', 'create'],
    argv: ['classroom', 'materials', 'create', pos('c1'), '--title=Reading list', '--description=Ch 1-3', '--topic=t1'],
    note: /state DRAFT/,
    reads: ['classroom courses get'],
    changed: { description: 'Ch 4' },
  },
  {
    tool: 'gog_classroom_materials_update',
    args: { courseId: 'c1', materialId: 'm1', state: 'PUBLISHED' },
    action: 'classroom.material-publish',
    details: { course: COURSE_VIEW, material: { id: 'm1', title: 'Reading list', state: 'DRAFT' }, publishes: 'immediately', descriptionPreview: 'Ch 1-3' },
    write: ['classroom', 'materials', 'update'],
    argv: ['classroom', 'materials', 'update', pos('c1'), pos('m1'), '--state=PUBLISHED'],
    note: /Leave it as a DRAFT/,
    reads: ['classroom courses get', 'classroom materials get'],
    changed: { title: 'Other' },
  },
  {
    tool: 'gog_classroom_materials_delete',
    args: { courseId: 'c1', materialId: 'm1' },
    action: 'classroom.material-delete',
    details: { course: COURSE_VIEW, material: { id: 'm1', title: 'Reading list' }, deletes: 'the material, for good' },
    write: ['classroom', 'materials', 'delete'],
    argv: ['classroom', 'materials', 'delete', pos('c1'), pos('m1'), '--force'],
    note: /delete it from Classroom/,
    reads: ['classroom courses get', 'classroom materials get'],
    changed: { materialId: 'm2' },
  },
  {
    tool: 'gog_classroom_courses_join',
    args: { courseId: 'c1', user: 'kid@example.com', enrollmentCode: 'abc' },
    action: 'classroom.course-join',
    details: { course: COURSE_VIEW, user: 'kid@example.com', role: 'student', grants: 'a place on the class roster: its stream and materials' },
    write: ['classroom', 'courses', 'join'],
    argv: ['classroom', 'courses', 'join', pos('c1'), '--user=kid@example.com', '--enrollment-code=abc'],
    note: /gog_classroom_invitations_create/,
    reads: ['classroom courses get'],
    changed: { user: 'other@example.com' },
  },
  {
    tool: 'gog_classroom_courses_join',
    args: { courseId: 'c1', user: 'co@example.com', role: 'teacher' },
    action: 'classroom.course-join',
    details: { course: COURSE_VIEW, user: 'co@example.com', role: 'teacher', grants: "teacher access: every student's work, grades and roster" },
    write: ['classroom', 'courses', 'join'],
    argv: ['classroom', 'courses', 'join', pos('c1'), '--role=teacher', '--user=co@example.com'],
    note: /gog_classroom_invitations_create/,
    reads: ['classroom courses get'],
    changed: { role: 'student' },
  },
  {
    tool: 'gog_classroom_courses_leave',
    args: { courseId: 'c1', user: 'co@example.com', role: 'teacher' },
    action: 'classroom.course-leave',
    details: { course: COURSE_VIEW, user: 'co@example.com', role: 'teacher', removes: 'this person from the class' },
    write: ['classroom', 'courses', 'leave'],
    argv: ['classroom', 'courses', 'leave', pos('c1'), '--role=teacher', '--user=co@example.com', '--force'],
    note: /remove them from Classroom/,
    reads: ['classroom courses get'],
    changed: { user: 'other@example.com' },
  },
  {
    tool: 'gog_classroom_coursework_assignees',
    args: { courseId: 'c1', courseworkId: 'w1', addStudents: ['s2'], removeStudents: ['s3'] },
    action: 'classroom.coursework-assignees',
    details: {
      course: COURSE_VIEW, coursework: { id: 'w1', title: 'HW 3', state: 'PUBLISHED' },
      assigns: 'the students already assigned, plus those added', addStudents: ['Sam Two <sam@example.com>'], removeStudents: ['s3'],
    },
    write: ['classroom', 'coursework', 'assignees'],
    argv: ['classroom', 'coursework', 'assignees', pos('c1'), pos('w1'), '--add-student=s2', '--remove-student=s3'],
    note: /change who it is assigned to from Classroom/,
    reads: ['classroom courses get', 'classroom coursework get'],
    changed: { addStudents: ['s4'] },
  },
  {
    tool: 'gog_classroom_announcements_assignees',
    args: { courseId: 'c1', announcementId: 'a1', mode: 'ALL_STUDENTS' },
    action: 'classroom.announcement-assignees',
    details: {
      course: COURSE_VIEW, announcement: { id: 'a1', state: 'PUBLISHED' }, textPreview: 'Field trip Friday',
      assigns: 'every student in the class',
    },
    write: ['classroom', 'announcements', 'assignees'],
    argv: ['classroom', 'announcements', 'assignees', pos('c1'), pos('a1'), '--mode=ALL_STUDENTS'],
    note: /change who it is assigned to from Classroom/,
    reads: ['classroom courses get', 'classroom announcements get'],
    changed: { announcementId: 'a2' },
  },
];

describe.each(CASES)('$tool ($action)', (c) => {
  it('reads what it acts on and asks, naming it; acts once accepted', async () => {
    stub();
    const { harness, details } = await prompted();
    await harness.callTool(c.tool, c.args);
    expect(details()).toEqual(c.details);
    expect(callsTo(...c.write).map(([args]) => args)).toEqual([c.argv]);
  });

  it('does nothing when the user declines', async () => {
    stub();
    const { harness } = await prompted({ action: 'decline' });
    expect(json(await harness.callTool(c.tool, c.args))).toMatchObject({ cancelled: true, action: c.action });
    expect(callsTo(...c.write)).toHaveLength(0);
  });

  for (const failing of c.reads) {
    it(`returns a failed read (${failing}) without asking or acting`, async () => {
      stub(failing);
      const { harness, seen } = await prompted();
      expect((await harness.callTool(c.tool, c.args)).isError).toBe(true);
      expect(seen).toHaveLength(0);
      expect(callsTo(...c.write)).toHaveLength(0);
    });
  }

  it('refuses a client that cannot be prompted, with a way through', async () => {
    process.env.MCP_CONFIRM_MODE = 'refuse';
    stub();
    const r = json(await (await unprompted()).callTool(c.tool, c.args));
    expect(r).toMatchObject({ reason: 'confirmation-unsupported', action: c.action });
    expect(r.note).toMatch(c.note);
    expect(callsTo(...c.write)).toHaveLength(0);
  });

  it('token fallback: previews in full, refuses changed arguments, acts on phase 2', async () => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub();
    const harness = await unprompted();
    const p1 = json(await harness.callTool(c.tool, c.args));
    expect(p1.status).toBe('confirmation-required');
    expect(p1.preview).toMatchObject(c.preview ?? c.details);
    expect(json(await harness.callTool(c.tool, { ...c.args, ...c.changed, confirmToken: p1.confirmToken })))
      .toMatchObject({ error: expect.stringMatching(/DRAFT_CHANGED|TOKEN_INVALID/) });
    await harness.callTool(c.tool, { ...c.args, confirmToken: p1.confirmToken });
    expect(callsTo(...c.write)).toHaveLength(1);
  });
});

describe('a re-edited item between the phases is not acted on', () => {
  it.each([
    ['gog_classroom_materials_update', { courseId: 'c1', materialId: 'm1', scheduled: '2026-10-01T08:00:00Z' }, 'classroom materials get',
      { material: { id: 'm1', title: 'Reading list', state: 'DRAFT', updateTime: '2026-09-04T00:00:00Z' } }, ['classroom', 'materials', 'update']],
    ['gog_classroom_coursework_assignees', { courseId: 'c1', courseworkId: 'w1', mode: 'ALL_STUDENTS' }, 'classroom coursework get',
      { coursework: { id: 'w1', title: 'HW 3', updateTime: '2026-09-04T00:00:00Z' } }, ['classroom', 'coursework', 'assignees']],
  ] as const)('%s binds the item updateTime', async (tool, args, read, edited, write) => {
    process.env.MCP_CONFIRM_MODE = 'ask-user';
    stub();
    const harness = await unprompted();
    const p1 = json(await harness.callTool(tool, args));
    stub(undefined, { [read]: edited });
    expect(json(await harness.callTool(tool, { ...args, confirmToken: p1.confirmToken })))
      .toMatchObject({ error: expect.stringMatching(/DRAFT_CHANGED/) });
    expect(callsTo(...write)).toHaveLength(0);
  });
});

describe('the paths that reach nobody stay unprompted', () => {
  async function quiet(tool: string, args: Record<string, unknown>, write: string[]) {
    stub();
    const { harness, seen } = await prompted();
    await harness.callTool(tool, args);
    expect(seen).toHaveLength(0);
    const writes = callsTo(...write);
    expect(writes).toHaveLength(1);
    return writes[0]![0];
  }

  it('joining a course yourself, by default or as "Me"', async () => {
    expect(await quiet('gog_classroom_courses_join', { courseId: 'c1', enrollmentCode: 'abc' }, ['classroom', 'courses', 'join']))
      .toEqual(['classroom', 'courses', 'join', pos('c1'), '--enrollment-code=abc']);
    vi.clearAllMocks();
    expect(await quiet('gog_classroom_courses_join', { courseId: 'c1', user: 'Me', role: 'teacher' }, ['classroom', 'courses', 'join']))
      .toEqual(['classroom', 'courses', 'join', pos('c1'), '--role=teacher', '--user=Me']);
    expect(callsTo('classroom', 'courses', 'get')).toHaveLength(0);
  });

  it('leaving a course yourself still passes --force (gog gates it)', async () => {
    expect(await quiet('gog_classroom_courses_leave', { courseId: 'c1' }, ['classroom', 'courses', 'leave']))
      .toEqual(['classroom', 'courses', 'leave', pos('c1'), '--force']);
    expect(callsTo('classroom', 'courses', 'get')).toHaveLength(0);
  });

  it('a DRAFT material, with no schedule', async () => {
    expect(await quiet('gog_classroom_materials_create', { courseId: 'c1', title: 'Notes', state: 'DRAFT' }, ['classroom', 'materials', 'create']))
      .toEqual(['classroom', 'materials', 'create', pos('c1'), '--title=Notes', '--state=DRAFT']);
  });

  it('a material edit that does not publish', async () => {
    expect(await quiet('gog_classroom_materials_update', { courseId: 'c1', materialId: 'm1', title: 'New', description: 'D', state: 'DRAFT', topic: 't2' }, ['classroom', 'materials', 'update']))
      .toEqual(['classroom', 'materials', 'update', pos('c1'), pos('m1'), '--title=New', '--description=D', '--state=DRAFT', '--topic=t2']);
  });

  it('an assignee change that only narrows', async () => {
    expect(await quiet('gog_classroom_coursework_assignees', { courseId: 'c1', courseworkId: 'w1', removeStudents: ['s3', 's4'] }, ['classroom', 'coursework', 'assignees']))
      .toEqual(['classroom', 'coursework', 'assignees', pos('c1'), pos('w1'), '--remove-student=s3', '--remove-student=s4']);
    vi.clearAllMocks();
    expect(await quiet('gog_classroom_announcements_assignees', { courseId: 'c1', announcementId: 'a1', mode: 'INDIVIDUAL_STUDENTS', addStudents: [] }, ['classroom', 'announcements', 'assignees']))
      .toEqual(['classroom', 'announcements', 'assignees', pos('c1'), pos('a1'), '--mode=INDIVIDUAL_STUDENTS']);
  });
});

describe('publishing a material', () => {
  it('a scheduled DRAFT asks, saying when it publishes', async () => {
    stub();
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_classroom_materials_create', { courseId: 'c1', title: 'Quiz prep', state: 'DRAFT', scheduled: '2026-10-01T08:00:00Z' });
    expect(details()).toEqual({ course: COURSE_VIEW, title: 'Quiz prep', publishes: 'at 2026-10-01T08:00:00Z' });
    expect(callsTo('classroom', 'materials', 'create')).toHaveLength(0);
  });

  it('an update that replaces the title and description shows the new ones', async () => {
    stub();
    const { harness, details } = await prompted();
    await harness.callTool('gog_classroom_materials_update', { courseId: 'c1', materialId: 'm1', title: 'Final list', description: 'Ch 1-5', scheduled: '2026-10-01T08:00:00Z' });
    expect(details()).toEqual({ course: COURSE_VIEW, material: { id: 'm1', title: 'Final list', state: 'DRAFT' }, publishes: 'at 2026-10-01T08:00:00Z', descriptionPreview: 'Ch 1-5' });
    expect(callsTo('classroom', 'materials', 'update')[0]![0]).toEqual(
      ['classroom', 'materials', 'update', pos('c1'), pos('m1'), '--title=Final list', '--description=Ch 1-5', '--scheduled=2026-10-01T08:00:00Z']);
  });

  it('an unreadable material read names only its id', async () => {
    stub(undefined, { 'classroom materials get': 'not json' });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_classroom_materials_update', { courseId: 'c1', materialId: 'm1', state: 'PUBLISHED' });
    expect(details()).toEqual({ course: COURSE_VIEW, material: { id: 'm1' }, publishes: 'immediately' });
  });
});

describe('labels fall back to the id the caller has', () => {
  it('an unreadable student profile and an empty guardian profile', async () => {
    stub('classroom profile get', { 'classroom guardians get': { guardian: { guardianId: 'g1', invitedEmailAddress: 'pat@example.com' } } });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_classroom_guardians_delete', { studentId: 's1', guardianId: 'g1' });
    expect(details()).toMatchObject({ student: 's1', guardian: 'pat@example.com' });
  });

  it('a guardian read with no profile names the guardian id', async () => {
    stub(undefined, { 'classroom guardians get': 'not json', 'classroom profile get': { profile: { emailAddress: 'kid@example.com' } } });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_classroom_guardians_delete', { studentId: 's1', guardianId: 'g1' });
    expect(details()).toMatchObject({ student: 'kid@example.com', guardian: 'g1' });
  });

  it('a profile with a name only', async () => {
    stub(undefined, { 'classroom profile get': { profile: { name: { fullName: 'Kid One' } } } });
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_classroom_guardian_invitations_create', { studentId: 's1', email: 'pat@example.com' });
    expect(details()).toMatchObject({ student: 'Kid One' });
  });

  it('a profile that names nobody, and a material read with no material object', async () => {
    stub(undefined, { 'classroom profile get': { profile: {} } });
    const first = await prompted({ action: 'decline' });
    await first.harness.callTool('gog_classroom_guardian_invitations_create', { studentId: 's1', email: 'pat@example.com' });
    expect(first.details()).toMatchObject({ student: 's1' });

    stub(undefined, { 'classroom materials get': { material: null } });
    const second = await prompted({ action: 'decline' });
    await second.harness.callTool('gog_classroom_materials_delete', { courseId: 'c1', materialId: 'm1' });
    expect(second.details()).toEqual({ course: COURSE_VIEW, material: { id: 'm1' }, deletes: 'the material, for good' });
  });

  it('removing someone else defaults the prompt role to student', async () => {
    stub();
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_classroom_courses_leave', { courseId: 'c1', user: 'kid@example.com' });
    expect(details()).toEqual({ course: COURSE_VIEW, user: 'kid@example.com', role: 'student', removes: 'this person from the class' });
    expect(callsTo('classroom', 'courses', 'leave')).toHaveLength(0);
  });

  it('an added student whose roster read fails', async () => {
    stub('classroom students get');
    const { harness, details } = await prompted({ action: 'decline' });
    await harness.callTool('gog_classroom_announcements_assignees', { courseId: 'c1', announcementId: 'a1', addStudents: ['s9'] });
    expect(details()).toMatchObject({ assigns: 'the students already assigned, plus those added', addStudents: ['s9'] });
  });
});

describe('reads', () => {
  beforeEach(() => { vi.mocked(lib.runOrDiagnose).mockResolvedValue(rawTextResult('{}')); });

  it.each([
    ['gog_classroom_guardians_list', { studentId: 's1' }, ['classroom', 'guardians', 'list', pos('s1')]],
    ['gog_classroom_guardians_list', { studentId: 's1', email: 'pat@example.com', max: 5, pageToken: 'p2', all: true },
      ['classroom', 'guardians', 'list', pos('s1'), '--email=pat@example.com', '--max=5', '--page=p2', '--all']],
    ['gog_classroom_guardians_get', { studentId: 's1', guardianId: 'g1' }, ['classroom', 'guardians', 'get', pos('s1'), pos('g1')]],
    ['gog_classroom_guardian_invitations_list', { studentId: 's1' }, ['classroom', 'guardian-invitations', 'list', pos('s1')]],
    ['gog_classroom_guardian_invitations_list', { studentId: 's1', email: 'pat@example.com', states: ['PENDING', 'COMPLETE'], max: 10 },
      ['classroom', 'guardian-invitations', 'list', pos('s1'), '--email=pat@example.com', '--state=PENDING,COMPLETE', '--max=10']],
    ['gog_classroom_guardian_invitations_get', { studentId: 's1', invitationId: 'i1' }, ['classroom', 'guardian-invitations', 'get', pos('s1'), pos('i1')]],
    ['gog_classroom_materials_list', { courseId: 'c1' }, ['classroom', 'materials', 'list', pos('c1')]],
    ['gog_classroom_materials_list', { courseId: 'c1', states: ['DRAFT', 'PUBLISHED'], topic: 't1', orderBy: 'updateTime desc', scanPages: 5, max: 20, page: 'p3' },
      ['classroom', 'materials', 'list', pos('c1'), '--state=DRAFT,PUBLISHED', '--topic=t1', '--order-by=updateTime desc', '--scan-pages=5', '--max=20', '--page=p3']],
    ['gog_classroom_materials_get', { courseId: 'c1', materialId: 'm1' }, ['classroom', 'materials', 'get', pos('c1'), pos('m1')]],
    ['gog_classroom_courses_url', { courseIds: ['c1', '-c2'] }, ['classroom', 'courses', 'url', pos('c1'), pos('-c2')]],
  ] as const)('%s %j', async (tool, args, argv) => {
    const harness = await unprompted();
    await harness.callTool(tool, args);
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(argv, { account: undefined });
  });

  it('passes account through', async () => {
    const harness = await unprompted();
    await harness.callTool('gog_classroom_materials_get', { courseId: 'c1', materialId: 'm1', account: 'me@example.com' });
    expect(lib.runOrDiagnose).toHaveBeenCalledWith(['classroom', 'materials', 'get', pos('c1'), pos('m1')], { account: 'me@example.com' });
  });

  it('courses_url needs at least one course', async () => {
    const harness = await unprompted();
    expect((await harness.callTool('gog_classroom_courses_url', { courseIds: [] })).isError).toBe(true);
    expect(lib.runOrDiagnose).not.toHaveBeenCalled();
  });
});
